import { Logo } from './ui';

/** The frame around every page you can open without logging in. */
export const Door = ({ children }: { children: React.ReactNode }) => (
  <main className="door">
    <section className="door-brand" aria-label="ThinkerCall portal">
      <Logo color="#fff" height={38} />
      <div className="door-copy">
        <p className="door-kicker">THINKERCALL PORTAL</p>
        <h2>Every call starts a better connection.</h2>
        <p>One clear workspace for the people behind every great conversation.</p>
      </div>
      <img src="/roofs.png" alt="" />
      <span className="door-note">Thoughtful by default. Built around people.</span>
    </section>
    <div className="panel">{children}</div>
  </main>
);
