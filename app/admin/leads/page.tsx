import type { Metadata } from 'next';
import { LeadTable } from '@/components/lead-table';
import { Head } from '@/components/ui';
import { row } from '@/lib/admin-view';
import { allLeads } from '@/lib/leads';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Leads' };
export default async function Leads() {
  const { db } = await requireRole('admin');
  return <><Head title="All leads" note="Every lead from every client." /><LeadTable rows={(await allLeads(db)).map(row)} /></>;
}
