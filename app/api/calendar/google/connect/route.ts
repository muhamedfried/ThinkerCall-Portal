import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { config, secureCookies } from '@/lib/config';
import { currentUser } from '@/lib/session';
import {
  googleCalendarConfigured,
  googleCalendarScope,
  googleCalendarStateCookie,
  googleRedirectUri,
} from '@/lib/google-calendar';

export async function GET() {
  const user = await currentUser();
  if (!user || user.role !== 'client' || user.client_id === null) return NextResponse.redirect(new URL('/login', config.baseUrl));
  if (!googleCalendarConfigured()) return NextResponse.redirect(new URL('/client/calendar?calendar=setup_required', config.baseUrl));

  const state = crypto.randomBytes(32).toString('base64url'), url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: googleCalendarScope,
    access_type: 'offline',
    prompt: 'consent select_account',
    state,
  }).toString();
  const response = NextResponse.redirect(url);
  response.cookies.set(googleCalendarStateCookie, `${user.id}:${state}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies,
    maxAge: 600,
    path: '/api/calendar/google',
  });
  return response;
}
