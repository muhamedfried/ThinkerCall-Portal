import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { config as settings, connected, cookieOptions } from './lib/config';

/** Renews the login before a page loads, because pages cannot set cookies themselves. It does not decide who may see what. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!connected) return response;
  const db = createServerClient(settings.supabaseUrl, settings.supabaseKey, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  await db.auth.getClaims();
  return response;
}
// Uploads go through app/api, so they are never held in memory here.
export const config = { matcher: ['/((?!api/|_next/|email/|.*\\.(?:png|svg|ico)$).*)'] };
