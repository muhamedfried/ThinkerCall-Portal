import Link from 'next/link';
import { stageOf, type Tone } from '@/lib/stages';

export function Logo({ color = '#14304D', height = 30 }: { color?: string; height?: number }) {
  return (
    <svg viewBox="0 0 733 131" role="img" aria-label="ThinkerCall" style={{ height, width: 'auto', display: 'block' }}>
      <g transform="translate(20 16) scale(0.99)">
        <path d="M77.71 43.83A30 30 0 1 1 52.17 18.29" fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" />
        <circle cx="69.21" cy="26.79" r="8.5" fill="#E68A33" />
      </g>
      <text x="147" y="100" fontWeight="700" fontSize="100" letterSpacing="-1.5" fill={color}>Thınkercall<tspan fill="#E68A33">.</tspan></text>
      <circle cx="282.9" cy="30.1" r="8.5" fill="#E68A33" />
    </svg>
  );
}
const PATHS = { arrow: ['M5 12h14', 'm12 5 7 7-7 7'], check: ['m5 12.5 4.5 4.5L19 7.5'] };
export const Icon = ({ name, size = 18 }: { name: keyof typeof PATHS; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flex: 'none' }}>
    {PATHS[name].map((d) => <path key={d} d={d} />)}
  </svg>
);
export const Tag = ({ tone, children }: { tone: Tone; children: React.ReactNode }) => <span className={`tag ${tone}`}>{children}</span>;
export const StageTag = ({ id }: { id: string }) => { const s = stageOf(id); return <Tag tone={s.tone}>{s.label}</Tag>; };
/** Stands where a private detail would be. The width is fixed, so it says nothing about the real value. */
export const Dots = ({ width }: { width: number }) => <span className="dots" role="img" aria-label="Hidden until unlocked" style={{ width: Math.floor(width / 6) * 6 }} />;

export function Head({ title, note, children }: { title: React.ReactNode; note?: React.ReactNode; children?: React.ReactNode }) {
  return <div className="row sb head"><div><h1>{title}</h1>{note && <p className="s lead">{note}</p>}</div>{children}</div>;
}
export const Facts = ({ rows }: { rows: [string, React.ReactNode][] }) => (
  <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt className="s sm">{k}</dt><dd>{v || 'Not given'}</dd></div>)}</dl>
);
export const Kpis = ({ items }: { items: [React.ReactNode, string, string][] }) => (
  <div className="kpis">{items.map(([value, label, note]) => <div className="kpi" key={label}><p className="s">{label}</p><p className="big">{value}</p><p className="s sm">{note}</p></div>)}</div>
);
export const Two = ({ top, sub, href }: { top: string; sub: string; href?: string }) => {
  const inner = <><b className="block">{top}</b><span className="s sm block">{sub}</span></>;
  return href ? <Link href={href} className="block">{inner}</Link> : <div>{inner}</div>;
};
export function Table({ cols, children }: { cols: [string, number][]; children: React.ReactNode }) {
  return <div className="x"><table className="t"><thead><tr>{cols.map(([c, w]) => <th scope="col" key={c} style={{ width: `${w}%` }}>{c}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export const Field = ({ label, className = '', ...input }: { label: string } & React.ComponentProps<'input'>) => (
  <label className={`f ${className}`}>{label}<input {...input} /></label>
);

const COLORS = ['#b9c2cb', '#e68a33', '#4d7396', '#14304d'];
const NAMES = ['Locked', 'Unlocked', 'Adjuster', 'Jobs'];
export const Bar = ({ parts }: { parts: number[] }) => (
  <div className="bar" role="img" aria-label={parts.map((n, i) => `${NAMES[i]} ${n}`).join(', ')}>
    {parts.map((n, i) => n > 0 && <span key={i} style={{ flex: `${n} 1 0`, background: COLORS[i] }} />)}
  </div>
);
export const BarKey = () => <p className="row s sm" style={{ gap: '8px 20px' }}>{NAMES.map((n, i) => <span className="row" style={{ gap: 8 }} key={n}><span className="key" style={{ background: COLORS[i] }} />{n}</span>)}</p>;
