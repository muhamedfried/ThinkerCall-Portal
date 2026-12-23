import type { Metadata } from 'next';
import Link from 'next/link';
import { Player } from '@/components/player';
import { Dots, Head, Icon, StageTag, Table, Two } from '@/components/ui';
import { count, day, fullName, longWhen, money, place, time, when } from '@/lib/format';
import { clientLeads, type LockedLead, type OpenLead } from '@/lib/leads';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Leads' };
const audio = (l: LockedLead) => `/api/audio/${l.id}`;
const label = (l: LockedLead) => (l.unlock_requested_at ? 'Payment pending' : `Unlock for ${money(l.price_cents)}`);

export default async function ClientLeads() {
  const { db } = await requireRole('client'), leads = await clientLeads(db), today = new Date().toISOString().slice(0, 10);
  const locked = leads.filter((l): l is LockedLead => l.locked);
  const upcoming = locked.filter((l) => l.appt_at >= today), past = locked.filter((l) => l.appt_at < today);
  const [first, ...rest] = [...upcoming, ...past];
  const open = leads.filter((l): l is OpenLead => !l.locked).reverse();
  return (
    <>
      <Head title={first ? `${count(locked.length, 'homeowner is', 'homeowners are')} ready for you` : 'No new leads right now'} note={first ? 'Listen to each call, then unlock the ones you want.' : 'We will email you as soon as the next one is booked.'} />
      {first && (
        <section className="navy" style={{ marginBottom: 14 }}>
          <div className="row sb" style={{ alignItems: 'flex-start' }}>
            <div>
              <div className={upcoming.length ? 'appt-info urgent' : 'appt-info'}>
                <p className="appt-label">{upcoming.length ? 'Next appointment' : 'Appointment'}</p>
                <p className="appt-time">{longWhen(first.appt_at, first.timezone)}</p>
              </div>
              <p style={{ fontSize: 34, lineHeight: 1.2, letterSpacing: '-.02em', fontWeight: 700, marginTop: 8 }}>{first.first_name} in {place(first)}</p>
            </div>
            <Link className="btn a" href={`/client/leads/${first.id}`}>{label(first)} <Icon name="arrow" /></Link>
          </div>
          {first.wave && <div style={{ marginTop: 26 }}><Player src={audio(first)} wave={first.wave} look="onnavy" size={56} height={72} compact /></div>}
        </section>
      )}
      {rest.length > 0 && (
        <ul className="stack" style={{ gap: 14 }}>{rest.map((l) => (
          <li className="ready" key={l.id}>
            <div style={{ flex: '1 1 190px' }}><h2>{l.first_name} <Dots width={80} /></h2><p className="s" style={{ marginTop: 3 }}>{place(l)}</p></div>
            <div style={{ flex: '1 1 130px' }}><p className="strong">{day(l.appt_at)}</p><p className="s">{time(l.appt_at)} {l.timezone ?? 'Time zone not recorded'}</p></div>
            <div style={{ flex: '2 1 230px' }}>{l.wave && <Player src={audio(l)} wave={l.wave} look="light" size={42} height={36} compact />}</div>
            <Link className="btn w" href={`/client/leads/${l.id}`}>{l.unlock_requested_at ? label(l) : `Unlock ${money(l.price_cents)}`}</Link>
          </li>))}
        </ul>
      )}
      <div className="row sb" style={{ margin: '44px 0 16px' }}><h2>Unlocked</h2><Link href="/client/jobs" className="strong">See all jobs</Link></div>
      <section className="card">
        {open.length ? <Table cols={[['Homeowner', 30], ['Phone', 23], ['Appointment', 22], ['Stage', 25]]}>
          {open.map((l) => <tr key={l.id}><td><Two top={fullName(l)} sub={place(l)} href={`/client/leads/${l.id}`} /></td><td><a href={`tel:${l.phone}`}>{l.phone}</a></td><td>{when(l.appt_at, l.timezone)}</td><td><StageTag id={l.stage} /></td></tr>)}
        </Table> : <p className="s">Leads you unlock or add yourself will be listed here.</p>}
      </section>
    </>
  );
}
