import type { Metadata } from 'next';
import { saveSettings } from '@/app/actions/admin';
import { ActionForm } from '@/components/action-form';
import { Head } from '@/components/ui';
import { config } from '@/lib/config';
import { paymentText } from '@/lib/db';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Settings' };
export default async function Settings() {
  const { db } = await requireRole('admin'), payText = await paymentText(db);
  return (
    <>
      <Head title="Settings" />
      <div className="split">
        <section className="card"><h2>How clients pay</h2><ActionForm action={saveSettings} className="stack" button="Save"><label className="f">Shown after a client presses Pay and unlock<textarea name="payment_text" rows={5} required maxLength={2000} defaultValue={payText} /></label></ActionForm></section>
        <section className="card stack"><h2>Connections</h2><p><b className="block">Email</b><span className="s">{config.resendKey ? `Sends as ${config.mailFrom}` : 'Not connected. Emails are only saved in the portal.'}</span></p><p><b className="block">Card payments</b><span className="s">Not connected. You mark each lead as paid yourself.</span></p></section>
      </div>
    </>
  );
}
