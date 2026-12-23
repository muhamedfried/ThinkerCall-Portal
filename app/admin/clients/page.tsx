import type { Metadata } from 'next';
import Link from 'next/link';
import { addClient } from '@/app/actions/admin';
import { ActionForm } from '@/components/action-form';
import { Bar, BarKey, Field, Head, Two } from '@/components/ui';
import { parts } from '@/lib/admin-view';
import { companies, every, type User } from '@/lib/db';
import { allLeads } from '@/lib/leads';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Clients' };
export default async function Clients() {
  const { db } = await requireRole('admin');
  const [leads, clients, contacts] = await Promise.all([allLeads(db), companies(db), every<User>((a, b) => db.from('profiles').select('*').eq('role', 'client').order('id').range(a, b))]);
  return (
    <>
      <Head title="Clients" note="The roofing companies you call for." />
      <div className="split">
        <section className="card"><div className="gap"><BarKey /></div>
          {clients.length ? <ul className="list">{clients.map((c) => <li key={c.id}><div className="who"><Two top={c.company} sub={contacts.find((u) => u.client_id === c.id)?.name ?? ''} href={`/admin/clients/${c.id}`} /></div><div style={{ flex: '2 1 200px' }}><Bar parts={parts(leads.filter((l) => l.client_id === c.id))} /></div><Link className="btn w" href={`/admin/clients/${c.id}`}>Open</Link></li>)}</ul> : <p className="s">No clients yet. Add the first one here.</p>}
        </section>
        <section className="card stack"><h2>Add a client</h2>
          <ActionForm action={addClient} className="stack" clear button="Add client"><Field label="Company" name="company" required maxLength={120} /><Field label="Contact name" name="name" required maxLength={80} /><Field label="Email" name="email" type="email" required /></ActionForm>
        </section>
      </div>
    </>
  );
}
