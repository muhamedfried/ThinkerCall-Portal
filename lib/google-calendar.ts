import 'server-only';
import crypto from 'node:crypto';
import { every, must, service } from './db.ts';
import { config } from './config.ts';
import { googleCalendarEvent, googleEventId, type CalendarAppointment } from './calendar-event.ts';

export type CalendarLead = CalendarAppointment & { client_id: number };
type Connection = {
  google_email: string;
  refresh_token_cipher: string;
  refresh_token_iv: string;
  refresh_token_tag: string;
};
type GoogleTokens = { access_token?: unknown; refresh_token?: unknown };
type SyncRow = { status: 'pending' | 'synced' | 'failed'; error: string | null };

export class GoogleCalendarError extends Error {}

const STATE_COOKIE = 'tc_google_calendar_state';
export const googleCalendarScope = 'openid email https://www.googleapis.com/auth/calendar.events';
const configuredKey = () => Buffer.from(config.calendarTokenEncryptionKey, 'base64');

export const googleRedirectUri = () => `${config.baseUrl}/api/calendar/google/callback`;
export const googleCalendarConfigured = () =>
  Boolean(config.googleClientId && config.googleClientSecret && configuredKey().length === 32 &&
    configuredKey().toString('base64') === config.calendarTokenEncryptionKey);
export const googleCalendarStateCookie = STATE_COOKIE;

function encryptionKey() {
  const key = configuredKey();
  if (key.length !== 32 || key.toString('base64') !== config.calendarTokenEncryptionKey) {
    throw new Error('Set CALENDAR_TOKEN_ENCRYPTION_KEY to a valid base64-encoded 32-byte key.');
  }
  return key;
}

function encryptToken(token: string) {
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return { refresh_token_cipher: encrypted.toString('base64'), refresh_token_iv: iv.toString('base64'), refresh_token_tag: cipher.getAuthTag().toString('base64') };
}

function decryptToken(connection: Connection) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(connection.refresh_token_iv, 'base64'));
  decipher.setAuthTag(Buffer.from(connection.refresh_token_tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(connection.refresh_token_cipher, 'base64')), decipher.final()]).toString('utf8');
}

async function connection(clientId: number) {
  return (await must(service().from('calendar_connections').select('*').eq('client_id', clientId).maybeSingle())) as Connection | null;
}

export async function calendarConnectionEmail(clientId: number) {
  return (await must(service().from('calendar_connections').select('google_email').eq('client_id', clientId).maybeSingle()))?.google_email as string | undefined ?? null;
}

export async function connectGoogleCalendar(clientId: number, code: string) {
  if (!googleCalendarConfigured()) throw new GoogleCalendarError('Google Calendar setup is incomplete.');
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: googleRedirectUri(),
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenResponse.ok) throw new GoogleCalendarError('Google could not complete calendar authorization.');
  const tokens = (await tokenResponse.json()) as GoogleTokens;
  if (typeof tokens.access_token !== 'string') throw new GoogleCalendarError('Google did not return an access token.');

  const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    signal: AbortSignal.timeout(15_000),
    headers: { authorization: `Bearer ${tokens.access_token}` },
  });
  if (!profileResponse.ok) throw new GoogleCalendarError('Google could not verify the connected account.');
  const profile = (await profileResponse.json()) as { email?: unknown; verified_email?: unknown };
  if (typeof profile.email !== 'string' || profile.verified_email !== true) throw new GoogleCalendarError('Google did not provide a verified account email.');

  const previous = tokens.refresh_token ? null : await connection(clientId);
  if (previous && previous.google_email.toLowerCase() !== profile.email.toLowerCase()) {
    throw new GoogleCalendarError('Google did not provide a new calendar token. Remove ThinkerCall from the old Google account and connect again.');
  }
  const refreshToken = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : previous ? decryptToken(previous) : '';
  if (!refreshToken) throw new GoogleCalendarError('Google did not provide calendar access. Remove ThinkerCall from your Google account permissions, then connect again.');
  await must(service().from('calendar_connections').upsert({
    client_id: clientId,
    google_email: profile.email,
    ...encryptToken(refreshToken),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'client_id' }));
}

export async function disconnectGoogleCalendar(clientId: number) {
  const row = await connection(clientId);
  if (!row) return;
  const token = decryptToken(row);
  const response = await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  });
  if (!response.ok && response.status !== 400) throw new GoogleCalendarError('Google could not revoke calendar access. Try again.');
  await must(service().from('calendar_connections').delete().eq('client_id', clientId));
}

async function accessToken(row: Connection) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      refresh_token: decryptToken(row),
      grant_type: 'refresh_token',
    }),
  });
  if (!response.ok) throw new GoogleCalendarError('Google authorization expired or was revoked. Reconnect your calendar.');
  const tokens = (await response.json()) as GoogleTokens;
  if (typeof tokens.access_token !== 'string') throw new GoogleCalendarError('Google did not return an access token. Reconnect your calendar.');
  return tokens.access_token;
}

async function googleRequest(token: string, method: 'PATCH' | 'POST', url: string, body: object) {
  return fetch(url, {
    method,
    signal: AbortSignal.timeout(15_000),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function apiError(response: Response) {
  return new GoogleCalendarError(response.status === 401 || response.status === 403
    ? 'Google denied calendar access. Reconnect your calendar and approve event access.'
    : `Google Calendar returned an error (${response.status}).`);
}

async function upsertGoogleEvent(token: string, event: ReturnType<typeof googleCalendarEvent>) {
  const base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const url = `${base}/${encodeURIComponent(event.id)}`;
  const patch = await googleRequest(token, 'PATCH', url, event);
  if (patch.ok) return;
  if (patch.status !== 404) throw apiError(patch);

  const insert = await googleRequest(token, 'POST', `${base}?sendUpdates=none`, event);
  if (insert.ok) return;
  if (insert.status === 409) {
    const retry = await googleRequest(token, 'PATCH', url, event);
    if (retry.ok) return;
    throw apiError(retry);
  }
  throw apiError(insert);
}

async function writeSync(lead: CalendarLead, status: SyncRow['status'], error: string | null) {
  await must(service().from('calendar_sync').upsert({
    lead_id: lead.id,
    client_id: lead.client_id,
    google_event_id: googleEventId(lead.id),
    status,
    error,
    synced_at: status === 'synced' ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'lead_id' }));
}

export async function syncCalendarLead(lead: CalendarLead) {
  const row = await connection(lead.client_id);
  if (!row) {
    await writeSync(lead, 'pending', 'Client has not connected Google Calendar.');
    return { status: 'pending' as const };
  }
  try {
    const event = googleCalendarEvent(lead, config.baseUrl);
    await upsertGoogleEvent(await accessToken(row), event);
  } catch (error) {
    const safeEventErrors = ['The appointment date or time is invalid.', 'The lead ID is invalid.', 'This appointment has no supported time zone.', 'The appointment duration is invalid.'];
    const message = error instanceof GoogleCalendarError ? error.message
      : error instanceof Error && safeEventErrors.includes(error.message) ? error.message
      : 'Google Calendar sync failed. Reconnect your calendar and try again.';
    if (!(error instanceof GoogleCalendarError) && !(error instanceof Error && safeEventErrors.includes(error.message))) {
      console.error('Google Calendar event sync failed:', error);
    }
    await writeSync(lead, 'failed', message);
    return { status: 'failed' as const, error: message };
  }
  await writeSync(lead, 'synced', null);
  return { status: 'synced' as const };
}

export async function syncPublishedCalendarLeads(clientId: number) {
  const leads = await every<CalendarLead>((from, to) => service().from('leads')
    .select('id,client_id,first_name,city,appt_at,timezone')
    .eq('client_id', clientId).not('published_at', 'is', null)
    .order('appt_at').range(from, to));
  let synced = 0, pending = 0, failed = 0;
  for (const lead of leads) {
    const result = await syncCalendarLead(lead);
    if (result.status === 'synced') synced++;
    else if (result.status === 'pending') pending++;
    else failed++;
  }
  return { synced, pending, failed };
}

export async function calendarSyncSummary(clientId: number) {
  const rows = await every<SyncRow>((from, to) => service().from('calendar_sync')
    .select('status,error').eq('client_id', clientId).order('updated_at', { ascending: false }).range(from, to));
  return {
    pending: rows.filter((row) => row.status === 'pending').length,
    failed: rows.filter((row) => row.status === 'failed').length,
  };
}
