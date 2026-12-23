import { config } from './config.ts';
import { must, service, type User } from './db.ts';
import { longWhen, money, place } from './format.ts';
import type { LockedLead } from './leads.ts';

const NAVY = '#14304D', SLATE = '#4A5B70', PAPER = '#F7F3EB', LINE = '#E3E6E9';
const FONT = "font-family:'Mona Sans','Helvetica Neue',Helvetica,Arial,sans-serif;";
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export type Mail = { subject: string; html: string };

/** Tables and inline styles, because Outlook and Gmail ignore most other CSS. `body` is HTML, the rest is text. */
function layout({ preview, title, body, button, url, after = '', picture = false }: { preview: string; title: string; body: string; button: string; url: string; after?: string; picture?: boolean }) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${PAPER}"><tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td align="center" style="padding-bottom:28px;${FONT}font-size:28px;font-weight:700;color:${NAVY};"><img src="${config.baseUrl}/email/logo.png" width="202" height="36" alt="Thinkercall." style="display:block;border:0;"></td></tr>
${picture ? `<tr><td bgcolor="#FCEEDD" style="border-radius:22px 22px 0 0;font-size:0;line-height:0;"><img src="${config.baseUrl}/email/roofs.png" width="600" alt="" style="display:block;width:100%;height:auto;border:0;border-radius:22px 22px 0 0;"></td></tr>` : ''}
<tr><td bgcolor="#FFFFFF" style="padding:38px 36px 40px;border-radius:${picture ? '0 0 22px 22px' : '22px'};${FONT}color:${NAVY};font-size:17px;line-height:1.55;">
<h1 style="margin:0 0 14px;font-size:32px;line-height:1.12;letter-spacing:-0.6px;font-weight:700;color:${NAVY};">${esc(title)}</h1>
${body}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:26px;"><tr><td align="center" bgcolor="${NAVY}" style="border-radius:99px;"><a href="${esc(url)}" style="display:block;padding:16px 26px;${FONT}font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;">${esc(button)}</a></td></tr></table>
${after ? `<p style="margin:18px 0 0;font-size:14px;color:${SLATE};">${esc(after)}</p>` : ''}
</td></tr>
<tr><td align="center" style="padding:24px 32px 0;${FONT}font-size:13px;line-height:1.5;color:${SLATE};">Sent by ThinkerCall<br><a href="https://thinkercall.com" style="color:${SLATE};">thinkercall.com</a></td></tr>
</table></td></tr></table></body></html>`;
}
const p = (t: string) => `<p style="margin:0;color:${SLATE};">${esc(t)}</p>`;
const facts = (rows: [string, string][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:26px;">${rows.map(([k, v]) =>
  `<tr><td style="padding:14px 0;border-top:1px solid ${LINE};${FONT}font-size:15px;color:${SLATE};">${esc(k)}</td><td align="right" style="padding:14px 0;border-top:1px solid ${LINE};${FONT}font-size:15px;font-weight:600;color:${NAVY};">${esc(v)}</td></tr>`).join('')}</table>`;

/** Goes out before payment, so it only accepts the locked view of a lead. */
export function newLeadEmail(lead: LockedLead, client: User, setupUrl?: string): Mail {
  const first = client.name.split(' ')[0];
  return {
    subject: `New appointment: ${lead.first_name} in ${place(lead)}`,
    html: layout({
      picture: true, preview: 'The call recording is ready. Listen before you decide.',
      title: `${lead.first_name} in ${lead.city} wants a roof inspection`,
      body: `${p(`Hi ${first}, we just booked a new appointment for you. Listen to the call, then unlock the lead to get the full name, phone number and address.`)}
        ${facts([['Appointment', longWhen(lead.appt_at, lead.timezone)], ['City', place(lead)], ['Price to unlock', money(lead.price_cents)]])}`,
      button: 'Listen to the call', url: setupUrl ?? `${config.baseUrl}/client/leads/${lead.id}`,
      after: setupUrl ? 'This is your first lead, so you will choose a password first.' : '',
    }),
  };
}
export const inviteEmail = (user: User, url: string): Mail => ({
  subject: 'Set up your ThinkerCall portal',
  html: layout({
    preview: 'Choose a password to get started.', title: `Welcome, ${user.name.split(' ')[0]}`,
    body: p(user.role === 'rep' ? 'Your account is ready. Use it to submit the leads you book and see how each one turns out.' : 'Your account is ready. Your appointments, call recordings and jobs will all be in one place.'),
    button: 'Choose a password', url, after: 'This link works once and expires in 14 days.',
  }),
});
export const resetEmail = (url: string): Mail => ({
  subject: 'Reset your ThinkerCall password',
  html: layout({ preview: 'Choose a new password.', title: 'Choose a new password', body: p('Use the button below to set a new password for the portal.'), button: 'Set a new password', url, after: 'If you did not ask for this, you can ignore this email.' }),
});
export const unlockedEmail = (lead: { first_name: string; id: string }): Mail => ({
  subject: `${lead.first_name}'s details are unlocked`,
  html: layout({ preview: 'Name, address and phone number are ready.', title: `${lead.first_name}'s details are unlocked`, body: p('Thank you, your payment has been received. The full name, address, phone number and uncut recording are now in your portal.'), button: 'Open the lead', url: `${config.baseUrl}/client/leads/${lead.id}` }),
});
export const adminEmail = (title: string, message: string, url: string): Mail => ({ subject: title, html: layout({ preview: message, title, body: p(message), button: 'Open in the portal', url }) });

/** Every email is saved. Without RESEND_API_KEY it is only saved, and the admin can read it under Emails. */
export async function send(to: string, { subject, html }: Mail) {
  const [saved] = (await must(service().from('emails').insert({ to_email: to, subject, html, status: config.resendKey ? 'sending' : 'not sent' }).select('id')))!;
  const update = (change: Record<string, string>) => must(service().from('emails').update(change).eq('id', saved.id));
  if (!config.resendKey) return 'not sent';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${config.resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: config.mailFrom, to: [to], subject, html }),
    });
    if (!r.ok) throw new Error(`Resend answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
    // Delivered, so the saved copy no longer needs its one-time password link.
    await update({ status: 'sent', html: html.replace(/\/password\/[\w-]+/g, '/login') });
    return 'sent';
  } catch (e) {
    await update({ status: 'failed', error: e instanceof Error ? e.message : String(e) });
    return 'failed';
  }
}
export async function notifyAdmins(mail: Mail) {
  const admins = await must(service().from('profiles').select('email').eq('role', 'admin').eq('active', true));
  await Promise.all((admins ?? []).map((a) => send(a.email, mail)));
}
