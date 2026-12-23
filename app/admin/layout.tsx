import { Shell } from '@/components/shell';
import { requireRole } from '@/lib/session';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireRole('admin');
  return <Shell user={user} org="Admin" links={[{ href: '/admin', label: 'Overview' }, { href: '/admin/leads', label: 'Leads' }, { href: '/admin/clients', label: 'Clients' }, { href: '/admin/reps', label: 'Reps' }, { href: '/admin/emails', label: 'Emails' }, { href: '/admin/settings', label: 'Settings' }]}>{children}</Shell>;
}
