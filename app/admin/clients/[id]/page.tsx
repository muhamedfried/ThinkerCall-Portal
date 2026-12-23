import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { editClient, sendLink, setMemberPassword, toggleUser } from '@/app/actions/admin';
import { ActionForm } from '@/components/action-form';
import { Bar, Field, Head, StageTag, Table, Tag, Two } from '@/components/ui';
import { parts, payment } from '@/lib/admin-view';
import { must, clientUser, companyName } from '@/lib/db';
import { fullName, money, place, when } from '@/lib/format';
import { allLeads } from '@/lib/leads';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Client' };
export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireRole('admin'), id = Number((await params).id) || 0, company = await companyName(db, id);
  if (!company) notFound();
  const [found, leads, team] = await Promise.all([clientUser(db, id), allLeads(db, id), must(db.from('profiles').select('name').eq('role', 'rep').eq('client_id', id).eq('active', true).order('name'))]);
  const u = found!, p = parts(leads), reps = (team ?? []).map((r) => r.name as string);
  return (
    <>
      <Link href="/admin/clients" className="crumb">All clients</Link>
      <Head title={company} note={`${u.name}, ${u.email}. ${reps.length ? `${reps.join(', ')} ${reps.length === 1 ? 'calls' : 'call'} for them.` : 'No rep calls for them yet.'}`}><Link className="btn" href="/admin/reps">Assign a rep</Link></Head>
      <section className="card gap"><div className="kpis">{['Locked, waiting', 'Unlocked', 'Adjuster meetings', 'Active jobs'].map((label, i) => <div key={label}><p className="big" style={{ margin: 0 }}>{p[i]}</p><p className="s">{label}</p></div>)}</div><Bar parts={p} /></section>
      <section className="card gap">
        {leads.length ? <Table cols={[['Homeowner', 26], ['Appointment', 20], ['Stage', 22], ['Price', 12], ['Payment', 20]]}>
          {leads.map((l) => { const pay = payment(l); return <tr key={l.id}><td><Two top={fullName(l)} sub={place(l)} href={`/admin/leads/${l.id}`} /></td><td>{when(l.appt_at, l.timezone)}</td><td><StageTag id={l.stage} /></td><td>{money(l.price_cents)}</td><td><Tag tone={pay.tone}>{pay.label}</Tag></td></tr>; })}
        </Table> : <p className="s">No leads for this client yet.</p>}
      </section>
      <div className="split">
        <section className="card"><h2>Edit client</h2>
          <ActionForm action={editClient.bind(null, id)} className="stack" button="Save client"><div className="pair"><Field label="Company" name="company" required defaultValue={company} /><Field label="Contact name" name="name" required defaultValue={u.name} /><Field label="Email" name="email" type="email" required defaultValue={u.email} className="full" /></div></ActionForm>
        </section>
        <section className="card stack"><h2>Login</h2><p className="s">{!u.active ? 'Turned off. They cannot log in.' : u.password_set ? 'Active. They have chosen a password.' : 'They have not chosen a password yet.'}</p>
          <p className="s">Set or reset their password directly. It cannot be viewed again after saving.</p>
          <ActionForm action={setMemberPassword.bind(null, u.id)} className="stack" clear button="Save password"><Field label="New password (10–72 characters)" name="password" type="password" required minLength={10} maxLength={72} autoComplete="new-password" /><Field label="Confirm password" name="confirm_password" type="password" required minLength={10} maxLength={72} autoComplete="new-password" /></ActionForm>
          {u.active && <ActionForm action={sendLink.bind(null, u.id)} className="stack" look="btn w" button={u.password_set ? 'Send a password link' : 'Send the invite again'} />}
          <ActionForm key={String(u.active)} action={toggleUser.bind(null, u.id)} className="stack" look="btn w" button={u.active ? 'Turn off login' : 'Turn on login'} confirm={u.active ? 'They will be logged out right away.' : undefined} />
        </section>
      </div>
    </>
  );
}
