'use server';
import { act, type State } from '@/lib/action';
import { Invalid } from '@/lib/input';
import { calendarConnectionEmail, disconnectGoogleCalendar, syncPublishedCalendarLeads } from '@/lib/google-calendar';

export async function retryCalendarSync(_: State, _form: FormData): Promise<State> {
  return act('client', async (_db, user) => {
    if (!(await calendarConnectionEmail(user.client_id))) throw new Invalid('Connect Google Calendar before retrying sync.');
    const result = await syncPublishedCalendarLeads(user.client_id);
    if (result.failed) return { error: `${result.synced} appointments synced; ${result.failed} still need attention. Reconnect Google Calendar if the problem continues.` };
    return { ok: `${result.synced} appointments synced to Google Calendar.` };
  });
}

export async function disconnectCalendar(_: State, _form: FormData): Promise<State> {
  return act('client', async (_db, user) => {
    await disconnectGoogleCalendar(user.client_id);
    return { ok: 'Google Calendar disconnected. Existing events remain in Google Calendar.' };
  });
}
