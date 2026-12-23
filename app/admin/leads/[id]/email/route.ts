import { clientUser } from '@/lib/db';
import { newLeadEmail } from '@/lib/emails';
import { cents } from '@/lib/input';
import { leadById, lockedView } from '@/lib/leads';
import { currentUser, userDb } from '@/lib/session';

/** Shows the email exactly as the client would get it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = (await currentUser())?.role === 'admin' ? await userDb() : null, l = db && (await leadById(db, (await params).id));
  if (!l || l.source === 'own') return new Response('Not found', { status: 404 });
  const view = lockedView(l), client = (await clientUser(db, l.client_id))!;
  try { view.price_cents = cents(new URL(req.url).searchParams.get('price'), 'the price'); } catch { /* no price typed yet */ }
  return new Response(newLeadEmail(view, client).html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" } });
}
