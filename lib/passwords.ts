import crypto from 'node:crypto';
import { must, service, type User } from './db.ts';

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** One-time link for choosing a password. A new link cancels the earlier ones. Only its fingerprint is stored. */
export async function issueToken(userId: string, days = 14) {
  const token = crypto.randomBytes(32).toString('base64url');
  await must(service().from('password_links').delete().eq('user_id', userId));
  await must(service().from('password_links').insert({ hash: sha(token), user_id: userId, expires_at: new Date(Date.now() + days * 86_400_000).toISOString() }));
  return token;
}
export async function tokenUser(token: string) {
  const link = await must(service().from('password_links').select('user_id').eq('hash', sha(token)).gt('expires_at', new Date().toISOString()).maybeSingle());
  if (!link) return null;
  return (await must(service().from('profiles').select('*').eq('id', link.user_id).eq('active', true).maybeSingle())) as User | null;
}
/** Uses the link up first, so two people with the same link cannot both choose a password. */
export async function takeToken(token: string) {
  const user = await tokenUser(token);
  if (!user) return null;
  const used = await must(service().from('password_links').delete().eq('hash', sha(token)).select('user_id'));
  return used?.length ? user : null;
}

const attempts = new Map<string, { n: number; until: number }>();
/** False once a key has been used `max` times inside the window. */
export function allow(key: string, max = 10, windowMs = 15 * 60_000) {
  const t = Date.now();
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.until < t) attempts.delete(k);
  let a = attempts.get(key);
  if (!a || a.until < t) attempts.set(key, (a = { n: 0, until: t + windowMs }));
  return ++a.n <= max;
}
