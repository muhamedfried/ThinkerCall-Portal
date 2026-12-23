import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Head } from '@/components/ui';
import { must } from '@/lib/db';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Email' };
export default async function Email({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireRole('admin');
  const e = await must(db.from('emails').select('*').eq('id', Number((await params).id) || 0).maybeSingle());
  if (!e) notFound();
  return <><Link href="/admin/emails" className="crumb">All emails</Link><Head title={e.subject} note={`To ${e.to_email}, ${e.status}`} />{e.error && <p className="msg bad gap">{e.error}</p>}<iframe className="mail" sandbox="" srcDoc={e.html} title="The email" /></>;
}
