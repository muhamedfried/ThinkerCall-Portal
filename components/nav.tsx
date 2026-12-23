'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Nav({ links }: { links: { href: string; label: string; also?: string }[] }) {
  const path = usePathname();
  // The longest match wins, so /client/jobs lights up Jobs and not Leads.
  const hits = links.filter((l) => path === l.href || path.startsWith(`${l.href}/`) || (l.also && path.startsWith(l.also)));
  const active = hits.sort((a, b) => b.href.length - a.href.length)[0];
  return <nav className="nav" aria-label="Main">{links.map((l) => <Link key={l.href} href={l.href} className={l === active ? 'on' : undefined} aria-current={l === active ? 'page' : undefined}><i />{l.label}</Link>)}</nav>;
}
