import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { changePrice, changeStage, editLead, lockAgain, markPaid } from '@/app/actions/admin';
import { ActionForm } from '@/components/action-form';
import { BleepEditor } from '@/components/bleep-editor';
import { AppointmentFields, HomeownerFields } from '@/components/lead-fields';
import { Refresher } from '@/components/refresher';
import { SendForm } from '@/components/send-form';
import { StageForm } from '@/components/stage-form';
import { Facts, Field, Head, Tag } from '@/components/ui';
import { Upload } from '@/components/upload';
import { payment, review } from '@/lib/admin-view';
import { clientUser } from '@/lib/db';
import { day, fullName, longWhen, money, place } from '@/lib/format';
import { eventsFor, leadById, type Lead } from '@/lib/leads';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Lead' };
export default async function AdminLead({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireRole('admin'), l = await leadById(db, (await params).id);
  if (!l) notFound();
  const [found, events] = await Promise.all([clientUser(db, l.client_id), eventsFor(db, l.id)]), client = found!, status = l.published_at ? payment(l) : review(l);
  return (
    <>
      <Link href="/admin" className="crumb">Overview</Link>
      <Head title={fullName(l)} note={l.source === 'own' ? `Added by ${l.company}` : `For ${l.company}, booked by ${l.rep_name}`}><Tag tone={status.tone}>{status.label}</Tag></Head>
      <div className="split">
        <div className="stack">
          {l.source === 'rep' && <Recording l={l} />}
          <section className="card"><h2>The homeowner</h2>
            <Facts rows={[['Phone', l.phone], ['Email', l.email], ['Appointment', longWhen(l.appt_at, l.timezone)], ['Address', `${l.address}, ${l.city}, ${l.state} ${l.zip}`]]} />
            {l.notes && <div style={{ marginTop: 24 }}><p className="s sm">Notes from the call</p><p className="pre">{l.notes}</p></div>}
            <details className="foot"><summary>Edit these details</summary>
              <ActionForm action={editLead.bind(null, l.id)} className="stack" button="Save details"><HomeownerFields v={l} /><AppointmentFields v={l} /></ActionForm>
            </details>
          </section>
        </div>
        <div className="stack">
          {l.published_at ? <Payment l={l} /> : <SendForm id={l.id} version={l.censored_path} email={client.email} contact={client.name.split(' ')[0]} sees={{ name: l.first_name, city: place(l), when: longWhen(l.appt_at, l.timezone) }} />}
          {l.published_at && <section className="card stack"><h2>Stage</h2><StageForm action={changeStage.bind(null, l.id)} stage={l.stage} /></section>}
          <section className="card"><h2>History</h2><ol className="stack" style={{ gap: 12 }}>{events.map((e) => <li key={e.id}><span className="strong block">{e.text}</span><span className="s sm">{[e.who?.name, day(e.at.slice(0, 10))].filter(Boolean).join(', ')}</span></li>)}</ol></section>
        </div>
      </div>
    </>
  );
}

function Recording({ l }: { l: Lead }) {
  if (l.audio_status === 'none') return <section className="card"><h2>Recording</h2><p className="s gap">Add the call. The portal finds the address, phone number and last name and bleeps them for you to check.</p><Upload id={l.id} label="Add recording" /></section>;
  if (l.audio_status === 'processing') return <section className="card"><Refresher /><h2>Recording</h2><p role="status"><b>Finding private details in the call.</b> <span className="s">This can take a few minutes. You can leave this page.</span></p></section>;
  return (
    <>
      {l.audio_status === 'failed' && <p className="msg bad">The words in this call could not be read, so nothing is bleeped yet. Play the original and bleep each private part by time, or replace the recording.</p>}
      <BleepEditor key={l.recording!.original_path} id={l.id} words={l.recording!.words} manual={l.recording!.manual_ranges}
        censored={l.censored_path ? { version: l.censored_path, wave: { peaks: l.peaks_censored, duration: l.duration } } : null}
        original={{ peaks: l.recording!.peaks_original, duration: l.duration }}>
        {!l.published_at && <Upload id={l.id} label="Replace recording" look="btn w" />}
      </BleepEditor>
    </>
  );
}

function Payment({ l }: { l: Lead }) {
  if (l.source === 'own') return <section className="card"><h2>Payment</h2><p className="s">The client added this lead, so there is nothing to pay.</p></section>;
  return (
    <section className="card stack"><h2>Payment</h2>
      <p className="big" style={{ margin: 0 }}>{money(l.price_cents)}</p>
      {l.unlocked_at ? <>
        <p>Paid on {day(l.unlocked_at.slice(0, 10))}. The client sees everything.</p>
        <ActionForm key="lock" action={lockAgain.bind(null, l.id)} className="stack" look="btn w" button="Lock again" confirm="This hides the details from the client again." />
      </> : <>
        <p className="s">{l.unlock_requested_at ? 'The client asked to unlock this lead.' : 'The client has not asked to unlock it yet.'}</p>
        <ActionForm key="pay" action={markPaid.bind(null, l.id)} className="stack" button="Mark as paid" confirm="This shows the client every detail and emails them." />
        <details><summary>Change the price</summary><ActionForm action={changePrice.bind(null, l.id)} className="stack" look="btn w" button="Save price"><Field label="Price" name="price" inputMode="decimal" required defaultValue={money(l.price_cents)} /></ActionForm></details>
      </>}
    </section>
  );
}
