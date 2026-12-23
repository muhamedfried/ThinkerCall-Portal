import test from 'node:test';
import assert from 'node:assert/strict';
import { detect, toRanges } from '../lib/censor.ts';

const lead = { first_name: 'Sarah', last_name: 'Whitaker', phone: '(972) 555-0148', address: '1422 Maple Ridge Drive', zip: '75074' };
const bleeped = (s: string, l = lead) => detect(s.split(' ').map((t, i) => ({ t, s: i, e: i + 0.5 })), l).filter((w) => w.b).map((w) => w.t.replace(/[.,]$/, '')).join(' ');
const cases = [
  ["Hi Sarah, is this Sarah Whitaker? Yes, how are you", 'Whitaker?'],
  ['you are at 1422 Maple Ridge Drive in Plano right', '1422 Maple Ridge Drive'],
  ['its fourteen twenty two Maple Ridge Drive yes', 'fourteen twenty two Maple Ridge Drive'],
  ['its fourteen twenty-two Mapel Rige', 'fourteen twenty-two Mapel Rige'],
  ['one four two two maple ridge', 'one four two two maple ridge'],
  ['call me at 972-555-0148 thanks', '972-555-0148'],
  ['nine seven two five five five oh one four eight okay', 'nine seven two five five five oh one four eight'],
  ['zip is 75074 okay', '75074'],
  ['my email is sarah.w@gmail.com okay', 'sarah.w@gmail.com'],
  ['thats W-H-I-T-A-K-E-R okay', 'W-H-I-T-A-K-E-R'],
  ['the house next door is 88 Oak Street I think', '88 Oak Street'],
  ['the roof is about fifteen years old and we had hail', ''],
  ['see you Thursday at 3:30 PM with two people for $500', ''],
];
for (const [said, want] of cases) test(said, () => assert.equal(bleeped(said), want));
test('ranges are padded and merged', () => {
  const r = toRanges([{ t: 'a', s: 1, e: 1.4, b: true }, { t: 'b', s: 1.5, e: 2, b: true }, { t: 'c', s: 5, e: 6, b: false }], [{ s: 8, e: 9 }]);
  assert.deepEqual(r, [[0.8, 2.25], [8, 9]]);
});
