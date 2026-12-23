import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { editRepLead } from '@/app/actions/rep';
import { NewLeadForm } from '@/components/new-lead-form';
import { Facts, Head, StageTag, Tag } from '@/components/ui';
import { fullName, longWhen } from '@/lib/format';
import { repLeads } from '@/lib/leads';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Lead' };
export default async function RepLead({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireRole('rep'), { id } = await params, l = (await repLeads(db)).find((x) => x.id === id);
  if (!l) notFound();
  return (
    <>
      <Link href="/rep" className="crumb">My leads</Link>
      <Head title={fullName(l)} note={`For ${l.company}`}>{l.sent ? <StageTag id={l.stage} /> : <Tag tone="grey">In review</Tag>}</Head>
      <section className="card"><h2>What you submitted</h2>
        <Facts rows={[[ 'Appointment', longWhen(l.appt_at, l.timezone)], ['Phone', l.phone], ['Address', `${l.address}, ${l.city}, ${l.state} ${l.zip}`], ['Email', l.email], ['Notes from the call', l.notes && <span className="pre" key="n">{l.notes}</span>]]} />
      </section>
      {l.can_edit && <details className="foot">
        <summary>Edit this lead</summary>
        <p className="s gap">You can update this submission for 10 minutes, as long as admin review has not started.</p>
        <NewLeadForm action={editRepLead.bind(null, l.id)} button="Save changes" values={l} />
      </details>}
      {!l.sent && !l.can_edit && <p className="s">This lead is no longer editable because the 10-minute window ended or admin review started.</p>}
    </>
  );
}
