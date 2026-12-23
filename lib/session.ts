import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { config, connected, cookieOptions } from './config.ts';
import { must, type Db, type Role, type User } from './db.ts';

/** The database as the person who is logged in: Supabase only returns what its rules let them see. */
export const userDb = cache(async (): Promise<Db> => {
  const jar = await cookies();
  return createServerClient(config.supabaseUrl, config.supabaseKey, {
    cookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      // Pages may not set cookies. That is fine, because proxy.ts has already renewed the login by then.
      setAll: (list) => { try { list.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* a page */ } },
    },
  });
});

export const currentUser = cache(async (): Promise<User | null> => {
  // Always wait for a real visitor, so that no page is ever prepared in advance, even when built without Supabase.
  await connection();
  if (!connected) return null;
  const db = await userDb(), id = (await db.auth.getClaims()).data?.claims.sub;
  return id ? ((await must(db.from('profiles').select('*').eq('id', id).eq('active', true).maybeSingle())) as User | null) : null;
});

type Member = User & { client_id: number };
/** Call first in every page. Layouts are not enough, because they do not run again on each navigation. */
export async function requireRole(role: 'admin'): Promise<{ user: User; db: Db }>;
export async function requireRole(role: 'client' | 'rep'): Promise<{ user: Member; db: Db }>;
export async function requireRole(role: Role) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (user.role !== role) notFound();
  return { user, db: await userDb() };
}
