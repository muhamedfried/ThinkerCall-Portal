'use client';
import { useState } from 'react';
import type { Tone } from '@/lib/stages';
import { Table, Tag, Two } from './ui';

export type LeadRow = { id: string; name: string; address: string; company: string; when: string; stage: string; tone: Tone; price: string; pay: string; payTone: Tone };
export function LeadTable({ rows }: { rows: LeadRow[] }) {
  const [text, setText] = useState(''), [company, setCompany] = useState(''), [pay, setPay] = useState('');
  const options = (key: 'company' | 'pay') => [...new Set(rows.map((r) => r[key]))].sort();
  const found = rows.filter((r) => (!company || r.company === company) && (!pay || r.pay === pay) && `${r.name} ${r.address}`.toLowerCase().includes(text.trim().toLowerCase()));
  return (
    <section className="card">
      <div className="tri gap">
        <label className="f">Find a lead<input type="search" placeholder="Name or address" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label className="f">Client<select value={company} onChange={(e) => setCompany(e.target.value)}><option value="">All clients</option>{options('company').map((o) => <option key={o}>{o}</option>)}</select></label>
        <label className="f">Payment<select value={pay} onChange={(e) => setPay(e.target.value)}><option value="">All</option>{options('pay').map((o) => <option key={o}>{o}</option>)}</select></label>
      </div>
      {found.length ? <Table cols={[['Homeowner', 22], ['Client', 20], ['Appointment', 16], ['Stage', 18], ['Price', 9], ['Payment', 15]]}>
        {found.map((r) => <tr key={r.id}><td><Two top={r.name} sub={r.address} href={`/admin/leads/${r.id}`} /></td><td>{r.company}</td><td>{r.when}</td><td><Tag tone={r.tone}>{r.stage}</Tag></td><td>{r.price}</td><td><Tag tone={r.payTone}>{r.pay}</Tag></td></tr>)}
      </Table> : <p className="s">No leads match.</p>}
    </section>
  );
}
