import 'server-only';
import { refresh } from 'next/cache';
import { currentUser, userDb } from './session.ts';
import { Invalid } from './input.ts';
import type { Db, Role, User } from './db.ts';

export type State = { ok?: string; error?: string; link?: string } | null;

/** Every form goes through here: it checks who is asking before anything runs, and turns mistakes into messages. */
export async function act(role: Role, fn: (db: Db, user: User & { client_id: number }) => Promise<State>): Promise<State> {
  const user = await currentUser();
  if (user?.role !== role) return { error: 'You are not logged in to this account any more. Log in and try again.' };
  try {
    const result = await fn(await userDb(), user as User & { client_id: number });
    refresh();
    return result;
  } catch (e) {
    if (e instanceof Invalid) return { error: e.message };
    throw e;
  }
}
