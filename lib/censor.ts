export type Word = { t: string; s: number; e: number; b?: boolean };
export type Range = { s: number; e: number };
type Details = { address: string; phone: string; zip: string; last_name: string };

/** Decides which spoken words to bleep, using the details the rep typed plus general patterns. */

const UNITS: Record<string, number> = { zero: 0, oh: 0, o: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS: Record<string, number> = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SUFFIX = new Set(('street st avenue ave av road rd drive dr lane ln court ct circle cir boulevard blvd place pl way terrace ter ' +
  'trail trl parkway pkwy highway hwy loop cove cv square sq ridge run pass path point crossing alley pike row bend').split(' '));
const DIRECTIONS = new Set('north south east west northeast northwest southeast southwest n s e w ne nw se sw'.split(' '));
const FILLER = new Set('the and of a an at on in is to it my unit apt apartment suite number lot'.split(' '));

export const norm = (w: string) => String(w).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]s\b/g, '').replace(/[^a-z0-9]/g, '');
const digits = (s: string) => String(s || '').replace(/\D/g, '');

function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return row[b.length];
}
/** Transcripts misspell names, so longer words may differ by a letter or two. */
const sounds = (heard: string, real: string) => heard === real || heard === `${real}s` ||
  (real.length >= 4 && distance(heard, real) <= (real.length >= 7 || (real.length >= 5 && heard[0] === real[0]) ? 2 : 1));

/** The digits a word stands for, or null when it is not part of a spoken number. */
function numberPart(raw: string): string | null {
  if (/[:$%]/.test(raw)) return null; // times, prices and percentages
  const hyphen = String(raw).toLowerCase().replace(/[.,?!]/g, '').split('-');
  if (hyphen.length === 2 && hyphen[0] in TENS && hyphen[1] in UNITS) return String(TENS[hyphen[0]] + UNITS[hyphen[1]]);
  const w = norm(raw);
  if (/^\d+(st|nd|rd|th)?$/.test(w)) return digits(w);
  if (w in UNITS) return String(UNITS[w]);
  if (w in TEENS) return String(TEENS[w]);
  if (w in TENS) return String(TENS[w]);
  if (w === 'hundred') return 'H';
  if (w === 'double' || w === 'triple') return w === 'double' ? 'x2' : 'x3';
  return null;
}
function joinNumber(parts: string[]) {
  let out = '', repeat = 1;
  parts.forEach((p, i) => {
    if (p === 'x2' || p === 'x3') { repeat = p === 'x2' ? 2 : 3; return; }
    if (p === 'H') { out += parts[i + 1]?.length === 2 && parts[i + 1] !== 'x2' ? '' : '00'; return; }
    const prev = parts[i - 1];
    if (p.length === 1 && p !== '0' && prev && /^[2-9]0$/.test(prev)) out = out.slice(0, -1) + p;
    else { out += p.repeat(repeat); }
    repeat = 1;
  });
  return out;
}

/** Marks words to bleep. `words` is [{t, s, e}]; returns the same list with `b` set. */
export function detect(words: Word[], lead: Details): Word[] {
  const n = words.map((w) => norm(w.t));
  const hit = new Set<number>();
  const mark = (a: number, b = a) => { for (let i = Math.max(0, a); i <= Math.min(words.length - 1, b); i++) hit.add(i); };

  const addr = String(lead.address || '').split(/[\s,#]+/).map(norm).filter(Boolean);
  const known = [digits(lead.phone), digits(lead.zip), ...addr.map(digits)].filter(Boolean);
  const houseNo = addr.find((a) => /^\d+[a-z]?$/.test(a));
  const suffixAt = addr.findLastIndex((a) => SUFFIX.has(a)); // "Ridge" in "Maple Ridge Drive" is a name, "Drive" is not
  const streetWords = addr.filter((a, i) => !/^\d+$/.test(a) && i !== suffixAt && !DIRECTIONS.has(a) && !FILLER.has(a) && a.length > 2);
  const lastNames = String(lead.last_name || '').split(/[\s-]+/).map(norm).filter((x) => x.length > 1);

  // Numbers: the exact house number, zip or phone, or any run of three or more digits.
  for (let i = 0; i < words.length;) {
    const parts: string[] = [];
    let j = i;
    while (j < words.length) { const p = numberPart(words[j].t); if (p === null) break; parts.push(p); j++; }
    if (!parts.length) { i++; continue; }
    const num = joinNumber(parts);
    if (num.length >= 3 || (num.length > 0 && known.includes(num))) mark(i, j - 1);
    i = j;
  }

  const nearNumber = (i: number) => { for (let k = i - 1; k >= Math.max(0, i - 5); k--) if (numberPart(words[k].t) !== null) return k; return -1; };
  n.forEach((w, i) => {
    if (!w) return;
    if (streetWords.some((s) => sounds(w, s))) {
      mark(i);
      if (SUFFIX.has(n[i + 1])) mark(i + 1);
      if (DIRECTIONS.has(n[i - 1])) mark(i - 1);
    }
    if (lastNames.some((s) => sounds(w, s))) mark(i);
    // "<number> <a few words> Street", even when it is not the address on file.
    if (SUFFIX.has(w)) { const k = nearNumber(i); if (k >= 0 && i - k <= 4 && i - k > 1) mark(k, i); }
    if (/@|\.(com|net|org|edu)\b/i.test(words[i].t)) mark(i);
    if (/^(gmail|yahoo|hotmail|outlook|icloud|aol)(com)?$/.test(w)) mark(i - 4, i + 2);
  });
  // Street names said as two words ("Maple wood") or spelled out ("S M I T H").
  for (let i = 0; i + 1 < n.length; i++) {
    const pair = n[i] + n[i + 1];
    if (n[i] && n[i + 1] && [...streetWords, ...lastNames].some((s) => s.length >= 5 && pair === s)) mark(i, i + 1);
  }
  for (let i = 0; i < n.length;) {
    let j = i;
    while (j < n.length && /^[a-z]$/.test(n[j])) j++;
    if (j - i >= 3) mark(i, j - 1);
    i = j + 1;
  }
  words.forEach((w, i) => { if (/^[a-z](-[a-z]){2,}[.,?!]*$/i.test(String(w.t).trim())) mark(i); });
  // A single unmarked word between two marked address words is part of the address too.
  for (let i = 1; i + 1 < n.length; i++) if (hit.has(i - 1) && hit.has(i + 1) && (SUFFIX.has(n[i]) || DIRECTIONS.has(n[i]) || houseNo === n[i])) mark(i);

  return words.map((w, i) => ({ t: w.t, s: w.s, e: w.e, b: hit.has(i) }));
}

const PAD_BEFORE = 0.2, PAD_AFTER = 0.25;
/** Bleeped words plus hand-marked times, padded and merged into [start, end] pairs. */
export function toRanges(words: Word[], manual: Range[] = []): [number, number][] {
  const r = [
    ...words.filter((w) => w.b).map((w): [number, number] => [Math.max(0, w.s - PAD_BEFORE), w.e + PAD_AFTER]),
    ...manual.map((m): [number, number] => [Math.max(0, m.s), m.e]),
  ].filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of r) {
    const last = out.at(-1);
    if (last && a - last[1] < 0.35) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}
