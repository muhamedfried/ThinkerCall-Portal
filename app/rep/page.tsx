import type { Metadata } from 'next';
import Link from 'next/link';
import { Head, Icon, Kpis, StageTag, Table, Tag } from '@/components/ui';
import { fullName, place, when } from '@/lib/format';
import { repLeads } from '@/lib/leads';
import { requireRole } from '@/lib/session';
import { PATH } from '@/lib/stages';

export const metadata: Metadata = { title: 'My leads' };
export default async function MyLeads({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { db } = await requireRole('rep'), leads = await repLeads(db), { sent } = await searchParams;
  const reached = (from: number) => leads.filter((l) => PATH.findIndex((s) => s.id === l.stage) >= from).length;
  const missed = leads.filter((l) => l.stage === 'noshow').length;
  return (
    <>
      <Head title="My leads" note="See how each one turns out."><Link className="btn" href="/rep/new">Submit a lead <Icon name="arrow" /></Link></Head>
      {sent && <p className="msg good gap" role="status">Lead submitted. It will show as in review until it is sent to the client.</p>}
      <Kpis items={[[leads.length, 'Leads submitted', 'since you started'], [reached(2), 'Showed up', `${missed} no ${missed === 1 ? 'show' : 'shows'}`], [reached(4), 'Became jobs', 'signed by the client']]} />
      <section className="card">
        {leads.length ? <Table cols={[['Homeowner', 30], ['City', 20], ['Appointment', 27], ['Status', 23]]}>
          {leads.map((l) => <tr key={l.id}><td><Link href={`/rep/leads/${l.id}`} className="strong">{fullName(l)}</Link></td><td>{place(l)}</td><td>{when(l.appt_at, l.timezone)}</td><td>{l.sent ? <StageTag id={l.stage} /> : <Tag tone="grey">In review</Tag>}</td></tr>)}
        </Table> : <p className="s">No leads yet. The ones you submit will be listed here.</p>}
      </section>
    </>
  );
}
