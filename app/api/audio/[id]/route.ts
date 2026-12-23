import { must, service } from '@/lib/db';
import { audioPath } from '@/lib/leads';
import { currentUser, userDb } from '@/lib/session';

const gone = () => new Response(null, { status: 404 });

/** Recordings. The file is looked up as the person asking, so a client whose lead is locked can only ever get the bleeped one. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, user = await currentUser();
  if (!user || user.role === 'rep') return gone();
  const original = new URL(req.url).searchParams.get('version') === 'original';
  const file = await audioPath(await userDb(), id, user.role === 'client' ? 'best' : original ? 'original' : 'censored');
  if (!file) return gone();

  const { signedUrl } = (await must(service().storage.from('recordings').createSignedUrl(file, 60)))!;
  const range = req.headers.get('range');
  const source = await fetch(signedUrl, { headers: range ? { range } : {}, cache: 'no-store' });
  if (!source.ok) return new Response(null, { status: source.status === 416 ? 416 : 404 });
  const headers = new Headers({ 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline; filename="call.mp3"' });
  for (const h of ['content-length', 'content-range']) { const v = source.headers.get(h); if (v) headers.set(h, v); }
  return new Response(source.body, { status: source.status, headers });
}
