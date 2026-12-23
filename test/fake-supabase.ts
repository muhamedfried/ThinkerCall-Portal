/**
 * Stands in for Supabase when testing: logins and files are pretend, but the data goes through a real Postgres
 * database with schema.sql in it, as the role and person who asked. So the real access rules are what gets tested.
 */
import crypto from 'node:crypto';
import http from 'node:http';
import pg from 'pg';

pg.types.setTypeParser(1114, (v) => v.replace(' ', 'T')); pg.types.setTypeParser(1082, (v) => v); pg.types.setTypeParser(1184, (v) => v); pg.types.setTypeParser(20, Number);
const q = (name: string) => `"${name.replace(/"/g, '')}"`;
const b64 = (v: unknown) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
export const files = new Map<string, Buffer>();

export async function start(port: number, database: string, keys: { publishable: string; secret: string }) {
  const pool = new pg.Pool({ connectionString: database, max: 8 });
  const passwords = new Map<string, string>(), refresh = new Map<string, string>(), secret = crypto.randomBytes(32);
  const sign = (sub: string) => { const now = Math.floor(Date.now() / 1000), h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, session_id: crypto.randomUUID() })}`; return `${h}.${crypto.createHmac('sha256', secret).update(h).digest('base64url')}`; };
  const verify = (jwt: string) => { const [h, p, s] = jwt.split('.'); return s && crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url') === s ? JSON.parse(Buffer.from(p, 'base64url').toString()) : null; };
  const userOf = async (id: string) => { const r = await pool.query('select id, email from auth.users where id=$1', [id]); return r.rows[0] && { ...r.rows[0], aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' }; };

  async function rest(url: URL, method: string, headers: http.IncomingHttpHeaders, body: string, claims: Record<string, unknown>) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(claims)]);
      await c.query(`set local role ${claims.role}`);
      const target = url.pathname.replace('/rest/v1/', ''), args: unknown[] = [], add = (v: unknown) => `$${args.push(v)}`;
      const where: string[] = [];
      for (const [k, v] of url.searchParams) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
        const [, op, value] = /^(\w+)\.([\s\S]*)$/.exec(v)!;
        const sql = { eq: '=', neq: '<>', gt: '>' }[op];
        if (sql) where.push(`t.${q(k)}${sql}${add(value)}`);
        else if (op === 'is') where.push(`t.${q(k)} is null`);
        else if (op === 'in') { const list = value.slice(1, -1).split(',').filter(Boolean).map((x) => x.replace(/^"|"$/g, '')); where.push(`t.${q(k)}::text = any(${add(list)})`); } else throw new Error(`fake Supabase does not know ${op}`);
      }
      const filter = where.length ? ` where ${where.join(' and ')}` : '';
      const FK: Record<string, string> = { lead_details: 'r.lead_id=t.id', lead_recordings: 'r.lead_id=t.id', leads_client_id_fkey: 'r.id=t.client_id', leads_rep_id_fkey: 'r.id=t.rep_id', events_user_id_fkey: 'r.id=t.user_id' };
      const columns = (list: string) => (list || '*').match(/[^,(]+(\([^)]*\))?/g)!.map((part) => {
        const m = /^(?:(\w+):)?(\w+)(?:!(\w+))?\(([^)]*)\)$/.exec(part);
        if (!m) return part === '*' ? 't.*' : `t.${q(part)}`;
        return `(select row_to_json(x) from (select ${m[4] === '*' ? 'r.*' : m[4].split(',').map((x) => `r.${q(x)}`).join(',')} from public.${q(m[2])} r where ${FK[m[3] ?? m[2]]}) x) as ${q(m[1] ?? m[2])}`;
      }).join(',');
      const order = url.searchParams.get('order'), page = (order ? ` order by ${order.split(',').map((o) => { const [n, d] = o.split('.'); return `t.${q(n)} ${d === 'desc' ? 'desc' : 'asc'}`; }).join(',')}` : '') + ` limit ${Math.min(1000, Number(url.searchParams.get('limit') ?? 1000))} offset ${Number(url.searchParams.get('offset') ?? 0)}`;
      const picked = columns(url.searchParams.get('select') ?? '');
      let data: unknown = null;
      if (target.startsWith('rpc/')) {
        const name = target.slice(4), given = JSON.parse(body || '{}');
        const f = (await c.query("select proretset, prorettype::regtype::text as type, proargnames, array(select x::regtype::text from unnest(proargtypes) x) as types from pg_proc where pronamespace='public'::regnamespace and proname=$1", [name])).rows[0];
        const list = Object.entries(given).map(([k, v]) => `${q(k)} => ${add(v)}::${f.types[f.proargnames.indexOf(k)]}`).join(',');
        const r = await c.query(`select * from public.${q(name)}(${list}) t${f.proretset ? page : ''}`, args);
        data = f.proretset ? r.rows : f.type === 'void' ? null : Object.values(r.rows[0])[0];
      } else if (method === 'GET') data = (await c.query(`select ${picked} from public.${q(target)} t${filter}${page}`, args)).rows;
      else {
        const rows = body ? [JSON.parse(body)].flat() : [], keysOf = rows[0] ? Object.keys(rows[0]) : [], back = String(headers.prefer).includes('return=representation');
        let sql = '';
        if (method === 'POST') {
          const upsert = String(headers.prefer).includes('merge-duplicates') ? ` on conflict (${{ settings: 'key', lead_recordings: 'lead_id' }[target]}) do update set ${keysOf.map((k) => `${q(k)}=excluded.${q(k)}`).join(',')}` : '';
          sql = `insert into public.${q(target)} as t (${keysOf.map(q).join(',')}) select ${keysOf.map(q).join(',')} from json_populate_recordset(null::public.${q(target)},${add(JSON.stringify(rows))})${upsert}`;
        } else if (method === 'PATCH') sql = `update public.${q(target)} t set ${keysOf.map((k) => `${q(k)}=n.${q(k)}`).join(',')} from json_populate_record(null::public.${q(target)},${add(JSON.stringify(rows[0]))}) n${filter}`;
        else sql = `delete from public.${q(target)} t${filter}`;
        const r = await c.query(sql + (back ? ` returning ${picked}` : ''), args);
        data = back ? r.rows : undefined;
      }
      await c.query('commit');
      return { status: data === undefined ? 204 : 200, data };
    } catch (e) {
      await c.query('rollback');
      return { status: 400, data: { message: (e as Error).message, code: (e as { code?: string }).code ?? 'FAKE', details: null, hint: null } };
    } finally { c.release(); }
  }

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const x of req) chunks.push(x);
    const raw = Buffer.concat(chunks), url = new URL(req.url!, 'http://x'), path = url.pathname, method = req.method!;
    const reply = (status: number, data?: unknown, headers: http.OutgoingHttpHeaders = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(data === undefined ? '' : Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
    const fail = (status: number, code: string) => reply(status, { code, error_code: code, msg: code, message: code }, { 'x-supabase-api-version': '2024-01-01' });
    try {
      const key = String(req.headers.apikey ?? ''), token = String(req.headers.authorization ?? '').replace('Bearer ', '');
      const boss = key === keys.secret, claims = boss ? { role: 'service_role' } : verify(token) ?? { role: 'anon' }, json = () => JSON.parse(raw.toString() || '{}');
      if (path.startsWith('/storage/v1/object/sign/') && method === 'GET') {
        const name = path.slice('/storage/v1/object/sign/recordings/'.length), file = files.get(name);
        if (!file || url.searchParams.get('token') !== crypto.createHmac('sha256', secret).update(name).digest('hex')) return fail(400, 'InvalidSignature');
        const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
        if (!r) return reply(200, file, { 'content-length': file.length });
        const from = Number(r[1] || 0), to = Math.min(file.length - 1, Number(r[2] || file.length - 1));
        return reply(206, file.subarray(from, to + 1), { 'content-length': to - from + 1, 'content-range': `bytes ${from}-${to}/${file.length}` });
      }
      if (!boss && key !== keys.publishable) return fail(401, 'no_api_key');
      if (path.startsWith('/rest/v1/')) { const r = await rest(url, method, req.headers, raw.toString(), claims); return reply(r.status, r.data); }
      if (path.startsWith('/storage/v1/')) {
        if (!boss) return fail(400, 'AccessDenied');
        const name = path.replace(/^\/storage\/v1\/object\/(sign\/)?recordings\//, '');
        if (path === '/storage/v1/object/list/recordings') { const p = `${json().prefix}/`; return reply(200, [...files.keys()].filter((k) => k.startsWith(p)).map((k) => ({ name: k.slice(p.length) }))); }
        if (path === '/storage/v1/object/recordings' && method === 'DELETE') { for (const n of json().prefixes) files.delete(n); return reply(200, []); }
        if (path.includes('/object/sign/')) return files.has(name) ? reply(200, { signedURL: `/object/sign/recordings/${name}?token=${crypto.createHmac('sha256', secret).update(name).digest('hex')}` }) : fail(400, 'NoSuchKey');
        if (method === 'POST') { files.set(name, raw); return reply(200, { Key: name, Id: name }); }
        return files.has(name) ? reply(200, files.get(name)) : fail(400, 'NoSuchKey');
      }
      if (path === '/auth/v1/token') {
        const { email, password, refresh_token } = json();
        const id = refresh_token ? refresh.get(refresh_token) : (await pool.query('select id from auth.users where email=$1', [email])).rows[0]?.id;
        if (!id || (!refresh_token && (!password || passwords.get(id) !== password))) return fail(400, 'invalid_credentials');
        const next = crypto.randomUUID(); refresh.set(next, id);
        return reply(200, { access_token: sign(id), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: next, user: await userOf(id) });
      }
      if (path === '/auth/v1/user') { const u = claims.sub && (await userOf(claims.sub)); return u ? reply(200, u) : fail(403, 'bad_jwt'); }
      if (path === '/auth/v1/logout') return reply(204);
      if (path.startsWith('/auth/v1/admin/users') && boss) {
        const id = path.split('/')[5], body = json();
        if (method === 'POST') {
          if ((await pool.query('select 1 from auth.users where email=$1', [body.email])).rowCount) return fail(422, 'email_exists');
          const made = (await pool.query('insert into auth.users (email) values ($1) returning id', [body.email])).rows[0].id;
          if (body.password) passwords.set(made, body.password);
          return reply(200, await userOf(made));
        }
        if (method === 'DELETE') { await pool.query('delete from auth.users where id=$1', [id]); return reply(200, {}); }
        if (body.password) passwords.set(id, body.password);
        if (body.email) await pool.query('update auth.users set email=$2 where id=$1', [id, body.email]);
        return reply(200, await userOf(id));
      }
      return fail(404, `not_faked ${method} ${path}`);
    } catch (e) { console.error('fake Supabase', method, path, e); return fail(500, 'fake_error'); }
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  return { close: async () => { server.close(); server.closeAllConnections(); await pool.end(); } };
}
