'use client';
import { useState, useTransition } from 'react';
import { saveBleeps } from '@/app/actions/admin';
import type { State } from '@/lib/action';
import type { Range, Word } from '@/lib/censor';
import { clock } from '@/lib/format';
import type { Wave } from '@/lib/leads';
import { Message } from './action-form';
import { Player } from './player';
import { Field } from './ui';

type Props = { id: string; words: Word[]; manual: Range[]; censored: { version: string; wave: Wave } | null; original: Wave; children?: React.ReactNode };
/** Accepts 75, 1:15 or 1:15.5 and returns seconds. */
const seconds = (v: string) => (/^(\d+:)?\d+(\.\d+)?$/.test(v.trim()) ? v.trim().split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : NaN);

export function BleepEditor({ id, words, manual, censored, original, children }: Props) {
  const [showOriginal, setShowOriginal] = useState(!censored);
  const [flags, setFlags] = useState(words.map((w) => Boolean(w.b)));
  const [ranges, setRanges] = useState(manual);
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [state, setState] = useState<State>(null);
  const [saving, start] = useTransition();
  const dirty = flags.some((f, i) => f !== Boolean(words[i]?.b)) || JSON.stringify(ranges) !== JSON.stringify(manual);
  const useOriginal = showOriginal || !censored;

  function save(nextRanges = ranges) {
    setState(null);
    start(async () => { const result = await saveBleeps(id, flags, nextRanges); setState(result); if (result?.ok) setShowOriginal(false); });
  }
  function addRange() {
    const r = { s: seconds(from), e: seconds(to) };
    if (!(r.e > r.s) || r.s >= original.duration) return setState({ error: 'Enter a start and an end inside the recording, such as 1:05 and 1:08.' });
    setRanges([...ranges, r]); setAdding(false); setFrom(''); setTo(''); setState(null);
  }
  return (
    <section className="card">
      <div className="row sb" style={{ marginBottom: 24 }}><h2>Recording</h2>
        <div className="seg">
          <button type="button" aria-pressed={!useOriginal} disabled={!censored} onClick={() => setShowOriginal(false)}>What the client hears</button>
          <button type="button" aria-pressed={useOriginal} onClick={() => setShowOriginal(true)}>Original</button>
        </div>
      </div>
      {useOriginal ? <Player key="original" src={`/api/audio/${id}?version=original`} wave={original} height={80} size={56} />
        : <Player key={censored.version} src={`/api/audio/${id}?v=${censored.version}`} wave={censored.wave} height={80} size={56} />}
      <div className="foot stack">
        {words.length > 0 && <>
          <p className="s">Click any word to bleep it, or click an orange one to bring it back.</p>
          <div className="words">{words.map((w, i) => <button type="button" key={i} aria-pressed={flags[i]} title={clock(w.s)} onClick={() => setFlags(flags.map((f, j) => (j === i ? !f : f)))}>{w.t}</button>)}</div>
        </>}
        {ranges.length > 0 && <ul className="row">{ranges.map((r, i) => <li key={i} className="tag amber">{clock(r.s)} to {clock(r.e)} <button type="button" className="text" style={{ minHeight: 0 }} aria-label={`Remove the bleep at ${clock(r.s)}`} onClick={() => setRanges(ranges.filter((_, j) => j !== i))}>×</button></li>)}</ul>}
        {adding && <div className="row" style={{ alignItems: 'flex-end' }}><Field label="From" placeholder="1:05" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 110 }} /><Field label="To" placeholder="1:08" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 110 }} /><button type="button" className="btn w" onClick={addRange}>Add</button></div>}
        <div className="row">
          {(dirty || saving || !censored) && <button type="button" className="btn" disabled={saving} onClick={() => save()}>{saving ? 'Making the new version' : 'Save bleeps'}</button>}
          {!adding && <button type="button" className="btn w" onClick={() => setAdding(true)}>Bleep a part by time</button>}
          {children}
        </div>
        {dirty && !saving && <p className="s sm">The client version changes when you save.</p>}
        <Message state={state} />
      </div>
    </section>
  );
}
