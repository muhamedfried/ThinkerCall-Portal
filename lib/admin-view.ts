import 'server-only';
import type { LeadRow } from '@/components/lead-table';
import { fullAddress, fullName, money, when } from './format.ts';
import { isUnlocked, type Lead } from './leads.ts';
import { ACTIVE_JOB, stageOf, type Tone } from './stages.ts';

export function payment(l: Lead): { label: string; tone: Tone } {
  if (l.source === 'own') return { label: 'Own lead', tone: 'grey' };
  if (l.unlocked_at) return { label: 'Paid', tone: 'green' };
  if (l.unlock_requested_at) return { label: 'Asked to unlock', tone: 'amber' };
  return l.published_at ? { label: 'Locked', tone: 'grey' } : { label: 'Not sent', tone: 'blue' };
}
export function review(l: Lead): { label: string; tone: Tone; button: string } {
  if (l.audio_status === 'review') return { label: 'Bleeps ready', tone: 'amber', button: 'Check and send' };
  if (l.audio_status === 'processing') return { label: 'Finding details', tone: 'blue', button: 'Open' };
  if (l.audio_status === 'failed') return { label: 'Bleep by hand', tone: 'amber', button: 'Open' };
  return { label: 'Needs recording', tone: 'grey', button: 'Add recording' };
}
export function row(l: Lead): LeadRow {
  const s = stageOf(l.stage), p = payment(l);
  return { id: l.id, name: fullName(l), address: fullAddress(l), company: l.company, when: when(l.appt_at, l.timezone), stage: s.label, tone: s.tone, price: money(l.price_cents), pay: p.label, payTone: p.tone };
}
/** Locked, unlocked, adjuster, jobs: the four parts of a client's bar. */
export function parts(leads: Lead[]) {
  const sent = leads.filter((l) => l.published_at), open = sent.filter(isUnlocked);
  const adjuster = open.filter((l) => l.stage === 'adjuster').length, jobs = open.filter((l) => ACTIVE_JOB.includes(l.stage)).length;
  return [sent.length - open.length, open.length - adjuster - jobs, adjuster, jobs];
}
