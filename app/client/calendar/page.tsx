import type { Metadata } from 'next';
import Link from 'next/link';
import { disconnectCalendar, retryCalendarSync } from '@/app/actions/calendar';
import { ActionForm } from '@/components/action-form';
import { Head } from '@/components/ui';
import { calendarConnectionEmail, calendarSyncSummary, googleCalendarConfigured } from '@/lib/google-calendar';
import { clientLeads } from '@/lib/leads';
import { place, time } from '@/lib/format';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Calendar' };

function validMonth(value: string | undefined) {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  const [year, month] = value.split('-').map(Number);
  return year >= 2000 && year <= 2100 ? { year, month } : null;
}

function monthKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLink(year: number, month: number, offset: number) {
  return `/client/calendar?month=${monthKey(new Date(Date.UTC(year, month - 1 + offset, 1)))}`;
}

export default async function ClientCalendar({ searchParams }: { searchParams: Promise<{ month?: string; calendar?: string }> }) {
  const { db, user } = await requireRole('client');
  const params = await searchParams;
  const selected = validMonth(params.month) ?? (() => {
    const now = new Date();
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
  })();
  const [leads, account, sync] = await Promise.all([
    clientLeads(db),
    calendarConnectionEmail(user.client_id),
    calendarSyncSummary(user.client_id),
  ]);
  const first = new Date(Date.UTC(selected.year, selected.month - 1, 1)), monthName = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const start = Date.UTC(selected.year, selected.month - 1, 1 - first.getUTCDay());
  const dates = Array.from({ length: 42 }, (_, i) => new Date(start + i * 86_400_000));
  const onDate = new Map<string, typeof leads>();
  for (const lead of leads) {
    const key = lead.appt_at.slice(0, 10), list = onDate.get(key) ?? [];
    list.push(lead);
    onDate.set(key, list);
  }
  const messages: Record<string, string> = {
    connected: 'Google Calendar connected. Published appointments are synced.',
    partial: 'Google Calendar connected, but some appointments could not sync. Try syncing again below.',
    failed: 'Google Calendar could not be connected. Check the setup and try again.',
    cancelled: 'Google Calendar connection was cancelled.',
    invalid_state: 'That connection link expired or was invalid. Start again from this page.',
    not_connected: 'Please log in to your client account and connect Google Calendar again.',
    setup_required: 'Google Calendar setup is incomplete. Ask your portal administrator to finish the Google OAuth setup.',
  };
  const monthEvents = leads.filter((lead) => lead.appt_at.slice(0, 7) === monthKey(first));
  return (
    <>
      <Head title="Calendar" note="Published appointments appear here and sync to your connected Google Calendar." />
      {params.calendar && messages[params.calendar] && <p className={`msg ${params.calendar === 'connected' ? 'good' : 'bad'} gap`} role="status">{messages[params.calendar]}</p>}
      <section className="card calendar-connection gap">
        <div>
          <h2>Google Calendar</h2>
          <p className="s">{account ? `Connected to ${account}. Events are 30 minutes and use each appointment’s selected time zone.` : 'Connect your Google Calendar to add approved appointments automatically.'}</p>
        </div>
        {account ? <div className="row">
          {(sync.failed > 0 || sync.pending > 0) && <ActionForm action={retryCalendarSync} className="stack" look="btn w" button={`Sync appointments (${sync.failed + sync.pending})`} />}
          {googleCalendarConfigured() && <a className="btn w" href="/api/calendar/google/connect">Reconnect</a>}
          <ActionForm action={disconnectCalendar} className="stack" look="btn w" button="Disconnect" confirm="Google access will be removed. Existing calendar events will stay in Google Calendar." />
        </div> : googleCalendarConfigured()
          ? <a className="btn" href="/api/calendar/google/connect">Connect Google Calendar</a>
          : <p className="msg">Google Calendar needs administrator setup before clients can connect.</p>}
        {account && sync.failed > 0 && <p className="msg bad" role="status">{sync.failed} appointment{sync.failed === 1 ? '' : 's'} could not sync. Use “Sync appointments” to retry.</p>}
      </section>
      <section className="card calendar-card">
        <div className="row sb calendar-heading">
          <Link className="btn w" href={monthLink(selected.year, selected.month, -1)} aria-label="Previous month">Previous</Link>
          <h2>{monthName}</h2>
          <Link className="btn w" href={monthLink(selected.year, selected.month, 1)} aria-label="Next month">Next</Link>
        </div>
        <div className="calendar-scroll">
          <div className="calendar-grid" aria-label={`${monthName} appointments`}>
            {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((name) => <div className="calendar-weekday" key={name}>{name}</div>)}
            {dates.map((date) => {
              const key = date.toISOString().slice(0, 10), outside = date.getUTCMonth() + 1 !== selected.month;
              return <div className={`calendar-cell${outside ? ' outside' : ''}`} key={key}>
                <time dateTime={key}>{date.getUTCDate()}</time>
                {(onDate.get(key) ?? []).map((lead) => <Link className="calendar-event" key={lead.id} href={`/client/leads/${lead.id}`} title={`${time(lead.appt_at)} ${lead.timezone ?? ''} — ${lead.first_name} in ${place(lead)}`}>
                  <b>{time(lead.appt_at)}</b> {lead.first_name}<small>{lead.timezone ?? 'Time zone unknown'}</small>
                </Link>)}
              </div>;
            })}
          </div>
        </div>
        {!monthEvents.length && <p className="s" style={{ marginTop: 16 }}>No appointments in {monthName}.</p>}
        <p className="s sm" style={{ marginTop: 16 }}>Times are shown in the time zone selected when the appointment was booked. Select an appointment to open its lead.</p>
      </section>
    </>
  );
}
