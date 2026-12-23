'use client';
import { useRef, useState } from 'react';
import { clock } from '@/lib/format';
import type { Wave } from '@/lib/leads';

type Props = { src: string; wave: Wave; look?: 'normal' | 'light' | 'onnavy'; size?: number; height?: number; compact?: boolean };

/** Plays a call. Bars that were bleeped arrive as -1 and are drawn in orange at one height. */
export function Player({ src, wave, look = 'normal', size = 60, height = 96, compact }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  const total = wave.duration || 1;
  const [on, off] = look === 'onnavy' ? ['#ffffff', 'rgba(255,255,255,.34)'] : ['#14304d', '#b9c2cb'];

  function toggle() {
    const a = audio.current!;
    if (!a.paused) return a.pause();
    document.querySelectorAll('audio').forEach((other) => other !== a && other.pause());
    setFailed(false);
    a.play().catch((e) => { if (e.name !== 'AbortError') setFailed(true); });
  }
  const step = 640 / wave.peaks.length;
  return (
    <div className="player">
      <audio ref={audio} src={src} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} onEnded={() => setAt(0)} />
      <button type="button" className={`play ${look}`} style={{ width: size, height: size }} aria-label={playing ? 'Pause' : 'Play the call'} onClick={toggle}>
        <svg width={size * 0.36} height={size * 0.36} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.3-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" />}
        </svg>
      </button>
      <div className="wave">
        <svg viewBox={`0 0 640 ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden>
          {wave.peaks.map((p, i) => {
            const h = height * (p < 0 ? 0.5 : Math.max(0.06, p));
            return <rect key={i} x={i * step} y={(height - h) / 2} width={step * 0.56} height={h} rx={step * 0.28} fill={p < 0 ? '#e68a33' : at > 0 && i / wave.peaks.length < at / total ? on : off} />;
          })}
        </svg>
        <input type="range" min={0} max={total} step={0.1} value={Math.min(at, total)} aria-label="Position in the call" aria-valuetext={`${clock(at)} of ${clock(total)}`}
          onChange={(e) => { const t = Number(e.target.value); audio.current!.currentTime = t; setAt(t); }} />
      </div>
      <span className="s sm num">{failed ? 'Cannot play' : compact ? clock(at || total) : `${clock(at)} / ${clock(total)}`}</span>
    </div>
  );
}
