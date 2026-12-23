'use server';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { act, type State } from '@/lib/action';
import { companyName, must } from '@/lib/db';
import { config } from '@/lib/config';
import { adminEmail, notifyAdmins } from '@/lib/emails';
import { Invalid, leadFields } from '@/lib/input';
import { leadArgs } from '@/lib/leads';

export async function submitLead(_: State, form: FormData): Promise<State> {
  return act('rep', async (db, user) => {
    const id = await must(db.rpc('add_lead', leadArgs(leadFields(form)))), company = await companyName(db, user.client_id);
    after(() => notifyAdmins(adminEmail('New lead to review', `${user.name} submitted a lead for ${company}. Add the recording to send it on.`, `${config.baseUrl}/admin/leads/${id}`)));
    redirect('/rep?sent=1');
  });
}

export async function editRepLead(id: string, _: State, form: FormData): Promise<State> {
  return act('rep', async (db) => {
    const updated = await must(db.rpc('edit_rep_lead', { p_lead: id, ...leadArgs(leadFields(form)) }));
    if (!updated) throw new Invalid('This lead can only be edited during its first 10 minutes, before admin review starts or it is sent.');
    redirect(`/rep/leads/${id}`);
  });
}
