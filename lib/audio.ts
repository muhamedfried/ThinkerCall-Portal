import { spawn, fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import { must, service } from './db.ts';
import { detect, toRanges, type Range, type Word } from './censor.ts';
import { Invalid } from './input.ts';
import { leadById, type Lead } from './leads.ts';

const ffmpeg = process.env.FFMPEG_PATH || ffmpegInstaller.path;
const ffprobe = process.env.FFPROBE_PATH || ffprobeInstaller.path;

function exec(cmd: string, args: string[]) {
  return new Promise<Buffer>((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const out: Buffer[] = []; let err = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve(Buffer.concat(out)) : reject(new Error(err.trim().split('\n').at(-1) || 'The audio tool stopped.'))));
  });
}

/** Length in seconds. Throws when the file has no readable audio. */
export async function probe(file: string) {
  const info = JSON.parse(String(await exec(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file])));
  if (!info.streams?.some((s: { codec_type: string }) => s.codec_type === 'audio')) throw new Error('No audio');
  return Number(info.format.duration) || 0;
}

const BARS = 120;
/** Loudness of the recording in 120 steps from 0 to 1, for drawing the waveform. */
async function measure(file: string) {
  const raw = await exec(ffmpeg, ['-v', 'error', '-i', file, '-ac', '1', '-ar', '4000', '-f', 's16le', '-']);
  const n = Math.floor(raw.length / 2), sums = new Array<number>(BARS).fill(0), size = Math.max(1, n / BARS);
  for (let i = 0; i < n; i++) sums[Math.min(BARS - 1, Math.floor(i / size))] += (raw.readInt16LE(i * 2) / 32768) ** 2;
  const rms = sums.map((s) => Math.sqrt(s / size)), top = Math.max(...rms, 0.001);
  return rms.map((v) => Math.round(Math.min(1, v / top) * 100) / 100);
}

/** Writes a clean MP3: speech inside the ranges is removed completely and a tone put in its place. */
async function render(input: string, ranges: [number, number][], output: string) {
  const inside = ranges.map(([a, b]) => `between(t,${a.toFixed(3)},${b.toFixed(3)})`).join('+') || '0';
  const cue = ranges.map(([a, b]) => {
    const start = a.toFixed(3), end = b.toFixed(3);
    return `if(between(t,${start},${end}),max(0,min(1,min((t-${start})/0.04,(${end}-t)/0.04))),0)`;
  }).join('+') || '0';
  const shape = 'aformat=channel_layouts=mono:sample_fmts=fltp,asetnsamples=128';
  const filter = [
    `[0:a]aresample=44100,${shape},volume=0:enable='${inside}'[voice]`,
    `sine=frequency=550:sample_rate=44100,${shape},volume='0.08*(${cue})':eval=frame[tone]`,
    '[voice][tone]amix=inputs=2:duration=first,volume=2[out]',
  ].join(';');
  await exec(ffmpeg, ['-y', '-v', 'error', '-i', input, '-filter_complex', filter, '-map', '[out]',
    '-map_metadata', '-1', '-map_chapters', '-1', '-vn', '-c:a', 'libmp3lame', '-b:a', '96k', '-f', 'mp3', output]);
}

const bucket = () => service().storage.from('recordings');
async function upload(leadId: string, file: string) {
  const name = `${leadId}/${crypto.randomUUID()}.mp3`;
  const { error } = await bucket().upload(name, await fs.promises.readFile(file), { contentType: 'audio/mpeg' });
  if (error) throw new Error(`Supabase Storage: ${error.message}`);
  return name;
}
async function download(name: string, file: string) {
  const { data, error } = await bucket().download(name);
  if (error) throw new Error(`Supabase Storage: ${error.message}`);
  await fs.promises.writeFile(file, Buffer.from(await data.arrayBuffer()));
}
async function remove(names: (string | null | undefined)[]) {
  const { error } = await bucket().remove(names.filter((n): n is string => Boolean(n)));
  if (error) console.error('Old recording could not be removed:', error.message);
}
/** A folder on this computer for one piece of work. It is deleted afterwards, whatever happens. */
export async function workspace<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'thinkercall-'));
  try { return await fn(dir); } finally { await fs.promises.rm(dir, { recursive: true, force: true }); }
}

/** Rebuilds the bleeped copy from the saved words and times, and swaps it in only once it is complete. */
async function rebuild(leadId: string, original: string, dir: string) {
  const l = await leadById(service(), leadId);
  if (!l?.recording) return;
  const { words, manual_ranges } = l.recording, output = path.join(dir, 'censored.mp3');
  const ranges = toRanges(words, manual_ranges), peaks = await measure(original);
  await render(original, ranges, output);
  const step = (l.duration || 1) / BARS;
  // -1 marks a bleeped bar. Its real loudness is not kept.
  const censored = peaks.map((v, i) => (ranges.some(([a, b]) => a < (i + 1) * step && b > i * step) ? -1 : v));
  const name = await upload(leadId, output);
  await must(service().from('lead_recordings').update({ peaks_original: peaks, error: null }).eq('lead_id', leadId));
  await must(service().from('leads').update({ censored_path: name, peaks_censored: censored, audio_status: 'review' }).eq('id', leadId));
  await remove([l.censored_path]);
}

const store = globalThis as typeof globalThis & { __tcQueue?: Promise<unknown> };
/** One recording at a time, so two changes to the same call cannot cross. */
function inLine<T>(fn: () => Promise<T>): Promise<T> {
  const next = (store.__tcQueue ?? Promise.resolve()).then(fn);
  store.__tcQueue = next.catch(() => {});
  return next;
}

/** Saves new bleeps and makes the client's version again. */
export const saveBleeps = (l: Lead, words: Word[], manual: Range[]) => inLine(() => workspace(async (dir) => {
  const original = path.join(dir, 'original.mp3');
  await download(l.recording!.original_path, original);
  const saved = await must(service().from('lead_recordings').update({ words, manual_ranges: manual }).eq('lead_id', l.id).eq('original_path', l.recording!.original_path).select('lead_id'));
  if (!saved?.length) throw new Invalid('The recording changed. Reload the page and try again.');
  await rebuild(l.id, original, dir);
}));

/** Runs in its own process, so the speech model's memory is freed when it finishes. */
function transcribe(file: string) {
  return new Promise<Word[]>((resolve, reject) => {
    const script = process.env.TRANSCRIBER || path.join(/* turbopackIgnore: true */ process.cwd(), 'scripts', 'transcribe.mjs');
    const p = fork(/* turbopackIgnore: true */ script, [file, ffmpeg], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'], execArgv: [] });
    let result: { words?: Word[]; error?: string } | undefined;
    const timer = setTimeout(() => p.kill('SIGKILL'), 45 * 60_000);
    p.on('message', (m) => { result = m as typeof result; });
    p.on('error', reject);
    p.on('close', () => {
      clearTimeout(timer);
      if (result?.words) resolve(result.words); else reject(new Error(result?.error || 'The speech recognition stopped early.'));
    });
  });
}

/** Transcribe, find private details, bleep. */
export const enqueue = (leadId: string) => inLine(() => workspace(async (dir) => {
  const l = await leadById(service(), leadId), original = path.join(dir, 'original.mp3');
  if (!l?.recording || l.audio_status !== 'processing') return;
  try {
    await download(l.recording.original_path, original);
    const words = await transcribe(original);
    if (!words.length) throw new Error('No speech was found in the recording.');
    // Read again, because someone may have corrected the address in the meantime.
    const fresh = await leadById(service(), leadId);
    if (fresh?.recording?.original_path !== l.recording.original_path) return;
    await must(service().from('lead_recordings').update({ words: detect(words, fresh) }).eq('lead_id', leadId));
    await rebuild(leadId, original, dir);
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    console.error('Recording failed', leadId, message);
    await must(service().from('lead_recordings').update({ error: message }).eq('lead_id', leadId));
    await must(service().from('leads').update({ audio_status: 'failed' }).eq('id', leadId));
  }
})).catch((e) => console.error('Recording could not be processed', leadId, e));

export async function resumeQueue() {
  for (const l of await must(service().from('leads').select('id').eq('audio_status', 'processing')) ?? []) void enqueue(l.id);
}

/**
 * Attaches a new recording. It is saved as a small MP3, because Supabase's free plan takes files up to 50 MB.
 * Pass `words` when the words are already known, as the demo does. Otherwise the call is read in the background.
 */
export async function attachRecording(l: Lead, file: string, dir: string, words?: Word[]) {
  const duration = await probe(file), small = path.join(dir, 'original.mp3');
  await exec(ffmpeg, ['-y', '-v', 'error', '-i', file, '-map', '0:a:0', '-map_metadata', '-1', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', small]);
  const name = await upload(l.id, small);
  const updated = await must(service().from('leads').update({ audio_status: 'processing', censored_path: null, peaks_censored: [], duration }).eq('id', l.id).is('published_at', null).select('id'));
  if (!updated?.length) { await remove([name]); return false; }
  await must(service().from('lead_recordings').upsert({ lead_id: l.id, original_path: name, error: null, words: words ? detect(words, l) : [], manual_ranges: [], peaks_original: [] }));
  await remove([l.recording?.original_path, l.censored_path]);
  if (words) await rebuild(l.id, small, dir); else void enqueue(l.id);
  return true;
}
