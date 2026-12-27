export const money = (cents: number | null | undefined) => cents == null ? '' :
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 ? 2 : 0 });
export const place = (l: { city: string; state: string }) => [l.city, l.state].filter(Boolean).join(', ');
export function fullAddress(l: { address: string; city: string; state: string; zip: string }) {
  const street = l.address.trim();
  const location = [l.city, l.state, l.zip].map((part) => part.trim()).filter(Boolean);
  const normalizedStreet = street.toLowerCase().replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();
  let present = 0;
  for (let count = location.length; count > 1; count--) {
    const suffix = location.slice(0, count).join(' ').toLowerCase().replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();
    if (normalizedStreet.includes(suffix)) {
      present = count;
      break;
    }
  }
  return [street, ...location.slice(present)].filter(Boolean).join(', ');
}
export const fullName = (l: { first_name: string; last_name: string }) => `${l.first_name} ${l.last_name}`.trim();

// Appointment times are kept as typed: the homeowner's local time, with no zone.
function local(v: string, opt: Intl.DateTimeFormatOptions) {
  const d = new Date(`${v.length === 10 ? `${v}T00:00` : v}Z`);
  return v && !Number.isNaN(+d) ? d.toLocaleString('en-US', { timeZone: 'UTC', ...opt }) : '';
}
export const day = (v: string) => local(v, { weekday: 'short', month: 'short', day: 'numeric' });
export const time = (v: string) => (v.length > 10 ? local(v, { hour: 'numeric', minute: '2-digit' }) : '');
export const longDay = (v: string) => local(v, { weekday: 'long', month: 'long', day: 'numeric' });
export const when = (v: string, timezone?: string | null) =>
  [[day(v), time(v)].filter(Boolean).join(', '), timezone === null ? 'Time zone not recorded' : timezone].filter(Boolean).join(' ');
export const longWhen = (v: string, timezone?: string | null) =>
  [[longDay(v), time(v)].filter(Boolean).join(', '), timezone === null ? 'Time zone not recorded' : timezone].filter(Boolean).join(' ');
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
export const count = (n: number, noun: string, plural = `${noun}s`) => `${WORDS[n] ?? n} ${n === 1 ? noun : plural}`;
