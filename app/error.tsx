'use client';
export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return <main className="main stack"><h1>Something went wrong</h1><p className="s">Your information is safe. Try again, and tell ThinkerCall if it keeps happening.</p><div><button className="btn" onClick={() => retry()}>Try again</button></div></main>;
}
