// Teste de fumaça do frontend montado (packages/web/dist): serve os arquivos, abre no Chrome instalado, passa pelas
// vistas Planta, Fiadas e 3D, abre as pendências e troca de exemplo. Falha em qualquer erro da página.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
const dist = join(dirname(fileURLToPath(import.meta.url)), 'dist');
const TIPOS = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json'};
const srv = createServer(async (req, res) => {
  const p = join(dist, decodeURIComponent((req.url || '/').split('?')[0]).replace(/\/$/, '/index.html'));
  try { res.writeHead(200, {'content-type': TIPOS[extname(p)] || 'application/octet-stream'}); res.end(await readFile(p)); } catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const b = await chromium.launch({channel: 'chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
const pg = await b.newPage({viewport: {width: 1440, height: 900}}), erros = [];
pg.on('pageerror', e => erros.push(String(e)));
pg.on('console', m => { if (m.type() === 'error') erros.push('console: ' + m.text()); });
await pg.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
const passo = async (nome, fn) => { try { await fn(); } catch (e) { erros.push(`${nome}: ${e.message.split('\n')[0]}`); } };
await pg.goto(url); await pg.waitForTimeout(800);
await passo('planta', async () => { await pg.locator('[aria-label="Parede P5"] rect').first().click(); await pg.getByRole('heading', {name: 'Parede P5'}).waitFor({timeout: 3000}); });
await passo('fiadas', async () => { await pg.keyboard.press('f'); await pg.getByText('Fiada 1 de 14').waitFor({timeout: 3000}); await pg.keyboard.press('PageUp'); await pg.getByText('Fiada 2 de 14').waitFor({timeout: 3000}); });
await passo('3d', async () => { await pg.keyboard.press('Escape'); await pg.keyboard.press('3'); await pg.locator('.tres canvas').waitFor({timeout: 5000}); await pg.getByRole('radio', {name: 'Opacos'}).click(); });
await passo('pendências', async () => { await pg.locator('.bt-pend').click(); await pg.getByRole('dialog').waitFor({timeout: 3000}); await pg.getByRole('button', {name: 'Fechar'}).click(); });
await passo('exemplo', async () => { await pg.selectOption('select[aria-label="Abrir um exemplo"]', 'sobrado-blb39'); await pg.getByText('Tipo ×2').first().waitFor({timeout: 5000}).catch(async () => { await pg.keyboard.press('p'); await pg.getByText('Tipo ×2').first().waitFor({timeout: 3000}); }); });
await b.close(); srv.close();
const reais = erros.filter(e => !/fonts\.googleapis|ERR_FAILED/.test(e));
if (reais.length) { console.error('falhou:\n' + reais.join('\n')); process.exit(1); }
console.log('fumaça do frontend: ok (planta, fiadas, 3D, pendências, exemplo)');
