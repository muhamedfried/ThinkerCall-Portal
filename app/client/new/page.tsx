import type { Metadata } from 'next';
import { addOwnLead } from '@/app/actions/client';
import { NewLeadForm } from '@/components/new-lead-form';
import { Head } from '@/components/ui';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Add your own lead' };
export default async function AddLead() {
  await requireRole('client');
  return <><Head title="Add your own lead" note="Track a job you found yourself. There is nothing to pay." /><NewLeadForm action={addOwnLead} button="Add lead" /></>;
}
