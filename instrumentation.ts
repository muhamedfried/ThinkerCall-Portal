/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { config, connected } = await import('./lib/config.ts');
  if (!connected) return console.log('\nSupabase is not connected yet. Add its three values to .env.local, as .env.example shows.\n');
  try {
    const { must, service } = await import('./lib/db.ts');
    const { issueToken } = await import('./lib/passwords.ts');
    const { createLogin, saveProfile } = await import('./lib/accounts.ts');
    const { resumeQueue } = await import('./lib/audio.ts');
    if (config.adminEmail) {
      const admin = await must(service().from('profiles').select('id, role, password_set').eq('email', config.adminEmail).maybeSingle());
      const id = admin?.id ?? (await createLogin(config.adminEmail, (userId) => saveProfile({ id: userId, role: 'admin', name: 'Admin', email: config.adminEmail })));
      if (!admin || (admin.role === 'admin' && !admin.password_set)) console.log(`\nChoose your admin password here: ${config.baseUrl}/password/${await issueToken(id)}\n`);
    }
    await resumeQueue();
  } catch (e) {
    console.error('\nSupabase could not be used. Check the values in .env.local, and that schema.sql has been run.\n', e instanceof Error ? e.message : e, '\n');
  }
}
