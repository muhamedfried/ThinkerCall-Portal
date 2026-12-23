# ThinkerCall portal

One login for reps, clients and admins. Built with Next.js.

## Start it on your computer

You need [Node.js](https://nodejs.org) 22.18 or newer and a new [Supabase](https://supabase.com) project.

1. In Supabase, open the SQL Editor. For a new project, run `supabase/schema.sql` once. For this existing project, run `supabase/migrations/20261222_lead_timezones_and_rep_edits.sql`, `supabase/migrations/20261223_clear_inferred_legacy_timezones.sql`, and `supabase/migrations/20261224_google_calendar.sql` in order. Then run `supabase/check.sql`, which should end with "All checks passed".
2. In Supabase, turn off new sign-ups under Authentication. You invite everyone from the portal.
3. Configure `.env.local` with `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `ADMIN_EMAIL`. If the file is missing, copy `.env.example` to `.env.local` first. Keep `SUPABASE_SECRET_KEY` private; it is only used by the server.
4. Open this folder in VS Code, then in its terminal:

```
npm install
npm run dev
```

## Deploy to production

Deploy this as a Node.js Next.js app (Node.js 22.18 or newer), using `npm run build` and `npm start`. Production login uses Supabase Auth on the server; it is not a front-end-only login.

Set these in your hosting provider's environment settings, not in GitHub:

- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `ADMIN_EMAIL`
- `BASE_URL` set to the deployed site's full HTTPS origin, such as `https://portal.example.com`
- `RESEND_API_KEY` and a verified `MAIL_FROM` address to send email; without these, invite and lead emails are available under Admin > Emails for manual sharing
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `CALENDAR_TOKEN_ENCRYPTION_KEY` for Google Calendar

In Google Cloud, publish the OAuth consent screen (do not leave the app in Testing) and add `${BASE_URL}/api/calendar/google/callback` as an authorized redirect URI. Each client must connect their own calendar. Turn off public sign-ups in Supabase Auth; create users from the Admin portal.

On the first start, use the one-time admin password setup link printed in the private server logs. Restrict log access and do not share that link.

The `test/` folder and `npm test` / `npm run test:flow` scripts are for developer verification only. They are not run by `npm start` and do not put the deployed site into a testing mode.

## Connect client Google Calendars

The client portal has a month calendar. When a rep lead is approved and sent, or a client adds their own lead, the appointment is added to that client's connected Google Calendar. Events are 30 minutes and use the lead's selected time zone. The calendar event contains only the first name, city, and a link back to the portal.

1. In Google Cloud Console, enable the Google Calendar API and configure the OAuth consent screen. For an app in Testing mode, add each client as a test user.
2. Create an OAuth client ID for a **Web application**. Add this exact redirect URI under Authorized redirect URIs: `${BASE_URL}/api/calendar/google/callback` (for local development, `http://localhost:3000/api/calendar/google/callback`).
3. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to `.env.local`. Generate `CALENDAR_TOKEN_ENCRYPTION_KEY` with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` and add the output to `.env.local`. Never share or publish these values.
4. Restart the portal. Each client opens **Calendar** and selects **Connect Google Calendar**, then approves access with their own Google account.

The Google OAuth client secret and encryption key stay on the server. Google OAuth apps left in Testing mode may have refresh tokens expire after seven days; publish the consent screen for ongoing use. Disconnecting removes portal access but leaves existing events in the client's Google Calendar.

The terminal prints a one-time link for choosing your admin password. After that, open http://localhost:3000. Use the Admin area to create client and rep accounts; each invite gets a one-time password setup link. Admins can also set or reset a client's password from that client's page, or a rep's password from the rep's Manage section. Passwords cannot be viewed again after saving, so share them securely.

## How a lead moves

1. A rep submits it. Only the admin and that rep can see it.
   The rep selects the appointment's time zone (EST, PST, CST or MST) and can edit the lead for ten minutes, unless recording/review has begun. Older leads without a recorded zone remain marked as unknown.
2. The admin adds the recording. The portal finds the address, phone number and last name and bleeps them.
3. The admin listens, fixes bleeps, types the price and submits. The client gets an email.
4. The client listens and presses **Pay and unlock**. Until Stripe is connected, they see the payment instructions from Settings, and the admin presses **Mark as paid**.
5. The details and the uncut recording open, and the client runs the job.

The first recording downloads the speech model, a few hundred MB, so it takes longer. It runs on the computer the portal runs on, so finding private details does not send calls to an AI company. The recordings themselves are stored in your Supabase project, in a private folder.

## Where things are

| Folder | What is in it |
| --- | --- |
| `app` | Pages, by role: `rep`, `client`, `admin`. `app/actions` holds everything a form can do |
| `components` | Shared pieces of the pages |
| `lib/leads.ts` | What a client's page receives (`forClient`) |
| `lib/censor.ts` | Finds private details in the words of a call |
| `lib/audio.ts` | Makes the bleeped copy |
| `supabase` | The database: tables, and the rules for who can see what |
| `proxy.ts` | Keeps people logged in |

## Adding Stripe later

In `app/actions/client.ts`, `askToUnlock` marks where to send the client to Stripe. Stripe's payment webhook then calls the database function `unlock_lead` with the secret key, the same function as **Mark as paid**.

## Checks

`npm test` checks the bleep rules. `npm run build` and then `npm run test:flow` walk through the whole portal, including that a locked client never receives private details. That one needs a Postgres server used only for testing, and stands in for Supabase's logins and file storage.
