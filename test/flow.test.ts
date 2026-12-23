/**
 * Runs the built portal and walks through it over HTTP: npm run build, then npm run test:flow
 * Needs an empty Postgres server for testing, never your real one. Set TEST_POSTGRES to its address.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import ffmpeg from '@ffmpeg-installer/ffmpeg';
import pg from 'pg';
import { files, start } from './fake-supabase.ts';

const PORT = 3917, BASE = `http://localhost:${PORT}`, PASSWORD = 'a-test-password';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-')), wordsFile = path.join(dir, 'words.json'), recording = path.join(dir, 'call.wav');
const POSTGRES = process.env.TEST_POSTGRES || 'postgres://postgres@127.0.0.1:5432/postgres', DATABASE = `portal_test_${process.pid}`;
const KEYS = { publishable: 'sb_publishable_test', secret: 'sb_secret_test' };
let server: ReturnType<typeof spawn>, supabase: Awaited<ReturnType<typeof start>>, setup = '', log = '';
const sql = async (address: string, ...commands: string[]) => { const c = new pg.Client(address); await c.connect(); try { for (const x of commands) await c.query(x); } finally { await c.end(); } };
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

class Visitor {
  jar = new Map<string, string>();
  get cookie() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  as(other: Visitor) { this.jar = new Map(other.jar); }
  async fetch(url: string, init: RequestInit = {}) {
    const r = await fetch(url.startsWith('http') ? url : BASE + url, { redirect: 'manual', ...init, headers: { cookie: this.cookie, origin: BASE, ...init.headers } });
    for (const c of r.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(c)!;
      if (name.startsWith('sb-')) assert.match(c, /httponly/i);
      if (value) this.jar.set(name, value); else this.jar.delete(name);
    }
    return r;
  }
  async page(url: string) { const r = await this.fetch(url); return { status: r.status, html: await r.text(), where: r.headers.get('location') }; }
  /** Fills in the form with this button and sends it the way a browser without JavaScript does. */
  async submit(url: string, button: string, values: Record<string, string> = {}, init: RequestInit = {}) {
    const { html } = await this.page(url);
    const form = html.match(/<form[\s\S]*?<\/form>/g)?.find((f) => f.includes(button));
    assert.ok(form, `no form with "${button}" on ${url}`);
    const data = new FormData();
    for (const [tag] of form.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) data.set(unescape(/name="([^"]*)"/.exec(tag)![1]), unescape(/value="([^"]*)"/.exec(tag)?.[1] ?? ''));
    for (const [k, v] of Object.entries(values)) data.set(k, v);
    const r = await this.fetch(url, { method: 'POST', body: data, ...init });
    return { status: r.status, html: await r.text(), where: r.headers.get('location') ?? '' };
  }
}
const admin = new Visitor(), rep = new Visitor(), client = new Visitor(), rival = new Visitor(), stranger = new Visitor();
const join = async (who: Visitor, html: string) => {
  const link = /http:\/\/localhost:\d+\/password\/[\w-]+/.exec(html)![0];
  const r = await who.submit(link, 'Save and log in', { password: PASSWORD });
  assert.equal(r.status, 303);
};
const until = async (check: () => Promise<boolean>) => { for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 150)); } assert.fail('took too long'); };

// Everything a client must not learn before paying.
const SECRETS = ['Whitaker', '555-0148', '0148', 'Maple', '1422', 'sarah@example.net', 'Loose dog', '75074'];
const hides = (text: string) => SECRETS.forEach((s) => assert.ok(!text.includes(s), `leaked: ${s}`));
const LEAD = { first_name: 'Sarah', last_name: 'Whitaker', phone: '(972) 555-0148', email: 'sarah@example.net', address: '1422 Maple Ridge Drive', city: 'Plano', state: 'TX', zip: '75074', appt_date: '2030-01-08', appt_time: '10:30', timezone: 'EST', notes: 'Loose dog in the yard' };
let id = '';

before(async () => {
  // A 300 Hz tone stands in for speech, so any of it left inside a bleep can be measured.
  execFileSync(ffmpeg.path, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=10', recording]);
  fs.writeFileSync(wordsFile, JSON.stringify('Hi Sarah Whitaker at 1422 Maple Ridge Drive today'.split(' ').map((t, i) => ({ t, s: 1 + i * 0.8, e: 1.5 + i * 0.8 }))));
  await sql(POSTGRES, `create database ${DATABASE}`);
  const address = POSTGRES.replace(/\/[^/]*$/, `/${DATABASE}`);
  await sql(address, fs.readFileSync('test/supabase-stub.sql', 'utf8'), fs.readFileSync('supabase/schema.sql', 'utf8'));
  supabase = await start(PORT + 1, address, KEYS);
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
    env: { ...process.env, PORT: String(PORT), BASE_URL: BASE, SUPABASE_URL: `http://127.0.0.1:${PORT + 1}`, SUPABASE_PUBLISHABLE_KEY: KEYS.publishable, SUPABASE_SECRET_KEY: KEYS.secret, ADMIN_EMAIL: 'admin@portal.test', RESEND_API_KEY: '', TRANSCRIBER: path.resolve('test/fake-transcriber.mjs'), FAKE_WORDS: wordsFile },
  });
  for (const s of [server.stdout!, server.stderr!]) s.on('data', (d) => { log += d; });
  await until(async () => { setup = /http\S+\/password\/\S+/.exec(log)?.[0] ?? ''; return Boolean(setup) && log.includes('Ready'); });
});
after(async () => {
  server.kill(); await supabase.close(); await sql(POSTGRES, `drop database ${DATABASE} with (force)`);
  assert.doesNotMatch(log, /Database:|Supabase Storage:|digest/);
});

test('people are invited, choose a password and land in their own part', async () => {
  await join(admin, setup);
  assert.equal((await stranger.page(setup)).html.includes('expired'), true, 'a link works once');
  await join(client, (await admin.submit('/admin/clients', 'Add client', { company: 'Lone Star', name: 'Dan Ortiz', email: 'dan@portal.test' })).html);
  await join(rival, (await admin.submit('/admin/clients', 'Add client', { company: 'Rival Roofs', name: 'Rae Vale', email: 'rae@portal.test' })).html);
  await join(rep, (await admin.submit('/admin/reps', 'Add rep', { name: 'Omar K', email: 'omar@portal.test', client_id: '1' })).html);
  assert.equal((await client.page('/')).where, '/client');
  assert.match((await stranger.submit('/login', 'Log in', { email: 'dan@portal.test', password: 'wrong-password' })).html, /do not match/);
  assert.equal((await stranger.page('/client')).where, '/login');
  for (const [who, url] of [[client, '/admin'], [client, '/rep'], [rep, '/client'], [rep, '/admin/leads'], [client, '/admin/emails']] as const) {
    const r = await who.page(url);
    assert.ok(r.status === 404, `${url} answered ${r.status}`);
  }
});

test('a rep submits a lead, and the client sees nothing yet', async () => {
  assert.match((await rep.submit('/rep/new', 'Submit lead', { ...LEAD, phone: '' })).html, /Phone is required/);
  assert.match((await rep.submit('/rep/new', 'Submit lead', { ...LEAD, timezone: '' })).html, /Choose a time zone/);
  assert.equal((await rep.submit('/rep/new', 'Submit lead', LEAD)).where, '/rep?sent=1');
  id = /\/admin\/leads\/([\w-]{36})/.exec((await admin.page('/admin')).html)![1];
  assert.match((await rep.page('/rep')).html, /In review/);
  const repLeadPage = `/rep/leads/${id}`;
  assert.match((await rep.page(repLeadPage)).html, /Time zone/);
  assert.equal((await rep.submit(repLeadPage, 'Save changes', { ...LEAD, timezone: 'PST', appt_time: '11:00' })).where, repLeadPage);
  assert.match((await rep.page(repLeadPage)).html, /PST/);
  const list = (await client.page('/client')).html;
  assert.ok(!list.includes('Sarah')); hides(list);
  assert.equal((await client.page(`/client/leads/${id}`)).status, 404);
});

test('the recording is bleeped, and only the admin can add one', async () => {
  const body = fs.readFileSync(recording), post = (who: Visitor, init: RequestInit = {}) => who.fetch(`/api/leads/${id}/recording`, { method: 'POST', body, ...init });
  for (const who of [client, rep, stranger]) assert.equal((await post(who)).status, 403);
  assert.equal((await post(admin, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await post(admin, { body: 'not audio' })).status, 400);
  assert.equal((await post(admin)).status, 200);
  await until(async () => (await admin.page(`/admin/leads/${id}`)).html.includes('What the client hears'));
  assert.equal((await client.fetch(`/api/audio/${id}`)).status, 404);
  assert.equal(files.size, 2, 'one uncut and one bleeped file are kept');
});

test('the admin has to check it before it goes out', async () => {
  const url = `/admin/leads/${id}`, button = 'Submit and email client';
  assert.match((await admin.submit(url, button, { price: '150', email: 'dan@portal.test' })).html, /tick the box/);
  assert.match((await admin.submit(url, button, { price: '150', email: 'rae@portal.test', checked: 'yes' })).html, /belongs to Lone Star/);
  assert.match((await admin.submit(url, button, { price: '', email: 'dan@portal.test', checked: 'yes' })).html, /as a number/);
  await admin.submit(url, button, { price: '150', email: 'dan@portal.test', checked: 'yes' });
  const clientPage = (await client.page('/client')).html;
  assert.match(clientPage, /Sarah/);
  assert.match(clientPage, /PST/);
});

test('a locked client gets no private detail in any page, data, email or recording', async () => {
  for (const url of ['/client', `/client/leads/${id}`, '/client/jobs']) {
    hides((await client.page(url)).html);
    // The data Next.js sends when moving between pages.
    hides(await (await client.fetch(url, { headers: { rsc: '1' } })).text());
  }
  const mail = /\/admin\/emails\/(\d+)[^>]*>New appointment/.exec((await admin.page('/admin/emails')).html)![1];
  hides((await admin.page(`/admin/emails/${mail}`)).html);
  const r = await client.fetch(`/api/audio/${id}`), audio = Buffer.from(await r.arrayBuffer());
  hides([...r.headers].join()); hides(audio.toString('latin1'));

  const file = path.join(dir, 'censored.mp3'); fs.writeFileSync(file, audio);
  const pcm = execFileSync(ffmpeg.path, ['-v', 'error', '-i', file, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1e8 });
  const speech = (from: number, to: number) => { // how strong the 300 Hz tone is
    let re = 0, im = 0; const a = Math.floor(from * 8000), n = Math.floor((to - from) * 8000);
    for (let i = 0; i < n; i++) { const v = pcm.readInt16LE((a + i) * 2) / 32768, w = (2 * Math.PI * 300 * i) / 8000; re += v * Math.cos(w); im += v * Math.sin(w); }
    return Math.hypot(re, im) / n;
  };
  const clear = speech(0.2, 0.9);
  for (const [a, b] of [[2.6, 3.1], [4.2, 4.7], [5, 5.5], [5.8, 6.3], [6.6, 7.1]]) assert.ok(speech(a, b) < clear / 500, `speech left at ${a}`);
});

test('a client cannot get around the lock, and rivals see nothing', async () => {
  const original = await (await admin.fetch(`/api/audio/${id}?version=original`)).arrayBuffer();
  const tricked = await (await client.fetch(`/api/audio/${id}?version=original`)).arrayBuffer();
  assert.notEqual(tricked.byteLength, original.byteLength);
  for (const who of [rival, stranger, rep]) assert.equal((await who.fetch(`/api/audio/${id}`)).status, 404);
  assert.equal((await rival.page(`/client/leads/${id}`)).status, 404);
  assert.equal((await client.page(`/admin/leads/${id}/email`)).status, 404);
  // The admin's own "Mark as paid" form, sent by a client, changes nothing.
  const forged = new Visitor(); forged.as(admin);
  const page = forged.page.bind(forged); forged.page = async (u) => { const r = await page(u); forged.as(client); return r; };
  await forged.submit(`/admin/leads/${id}`, 'Mark as paid');
  hides((await client.page(`/client/leads/${id}`)).html);
  const part = await client.fetch(`/api/audio/${id}`, { headers: { range: 'bytes=0-99' } });
  assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 100);
});

test('forms sent from another website are refused', async () => {
  const r = await client.submit(`/client/leads/${id}`, 'Pay and unlock', {}, { headers: { origin: 'https://evil.example' } });
  assert.ok(r.status >= 400);
  assert.match((await client.page(`/client/leads/${id}`)).html, /Pay and unlock/);
});

test('paying opens everything, and the client runs the job', async () => {
  await client.submit(`/client/leads/${id}`, 'Pay and unlock');
  const waiting = (await client.page(`/client/leads/${id}`)).html;
  assert.match(waiting, /Waiting for your payment/); hides(waiting);
  await admin.submit(`/admin/leads/${id}`, 'Mark as paid');
  const open = (await client.page(`/client/leads/${id}`)).html;
  for (const s of ['Whitaker', '(972) 555-0148', '1422 Maple Ridge Drive', 'Loose dog']) assert.ok(open.includes(s), s);
  const a = await (await client.fetch(`/api/audio/${id}`)).arrayBuffer(), b = await (await admin.fetch(`/api/audio/${id}?version=original`)).arrayBuffer();
  assert.equal(a.byteLength, b.byteLength);
  await client.submit(`/client/leads/${id}`, 'Change stage', { stage: 'closed' });
  await client.submit(`/client/leads/${id}`, 'Job value', { job_value: '$14,500', install_at: '2030-02-01' });
  assert.match((await client.page('/client/jobs')).html, /\$14,500/);
  assert.match((await rep.page('/rep')).html, /Closed/);
});

test('a client adds their own lead for free, and typed text stays text', async () => {
  const r = await client.submit('/client/new', 'Add lead', { ...LEAD, first_name: '<img src=x onerror=1>' });
  assert.match(r.where, /^\/client\/leads\//);
  const { html } = await client.page(r.where);
  assert.ok(!html.includes('<img src=x')); assert.ok(!html.includes('Pay and unlock'));
});

test('when the call cannot be read the admin is told to bleep by hand', async () => {
  fs.writeFileSync(wordsFile, '[]');
  await rep.submit('/rep/new', 'Submit lead', { ...LEAD, first_name: 'Nora' });
  const lead = /\/admin\/leads\/([\w-]+)[^>]*>Add recording/.exec((await admin.page('/admin')).html)![1];
  await admin.fetch(`/api/leads/${lead}/recording`, { method: 'POST', body: fs.readFileSync(recording) });
  await until(async () => (await admin.page(`/admin/leads/${lead}`)).html.includes('could not be read'));
  assert.match((await admin.submit(`/admin/leads/${lead}`, 'Submit and email client', { price: '100', email: 'dan@portal.test', checked: 'yes' })).html, /Add the recording first/);
});

test('logging out and turning an account off both end access', async () => {
  await rival.submit('/client', 'Log out');
  assert.equal((await rival.page('/client')).where, '/login');
  await admin.submit('/admin/reps', 'Turn off login');
  assert.equal((await rep.page('/rep')).where, '/login');
});
