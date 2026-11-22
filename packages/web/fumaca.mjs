// Teste de fumaça do frontend montado (packages/web/dist): serve os arquivos, abre no Chrome instalado, passa pelas
// vistas Planta, Fiadas e 3D, lança paredes e uma porta, arrasta uma parede, desfaz, lança radier, bloco e um patamar, abre as pendências e troca de exemplo. Falha em qualquer erro da página.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
const dist = join(dirname(fileURLToPath(import.meta.url)), 'dist');
const TIPOS = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2'};
const srv = createServer(async (req, res) => {
  const p = join(dist, decodeURIComponent((req.url || '/').split('?')[0]).replace(/\/$/, '/index.html'));
  try { res.writeHead(200, {'content-type': TIPOS[extname(p)] || 'application/octet-stream'}); res.end(await readFile(p)); } catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const b = await chromium.launch({channel: 'chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
const pg = await b.newPage({viewport: {width: 1440, height: 900}, acceptDownloads: true}), erros = [];
pg.on('pageerror', e => erros.push(String(e)));
pg.on('console', m => { if (m.type() === 'error') erros.push('console: ' + m.text()); });
await pg.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
const passo = async (nome, fn) => { try { await fn(); } catch (e) { erros.push(`${nome}: ${e.message.split('\n').slice(0, process.env.FUMACA_FOTOS ? 4 : 1).join(' ')}`); if (process.env.FUMACA_FOTOS) await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/${nome}.png`}).catch(() => {}); } };
await pg.goto(url); await pg.waitForTimeout(800);
// fonte embutida: carrega todas as partes (latim, acentos, símbolos) antes dos cliques, para o texto não mudar de largura no meio de um passo
await pg.evaluate(async () => { await document.fonts.load('16px "Saira Variable"', 'AaÁáÇçÕõ×÷·—…▣Ø'); await document.fonts.load('bold 16px "Saira Variable"', 'AaÁáÇç×Ø'); await document.fonts.ready; });
await passo('planta', async () => { await pg.locator('[aria-label="Parede P5"] rect').first().click(); await pg.getByRole('heading', {name: 'Parede P5'}).waitFor({timeout: 3000}); });
// clique em coordenadas da planta (cm)
const tela = (x, y) => pg.evaluate(([x, y]) => { const s = document.querySelector('.desenho svg'), p = s.createSVGPoint(); p.x = x; p.y = y; const q = p.matrixTransform(s.getScreenCTM()); return [q.x, q.y]; }, [x, y]);
const clique = async (x, y) => { const [a, b] = await tela(x, y); await pg.mouse.move(a + 1, b + 1); await pg.mouse.click(a + 1, b + 1); await pg.waitForTimeout(150); };
await passo('lançamento', async () => {
  await pg.keyboard.press('Escape'); await pg.mouse.move(700, 500); await pg.mouse.wheel(0, 250); await pg.waitForTimeout(150);
  await pg.keyboard.press('w'); await clique(600, 0); await clique(750, 0); await clique(750, 450); await pg.keyboard.press('Escape');
  await pg.getByRole('heading', {name: 'Parede PAR002'}).waitFor({timeout: 3000});
  await pg.keyboard.press('d'); await clique(750, 225); await clique(800, 225); // ponta e sentido await pg.getByRole('heading', {name: 'Porta 91 × 220'}).waitFor({timeout: 3000});
  await pg.keyboard.press('Escape');
  const [a, b] = await tela(750, 100), [c] = await tela(780, 100);
  await clique(750, 100); await pg.mouse.move(a, b); await pg.mouse.down(); for (let i = 1; i <= 6; i++) await pg.mouse.move(a + (c - a) * i / 6, b); await pg.mouse.up(); await pg.waitForTimeout(300);
  if (await pg.getByLabel('X inicial (cm)').inputValue() !== '780') throw new Error('arrasto da parede não chegou em x = 780');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  if (await pg.getByLabel('X inicial (cm)').inputValue() !== '750') throw new Error('desfazer não voltou a parede');
  await pg.keyboard.press('Escape');
});
await passo('laje por ambiente', async () => {
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
  await pg.keyboard.press('l'); await clique(450, 120);
  await pg.getByRole('heading', {name: /^Laje L0/}).waitFor({timeout: 3000});
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Control+z'); await pg.keyboard.press('Escape');
});
await passo('fundação e nível', async () => {
  await pg.getByRole('button', {name: 'Fundação', exact: true}).click(); await pg.getByRole('heading', {name: 'Fundação'}).waitFor({timeout: 3000});
  await pg.getByRole('button', {name: 'Radier'}).last().click(); await pg.waitForTimeout(800);
  await pg.keyboard.press('k'); await clique(300, 450); await pg.getByRole('heading', {name: /^Bloco B/}).waitFor({timeout: 3000});
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
  await pg.getByRole('button', {name: 'Térreo', exact: true}).click(); await pg.getByRole('heading', {name: 'Térreo'}).waitFor({timeout: 3000});
  await pg.getByRole('button', {name: '+ Nível intermediário'}).click();
  await pg.keyboard.press('l'); await clique(300, 240); await clique(600, 450); await pg.getByRole('heading', {name: 'Laje L001'}).waitFor({timeout: 3000});
  if (await pg.getByLabel('Nível (face inferior) (cm)').inputValue() !== '140') throw new Error('laje do patamar fora de +140');
  await pg.keyboard.press('Escape');
});
await passo('nomenclatura', async () => {
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
  await pg.getByRole('button', {name: /^Renomear pelo padrão \(PAR001/}).click(); await pg.waitForTimeout(300);
  if (await pg.locator('[aria-label="Parede PAR003"]').count() === 0) throw new Error('paredes não renomeadas pelo padrão');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  if (await pg.locator('[aria-label="Parede P5"]').count() === 0) throw new Error('desfazer não voltou os nomes');
});
await passo('fiadas', async () => { await pg.keyboard.press('f'); await pg.getByText('Fiada 1 de 14', {exact: true}).waitFor({timeout: 3000}); await pg.keyboard.press('PageUp'); await pg.getByText('Fiada 2 de 14', {exact: true}).waitFor({timeout: 3000}); });
await passo('3d', async () => { await pg.keyboard.press('Escape'); await pg.keyboard.press('3'); await pg.locator('.tres canvas').waitFor({timeout: 5000}); await pg.getByRole('radio', {name: 'Opacos'}).click();
  for (const n of ['Vigas, pilares e escadas', 'Fundação']) { await pg.getByLabel(n).uncheck(); await pg.getByLabel(n).check(); }
  await pg.locator('.opcoes3d input[type=range]').fill('5'); await pg.waitForTimeout(200); await pg.locator('.opcoes3d input[type=range]').fill('99'); });
await passo('assistente com planta base', async () => {
  // DXF mínimo em mm: retângulo de 6 000 × 4 500 e um texto
  const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LWPOLYLINE', '8', 'PAREDE', '90', '4', '70', '1', '10', '0', '20', '0', '10', '6000', '20', '0', '10', '6000', '20', '4500', '10', '0', '20', '4500',
    '0', 'TEXT', '8', 'TEXTO', '10', '1000', '20', '2000', '40', '150', '1', 'SALA', '0', 'ENDSEC', '0', 'EOF'].join('\n');
  await pg.selectOption('select[aria-label="Abrir um exemplo"]', 'assistente');
  await pg.getByRole('dialog', {name: 'Novo projeto'}).waitFor({timeout: 3000});
  await pg.getByRole('button', {name: 'Avançar →'}).click();
  await pg.getByRole('button', {name: 'Sobrado'}).click();
  await pg.getByRole('button', {name: 'Avançar →'}).click();
  await pg.setInputFiles('input[aria-label="Arquivo DXF da planta base"]', {name: 'teste.dxf', mimeType: 'application/dxf', buffer: Buffer.from(dxf)});
  await pg.getByText('teste.dxf').waitFor({timeout: 3000});
  if (await pg.getByLabel('Fator (cm por unidade do desenho)').inputValue() !== '0,1') throw new Error('escala do DXF em mm não detectada');
  await pg.getByRole('button', {name: 'Canto inferior esquerdo'}).click();
  await pg.getByRole('button', {name: 'Avançar →'}).click(); await pg.getByRole('button', {name: 'Avançar →'}).click();
  await pg.getByRole('button', {name: 'Criar projeto'}).click();
  await pg.getByRole('button', {name: '1º pavimento'}).waitFor({timeout: 5000});
  await pg.locator('[aria-label="Planta base teste.dxf"]').waitFor({timeout: 3000});
  // parede desenhada pelos vértices da base: de (0, 0) a (600, 0) na planta
  await pg.keyboard.press('w'); await clique(0, 0); await clique(600, 0); await pg.keyboard.press('Escape');
  if (await pg.getByLabel('X final (cm)').inputValue() !== '600') throw new Error('parede não se prendeu ao vértice da planta base');
  await pg.keyboard.press('Escape');
  await pg.selectOption('select[aria-label="Abrir um exemplo"]', 'casa-29'); await pg.waitForTimeout(500);
});
await passo('premissas', async () => {
  await pg.getByRole('button', {name: 'Premissas'}).click(); await pg.getByRole('heading', {name: 'Premissas do projeto'}).waitFor({timeout: 3000});
  const linha = pg.locator('.premissa', {hasText: 'Cobrimento das lajes'}), campo = linha.locator('input');
  await campo.fill('2'); await campo.press('Enter');
  await linha.getByText(/Abaixo do mínimo da classe II/).waitFor({timeout: 3000});
  await linha.getByRole('button', {name: 'Restaurar'}).click();
  // o valor volta depois da nova renderização: espera até 3 s em vez de ler logo após o clique
  for (let t = 0; await campo.inputValue() !== '2,5'; t += 100) { if (t >= 3000) throw new Error('restaurar não voltou o cobrimento para 2,5'); await pg.waitForTimeout(100); }
  await pg.getByRole('button', {name: '← Voltar ao desenho'}).click();
});
await passo('resultados e elevação', async () => {
  await pg.locator('.etapa', {hasText: 'Alvenaria'}).click();
  await pg.getByRole('heading', {name: 'As paredes atendem com bloco de 4 MPa'}).waitFor({timeout: 5000});
  await pg.locator('tr.clicavel').first().click(); await pg.locator('tr.memorial').first().waitFor({timeout: 3000});
  // sugestões de vergas pedem confirmação; cancelar não muda nada
  await pg.getByRole('button', {name: 'Aplicar sugestões de vergas'}).click();
  await pg.getByRole('dialog', {name: 'Confirmar sugestões de vergas'}).waitFor({timeout: 3000});
  await pg.getByRole('button', {name: 'Cancelar'}).click();
  await pg.getByRole('button', {name: 'Aplicar sugestões de vergas'}).waitFor({timeout: 3000});
  await pg.locator('.etapa', {hasText: 'Concreto'}).click(); await pg.getByRole('heading', {name: /elementos de concreto atendem/}).waitFor({timeout: 5000});
  await pg.locator('.etapa', {hasText: 'Fundações'}).click(); await pg.getByRole('heading', {name: 'A fundação ainda não foi lançada'}).waitFor({timeout: 5000});
  await pg.locator('.etapa', {hasText: 'Lançamento'}).click(); await pg.keyboard.press('4');
  await pg.locator('[aria-label="Elevação da parede P1"]').waitFor({timeout: 3000});
  await pg.keyboard.press('1');
});
await passo('entregáveis', async () => {
  await pg.locator('.etapa', {hasText: 'Entregáveis'}).click();
  await pg.getByRole('heading', {name: /impedem a emissão final|Pronto para emitir/}).waitFor({timeout: 5000});
  await pg.locator('[aria-label^="Prévia da prancha 1"]').waitFor({timeout: 5000});
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: /^Baixar PDF/}).click()]);
  const {readFile} = await import('node:fs/promises'), pdf = await readFile(await d.path());
  if (!pdf.subarray(0, 8).toString('latin1').startsWith('%PDF-1.4')) throw new Error('PDF inválido');
  const [x] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'Baixar DXF'}).click()]);
  const dxf = (await readFile(await x.path())).toString('latin1');
  if (!dxf.includes('HXF-BLOCO') || !dxf.trimEnd().endsWith('EOF')) throw new Error('DXF inválido');
  const [l] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'Lista de materiais (.xlsx)'}).click()]);
  const lm = await readFile(await l.path());
  if (lm.readUInt32LE(0) !== 0x04034b50 || !lm.toString('latin1').includes('xl/worksheets/sheet1.xml') || !l.suggestedFilename().endsWith('.xlsx')) throw new Error('lista de materiais inválida');
  const [m] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'Memorial de cálculo (.docx)'}).click()]);
  const mem = (await readFile(await m.path())).toString('utf8');
  if (!mem.includes('word/document.xml') || !mem.includes('1 IDENTIFICAÇÃO E OBJETO') || !m.suggestedFilename().endsWith('.docx')) throw new Error('memorial inválido');
});
await passo('folha própria', async () => {
  // folha A3 mínima: papel, moldura, coluna lateral e um carimbo com rótulos
  const L = [], g = (c, v) => L.push(String(c), String(v));
  const ret = (a, b, c, d) => { g(0, 'LWPOLYLINE'); g(8, 'M'); g(90, 4); g(70, 1); for (const [x, y] of [[a, b], [c, b], [c, d], [a, d]]) { g(10, x); g(20, y); } };
  const txt = (x, y, h, t) => { g(0, 'TEXT'); g(8, 'T'); g(10, x); g(20, y); g(40, h); g(1, t); };
  g(0, 'SECTION'); g(2, 'ENTITIES'); ret(0, 0, 420, 297); ret(25, 10, 410, 287); g(0, 'LINE'); g(8, 'M'); g(10, 330); g(20, 10); g(11, 330); g(21, 287);
  txt(335, 60, 1.5, 'PROJETO:'); txt(337, 55, 3, 'NOME'); txt(382, 30, 1.5, 'FOLHA'); txt(385, 20, 4, '01/05'); g(0, 'ENDSEC'); g(0, 'EOF');
  await pg.getByLabel('Enviar folha em DXF').setInputFiles({name: 'escritorio.dxf', mimeType: 'application/dxf', buffer: Buffer.from(L.join('\n'))});
  await pg.getByText(/campo\(s\) reconhecido\(s\)/).waitFor({timeout: 5000});
  if (await pg.getByLabel('Leiaute da folha').inputValue() !== 'propria') throw new Error('a folha própria não virou o leiaute');
  await pg.locator('[aria-label^="Prévia da prancha 1"]').waitFor({timeout: 5000});
  await pg.getByRole('button', {name: 'Remover a folha própria'}).click();
  await pg.getByText(/campo\(s\) reconhecido\(s\)/).waitFor({state: 'detached', timeout: 5000});
});
await passo('organizar pranchas', async () => {
  // espera o cálculo do worker terminar: o resultado novo reconcilia o arranjo e refaz a árvore no meio dos cliques
  await pg.waitForFunction(() => !document.querySelector('.cab-projeto span')?.textContent?.includes('calculando'), null, {timeout: 30000});
  // viewport na árvore → escala 1:100 → a prancha mostra 1:100; arrastar a viewport na prévia; tirar e incluir de volta
  const vp = pg.locator('.no-vp').first(), nome = (await vp.innerText()).replace(/^▣\s*/, '').split('\n')[0].replace(/\s*1:\d+.*$/, '').trim();
  await vp.click();
  await pg.getByRole('region', {name: 'Viewport selecionada'}).waitFor({timeout: 15000});
  await pg.getByLabel('Escala (de todos os desenhos dela)').selectOption('100');
  await pg.locator('.no-vp', {hasText: '1:100'}).first().waitFor({timeout: 15000});
  const r = pg.locator(`rect[aria-label="Viewport ${nome}"]`); await r.scrollIntoViewIfNeeded(); const b = await r.boundingBox();
  if (!b) throw new Error('viewport sem retângulo na prévia');
  await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await pg.mouse.down(); await pg.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2 + 30, {steps: 4}); await pg.mouse.up();
  await pg.waitForFunction(([n, x]) => { const e = document.querySelector(`rect[aria-label="Viewport ${n}"]`); return e && Math.abs(e.getBoundingClientRect().x - x) > 5; }, [nome, b.x], {timeout: 15000});
  await pg.getByRole('button', {name: 'Tirar da prancha'}).click();
  await pg.getByRole('region', {name: 'Fora das pranchas'}).waitFor({timeout: 15000});
  await pg.getByRole('button', {name: 'Incluir na prancha aberta'}).first().click();
  await pg.getByRole('region', {name: 'Fora das pranchas'}).waitFor({state: 'detached', timeout: 15000});
  await pg.getByRole('button', {name: 'Distribuir automaticamente'}).click();
  await pg.locator('.etapa', {hasText: 'Lançamento'}).click();
});
await passo('pendências', async () => { await pg.locator('.bt-pend').click(); await pg.getByRole('dialog').waitFor({timeout: 15000}); await pg.getByRole('button', {name: 'Fechar'}).click(); });
await passo('exemplo', async () => { await pg.selectOption('select[aria-label="Abrir um exemplo"]', 'sobrado-blc39'); await pg.getByText('Tipo ×2').first().waitFor({timeout: 15000}).catch(async () => { await pg.keyboard.press('1'); await pg.getByText('Tipo ×2').first().waitFor({timeout: 15000}); }); });
await passo('salvar e abrir', async () => {
  // Salvar baixa o projeto (navegador); Abrir projeto lê o arquivo de volta e o título passa a ter o nome do arquivo
  await pg.waitForFunction(() => document.title.endsWith('— HXF Alvenaria') && !document.title.includes('*'), null, {timeout: 5000});
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'Salvar', exact: true}).click()]);
  if (!d.suggestedFilename().endsWith('.hxf.json')) throw new Error('nome do arquivo: ' + d.suggestedFilename());
  const texto = await readFile(await d.path(), 'utf8'), P = JSON.parse(texto);
  if (P.config.family !== 'blc39' || !P.meta.schema || !P.meta.calc) throw new Error('arquivo salvo incompleto');
  P.meta.descricao = 'Sobrado reaberto';
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.getByRole('button', {name: 'Abrir projeto'}).click()]);
  await fc.setFiles({name: 'sobrado.hxf.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(P))});
  await pg.getByText('Sobrado reaberto').first().waitFor({timeout: 5000});
  await pg.waitForFunction(() => document.title === 'sobrado.hxf.json — HXF Alvenaria', null, {timeout: 5000});
});
await passo('quadrante', async () => {
  // planta base com paredes de 15 cm (faces 615 × 465): referência no canto da face + quadrante → eixo a 7,5 × 7,5
  const R = (x1, y1, x2, y2) => [x1, -y1, x2, -y2];
  const seg = [...R(0, 0, 615, 0), ...R(615, 0, 615, 465), ...R(15, 15, 600, 15), ...R(600, 15, 600, 450)];
  const P = {config: {family: '29'}, meta: {descricao: 'Quadrante'}, floors: [{id: 'F1', name: 'Térreo', repeat: 1, walls: [], openings: [], slabs: [], beams: [], stairs: [], grout: [], pillars: [], niveis: [],
    base: {nome: 'b.dxf', unidade: 'cm', camadas: {P: seg}, textos: [], limites: {x0: 0, y0: -465, x1: 615, y1: 0}, escala: 1, origem: {x: 0, y: 0}, ocultas: [], visivel: true}}]};
  await pg.evaluate(p => { localStorage.setItem('hxf-web-projeto', JSON.stringify(p)); localStorage.removeItem('hxf-web-quadrante'); }, P);
  await pg.reload(); await pg.waitForTimeout(800);
  await pg.keyboard.press('a'); await pg.getByLabel('Deslocamento dx (cm)').waitFor({timeout: 5000});
  if (await pg.getByLabel('Deslocamento dx (cm)').inputValue() !== '7,5') throw new Error('deslocamento padrão deveria ser 7,5');
  const par = async (r, q) => { await clique(...r); await clique(...q); };
  await par([0, 0], [5, 5]); await par([615, 0], [610, 5]); await par([615, 465], [610, 460]);
  await pg.keyboard.press('Escape');
  const ws = await pg.evaluate(() => JSON.parse(localStorage.getItem('hxf-web-projeto')).floors[0].walls.map(w => [w.x1, w.y1, w.x2, w.y2].join(',')));
  if (ws.join(' ') !== '7.5,7.5,607.5,7.5 607.5,7.5,607.5,457.5') throw new Error('paredes por quadrante fora do eixo: ' + ws.join(' '));
});
await b.close(); srv.close();
const reais = erros.filter(e => !/ERR_FAILED/.test(e));
if (reais.length) { console.error('falhou:\n' + reais.join('\n')); process.exit(1); }
console.log('fumaça do frontend: ok (planta, lançamento, laje por ambiente, fundação, nível, nomenclatura, fiadas, 3D, assistente, premissas, resultados, elevação, entregáveis, folha própria, organizar pranchas, pendências, exemplo, salvar e abrir, quadrante)');
