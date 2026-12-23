import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const mona = localFont({ src: './mona-sans.woff2', weight: '200 900', variable: '--mona' });
const monaExt = localFont({
  src: './mona-sans-ext.woff2', weight: '200 900', variable: '--mona-ext', preload: false, adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0100-0130,U+0132-02BA,U+1E00-1E9F' }],
});
export const metadata: Metadata = { title: { default: 'ThinkerCall', template: '%s | ThinkerCall' }, robots: { index: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${mona.variable} ${monaExt.variable}`}><body>{children}</body></html>;
}
