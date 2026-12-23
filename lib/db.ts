import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from './config.ts';

export type Db = SupabaseClient;
let client: Db | undefined;
/**
 * The portal's own access, with the secret key. It skips every access rule in the database, so it is only for
 * work no person can do for themselves: invites, bleeping, saving emails and handing out an already checked file.
 * Anything shown to a person is read with `userDb()` in session.ts instead.
 */
export const service = (): Db => (client ??= createClient(config.supabaseUrl, config.supabaseSecret, { auth: { persistSession: false, autoRefreshToken: false } }));

/** Returns the data, or throws what the database said. */
export async function must<T>(query: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(`Database: ${error.message}${error.code ? ` (${error.code})` : ''}`);
  return data;
}
/** Supabase returns at most 1,000 rows at a time, so this keeps asking until it has them all. */
export async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [], size = 1000;
  for (;;) {
    const part = (await must(page(rows.length, rows.length + size - 1))) as T[];
    rows.push(...part);
    if (part.length < size) return rows;
  }
}

export type Role = 'admin' | 'client' | 'rep';
export type User = { id: string; role: Role; name: string; email: string; client_id: number | null; active: boolean; password_set: boolean };

export const PAY_DEFAULT = 'Thank you. ThinkerCall will contact you with payment details shortly.';
export async function paymentText(db: Db) {
  const row = await must(db.from('settings').select('value').eq('key', 'payment_text').maybeSingle());
  return (row?.value as string | undefined) ?? PAY_DEFAULT;
}
export const clientUser = async (db: Db, clientId: number) =>
  (await must(db.from('profiles').select('*').eq('role', 'client').eq('client_id', clientId).maybeSingle())) as User | null;
export const companies = (db: Db) =>
  every<{ id: number; company: string }>((a, b) => db.from('clients').select('id,company').order('company').order('id').range(a, b));
export const companyName = async (db: Db, id: number) =>
  ((await must(db.from('clients').select('company').eq('id', id).maybeSingle()))?.company as string | undefined) ?? '';
