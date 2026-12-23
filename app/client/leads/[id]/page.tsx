import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { askToUnlock, moveStage, saveJob } from '@/app/actions/client';
import { ActionForm } from '@/components/action-form';
import { Player } from '@/components/player';
import { StageForm } from '@/components/stage-form';
import { Dots, Facts, Field, Head, Icon, StageTag } from '@/components/ui';
import { paymentText } from '@/lib/db';
import { fullName, longWhen, money, place } from '@/lib/format';
import { clientLead, type LockedLead, type OpenLead } from '@/lib/leads';
import { requireRole } from '@/lib/session';
import { nextStage, PATH, stageOf } from '@/lib/stages';

export const metadata: Metadata = { title: 'Lead' };
export default async function ClientLeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireRole('client'), lead = await clientLead(db, (await params).id);
  if (!lead) notFound();
  return lead.locked ? <Locked l={lead} pay={await paymentText(db)} /> : <Unlocked l={lead} />;
}

function Locked({ l, pay }: { l: LockedLead; pay: string }) {
  return (
    <>
      <Link href="/client" className="crumb">All leads</Link>
      <Head title={<>{l.first_name} <Dots width={170} /></>}><StageTag id={l.stage} /></Head>
      <div className="split">
        <div className="stack">
          <section className="card"><h2>Listen to the call</h2>
            {l.wave && <Player key="locked" src={`/api/audio/${l.id}`} wave={l.wave} />}
            <p className="s sm row" style={{ marginTop: 22, gap: 9, flexWrap: 'nowrap' }}><span style={{ flex: 'none', width: 18, height: 8, borderRadius: 9, background: '#e68a33' }} />Orange parts are bleeped to keep private details private.</p>
          </section>
          <section className="card"><h2>The homeowner</h2>
            <Facts rows={[['Appointment', longWhen(l.appt_at, l.timezone)], ['City', place(l)], ['Phone', <Dots key="p" width={140} />], ['Email', <Dots key="e" width={190} />], ['Street address', <Dots key="a" width={200} />], ['Notes from the call', <Dots key="n" width={220} />]]} />
          </section>
        </div>
        <aside className="navy">
          <p className="s">Unlock this lead</p><p className="price">{money(l.price_cents)}</p>
          {l.unlock_requested_at ? <div role="status"><h2>Waiting for your payment</h2><p className="pre" style={{ marginTop: 10 }}>{pay}</p><p className="s sm" style={{ marginTop: 16 }}>Everything opens here as soon as it is received.</p></div> : <>
            <ul className="ticks">{['Full name, phone and email', 'Street address', 'Notes from the call', 'The uncut recording'].map((t) => <li key={t}><span className="tick"><Icon name="check" size={14} /></span>{t}</li>)}</ul>
            <ActionForm action={askToUnlock.bind(null, l.id)} className="stack" look="btn a wide" button={<>Pay and unlock <Icon name="arrow" /></>} />
            <p className="s sm center" style={{ marginTop: 16 }}>You pay once for this lead.</p></>}
        </aside>
      </div>
    </>
  );
}

const ASK: Record<string, string> = {
  set: 'Is the appointment confirmed?', confirmed: 'Did the homeowner show up?', showed: 'Is the adjuster meeting booked?', adjuster: 'Did the adjuster approve the claim?',
  closed: 'Have you ordered the materials?', materials: 'Is the install date booked?', scheduled: 'Is the roof done?', completed: 'This job is complete.',
};
function Unlocked({ l }: { l: OpenLead }) {
  const at = PATH.findIndex((s) => s.id === l.stage), next = nextStage(l.stage), move = moveStage.bind(null, l.id);
  return (
    <>
      <Link href="/client/jobs" className="crumb">All jobs</Link>
      <Head title={fullName(l)} note={`${l.address}, ${l.city}, ${l.state} ${l.zip}`}><div className="row">{l.email && <a className="btn w" href={`mailto:${l.email}`}>Email</a>}<a className="btn" href={`tel:${l.phone}`}>Call {l.phone}</a></div></Head>
      <section className="card gap">
        <ol className="track">{PATH.map((s, i) => <li key={s.id} className={i < at ? 'done' : i === at ? 'now' : undefined} aria-current={i === at ? 'step' : undefined}>{s.label}</li>)}</ol>
        <div className="row sb foot"><p><b>{ASK[l.stage] ?? `Marked as ${stageOf(l.stage).label.toLowerCase()}.`}</b>{!next && l.stage !== 'completed' && <span className="s"> Pick a stage to bring it back.</span>}</p>
          <div className="row"><StageForm action={move} stage={l.stage} />
            {next && <ActionForm key={next.id} action={move} button={`Mark as ${next.label.toLowerCase()}`}><input type="hidden" name="stage" value={next.id} /></ActionForm>}</div></div>
      </section>
      <div className="split">
        <div className="stack">
          <section className="card"><h2>The homeowner</h2>
            <Facts rows={[['Phone', l.phone], ['Email', l.email], ['Appointment', longWhen(l.appt_at, l.timezone)], ['City', place(l)]]} />
            {l.notes && <div style={{ marginTop: 24 }}><p className="s sm">Notes from the call</p><p className="pre" style={{ fontSize: 16, marginTop: 3, maxWidth: '62ch' }}>{l.notes}</p></div>}
          </section>
          {l.wave && <section className="card"><h2>Uncut recording</h2><Player key="open" src={`/api/audio/${l.id}`} wave={l.wave} height={64} size={52} /></section>}
        </div>
        <section className="card stack"><h2>Job details</h2>
          <ActionForm action={saveJob.bind(null, l.id)} className="stack" button="Save">
            <Field label="Adjuster meeting" name="adjuster_date" type="date" defaultValue={l.adjuster_at.slice(0, 10)} />
            <Field label="Meeting time" name="adjuster_time" type="time" defaultValue={l.adjuster_at.slice(11, 16)} />
            <Field label="Install date" name="install_at" type="date" defaultValue={l.install_at} />
            <Field label="Job value" name="job_value" inputMode="decimal" placeholder="$0" defaultValue={money(l.job_value_cents)} />
            <label className="f">Your notes<textarea name="client_notes" rows={3} maxLength={4000} defaultValue={l.client_notes} /></label>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
