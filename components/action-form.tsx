'use client';
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import type { State } from '@/lib/action';

type Props = {
  action: (state: State, form: FormData) => Promise<State>;
  button: React.ReactNode; look?: string; className?: string; confirm?: string; clear?: boolean; children?: React.ReactNode; after?: React.ReactNode;
};
/** A form that keeps what was typed when something is wrong, and says what happened. */
export function ActionForm({ action, button, look = 'btn', className, confirm, clear, children, after }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok && clear) form.current?.reset(); }, [state, clear]);
  return (
    <form ref={form} className={className} action={run} onSubmit={(e) => {
      e.preventDefault();
      if (confirm && !asking) { setAsking(true); return; }
      setAsking(false);
      const data = new FormData(e.currentTarget);
      startTransition(() => run(data));
    }}>
      {children}
      {asking && <p className="sm" role="alert">{confirm}</p>}
      <button className={look} disabled={pending}>{asking ? 'Yes, go ahead' : pending ? 'One moment' : button}</button>
      {asking && <button type="button" className="text" onClick={() => setAsking(false)}>Cancel</button>}
      {!pending && <Message state={state} />}
      {after}
    </form>
  );
}
export function Message({ state }: { state: State }) {
  if (!state) return null;
  return (
    <div className={`msg ${state.error ? 'bad' : 'good'}`} role={state.error ? 'alert' : 'status'}>
      {state.error ?? state.ok}
      {state.link && <CopyLink link={state.link} />}
    </div>
  );
}
function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return <><br /><code className="sm">{link}</code><br /><button type="button" className="text" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy link'}</button></>;
}
