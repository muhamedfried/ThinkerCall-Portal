export type Tone = 'blue' | 'amber' | 'green' | 'navy' | 'grey';
export type Stage = { id: string; label: string; tone: Tone; side?: boolean };

/** The one path every lead follows. `side` stages sit outside the normal order. */
export const STAGES: Stage[] = [
  { id: 'set', label: 'Appointment set', tone: 'blue' },
  { id: 'confirmed', label: 'Confirmed', tone: 'blue' },
  { id: 'showed', label: 'Showed up', tone: 'amber' },
  { id: 'adjuster', label: 'Adjuster meeting', tone: 'amber' },
  { id: 'closed', label: 'Closed', tone: 'green' },
  { id: 'materials', label: 'Materials ordered', tone: 'green' },
  { id: 'scheduled', label: 'Job scheduled', tone: 'green' },
  { id: 'completed', label: 'Completed', tone: 'navy' },
  { id: 'rescheduled', label: 'Rescheduled', tone: 'grey', side: true },
  { id: 'noshow', label: 'No show', tone: 'grey', side: true },
  { id: 'lost', label: 'Lost', tone: 'grey', side: true },
];
export const PATH = STAGES.filter((s) => !s.side);
export const stageOf = (id: string) => STAGES.find((s) => s.id === id) ?? STAGES[0];
export const nextStage = (id: string): Stage | undefined => { const i = PATH.findIndex((s) => s.id === id); return i < 0 ? undefined : PATH[i + 1]; };
export const ACTIVE_JOB = ['closed', 'materials', 'scheduled'];
export const BOARD = ['showed', 'adjuster', 'closed', 'materials', 'scheduled'];
