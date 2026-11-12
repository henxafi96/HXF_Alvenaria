// Fumaça da nuvem (etapa 3): monta a interface apontando para um Supabase falso (supabase/test/servidor-falso.mjs, com
// o SQL da migração em PGlite) e passa, em navegadores separados, pelo fluxo de um escritório: conta e organização,
// gravar na nuvem, convite por link, segundo usuário abrindo e gravando, conflito de versão, sessão única por conta,
// histórico com restauração e licença vencida. Falha em qualquer erro da página.
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {extname, join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {servidorFalso, CHAVE_ANON} from '../../supabase/test/servidor-falso.mjs';

const aqui = dirname(fileURLToPath(import.meta.url)), dist = join(aqui, 'dist-nuvem');
const supa = await servidorFalso(0);
execFileSync(process.execPath, [join(aqui, '../../node_modules/vite/bin/vite.js'), 'build', '--outDir', 'dist-nuvem', '--emptyOutDir', '--logLevel', 'error'],
  {cwd: aqui, stdio: 'inherit', env: {...process.env, VITE_SUPABASE_URL: supa.url, VITE_SUPABASE_ANON_KEY: CHAVE_ANON}});
const TIPOS = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json'};
const web = createServer(async (req, res) => {
  const p = join(dist, decodeURIComponent((req.url || '/').split('?')[0]).replace(/\/$/, '/index.html'));
  try { res.writeHead(200, {'content-type': TIPOS[extname(p)] || 'application/octet-stream'}); res.end(await readFile(p)); } catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://localhost:${web.address().port}/`;
const b = await chromium.launch({channel: 'chrome', args: ['--no-sandbox']});
const erros = [], feitos = [];
let ana, beto;
async function navegador(nome) {
  const ctx = await b.newContext({viewport: {width: 1440, height: 900}});
  const pg = await ctx.newPage();
  pg.on('pageerror', e => erros.push(`${nome}: ${e}`));
  // respostas 400 do banco (conflito, sessão) são esperadas; ERR_FAILED = fontes externas bloqueadas abaixo
  // respostas 400 do banco (conflito, sessão) são esperadas e tratadas na tela
  pg.on('console', m => { if (m.type() === 'error' && !/status of 40\d|net::ERR_FAILED/.test(m.text())) erros.push(`${nome} console: ${m.text()}`); });
  await pg.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  pg.on('dialog', d => d.accept());
  return pg;
}
const passo = async (nome, fn) => { try { await fn(); feitos.push(nome); } catch (e) { erros.push(`${nome}: ${e.message.split('\n')[0]}`); if (process.env.FUMACA_FOTOS) for (const [i, p] of [ana, beto].entries()) await p?.screenshot({path: `${process.env.FUMACA_FOTOS}/${feitos.length + erros.length}-${i}.png`}).catch(() => {}); } };
const foto = (pg, nome) => process.env.FUMACA_FOTOS ? pg.screenshot({path: `${process.env.FUMACA_FOTOS}/${nome}.png`}) : null;
const nuvem = pg => pg.getByRole('button', {name: 'Conta e projetos na nuvem'});
const estado = async (pg, txt) => { await nuvem(pg).filter({hasText: txt}).waitFor({timeout: 5000}); };
const criarConta = async (pg, email) => {
  await pg.getByRole('button', {name: 'Criar conta'}).click();
  await pg.getByLabel('E-mail').fill(email); await pg.getByLabel('Senha').fill('senha-forte-123');
  await pg.locator('form.form-nuvem button[type=submit]').click();
};
const exemplo = (pg, v) => pg.getByLabel('Abrir um exemplo').selectOption(v);
const salvar = pg => pg.locator('header').getByRole('button', {name: 'Salvar'}).click();

ana = await navegador('Ana'); beto = await navegador('Beto');
let link = '';
await passo('conta e organização', async () => {
  await ana.goto(url); await nuvem(ana).click();
  await criarConta(ana, 'ana@escritorio.com.br');
  await ana.getByLabel('Nome do escritório').fill('Escritório Ana'); await ana.getByRole('button', {name: 'Criar organização'}).click();
  await ana.getByText('Período de teste: 14 dia(s)').waitFor({timeout: 5000});
});
await passo('gravar na nuvem', async () => {
  await ana.getByRole('button', {name: 'Gravar na nuvem'}).click();
  await estado(ana, 'v1 · gravado');
  await ana.locator('.dialogo.nuvem tbody tr').first().getByText('1', {exact: true}).waitFor({timeout: 5000});
});
await passo('convite (sem assento, depois com assento liberado pelo administrador)', async () => {
  await ana.getByRole('button', {name: 'Equipe', exact: true}).click();
  if (!await ana.getByRole('button', {name: 'Gerar convite'}).isDisabled()) throw new Error('convite deveria estar bloqueado com 1 assento');
  await supa.banco.admin(`update public.organizacoes set assentos = 2`);
  await ana.getByRole('button', {name: 'Projetos', exact: true}).click(); await ana.getByRole('button', {name: 'Equipe', exact: true}).click();
  await ana.getByRole('dialog').getByLabel('E-mail').fill('beto@escritorio.com.br');
  await ana.getByRole('button', {name: 'Gerar convite'}).click();
  link = await ana.locator('.aviso.ok input').inputValue(); await foto(ana, 'equipe');
  if (!link.includes('?convite=')) throw new Error('link de convite: ' + link);
  await ana.getByRole('button', {name: 'Fechar', exact: true}).click();
});
await passo('segundo usuário aceita o convite, abre e grava', async () => {
  await beto.goto(link);
  await beto.getByText('Você recebeu um convite').waitFor({timeout: 5000});
  await criarConta(beto, 'beto@escritorio.com.br');
  await beto.getByRole('button', {name: 'Aceitar convite'}).click();
  await beto.getByText('Convite aceito').waitFor({timeout: 5000});
  await beto.getByRole('button', {name: 'Projetos', exact: true}).click(); await beto.locator('.dialogo.nuvem tbody tr').first().waitFor(); await foto(beto, 'projetos');
  await beto.getByRole('button', {name: 'Projetos', exact: true}).click();
  await beto.getByRole('button', {name: 'Abrir', exact: true}).click();
  await estado(beto, 'v1 · gravado');
  await exemplo(beto, 'sobrado-blb39'); await estado(beto, 'não gravado');
  await salvar(beto); await estado(beto, 'v2 · gravado');
});
await passo('conflito de versão', async () => {
  await exemplo(ana, 'vazio'); await estado(ana, 'v1 · não gravado');
  await salvar(ana);
  await ana.getByText('Outra pessoa gravou este projeto depois da sua cópia. A versão atual é a 2').waitFor({timeout: 5000}); await foto(ana, 'conflito');
  await ana.getByRole('button', {name: 'Abrir a versão mais nova'}).click();
  await estado(ana, 'v2 · gravado');
});
await passo('sessão única por conta', async () => {
  const outro = await navegador('Ana no notebook');
  await outro.goto(url); await nuvem(outro).click();
  await outro.getByLabel('E-mail').fill('ana@escritorio.com.br'); await outro.getByLabel('Senha').fill('senha-forte-123');
  await outro.locator('form.form-nuvem button[type=submit]').click();
  await outro.getByText('Escritório Ana').first().waitFor({timeout: 5000});
  await exemplo(ana, 'casa-29'); await salvar(ana);
  await ana.getByText('Sua conta entrou em outro dispositivo').waitFor({timeout: 5000});
  await ana.getByRole('button', {name: 'Usar a conta aqui'}).click();
  await salvar(ana); await estado(ana, 'v3 · gravado');
});
await passo('histórico e restauração', async () => {
  await nuvem(ana).click(); await ana.getByRole('button', {name: 'Histórico', exact: true}).click();
  const linhas = ana.locator('.dialogo.nuvem tbody tr');
  await linhas.nth(2).waitFor({timeout: 5000});
  await linhas.filter({has: ana.getByRole('cell', {name: '1', exact: true})}).getByRole('button', {name: 'Restaurar'}).click();
  await estado(ana, 'v4 · gravado'); await nuvem(ana).click(); await ana.getByRole('button', {name: 'Histórico', exact: true}).click(); await ana.waitForTimeout(400); await foto(ana, 'historico');
});
await passo('licença vencida: só leitura', async () => {
  await supa.banco.admin(`update public.organizacoes set teste_ate = now() - interval '1 day'`);
  await beto.reload(); await nuvem(beto).click();
  await beto.getByText('Licença vencida: somente leitura').waitFor({timeout: 5000});
  if (!await beto.locator('header').getByRole('button', {name: 'Salvar'}).isDisabled()) throw new Error('Salvar deveria ficar desativado');
});

await b.close(); web.close(); await supa.fechar();
if (erros.length) { console.error('fumaça da nuvem falhou:\n' + erros.join('\n')); process.exit(1); }
console.log(`fumaça da nuvem: ok (${feitos.join(', ')})`);
