import Link from 'next/link';
import { Door } from '@/components/door';

export default function NotFound() {
  return <Door><h1>We could not find that page</h1><p className="s">It may have moved, or your account cannot open it.</p><Link className="btn" href="/">Go to the portal</Link></Door>;
}
