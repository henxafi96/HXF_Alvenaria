/**
 * Supabase falso para a fumaça da interface: responde às rotas de autenticação (/auth/v1) e da API REST (/rest/v1)
 * que o supabase-js usa, sobre o banco da migração em PGlite (supabase-local.mjs). Não é seguro nem completo — o JWT
 * não é assinado e as senhas ficam em memória —: serve só para testar a interface de verdade contra o SQL de verdade.
 *
 * Uso: `const s = await servidorFalso(54329)`; `s.banco.admin(sql)` faz o papel do painel do Supabase; `s.fechar()`.
 */
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {bancoSupabase} from './supabase-local.mjs';

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = claims => `${b64({alg: 'HS256', typ: 'JWT'})}.${b64(claims)}.falso`;
const lerJwt = t => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()); } catch { return null; } };
/** chave anônima no formato do Supabase (role anon) */
export const CHAVE_ANON = jwt({role: 'anon', iss: 'supabase-falso', exp: 4102444800});

export async function servidorFalso(porta = 0) {
  const banco = await bancoSupabase();
  const senhas = new Map(), renovar = new Map();
  const usuarioJson = u => ({id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: new Date().toISOString(),
    app_metadata: {provider: 'email'}, user_metadata: {}, created_at: new Date().toISOString()});
  const sessao = u => {
    const exp = Math.floor(Date.now() / 1000) + 3600, rt = randomUUID();
    renovar.set(rt, u);
    return {access_token: jwt({sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp}), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: rt, user: usuarioJson(u)};
  };
  const quem = req => { const c = lerJwt((req.headers.authorization || '').replace(/^Bearer /, '')); return c?.sub ? {id: c.sub, email: c.email} : null; };

  const srv = createServer(async (req, res) => {
    const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'access-control-expose-headers': '*'};
    const enviar = (st, corpo) => { res.writeHead(st, {...cors, 'content-type': 'application/json'}); res.end(corpo === undefined ? '' : JSON.stringify(corpo)); };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    let txt = ''; for await (const c of req) txt += c;
    const corpo = txt ? JSON.parse(txt) : {};
    const url = new URL(req.url, 'http://x');
    try {
      // ── autenticação ──
      if (url.pathname === '/auth/v1/signup') {
        if (senhas.has(corpo.email)) return enviar(422, {code: 422, error_code: 'user_already_exists', msg: 'User already registered'});
        if ((corpo.password || '').length < 8) return enviar(422, {code: 422, error_code: 'weak_password', msg: 'Password should be at least 8 characters.'});
        const u = await banco.criarUsuario(corpo.email); senhas.set(corpo.email, {u, senha: corpo.password});
        return enviar(200, sessao(u));
      }
      if (url.pathname === '/auth/v1/token') {
        if (url.searchParams.get('grant_type') === 'refresh_token') { const u = renovar.get(corpo.refresh_token); return u ? enviar(200, sessao(u)) : enviar(400, {error: 'invalid_grant', error_description: 'Invalid Refresh Token'}); }
        const r = senhas.get(corpo.email);
        if (!r || r.senha !== corpo.password) return enviar(400, {error: 'invalid_grant', error_code: 'invalid_credentials', error_description: 'Invalid login credentials', msg: 'Invalid login credentials'});
        return enviar(200, sessao(r.u));
      }
      if (url.pathname === '/auth/v1/user') { const u = quem(req); return u ? enviar(200, usuarioJson(u)) : enviar(401, {msg: 'not authenticated'}); }
      if (url.pathname === '/auth/v1/logout') { res.writeHead(204, cors); res.end(); return; }
      if (url.pathname === '/auth/v1/recover') return enviar(200, {});
      // ── API REST (PostgREST) ──
      const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname);
      if (rpc && req.method === 'POST') {
        const ks = Object.keys(corpo), vs = ks.map(k => corpo[k] !== null && typeof corpo[k] === 'object' ? JSON.stringify(corpo[k]) : corpo[k]);
        const [r] = await banco.como(quem(req), `select public.${rpc[1]}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vs);
        return enviar(200, r?.r ?? null);
      }
      const tab = /^\/rest\/v1\/(\w+)$/.exec(url.pathname);
      if (tab && req.method === 'GET') {
        const cols = (url.searchParams.get('select') || '*').split(',').map(c => c.trim()).filter(c => /^[\w*]+$/.test(c));
        const where = [], vals = [];
        let ordem = '';
        for (const [k, v] of url.searchParams) {
          if (k === 'select') continue;
          if (k === 'order') { const [c, d] = v.split('.'); if (/^\w+$/.test(c)) ordem = ` order by ${c} ${d === 'desc' ? 'desc' : 'asc'}`; continue; }
          if (!/^\w+$/.test(k)) continue;
          if (v === 'is.null') where.push(`${k} is null`);
          else if (v.startsWith('eq.')) { vals.push(v.slice(3)); where.push(`${k}::text = $${vals.length}`); }
        }
        return enviar(200, await banco.como(quem(req), `select ${cols.join(', ')} from public.${tab[1]}${where.length ? ' where ' + where.join(' and ') : ''}${ordem}`, vals));
      }
      enviar(404, {message: 'rota não simulada: ' + req.method + ' ' + url.pathname});
    } catch (e) {
      enviar(400, {code: e.code ?? 'P0001', message: e.message, details: e.detail ?? null, hint: e.hint ?? null});
    }
  });
  await new Promise(r => srv.listen(porta, r));
  return {url: `http://localhost:${srv.address().port}`, banco, fechar: () => new Promise(r => srv.close(r))};
}
