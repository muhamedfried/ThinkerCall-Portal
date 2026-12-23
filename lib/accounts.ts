import { must, service, type Role } from './db.ts';
import { Invalid } from './input.ts';

/** Creates the login in Supabase, then `save` stores who it belongs to. If saving fails, the login is removed again. */
export async function createLogin(email: string, save: (userId: string) => Promise<unknown>, password?: string) {
  const { data, error } = await service().auth.admin.createUser({ email, email_confirm: true, password });
  if (error?.code === 'email_exists') throw new Invalid('Someone already uses that email.');
  if (error) throw new Error(`Login could not be created: ${error.message}`);
  try { await save(data.user.id); } catch (e) { await service().auth.admin.deleteUser(data.user.id); throw e; }
  return data.user.id;
}
export const saveProfile = (p: { id: string; role: Role; name: string; email: string; client_id?: number }) => must(service().from('profiles').insert(p));
