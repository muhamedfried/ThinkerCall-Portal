import type { Metadata } from 'next';
import Link from 'next/link';
import { Bar, BarKey, Head, Kpis, Tag, Two } from '@/components/ui';
import { parts, review } from '@/lib/admin-view';
import { companies } from '@/lib/db';
import { count, fullName, money, place } from '@/lib/format';
import { allLeads } from '@/lib/leads';
import { requireRole } from '@/lib/session';
import { ACTIVE_JOB } from '@/lib/stages';

export const metadata: Metadata = { title: 'Overview' };
export default async function Overview() {
  const { db } = await requireRole('admin'), [leads, clients] = await Promise.all([allLeads(db), companies(db)]);
  const month = new Date().toISOString().slice(0, 7);
  const toReview = leads.filter((l) => !l.published_at), asked = leads.filter((l) => l.unlock_requested_at && !l.unlocked_at), paid = leads.filter((l) => l.unlocked_at);
  const waiting = toReview.length + asked.length;
  return (
    <>
      <Head title={waiting ? `${count(waiting, 'lead needs', 'leads need')} you` : 'You are all caught up'} note={waiting ? 'Add the recording, check the bleeps, send it to the client.' : 'New leads from your reps will show up here.'} />
      <Kpis items={[
        [leads.filter((l) => l.created_at.startsWith(month)).length, 'Leads this month', `across ${clients.length} ${clients.length === 1 ? 'client' : 'clients'}`], [asked.length, 'Asked to unlock', 'waiting for payment'],
        [leads.filter((l) => ACTIVE_JOB.includes(l.stage)).length, 'Active jobs', 'closed or later'], [money(paid.reduce((s, l) => s + (l.price_cents ?? 0), 0)), 'Received', `${paid.length} paid ${paid.length === 1 ? 'lead' : 'leads'}`],
      ]} />
      {asked.length > 0 && <section className="card gap"><h2>Asked to unlock</h2><ul className="list">{asked.map((l) => (
        <li key={l.id}><div className="who"><Two top={fullName(l)} sub={place(l)} /></div><div className="who"><Two top={l.company} sub={`will pay ${money(l.price_cents)}`} /></div><Link className="btn w" style={{ width: 176 }} href={`/admin/leads/${l.id}`}>Mark as paid</Link></li>))}</ul></section>}
      {toReview.length > 0 && <section className="card gap"><h2>To review</h2><ul className="list">{toReview.map((l) => {
        const r = review(l);
        return <li key={l.id}><div className="who"><Two top={fullName(l)} sub={place(l)} /></div><div className="who"><Two top={l.company} sub={`booked by ${l.rep_name}`} /></div><span style={{ flex: '0 0 140px' }}><Tag tone={r.tone}>{r.label}</Tag></span><Link className={`btn ${l.audio_status === 'review' ? '' : 'w'}`} style={{ width: 176 }} href={`/admin/leads/${l.id}`}>{r.button}</Link></li>;
      })}</ul></section>}
      <section className="card"><div className="row sb" style={{ marginBottom: 22 }}><h2>Clients</h2><BarKey /></div>
        {clients.length ? <ul className="stack">{clients.map((c) => { const p = parts(leads.filter((l) => l.client_id === c.id)); return (
          <li key={c.id} className="row" style={{ gap: '10px 24px' }}><Link href={`/admin/clients/${c.id}`} className="strong" style={{ flex: '0 1 190px' }}>{c.company}</Link><div style={{ flex: '3 1 240px' }}><Bar parts={p} /></div><span className="s" style={{ flex: '0 0 90px', textAlign: 'right' }}>{p.reduce((a, b) => a + b)} leads</span></li>); })}</ul>
          : <Link className="btn" href="/admin/clients">Add your first client</Link>}
      </section>
    </>
  );
}
