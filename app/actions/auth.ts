'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { must, service, type User } from '@/lib/db';
import { allow, issueToken, tokenUser, takeToken } from '@/lib/passwords';
import { userDb } from '@/lib/session';
import { config, connected } from '@/lib/config';
import { resetEmail, send } from '@/lib/emails';
import { text } from '@/lib/input';
import type { State } from '@/lib/action';

const ip = async () => (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'local';
const findUser = async (by: 'email' | 'id', value: string) =>
  (await must(service().from('profiles').select('*').eq(by, value).eq('active', true).maybeSingle())) as User | null;

export async function login(_: State, form: FormData): Promise<State> {
  if (!connected) return { error: 'The portal is not connected to Supabase yet.' };
  const email = text(form.get('email')).toLowerCase(), from = await ip(), wrong = { error: 'That email and password do not match.' };
  if (!allow(`ip:${from}`, 50) || !allow(`login:${from}:${email}`)) return { error: 'Too many tries. Wait 15 minutes, then try again.' };
  const db = await userDb();
  const { data, error } = await db.auth.signInWithPassword({ email, password: String(form.get('password') ?? '').slice(0, 72) });
  if (error?.code === 'invalid_credentials' || error?.code === 'validation_failed') return wrong;
  if (error) { console.error('Login failed:', error.message); return { error: 'Login is not working right now. Try again in a minute.' }; }
  const user = await findUser('id', data.user.id);
  if (!user) { await db.auth.signOut({ scope: 'local' }); return wrong; }
  redirect(`/${user.role}`);
}

export async function logout() {
  await (await userDb()).auth.signOut({ scope: 'local' });
  // Also clears the pages this browser kept, so Back shows nothing private.
  revalidatePath('/', 'layout');
  redirect('/login');
}

export async function forgot(_: State, form: FormData): Promise<State> {
  const email = text(form.get('email')).toLowerCase();
  if (connected && allow(`forgot:${await ip()}`, 10) && allow(`forgot:${email}`, 3)) {
    after(async () => {
      const user = await findUser('email', email);
      if (user) await send(user.email, resetEmail(`${config.baseUrl}/password/${await issueToken(user.id, 1)}`));
    });
  }
  return { ok: 'If that email has an account, a link is on its way.' };
}

export async function choosePassword(token: string, _: State, form: FormData): Promise<State> {
  const expired = { error: 'That link has expired or was already used. Ask for a new one from the login page.' };
  const password = String(form.get('password') ?? '');
  // Supabase only looks at the first 72 bytes of a password.
  if (password.length < 10 || Buffer.byteLength(password) > 72) return { error: 'Use between 10 and 72 characters.' };
  if (!(await tokenUser(String(token)))) return expired;
  const user = await takeToken(String(token));
  if (!user) return expired;
  const { error } = await service().auth.admin.updateUserById(user.id, { password });
  if (error) return { error: `Supabase did not accept that password: ${error.message} Ask for a new link and choose another.` };
  await must(service().from('profiles').update({ password_set: true }).eq('id', user.id));
  const db = await userDb();
  await db.auth.signInWithPassword({ email: user.email, password });
  await db.auth.signOut({ scope: 'others' });
  redirect(`/${user.role}`);
}
