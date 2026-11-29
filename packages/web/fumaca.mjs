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
// menu Arquivo do cabeçalho (Radix DropdownMenu)
const arquivo = async (item) => { await pg.getByRole('button', {name: 'Arquivo', exact: true}).click(); await pg.getByRole('menuitem', {name: item}).click(); };
const passo = async (nome, fn) => { try { await fn(); } catch (e) { erros.push(`${nome}: ${e.message.split('\n').slice(0, process.env.FUMACA_FOTOS ? 4 : 1).join(' ')}`); if (process.env.FUMACA_FOTOS) await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/${nome}.png`}).catch(() => {}); } };
await pg.goto(url); await pg.waitForTimeout(800);
// fonte embutida: carrega todas as partes (latim, acentos, símbolos) antes dos cliques, para o texto não mudar de largura no meio de um passo
await pg.evaluate(async () => { await document.fonts.load('16px "Saira Variable"', 'AaÁáÇçÕõ×÷·—…▣Ø'); await document.fonts.load('bold 16px "Saira Variable"', 'AaÁáÇç×Ø'); await document.fonts.ready; });
await passo('planta', async () => { await pg.locator('[aria-label="Parede P5"] rect').first().click(); await pg.getByRole('heading', {name: 'Parede P5'}).waitFor({timeout: 3000}); });
// clique em coordenadas da planta (cm)
const tela = (x, y) => pg.evaluate(([x, y]) => { const s = document.querySelector('.desenho svg'), p = s.createSVGPoint(); p.x = x; p.y = y; const q = p.matrixTransform(s.getScreenCTM()); return [q.x, q.y]; }, [x, y]);
const clique = async (x, y) => { const [a, b] = await tela(x, y); await pg.mouse.move(a + 1, b + 1); await pg.mouse.click(a + 1, b + 1); await pg.waitForTimeout(150); };
await passo('medir', async () => {
  // ferramenta Medir: dois cliques nas pontas da parede de 600 cm; nada vai para o projeto
  await pg.keyboard.press('Escape'); await pg.keyboard.press('m');
  await clique(0, 0); await clique(600, 0);
  await pg.locator('[aria-label="Medida 600 cm"]').waitFor({timeout: 3000});
  if (process.env.FUMACA_FOTOS) { await clique(0, 0); await pg.mouse.move(...(await tela(600, 450))); await pg.waitForTimeout(200); await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/medir.png`}); }
  // largura da porta pela planta: dois cliques (pontas do eixo em x = 0 e x = 300) → 300 cm no campo
  await pg.keyboard.press('Escape'); await pg.keyboard.press('d');
  await pg.getByRole('button', {name: 'Medir na planta'}).click();
  await clique(0, 0); await clique(300, 0);
  const w = await pg.getByLabel('Largura (cm)').inputValue();
  if (w !== '300') throw new Error(`largura medida ${w}, esperado 300`);
  await pg.getByRole('button', {name: 'Padrão', exact: true}).click();
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
});
await passo('comprimento digitado e malha', async () => {
  // parede de 87 cm digitada (fora da malha de 15): início em (60, 300), dentro da sala, cursor para +x, "87" e Enter
  await pg.keyboard.press('Escape'); await pg.keyboard.press('w');
  await clique(60, 300); const [mx, my] = await tela(200, 300); await pg.mouse.move(mx, my); await pg.waitForTimeout(100);
  await pg.keyboard.type('87'); await pg.getByLabel('Comprimento (cm)').waitFor({timeout: 2000});
  await pg.getByText('87 cm', {exact: true}).waitFor({timeout: 2000});
  if (process.env.FUMACA_FOTOS) await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/comprimento.png`});
  await pg.keyboard.press('Enter');
  if (await pg.getByLabel('X final (cm)').inputValue() !== '147') throw new Error('comprimento digitado não aplicado');
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
  await pg.keyboard.press('Control+z');
  // F9 liga e desliga o encaixe na malha
  const malha = pg.getByRole('checkbox', {name: /Malha/});
  await pg.keyboard.press('F9'); if (await malha.isChecked()) throw new Error('F9 não desligou a malha');
  await pg.keyboard.press('F9'); if (!(await malha.isChecked())) throw new Error('F9 não religou a malha');
  // malha desligada: a porta começa onde se clicou (x ≈ 344 na P1), sem ir para a junta da malha de 15 (344 − 7 = 337 → 330 + 7 = 337)
  await pg.keyboard.press('F9'); await pg.keyboard.press('d');
  await clique(344, 0); await clique(420, 0);
  const ini = Number((await pg.getByLabel('Início no eixo (cm)').inputValue()).replace(',', '.'));
  if (!(Math.abs(ini - 344) < 2)) throw new Error(`porta sem malha começou em ${ini}, esperado perto de 344 (com a malha seria 337)`);
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape'); await pg.keyboard.press('Control+z');
  await pg.keyboard.press('F9'); if (!(await malha.isChecked())) throw new Error('F9 não religou a malha');
});
await passo('altura das paredes do pavimento', async () => {
  // 380 cm no pavimento: a P5 passa da laje L1 (280) e mostra a canaleta da fiada 14; Ctrl+Z volta
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape'); await pg.keyboard.press('v');
  const campo = pg.getByLabel('Altura das paredes (cm)');
  await campo.fill('380'); await campo.press('Enter');
  await pg.locator('[aria-label="Parede P5"] rect').first().click();
  await pg.getByText(/apoiada na canaleta da fiada 14/).waitFor({timeout: 5000});
  if (process.env.FUMACA_FOTOS) await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/altura-pavimento.png`});
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Control+z');
  await pg.getByLabel('Altura das paredes (cm)').waitFor({timeout: 3000});
  // o valor volta depois da nova renderização: espera até 3 s em vez de ler logo após o Ctrl+Z
  for (let t = 0; await pg.getByLabel('Altura das paredes (cm)').inputValue() !== ''; t += 100) { if (t >= 3000) throw new Error('Ctrl+Z não voltou a altura do pavimento'); await pg.waitForTimeout(100); }
});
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
  await pg.locator('.niveis-edificio .nivel-linha.inter[aria-pressed="true"]').waitFor({timeout: 3000}); // lista de níveis do edifício mostra o nível novo, ativo
  await pg.keyboard.press('l'); await clique(300, 240); await clique(600, 450); await pg.getByRole('heading', {name: 'Laje L001'}).waitFor({timeout: 3000});
  if (await pg.getByLabel('Nível (face inferior) (cm)').inputValue() !== '140') throw new Error('laje do patamar fora de +140');
  await pg.keyboard.press('Escape');
});
await passo('nomenclatura', async () => {
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
  await pg.getByRole('button', {name: 'Voltar ao pavimento Térreo'}).click();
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
  await arquivo('Novo projeto (assistente)…');
  await pg.getByRole('dialog', {name: 'Novo projeto'}).waitFor({timeout: 3000});
  await pg.getByRole('button', {name: 'Avançar →'}).click();
  await pg.getByRole('button', {name: 'Sobrado'}).click();
  await pg.getByRole('button', {name: 'Avançar →'}).click();
  await pg.setInputFiles('input[aria-label="Arquivo DXF da planta base"]', {name: 'teste.dxf', mimeType: 'application/dxf', buffer: Buffer.from(dxf)});
  await pg.getByText('teste.dxf').waitFor({timeout: 3000});
  if (await pg.getByLabel('Fator (cm por unidade do desenho)').inputValue() !== '0,1') throw new Error('escala do DXF em mm não detectada');
  await pg.getByRole('button', {name: 'Canto inferior esquerdo'}).click();
  await pg.getByRole('button', {name: 'Avançar →'}).click();
  // local da obra: UF e município (lista carregada sob demanda) vão para o resumo
  await pg.getByLabel('Estado').selectOption('RS');
  await pg.getByLabel('Município').fill('porto alegre');
  await pg.getByText(/Porto Alegre\/RS|ainda não está no programa/).first().waitFor({timeout: 5000});
  if (process.env.FUMACA_FOTOS) await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/local-obra.png`});
  await pg.getByRole('button', {name: 'Avançar →'}).click();
  await pg.getByText('Porto Alegre/RS').waitFor({timeout: 3000});
  await pg.getByRole('button', {name: 'Criar projeto'}).click();
  await pg.getByRole('group', {name: 'Nível da planta'}).getByRole('button', {name: '1º pavimento'}).waitFor({timeout: 5000});
  await pg.locator('[aria-label="Planta base teste.dxf"]').waitFor({timeout: 3000});
  // parede desenhada pelos vértices da base: de (0, 0) a (600, 0) na planta
  await pg.keyboard.press('w'); await clique(0, 0); await clique(600, 0); await pg.keyboard.press('Escape');
  if (await pg.getByLabel('X final (cm)').inputValue() !== '600') throw new Error('parede não se prendeu ao vértice da planta base');
  await pg.keyboard.press('Escape');
  await arquivo('Casa térrea (família 29)'); await pg.waitForTimeout(500);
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
  // armadura vertical do cálculo: confirmar lança os pontos de graute e o botão some (nada mais a aplicar)
  await pg.getByRole('button', {name: 'Aplicar armaduras'}).first().click();
  await pg.getByRole('dialog', {name: 'Confirmar armaduras verticais'}).waitFor({timeout: 3000});
  if (process.env.FUMACA_FOTOS) await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/armaduras.png`});
  await pg.getByRole('dialog', {name: 'Confirmar armaduras verticais'}).getByRole('button', {name: 'Aplicar', exact: true}).click();
  await pg.waitForFunction(() => !document.querySelector('.cab-projeto span')?.textContent?.includes('calculando'), null, {timeout: 30000});
  for (let t = 0; await pg.getByRole('button', {name: 'Aplicar armaduras'}).count(); t += 200) { if (t >= 10000) throw new Error('armaduras aplicadas e o botão não sumiu'); await pg.waitForTimeout(200); }
  await pg.getByText('armada', {exact: true}).first().waitFor({timeout: 3000});
  if (process.env.FUMACA_FOTOS) await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/armaduras-depois.png`});
  await pg.keyboard.press('Control+z');
  await pg.locator('.etapa', {hasText: 'Concreto'}).click(); await pg.getByRole('heading', {name: /elementos de concreto atendem/}).waitFor({timeout: 5000});
  await pg.locator('.etapa', {hasText: 'Fundações'}).click(); await pg.getByRole('heading', {name: 'A fundação ainda não foi lançada'}).waitFor({timeout: 5000});
  await pg.locator('.etapa', {hasText: 'Lançamento'}).click(); await pg.keyboard.press('4');
  await pg.locator('[aria-label="Elevação da parede P1"]').waitFor({timeout: 3000});
  // tipo e medida nos blocos: letra do tipo antes do comprimento (I29, U29…)
  await pg.getByRole('checkbox', {name: 'Tipo e medida nos blocos'}).check();
  await pg.locator('[aria-label="Elevação da parede P1"] text', {hasText: /^U\d/}).first().waitFor({timeout: 3000});
  if (process.env.FUMACA_FOTOS) await pg.screenshot({path: `${process.env.FUMACA_FOTOS}/siglas.png`});
  await pg.getByRole('checkbox', {name: 'Tipo e medida nos blocos'}).uncheck();
  await pg.keyboard.press('1');
});
await passo('entregáveis', async () => {
  await pg.locator('.etapa', {hasText: 'Entregáveis'}).click();
  await pg.getByRole('heading', {name: /impedem? a emissão final|prontos para o HXF_OPD/}).waitFor({timeout: 5000});
  await pg.waitForFunction(() => !document.querySelector('.cab-projeto span')?.textContent?.includes('calculando'), null, {timeout: 30000});
  // lista dos desenhos por família e a prévia do escolhido
  const itens = pg.locator('.lista-desenhos .no-desenho'), n = await itens.count();
  if (n < 5) throw new Error(`só ${n} desenhos na lista`);
  await pg.locator('[aria-label^="Prévia: Planta da 1ª fiada"]').waitFor({timeout: 5000});
  await pg.locator('.lista-desenhos .no-desenho', {hasText: 'Modulação da parede'}).first().click();
  await pg.locator('[aria-label^="Prévia: Modulação da parede"]').waitFor({timeout: 5000});
  await pg.getByRole('button', {name: 'Aproximar'}).click(); if (await pg.locator('.previa-zoom .num').innerText() === '100 %') throw new Error('zoom da prévia não aproximou');
  await pg.getByRole('button', {name: 'Ajustar'}).click();
  const {readFile} = await import('node:fs/promises');
  // arquivo .hxfd para o HXF_OPD: JSON do formato HXF Desenhos, um desenho por item da lista
  const [h] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'Exportar para o HXF_OPD (.hxfd)'}).click()]);
  const A = JSON.parse(await readFile(await h.path(), 'utf8'));
  if (A.formato !== 'HXF-DESENHOS' || A.versao !== 1 || A.desenhos.length !== n || !h.suggestedFilename().endsWith('.hxfd')) throw new Error('.hxfd inválido');
  if (!A.desenhos.some(d => d.entidades.some(e => e.funcao === 'armadura' && e.kind))) throw new Error('.hxfd sem barras classificadas');
  const [x] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'DXF dos desenhos'}).click()]);
  const dxf = (await readFile(await x.path())).toString('latin1');
  if (!dxf.includes('HXF-BLOCO') || !dxf.trimEnd().endsWith('EOF') || !dxf.includes('Layout1')) throw new Error('DXF inválido');
  const [l] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'Lista de materiais (.xlsx)'}).click()]);
  const lm = await readFile(await l.path());
  if (lm.readUInt32LE(0) !== 0x04034b50 || !lm.toString('latin1').includes('xl/worksheets/sheet1.xml') || !l.suggestedFilename().endsWith('.xlsx')) throw new Error('lista de materiais inválida');
  const [m] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'Memorial de cálculo (.docx)'}).click()]);
  const mem = (await readFile(await m.path())).toString('utf8');
  if (!mem.includes('word/document.xml') || !mem.includes('1 IDENTIFICAÇÃO E OBJETO') || !m.suggestedFilename().endsWith('.docx')) throw new Error('memorial inválido');
  await pg.locator('.etapa', {hasText: 'Lançamento'}).click();
});
await passo('pendências', async () => { await pg.locator('.bt-pend').click(); await pg.getByRole('dialog').waitFor({timeout: 15000}); await pg.getByRole('button', {name: 'Fechar'}).click(); });
await passo('exemplo', async () => { await arquivo('Sobrado com 3 pavimentos (família 39 comercial)'); await pg.getByText('Tipo ×2').first().waitFor({timeout: 15000}).catch(async () => { await pg.keyboard.press('1'); await pg.getByText('Tipo ×2').first().waitFor({timeout: 15000}); }); });
await passo('salvar e abrir', async () => {
  // Salvar baixa o projeto (navegador); Abrir projeto lê o arquivo de volta e o título passa a ter o nome do arquivo
  await pg.waitForFunction(() => document.title.endsWith('— HXF Alvenaria') && !document.title.includes('*'), null, {timeout: 5000});
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', {name: 'Salvar', exact: true}).click()]);
  if (!d.suggestedFilename().endsWith('.hxf.json')) throw new Error('nome do arquivo: ' + d.suggestedFilename());
  const texto = await readFile(await d.path(), 'utf8'), P = JSON.parse(texto);
  if (P.config.family !== 'blc39' || !P.meta.schema || !P.meta.calc) throw new Error('arquivo salvo incompleto');
  P.meta.descricao = 'Sobrado reaberto';
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), arquivo('Abrir projeto…')]);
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
console.log('fumaça do frontend: ok (planta, medição, largura medida, comprimento digitado, malha F9, porta sem malha, altura do pavimento, lançamento, laje por ambiente, fundação, nível, nomenclatura, fiadas, 3D, assistente, premissas, resultados, armaduras, elevação, tipo nos blocos, entregáveis (.hxfd, DXF, lista, memorial), pendências, exemplo, salvar e abrir, quadrante)');
