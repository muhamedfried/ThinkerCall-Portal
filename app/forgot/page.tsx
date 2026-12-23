import type { Metadata } from 'next';
import Link from 'next/link';
import { forgot } from '../actions/auth';
import { ActionForm } from '@/components/action-form';
import { Door } from '@/components/door';
import { Field } from '@/components/ui';

export const metadata: Metadata = { title: 'Reset your password' };
export default function Forgot() {
  return (
    <Door>
      <div><h1>Reset your password</h1><p className="s" style={{ marginTop: 6 }}>We will email you a link to choose a new one.</p></div>
      <ActionForm action={forgot} className="stack" button="Email me a link"><Field label="Email" name="email" type="email" required autoComplete="username" /></ActionForm>
      <Link href="/login" className="s center">Back to log in</Link>
    </Door>
  );
}
