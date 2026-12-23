import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { choosePassword } from '../../actions/auth';
import { ActionForm } from '@/components/action-form';
import { Door } from '@/components/door';
import { Field } from '@/components/ui';
import { tokenUser } from '@/lib/passwords';

export const metadata: Metadata = { title: 'Choose a password' };
export default async function Password({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params, user = await tokenUser(token);
  if (!user) return <Door><h1>That link has expired</h1><p className="s">Each link works once. You can ask for a new one.</p><Link className="btn" href="/forgot">Get a new link</Link></Door>;
  return (
    <Door>
      <div><h1>Choose a password</h1><p className="s" style={{ marginTop: 6 }}>For {user.email}</p></div>
      <ActionForm action={choosePassword.bind(null, token)} className="stack" button="Save and log in">
        <input type="hidden" name="username" autoComplete="username" value={user.email} readOnly />
        <Field label="Password, at least 10 characters" name="password" type="password" required minLength={10} maxLength={72} autoComplete="new-password" />
      </ActionForm>
    </Door>
  );
}
