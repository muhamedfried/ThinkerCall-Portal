import type { State } from '@/lib/action';
import { STAGES } from '@/lib/stages';
import { ActionForm } from './action-form';

export const StageForm = ({ action, stage }: { action: (s: State, f: FormData) => Promise<State>; stage: string }) => (
  <ActionForm key={stage} action={action} className="row" look="btn w" button="Change stage">
    <span className="stagepick"><select name="stage" defaultValue={stage} aria-label="Stage">{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></span>
  </ActionForm>
);
