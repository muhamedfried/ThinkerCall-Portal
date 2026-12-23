import { Shell } from '@/components/shell';
import { companyName } from '@/lib/db';
import { requireRole } from '@/lib/session';

export default async function RepLayout({ children }: { children: React.ReactNode }) {
  const { user, db } = await requireRole('rep');
  return <Shell user={user} org={`Calling for ${await companyName(db, user.client_id)}`} links={[{ href: '/rep/new', label: 'Submit a lead' }, { href: '/rep', label: 'My leads' }]}>{children}</Shell>;
}
