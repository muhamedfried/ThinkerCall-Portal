import type { State } from '@/lib/action';
import type { Lead } from '@/lib/leads';
import { ActionForm } from './action-form';
import { AppointmentFields, HomeownerFields } from './lead-fields';
import { Icon } from './ui';

export function NewLeadForm({ action, button, values }: { action: (s: State, f: FormData) => Promise<State>; button: string; values?: Partial<Lead> }) {
  return (
    <ActionForm action={action} className="stack" button={<>{button} <Icon name="arrow" /></>}>
      <div className="split form">
        <section className="card"><h2>Homeowner</h2><HomeownerFields v={values} /></section>
        <section className="card"><h2>Appointment</h2><AppointmentFields v={values} /></section>
      </div>
    </ActionForm>
  );
}
