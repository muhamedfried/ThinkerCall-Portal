// Stands in for the speech model, with word timings the test already knows.
import fs from 'node:fs';
const words = JSON.parse(fs.readFileSync(process.env.FAKE_WORDS, 'utf8'));
process.send(words.length ? { words } : { error: 'test' }, () => process.exit(0));
