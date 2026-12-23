'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Reloads the page's information every few seconds while something is being worked on. */
export function Refresher() {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => router.refresh(), 3000); return () => clearInterval(t); }, [router]);
  return null;
}
