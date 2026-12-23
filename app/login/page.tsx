import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { login } from '../actions/auth';
import { ActionForm } from '@/components/action-form';
import { Door } from '@/components/door';
import { Field, Icon } from '@/components/ui';
import { connected } from '@/lib/config';
import { currentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Log in' };
export default async function Login() {
  const user = await currentUser();
  if (user) redirect(`/${user.role}`);
  return (
    <Door>
      <div><h1>Welcome back</h1><p className="s" style={{ marginTop: 6 }}>Reps, clients and admins all log in here.</p></div>
      {!connected && <p className="msg bad">Supabase is not connected yet. Add its three values to .env.local, then start the portal again.</p>}
      <ActionForm action={login} className="stack" button={<>Log in <Icon name="arrow" /></>}>
        <Field label="Email" name="email" type="email" required autoComplete="username" />
        <Field label="Password" name="password" type="password" required autoComplete="current-password" />
      </ActionForm>
      <Link href="/forgot" className="s center">Forgot your password?</Link>
    </Door>
  );
}
