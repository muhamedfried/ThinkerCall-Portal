'use server';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { act, type State } from '@/lib/action';
import { companyName, must, type Db } from '@/lib/db';
import { config } from '@/lib/config';
import { adminEmail, notifyAdmins } from '@/lib/emails';
import { syncCalendarLead } from '@/lib/google-calendar';
import { cents, dateOf, dateTimeOf, Invalid, leadFields, text } from '@/lib/input';
import { clientLead, leadArgs, setStage, type OpenLead } from '@/lib/leads';
import { STAGES } from '@/lib/stages';

async function openLead(db: Db, id: string): Promise<OpenLead> {
  const l = await clientLead(db, String(id));
  if (!l || l.locked) throw new Invalid('Unlock this lead first.');
  return l;
}

export async function addOwnLead(_: State, form: FormData): Promise<State> {
  return act('client', async (db, user) => {
    const id = await must(db.rpc('add_lead', leadArgs(leadFields(form)))), lead = await clientLead(db, id);
    if (!lead) throw new Invalid('The appointment was saved, but could not be loaded for calendar sync.');
    await syncCalendarLead({ ...lead, client_id: user.client_id });
    redirect(`/client/leads/${id}`);
  });
}

export async function askToUnlock(id: string, _: State, _form: FormData): Promise<State> {
  return act('client', async (db, user) => {
    const l = await clientLead(db, String(id));
    if (!l) throw new Invalid('That lead is not available.');
    if (!l.locked) return null;
    // Stripe goes here later: create a Checkout session for l.price_cents and redirect to it.
    if (await must(db.rpc('request_unlock', { p_lead: l.id }))) {
      const company = await companyName(db, user.client_id);
      after(() => notifyAdmins(adminEmail('A client wants to unlock a lead', `${company} asked to unlock ${l.first_name} in ${l.city}.`, `${config.baseUrl}/admin/leads/${l.id}`)));
    }
    return null;
  });
}

export async function moveStage(id: string, _: State, form: FormData): Promise<State> {
  return act('client', async (db) => {
    const l = await openLead(db, id), stage = text(form.get('stage'));
    if (!STAGES.some((s) => s.id === stage)) throw new Invalid('Choose a stage.');
    await setStage(db, l.id, stage);
    return { ok: 'Stage updated.' };
  });
}

export async function saveJob(id: string, _: State, form: FormData): Promise<State> {
  return act('client', async (db) => {
    const l = await openLead(db, id);
    await must(db.rpc('save_job', {
      p_lead: l.id, p_adjuster_at: dateTimeOf(form.get('adjuster_date'), form.get('adjuster_time')) || null, p_install_at: dateOf(form.get('install_at')) || null,
      p_job_value_cents: text(form.get('job_value')) ? cents(form.get('job_value'), 'the job value') : null, p_notes: text(form.get('client_notes'), 4000),
    }));
    return { ok: 'Saved.' };
  });
}
