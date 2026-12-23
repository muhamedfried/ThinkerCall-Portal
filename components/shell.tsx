import { logout } from '@/app/actions/auth';
import type { User } from '@/lib/db';
import { Nav } from './nav';
import { Logo } from './ui';

export function Shell({ user, org, links, children }: { user: User; org: string; links: { href: string; label: string; also?: string }[]; children: React.ReactNode }) {
  return (
    <div className="shell">
      <aside className="side"><div className="side-in">
        <div style={{ padding: '0 10px' }}><Logo color="#FFFFFF" height={28} /></div>
        <Nav links={links} />
        <div className="me">
          <span className="avatar">{user.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</span>
          <div className="sm"><b>{user.name}</b><span className="org">{org}</span><form action={logout}><button className="text">Log out</button></form></div>
        </div>
      </div></aside>
      <main className="main">{children}</main>
    </div>
  );
}
