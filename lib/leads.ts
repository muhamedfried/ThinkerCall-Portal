import { every, must, type Db } from './db.ts';
import { stageOf } from './stages.ts';
import type { Timezone } from './timezones.ts';
import type { Range, Word } from './censor.ts';

type Details = { last_name: string; phone: string; email: string; address: string; zip: string; notes: string };
export type Recording = { original_path: string; error: string | null; words: Word[]; manual_ranges: Range[]; peaks_original: number[] };
type Row = {
  id: string; source: 'rep' | 'own'; client_id: number; rep_id: string | null; first_name: string; city: string; state: string; appt_at: string; timezone: Timezone | null; stage: string;
  price_cents: number | null; published_at: string | null; unlock_requested_at: string | null; unlocked_at: string | null;
  adjuster_at: string | null; install_at: string | null; job_value_cents: number | null; client_notes: string;
  audio_status: 'none' | 'processing' | 'review' | 'failed'; censored_path: string | null; duration: number; peaks_censored: number[]; created_at: string;
  lead_details: Details | null; clients?: { company: string } | null; rep?: { name: string } | null; lead_recordings?: Partial<Recording> | null;
};

/** Everything about a lead. Only the admin's pages get this. */
export type Lead = Omit<Row, 'lead_details' | 'clients' | 'rep' | 'lead_recordings'> & Details & { company: string; rep_name: string | null; recording: Recording | null };
export type Wave = { peaks: number[]; duration: number };
export type LockedLead = Pick<Row, 'id' | 'first_name' | 'city' | 'state' | 'appt_at' | 'timezone' | 'stage' | 'price_cents' | 'published_at' | 'unlock_requested_at'>
  & { locked: true; wave: Wave | null };
export type OpenLead = Pick<Lead, 'id' | 'source' | 'first_name' | 'last_name' | 'phone' | 'email' | 'address' | 'city' | 'state' | 'zip' | 'appt_at' | 'timezone' | 'notes'
  | 'stage' | 'price_cents' | 'published_at' | 'job_value_cents' | 'client_notes'> & { locked: false; adjuster_at: string; install_at: string; wave: Wave | null };
export type ClientLead = LockedLead | OpenLead;



const LIST = '*, lead_details(*), clients!leads_client_id_fkey(company), rep:profiles!leads_rep_id_fkey(name)';
function full({ lead_details, clients, rep, lead_recordings, ...l }: Row): Lead {
  if (!lead_details) throw new Error('This lead has no details.');
  return { ...l, ...lead_details, company: clients?.company ?? '', rep_name: rep?.name ?? null, recording: (lead_recordings as Recording | null | undefined) ?? null };
}
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function leadById(db: Db, id: string): Promise<Lead | null> {
  if (!UUID.test(id)) return null;
  const row = await must(db.from('leads').select(`${LIST}, lead_recordings(*)`).eq('id', id).maybeSingle());
  return row ? full(row as unknown as Row) : null;
}
export async function allLeads(db: Db, clientId?: number): Promise<Lead[]> {
  const rows = await every<Row>((from, to) => {
    const q = db.from('leads').select(LIST);
    return (clientId ? q.eq('client_id', clientId) : q).order('created_at', { ascending: false }).order('id').range(from, to);
  });
  return rows.map(full);
}

export type RepLead = Details & Pick<Row, 'id' | 'first_name' | 'city' | 'state' | 'appt_at' | 'timezone' | 'stage' | 'created_at'> & { sent: boolean; company: string; can_edit: boolean };
export const repLeads = (db: Db) => every<RepLead>((from, to) => db.rpc('rep_leads').range(from, to));

/** Where one version of a call is. The database only returns the uncut one once the lead is open. */
export async function audioPath(db: Db, id: string, version: 'best' | 'censored' | 'original') {
  if (!UUID.test(id)) return null;
  const row = (await must(db.from('leads').select('censored_path, lead_recordings(original_path)').eq('id', id).maybeSingle())) as unknown as
    { censored_path: string | null; lead_recordings: { original_path: string } | null } | null;
  const original = row?.lead_recordings?.original_path ?? null;
  if (version === 'original') return original;
  return version === 'censored' ? row?.censored_path ?? null : original ?? row?.censored_path ?? null;
}
export const isUnlocked = (l: Pick<Row, 'source' | 'unlocked_at'>) => l.source === 'own' || Boolean(l.unlocked_at);

/**
 * What a client's page receives. The database already refuses the private details of a locked lead. This is the
 * second lock: a locked lead is built from a short list of allowed fields, so a column added later stays hidden.
 */
function forClient(l: Row): ClientLead {
  const shared = {
    id: l.id, first_name: l.first_name, city: l.city, state: l.state, appt_at: l.appt_at, timezone: l.timezone,
    stage: l.stage, price_cents: l.price_cents, published_at: l.published_at,
  };
  if (!isUnlocked(l) || !l.lead_details) {
    return { ...shared, locked: true, unlock_requested_at: l.unlock_requested_at, wave: l.censored_path ? { peaks: l.peaks_censored, duration: l.duration } : null };
  }
  const { last_name, phone, email, address, zip, notes } = l.lead_details;
  return {
    ...shared, locked: false, source: l.source, last_name, phone, email, address, zip, notes,
    adjuster_at: l.adjuster_at ?? '', install_at: l.install_at ?? '', job_value_cents: l.job_value_cents, client_notes: l.client_notes,
    wave: l.lead_recordings?.peaks_original?.length ? { peaks: l.lead_recordings.peaks_original, duration: l.duration } : null,
  };
}
/** The same view from the admin's copy, for the email that goes out before payment. */
export const lockedView = (l: Lead): LockedLead => forClient({ ...l, lead_details: null }) as LockedLead;

export async function clientLeads(db: Db): Promise<ClientLead[]> {
  return (await every<Row>((from, to) => db.from('leads').select('*, lead_details(*)').order('appt_at').order('id').range(from, to))).map(forClient);
}
export async function clientLead(db: Db, id: string): Promise<ClientLead | null> {
  if (!UUID.test(id)) return null;
  const row = await must(db.from('leads').select('*, lead_details(*), lead_recordings(peaks_original)').eq('id', id).maybeSingle());
  return row ? forClient(row as unknown as Row) : null;
}

export type LeadEvent = { id: number; text: string; at: string; who: { name: string } | null };
export const eventsFor = async (db: Db, id: string) =>
  (await must(db.from('events').select('id, text, at, who:profiles!events_user_id_fkey(name)').eq('lead_id', id).order('id', { ascending: false }))) as unknown as LeadEvent[];

export const setStage = (db: Db, id: string, stage: string) => must(db.rpc('set_stage', { p_lead: id, p_stage: stage, p_label: stageOf(stage).label }));

/** What the add_lead and edit_lead functions in the database expect. */
export const leadArgs = (f: Record<string, string>) => Object.fromEntries(Object.entries(f).map(([k, v]) => [`p_${k}`, v]));
