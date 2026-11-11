// Teste de fumaça do protótipo montado: abre prototipo/dist/index.html no Chrome instalado, carrega o exemplo,
// percorre as abas e falha se a página lançar qualquer erro. Uso: npm run fumaca (depois de build:prototipo).
import {chromium} from 'playwright-core';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
const html = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.html');
const b = await chromium.launch({channel: 'chrome', args: ['--no-sandbox']});
const pg = await b.newPage({viewport: {width: 1400, height: 900}}), erros = [];
pg.on('pageerror', e => erros.push(String(e)));
pg.on('dialog', d => d.accept());
await pg.route('**/three.min.js', r => r.fulfill({body: '', contentType: 'text/javascript'})); // sem rede: o 3D fica de fora
await pg.goto('file://' + html);
const globais = await pg.evaluate(() => [typeof paginate, typeof calcStructure, typeof concAll, typeof fundAll]);
if (globais.some(t => t !== 'function')) erros.push('motor não exposto à interface: ' + globais.join(', '));
await pg.getByText('Exemplo', {exact: true}).click(); await pg.waitForTimeout(1000);
for (const aba of ['Planta', 'Elevações', 'Alvenaria', 'Concreto', 'Fundações', 'Quantitativo', 'Configuração']) {
  await pg.getByText(aba, {exact: true}).first().click(); await pg.waitForTimeout(600);
  const n = (await pg.innerText('body')).length;
  if (n < 500) erros.push(`aba ${aba} quase vazia (${n} caracteres)`);
}
await b.close();
if (erros.length) { console.error('falhou:\n' + erros.join('\n')); process.exit(1); }
console.log('fumaça: ok (7 abas, sem erros)');
