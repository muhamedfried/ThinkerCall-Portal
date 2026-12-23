const env = process.env;
export const config = {
  supabaseUrl: (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, ''),
  supabaseKey: env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '',
  supabaseSecret: env.SUPABASE_SECRET_KEY || '',
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  adminEmail: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
  resendKey: env.RESEND_API_KEY || '',
  mailFrom: env.MAIL_FROM || 'ThinkerCall <leads@thinkercall.com>',
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',
  calendarTokenEncryptionKey: env.CALENDAR_TOKEN_ENCRYPTION_KEY || '',
};
export const connected = Boolean(config.supabaseUrl && config.supabaseKey && config.supabaseSecret);
export const secureCookies = env.NODE_ENV === 'production' || config.baseUrl.startsWith('https://');
/** The login cookie. Page scripts cannot read it. */
export const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: secureCookies, path: '/' };
