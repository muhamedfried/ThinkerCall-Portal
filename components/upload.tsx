'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Message } from './action-form';

export function Upload({ id, label, look = 'btn' }: { id: string; label: string; look?: string }) {
  const input = useRef<HTMLInputElement>(null), router = useRouter();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');

  function send(file: File) {
    // XMLHttpRequest, because fetch cannot report upload progress.
    const xhr = new XMLHttpRequest();
    const end = (message = '') => { setProgress(null); setError(message); if (input.current) input.current.value = ''; if (!message) router.refresh(); };
    setError(''); setProgress(0);
    xhr.upload.onprogress = (e) => setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status === 200) return end();
      let message = '';
      try { message = JSON.parse(xhr.responseText).error; } catch { /* not our own answer */ }
      end(message || 'The upload did not work. Try again.');
    };
    xhr.onerror = () => end('The upload was cut off. Check your connection and try again.');
    xhr.open('POST', `/api/leads/${id}/recording`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.send(file);
  }
  return (
    <>
      <input ref={input} type="file" accept="audio/*,video/mp4,.m4a,.mp3,.wav" hidden onChange={(e) => e.target.files?.[0] && send(e.target.files[0])} />
      <button type="button" className={look} disabled={progress !== null} onClick={() => input.current?.click()}>{progress === null ? label : progress < 100 ? `Uploading ${progress}%` : 'Checking the file'}</button>
      {error && <Message state={{ error }} />}
    </>
  );
}
