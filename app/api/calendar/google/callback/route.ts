import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { config, secureCookies } from '@/lib/config';
import { connectGoogleCalendar, GoogleCalendarError, googleCalendarStateCookie, syncPublishedCalendarLeads } from '@/lib/google-calendar';
import { currentUser } from '@/lib/session';

function finish(status: string) {
  const response = NextResponse.redirect(new URL(`/client/calendar?calendar=${encodeURIComponent(status)}`, config.baseUrl));
  response.cookies.set(googleCalendarStateCookie, '', { httpOnly: true, sameSite: 'lax', secure: secureCookies, maxAge: 0, path: '/api/calendar/google' });
  return response;
}

function matches(a: string, b: string) {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export async function GET(request: NextRequest) {
  const user = await currentUser(), state = request.nextUrl.searchParams.get('state') ?? '';
  const [initiator, cookieState] = (request.cookies.get(googleCalendarStateCookie)?.value ?? '').split(':', 2);
  if (!state || !cookieState || !matches(state, cookieState)) return finish('invalid_state');
  if (!user || user.role !== 'client' || user.client_id === null || user.id !== initiator) return finish('not_connected');
  if (request.nextUrl.searchParams.get('error')) return finish('cancelled');

  const code = request.nextUrl.searchParams.get('code');
  if (!code) return finish('failed');
  try {
    await connectGoogleCalendar(user.client_id, code);
    const result = await syncPublishedCalendarLeads(user.client_id);
    return finish(result.failed ? 'partial' : 'connected');
  } catch (error) {
    if (!(error instanceof GoogleCalendarError)) throw error;
    console.error('Google Calendar authorization failed:', error.message);
    return finish('failed');
  }
}
