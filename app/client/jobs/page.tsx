import type { Metadata } from 'next';
import Link from 'next/link';
import { Head, Tag } from '@/components/ui';
import { count, day, fullName, money, place, when } from '@/lib/format';
import { clientLeads, type OpenLead } from '@/lib/leads';
import { requireRole } from '@/lib/session';
import { ACTIVE_JOB, BOARD, stageOf } from '@/lib/stages';

export const metadata: Metadata = { title: 'Jobs' };
/** The one or two facts that matter most at each stage. */
function notes(l: OpenLead) {
  if (l.stage === 'showed' || l.stage === 'set' || l.stage === 'confirmed') return [when(l.appt_at, l.timezone)];
  if (l.stage === 'adjuster') return [l.adjuster_at ? when(l.adjuster_at, l.timezone) : 'No meeting time yet'];
  return [money(l.job_value_cents) || 'No job value yet', l.install_at && `Install ${day(l.install_at)}`].filter(Boolean);
}
export default async function Jobs() {
  const { db } = await requireRole('client');
  const open = (await clientLeads(db)).filter((l): l is OpenLead => !l.locked);
  const inStages = (ids: string[]) => open.filter((l) => ids.includes(l.stage));
  const columns = [
    { name: 'Appointment', always: false, jobs: inStages(['set', 'confirmed']) },
    ...BOARD.map((id) => ({ name: stageOf(id).label, always: true, jobs: inStages([id]) })),
    { name: 'Completed', always: false, jobs: inStages(['completed']) },
  ].filter((c) => c.always || c.jobs.length);
  const signed = inStages(ACTIVE_JOB).reduce((sum, l) => sum + (l.job_value_cents ?? 0), 0);
  return (
    <>
      <Head title="Jobs" note={`${count(inStages(BOARD).length, 'open job')}, ${money(signed)} signed.`}><Link className="btn" href="/client/new">Add your own lead</Link></Head>
      <div className="board">{columns.map((c) => (
        <section className="col" key={c.name}><h2>{c.name}<span className="s">{c.jobs.length}</span></h2>
          {c.jobs.map((l) => <Link className="job" key={l.id} href={`/client/leads/${l.id}`}><b>{fullName(l)}</b><span className="s">{place(l)}</span><span className="sm">{notes(l).map((n) => <span className="block" key={n}>{n}</span>)}</span>{l.source === 'own' && <span className="block" style={{ marginTop: 12 }}><Tag tone="grey">Your own lead</Tag></span>}</Link>)}
        </section>))}
      </div>
    </>
  );
}
