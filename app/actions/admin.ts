'use server';
import { after } from 'next/server';
import { createLogin, saveProfile } from '@/lib/accounts';
import { act, type State } from '@/lib/action';
import { saveBleeps as applyBleeps } from '@/lib/audio';
import { detect, type Range } from '@/lib/censor';
import { config } from '@/lib/config';
import { clientUser, must, service, type Db, type User } from '@/lib/db';
import { inviteEmail, newLeadEmail, resetEmail, send, unlockedEmail } from '@/lib/emails';
import { syncCalendarLead } from '@/lib/google-calendar';
import { cents, emailOf, Invalid, leadFields, need, text } from '@/lib/input';
import { isUnlocked, leadArgs, leadById, lockedView, setStage } from '@/lib/leads';
import { issueToken } from '@/lib/passwords';
import { STAGES } from '@/lib/stages';

async function lead(db: Db, id: string) {
  const l = await leadById(db, String(id));
  if (!l) throw new Invalid('That lead no longer exists.');
  return l;
}

export async function saveBleeps(id: string, flags: boolean[], manual: Range[]): Promise<State> {
  return act('admin', async (db) => {
    const l = await lead(db, id);
    if (!l.recording || l.audio_status === 'processing') throw new Invalid('The recording is not ready yet.');
    const { words } = l.recording;
    if (!Array.isArray(flags) || flags.length !== words.length || !Array.isArray(manual) || manual.length > 200) throw new Invalid('The recording changed. Reload the page and try again.');
    const ranges = manual.map((m) => ({ s: Number(m?.s), e: Number(m?.e) }));
    if (ranges.some((m) => !(m.s >= 0 && m.e > m.s && m.e < 86400))) throw new Invalid('The end of a bleep must come after its start.');
    await applyBleeps(l, words.map((w, i) => ({ ...w, b: Boolean(flags[i]) })), ranges);
    return { ok: 'Bleeps saved. Listen to the new version before you send it.' };
  });
}

export async function sendToClient(id: string, _: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const l = await lead(db, id), client = (await clientUser(db, l.client_id))!, email = emailOf(form.get('email'));
    if (l.published_at) return null;
    if (l.audio_status !== 'review' || !l.censored_path) throw new Invalid('Add the recording first.');
    if (form.get('checked') !== 'yes') throw new Invalid('Listen to the bleeped version and tick the box first.');
    if (email !== client.email) throw new Invalid(`This lead belongs to ${l.company}, whose email is ${client.email}. To use another email, change it on the client's page.`);
    const price = cents(form.get('price'), 'the price', 1);
    // The database compares the version too, so a newer one cannot go out unheard.
    if (!(await must(db.rpc('send_lead', { p_lead: l.id, p_price_cents: price, p_checked: text(form.get('version'), 300) })))) throw new Invalid('The bleeps changed since you opened this page. Listen again before you send it.');
    const setup = client.password_set ? undefined : `${config.baseUrl}/password/${await issueToken(client.id)}`;
    await send(client.email, newLeadEmail({ ...lockedView(l), price_cents: price }, client, setup));
    const calendar = await syncCalendarLead(l);
    if (calendar.status === 'failed') return { error: `Lead sent, but Google Calendar sync failed: ${calendar.error}` };
    return { ok: calendar.status === 'pending' ? 'Lead sent. The client can connect Google Calendar to sync this appointment.' : 'Lead sent and added to Google Calendar.' };
  });
}

export async function changePrice(id: string, _: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const l = await lead(db, id);
    if (!l.published_at || isUnlocked(l)) throw new Invalid('The price cannot change after payment.');
    await must(db.from('leads').update({ price_cents: cents(form.get('price'), 'the price', 1) }).eq('id', l.id).is('unlocked_at', null));
    return { ok: 'Price saved.' };
  });
}
export async function markPaid(id: string, _: State, _form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const l = await lead(db, id), client = (await clientUser(db, l.client_id))!;
    if (await must(db.rpc('unlock_lead', { p_lead: l.id }))) after(() => send(client.email, unlockedEmail(l)));
    return { ok: 'Unlocked. The client now sees everything.' };
  });
}
export async function lockAgain(id: string, _: State, _form: FormData): Promise<State> {
  return act('admin', async (db) => { await must(db.rpc('lock_lead', { p_lead: (await lead(db, id)).id })); return { ok: 'The lead is locked again.' }; });
}
export async function changeStage(id: string, _: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const stage = text(form.get('stage'));
    if (!STAGES.some((s) => s.id === stage)) throw new Invalid('Choose a stage.');
    await setStage(db, (await lead(db, id)).id, stage);
    return { ok: 'Stage updated.' };
  });
}
export async function editLead(id: string, _: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const l = await lead(db, id), f = leadFields(form);
    await must(db.rpc('edit_lead', { p_lead: l.id, ...leadArgs(f) }));
    const words = l.recording?.words ?? [];
    let message = 'Details saved.';
    if (!isUnlocked(l) && words.length && l.audio_status === 'review') {
      // A corrected address or phone number may appear in the call, so look again. Existing bleeps stay.
      const found = detect(words, f);
      if (found.some((w, i) => w.b && !words[i].b)) {
        await applyBleeps(l, words.map((w, i) => ({ ...w, b: w.b || found[i].b })), l.recording!.manual_ranges);
        message = 'Details saved. New parts of the call were bleeped, so listen again.';
      }
    }
    if (l.published_at) {
      const calendar = await syncCalendarLead({ ...l, ...f });
      if (calendar.status === 'failed') return { error: `Details were saved, but Google Calendar sync failed: ${calendar.error}` };
    }
    return { ok: message };
  });
}

async function invite(db: Db, id: string): Promise<State> {
  const u = (await must(db.from('profiles').select('*').eq('id', id).maybeSingle())) as User, link = `${config.baseUrl}/password/${await issueToken(id)}`;
  const status = await send(u.email, u.password_set ? resetEmail(link) : inviteEmail(u, link));
  return { ok: status === 'sent' ? `We emailed ${u.name} this link. You can also share it yourself.` : `Email is not connected, so send ${u.name} this link yourself. It works once and expires in 14 days.`, link };
}
async function pickClient(db: Db, v: unknown) {
  const c = await must(db.from('clients').select('id').eq('id', Number(v) || 0).maybeSingle());
  if (!c) throw new Invalid('Choose a client.');
  return c.id as number;
}
async function member(db: Db, id: string) {
  const u = (await must(db.from('profiles').select('*').eq('id', String(id)).neq('role', 'admin').maybeSingle())) as User | null;
  if (!u) throw new Invalid('That account no longer exists.');
  return u;
}
export async function addClient(_: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const email = emailOf(form.get('email')), name = need(form.get('name'), 'Name', 80), company = need(form.get('company'), 'Company', 120);
    return invite(db, await createLogin(email, (id) => must(db.rpc('add_client', { p_user: id, p_company: company, p_name: name, p_email: email }))));
  });
}
export async function editClient(clientId: number, _: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const u = (await clientUser(db, await pickClient(db, clientId)))!;
    const email = emailOf(form.get('email')), name = need(form.get('name'), 'Name', 80), company = need(form.get('company'), 'Company', 120);
    if (email !== u.email) {
      const { error } = await service().auth.admin.updateUserById(u.id, { email, email_confirm: true });
      if (error?.code === 'email_exists') throw new Invalid('Someone already uses that email.');
      if (error) throw new Error(error.message);
      await must(service().from('password_links').delete().eq('user_id', u.id));
    }
    await must(db.from('profiles').update({ email, name }).eq('id', u.id));
    await must(db.from('clients').update({ company }).eq('id', u.client_id!));
    return { ok: 'Client saved.' };
  });
}
export async function addRep(_: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const email = emailOf(form.get('email')), name = need(form.get('name'), 'Name', 80), client_id = await pickClient(db, form.get('client_id'));
    return invite(db, await createLogin(email, (id) => saveProfile({ id, role: 'rep', name, email, client_id })));
  });
}
export async function assignRep(repId: string, _: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    await must(db.from('profiles').update({ client_id: await pickClient(db, form.get('client_id')) }).eq('id', (await member(db, repId)).id).eq('role', 'rep'));
    return { ok: 'Saved.' };
  });
}
export async function sendLink(userId: string, _: State, _form: FormData): Promise<State> {
  return act('admin', async (db) => invite(db, (await member(db, userId)).id));
}
export async function setMemberPassword(userId: string, _: State, form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const u = await member(db, userId), password = String(form.get('password') ?? '');
    if (password.length < 10 || Buffer.byteLength(password) > 72) throw new Invalid('Use between 10 and 72 characters.');
    if (password !== String(form.get('confirm_password') ?? '')) throw new Invalid('The passwords do not match.');
    await must(service().from('password_links').delete().eq('user_id', u.id));
    const { error } = await service().auth.admin.updateUserById(u.id, { password });
    if (error) throw new Invalid(`Supabase did not accept that password: ${error.message}`);
    await must(service().from('profiles').update({ password_set: true }).eq('id', u.id));
    return { ok: `Password set for ${u.name}. Share it securely; it cannot be viewed again.` };
  });
}
export async function toggleUser(userId: string, _: State, _form: FormData): Promise<State> {
  return act('admin', async (db) => {
    const u = await member(db, userId);
    await must(db.from('profiles').update({ active: !u.active }).eq('id', u.id));
    return { ok: u.active ? 'Turned off.' : 'Turned on.' };
  });
}
export async function saveSettings(_: State, form: FormData): Promise<State> {
  return act('admin', async (db) => { await must(db.from('settings').upsert({ key: 'payment_text', value: need(form.get('payment_text'), 'Payment instructions', 2000) })); return { ok: 'Saved.' }; });
}
