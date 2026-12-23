import type { Metadata } from 'next';
import { submitLead } from '@/app/actions/rep';
import { NewLeadForm } from '@/components/new-lead-form';
import { Head } from '@/components/ui';
import { companyName } from '@/lib/db';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Submit a lead' };
export default async function SubmitLead() {
  const { user, db } = await requireRole('rep');
  return <><Head title="Submit a lead" note={`It goes to ${await companyName(db, user.client_id)} once it has been reviewed.`} /><NewLeadForm action={submitLead} button="Submit lead" /></>;
}
