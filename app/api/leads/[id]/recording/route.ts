import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeStream } from 'node:stream/web';
import { attachRecording, workspace } from '@/lib/audio';
import { leadById } from '@/lib/leads';
import { currentUser, userDb } from '@/lib/session';

const MAX = 200 * 1024 * 1024;
const no = (error: string, status = 400) => Response.json({ error }, { status });

/** Takes the recording as the raw request body and keeps it on this computer only while it is being worked on. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== (req.headers.get('x-forwarded-host') ?? req.headers.get('host'))) return no('Request blocked.', 403);
  if ((await currentUser())?.role !== 'admin') return no('Log in as the admin first.', 403);
  const l = await leadById(await userDb(), (await params).id);
  if (!l || l.source !== 'rep') return no('That lead does not exist.', 404);
  if (l.published_at) return no('The recording can only be changed before the lead is sent.');
  if (!req.body) return no('Choose a recording first.');

  const body = req.body;
  return workspace(async (dir) => {
    const file = path.join(dir, 'upload');
    let size = 0;
    const limit = new Transform({ transform(chunk, _enc, done) { size += chunk.length; done(size > MAX ? new Error('too big') : null, chunk); } });
    try {
      await pipeline(Readable.fromWeb(body as NodeStream), limit, fs.createWriteStream(file));
      return (await attachRecording(l, file, dir)) ? Response.json({ ok: true }) : no('The recording can only be changed before the lead is sent.');
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      console.error('Upload failed:', message);
      if (size > MAX) return no('That file is over 200 MB.');
      if (/^(Supabase|Database)/.test(message)) return no('The recording could not be saved in Supabase. Try again.', 502);
      return no('That file could not be read as audio. Try an MP3, WAV or M4A.');
    }
  });
}
