'use client';
import { useState } from 'react';
import { sendToClient } from '@/app/actions/admin';
import { ActionForm } from './action-form';
import { Dots, Field } from './ui';

type Props = { id: string; version: string | null; email: string; contact: string; sees: { name: string; city: string; when: string } };
export function SendForm({ id, version, email, contact, sees }: Props) {
  const [price, setPrice] = useState('');
  return (
    <section className="card stack"><h2>Send to client</h2>
      <ActionForm action={sendToClient.bind(null, id)} className="stack" button="Submit and email client"
        after={<a className="center strong" href={`/admin/leads/${id}/email?price=${encodeURIComponent(price)}`} target="_blank" rel="noreferrer">Preview the email</a>}>
        <Field label="Client email" name="email" type="email" required defaultValue={email} />
        <Field label="Price" name="price" inputMode="decimal" required placeholder="$150" value={price} onChange={(e) => setPrice(e.target.value)} />
        <div className="inset"><p className="s sm">{contact} will see</p><p style={{ fontWeight: 700, fontSize: 18, marginTop: 4 }}>{sees.name} <Dots width={96} /></p><p>{sees.city}</p><p>{sees.when}</p></div>
        <input type="hidden" name="version" value={version ?? ''} />
        <label className="check"><input key={version} type="checkbox" name="checked" value="yes" required /><span>I listened, and no private details are left.</span></label>
      </ActionForm>
    </section>
  );
}
