import type { Lead } from '@/lib/leads';
import { TIMEZONES } from '@/lib/timezones';
import { Field } from './ui';

type Values = Partial<Pick<Lead, 'first_name' | 'last_name' | 'phone' | 'email' | 'address' | 'city' | 'state' | 'zip' | 'appt_at' | 'timezone' | 'notes'>>;
export function HomeownerFields({ v = {} }: { v?: Values }) {
  return (
    <div className="stack">
      <div className="pair">
        <Field label="First name" name="first_name" required maxLength={80} defaultValue={v.first_name} autoComplete="off" />
        <Field label="Last name" name="last_name" required maxLength={80} defaultValue={v.last_name} autoComplete="off" />
        <Field label="Phone" name="phone" type="tel" required maxLength={40} defaultValue={v.phone} autoComplete="off" />
        <Field label="Email" name="email" type="email" placeholder="Optional" maxLength={200} defaultValue={v.email} autoComplete="off" />
        <Field label="Street address" name="address" required maxLength={200} defaultValue={v.address} autoComplete="off" className="full" />
      </div>
      <div className="tri">
        <Field label="City" name="city" required maxLength={80} defaultValue={v.city} autoComplete="off" />
        <Field label="State" name="state" required maxLength={20} defaultValue={v.state} autoComplete="off" />
        <Field label="ZIP" name="zip" required maxLength={10} inputMode="numeric" defaultValue={v.zip} autoComplete="off" />
      </div>
    </div>
  );
}
export function AppointmentFields({ v = {} }: { v?: Values }) {
  return (
    <div className="pair">
      <Field label="Date" name="appt_date" type="date" required defaultValue={v.appt_at?.slice(0, 10)} />
      <Field label="Time" name="appt_time" type="time" required defaultValue={v.appt_at?.slice(11, 16)} />
      <label className="f full">Time zone
        <select name="timezone" required defaultValue={v.timezone ?? ''}>
          <option value="" disabled>Choose a time zone</option>
          {TIMEZONES.map((zone) => <option value={zone} key={zone}>{zone}</option>)}
        </select>
      </label>
      <label className="f full">Notes from the call<textarea name="notes" rows={4} maxLength={4000} defaultValue={v.notes} placeholder="Roof age, damage, insurance, best time to call" /></label>
    </div>
  );
}
