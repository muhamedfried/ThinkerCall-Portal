import type { Metadata } from 'next';
import Link from 'next/link';
import { Head, Table, Tag } from '@/components/ui';
import { config } from '@/lib/config';
import { must } from '@/lib/db';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Emails' };
export default async function Emails() {
  const { db } = await requireRole('admin');
  const emails = (await must(db.from('emails').select('id,to_email,subject,status').order('id', { ascending: false }).limit(200))) ?? [];
  return (
    <>
      <Head title="Emails" note="Everything the portal has written, newest first." />
      {!config.resendKey && <p className="msg bad gap">Email is not connected, so these were saved here and not delivered. The README explains how to connect it.</p>}
      <section className="card">{emails.length ? <Table cols={[['Subject', 45], ['To', 30], ['Status', 25]]}>
        {emails.map((e) => <tr key={e.id}><td><Link className="strong" href={`/admin/emails/${e.id}`}>{e.subject}</Link></td><td>{e.to_email}</td><td><Tag tone={e.status === 'sent' ? 'green' : e.status === 'failed' ? 'amber' : 'grey'}>{e.status[0].toUpperCase() + e.status.slice(1)}</Tag></td></tr>)}
      </Table> : <p className="s">No emails yet.</p>}</section>
    </>
  );
}
