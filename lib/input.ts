import { TIMEZONES } from './timezones.ts';

/** A mistake the person can fix. Its message is shown on the form. */
export class Invalid extends Error {}

export const text = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
export function need(v: unknown, label: string, max?: number) {
  const t = text(v, max);
  if (!t) throw new Invalid(`${label} is required.`);
  return t;
}
export function emailOf(v: unknown) {
  const e = need(v, 'Email').toLowerCase();
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(e)) throw new Invalid('Enter a valid email address.');
  return e;
}
export function cents(v: unknown, label: string, min = 0) {
  const raw = String(v ?? '').replace(/[$,\s]/g, '');
  const n = Number(raw);
  if (!raw || !Number.isFinite(n) || n < min || n > 10_000_000) throw new Invalid(`Enter ${label} as a number, such as 150.`);
  return Math.round(n * 100);
}
const valid = (v: string) => !Number.isNaN(+new Date(`${v}Z`));
export function dateOf(v: unknown) {
  const t = text(v, 10);
  if (t && !(/^\d{4}-\d\d-\d\d$/.test(t) && valid(`${t}T00:00`))) throw new Invalid('Enter a valid date.');
  return t;
}
export function dateTimeOf(date: unknown, time: unknown) {
  const d = dateOf(date), t = text(time, 5);
  if (!d) return '';
  if (!/^\d\d:\d\d$/.test(t) || !valid(`${d}T${t}`)) throw new Invalid('Enter a time as well as a date.');
  return `${d}T${t}`;
}
export function leadFields(f: FormData) {
  const rawTimezone = text(f.get('timezone'), 3);
  const timezone = TIMEZONES.find((zone) => zone === rawTimezone);
  if (!timezone) throw new Invalid('Choose a time zone.');
  return {
    first_name: need(f.get('first_name'), 'First name', 80), last_name: need(f.get('last_name'), 'Last name', 80), phone: need(f.get('phone'), 'Phone', 40),
    email: text(f.get('email')) ? emailOf(f.get('email')) : '', address: need(f.get('address'), 'Street address'),
    city: need(f.get('city'), 'City', 80), state: need(f.get('state'), 'State', 20), zip: need(f.get('zip'), 'ZIP', 10),
    appt_at: need(dateTimeOf(f.get('appt_date'), f.get('appt_time')), 'Appointment date'), timezone,
    notes: text(f.get('notes'), 4000),
  };
}
