import type { Metadata } from 'next';
import { addRep, assignRep, sendLink, setMemberPassword, toggleUser } from '@/app/actions/admin';
import { ActionForm } from '@/components/action-form';
import { Field, Head, Tag, Two } from '@/components/ui';
import { companies, every, type User } from '@/lib/db';
import { requireRole } from '@/lib/session';

export const metadata: Metadata = { title: 'Reps' };
export default async function Reps() {
  const { db } = await requireRole('admin');
  const [clients, reps, booked] = await Promise.all([companies(db), every<User>((a, b) => db.from('profiles').select('*').eq('role', 'rep').order('active', { ascending: false }).order('name').order('id').range(a, b)),
    every<{ rep_id: string }>((a, b) => db.from('leads').select('rep_id').eq('source', 'rep').order('id').range(a, b))]);
  const leadsOf = (id: string) => booked.filter((l) => l.rep_id === id).length;
  const options = clients.map((c) => <option key={c.id} value={c.id}>{c.company}</option>);
  return (
    <>
      <Head title="Reps" note="Each rep calls for one client. A client can have several reps." />
      <div className="split">
        <section className="card"><h2>Your reps</h2>
          {reps.length ? <ul className="list">{reps.map((r) => (
            <li key={r.id}><div className="who"><Two top={r.name} sub={r.email} /></div><span className="s">{leadsOf(r.id)} {leadsOf(r.id) === 1 ? 'lead' : 'leads'}</span>{!r.active ? <Tag tone="grey">Off</Tag> : r.password_set ? <Tag tone="green">Active</Tag> : <Tag tone="amber">Invited</Tag>}
              <details style={{ flex: '1 0 100%' }}><summary className="sm">Manage</summary><div className="row" style={{ alignItems: 'flex-start' }}>
                <ActionForm action={assignRep.bind(null, r.id)} className="row" look="btn w" button="Save client"><span className="stagepick"><select name="client_id" defaultValue={r.client_id ?? ''} aria-label={`Client for ${r.name}`}>{options}</select></span></ActionForm>
                {r.active && <ActionForm action={sendLink.bind(null, r.id)} className="row" look="btn w" button={r.password_set ? 'Send a password link' : 'Send the invite again'} />}
                <ActionForm action={setMemberPassword.bind(null, r.id)} className="stack" clear button="Save password"><Field label={`New password for ${r.name} (10–72 characters)`} name="password" type="password" required minLength={10} maxLength={72} autoComplete="new-password" /><Field label="Confirm password" name="confirm_password" type="password" required minLength={10} maxLength={72} autoComplete="new-password" /></ActionForm>
                <ActionForm key={String(r.active)} action={toggleUser.bind(null, r.id)} className="row" look="btn w" button={r.active ? 'Turn off login' : 'Turn on login'} confirm={r.active ? 'They will be logged out right away.' : undefined} />
              </div></details></li>))}</ul> : <p className="s">No reps yet.</p>}
        </section>
        <section className="card stack"><h2>Add a rep</h2>
          {clients.length ? <ActionForm action={addRep} className="stack" clear button="Add rep"><Field label="Name" name="name" required maxLength={80} /><Field label="Email" name="email" type="email" required /><label className="f">Calls for<select name="client_id" required defaultValue=""><option value="" disabled>Choose a client</option>{options}</select></label></ActionForm> : <p className="s">Add a client first, so the rep has someone to call for.</p>}
        </section>
      </div>
    </>
  );
}
