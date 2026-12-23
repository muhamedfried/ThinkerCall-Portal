import { Shell } from '@/components/shell';
import { companyName } from '@/lib/db';
import { requireRole } from '@/lib/session';

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const { user, db } = await requireRole('client');
  return <Shell user={user} org={await companyName(db, user.client_id)} links={[{ href: '/client', label: 'Leads' }, { href: '/client/calendar', label: 'Calendar' }, { href: '/client/jobs', label: 'Jobs' }, { href: '/client/new', label: 'Add your own lead' }]}>{children}</Shell>;
}
