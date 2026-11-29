// Fumaça do app desktop (Linux): roda o executável do Tauri numa tela virtual (Xvfb) e o controla pelo WebDriver
// (tauri-driver + WebKitWebDriver). As caixas de diálogo do sistema não são acessíveis por aqui; o teste usa a lista de
// recentes e o Ctrl+S, que passam pelo mesmo código de leitura e gravação no disco.
//
// Uso: xvfb-run -a node packages/desktop/fumaca.mjs [caminho do executável]
// Precisa de: tauri-driver (cargo install tauri-driver), WebKitWebDriver (pacote webkit2gtk-driver) e xwininfo (x11-utils).
import {spawn, execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, existsSync, cpSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const app = process.argv[2] ?? join(aqui, 'src-tauri/target/debug/hxf-alvenaria');
if (!existsSync(app)) { console.error(`executável não encontrado: ${app} (rode antes: npx tauri build --debug --no-bundle)`); process.exit(1); }

// pasta de dados isolada: armazenamento da janela e cópia de segurança não se misturam com o uso normal
const tmp = mkdtempSync(join(tmpdir(), 'hxf-desktop-')), dados = join(tmp, 'dados');
// pasta da interface de fora (HXF_ALVENARIA_INTERFACE): vazia no começo, então vale a interface embutida
const pastaInterface = join(tmp, 'interface');
const driver = spawn('tauri-driver', ['--port', '4444'], {stdio: ['ignore', 'ignore', 'inherit'], env: {...process.env, XDG_DATA_HOME: dados, HXF_ALVENARIA_INTERFACE: pastaInterface}});
const URL = 'http://127.0.0.1:4444';
const pausa = ms => new Promise(r => setTimeout(r, ms));

async function wd(metodo, caminho, corpo) {
  const r = await fetch(URL + caminho, {method: metodo, headers: {'content-type': 'application/json'}, body: corpo ? JSON.stringify(corpo) : undefined});
  const j = await r.json();
  if (j.value?.error) throw new Error(`${j.value.error}: ${j.value.message}`);
  return j.value;
}
for (let i = 0; ; i++) { try { await fetch(URL + '/status'); break; } catch { if (i > 50) throw new Error('tauri-driver não respondeu'); await pausa(200); } }

const erros = [], feitos = [];
let id;
const js = (script, ...args) => wd('POST', `/session/${id}/execute/sync`, {script, args});
async function esperar(desc, script, ...args) {
  for (let t = 0; t < 150; t++) { if (await js(script, ...args)) return; await pausa(200); }
  throw new Error('tempo esgotado: ' + desc);
}
const passo = async (nome, fn) => { try { await fn(); feitos.push(nome); } catch (e) { erros.push(`${nome}: ${e.message.split('\n')[0]}`); } };
const titulo = () => js('return document.title');
const tecla = (k, shift = false) => js(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key: arguments[0], ctrlKey: true, shiftKey: arguments[1], bubbles: true}))`, k, shift);
// menu Arquivo do cabeçalho (Radix DropdownMenu): abre no pointerdown do botão e fecha com Esc; os recentes são itens
// com o caminho no title
const abrirArquivo = async () => { await esperar('botão Arquivo', `return [...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Arquivo')`); await js(`const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Arquivo'); b.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, cancelable: true, button: 0, pointerType: 'mouse'}));`); };
const fecharMenu = () => js(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))`);
const recentes = async () => { await abrirArquivo(); await esperar('menu aberto', `return document.querySelectorAll('[role=menuitem]').length > 0`); const l = await js(`return [...document.querySelectorAll('[role=menuitem][title]')].map(x => x.title)`); await fecharMenu(); return l; };
const escolherRecente = async c => { await abrirArquivo(); await esperar('menu aberto', `return document.querySelectorAll('[role=menuitem]').length > 0`); await js(`[...document.querySelectorAll('[role=menuitem][title]')].find(x => x.title === arguments[0]).click()`, c); };
async function esperarRecentes(desc, ok) { for (let t = 0; t < 50; t++) { if (ok(await recentes())) return; await pausa(200); } throw new Error('tempo esgotado: ' + desc); }

// projeto de teste no disco
const exemplo = JSON.parse(readFileSync(join(aqui, '../web/src/exemplos/casa-29.json'), 'utf8'));
exemplo.meta = {...(exemplo.meta ?? {}), descricao: 'Projeto do teste desktop'};
const arq = join(tmp, 'casa-teste.hxf.json'), apagado = join(tmp, 'apagado.hxf.json');
writeFileSync(arq, JSON.stringify(exemplo));

try {
  ({sessionId: id} = await wd('POST', '/session', {capabilities: {alwaysMatch: {'tauri:options': {application: app}}}}));

  await passo('abre e calcula', async () => {
    await esperar('planta desenhada', `return !!document.querySelector('.desenho svg')`);
    await esperar('cálculo terminado', `return !document.querySelector('.cab-projeto')?.textContent.includes('calculando')`);
    if (!(await titulo()).endsWith('— HXF Alvenaria')) throw new Error('título: ' + await titulo());
  });

  await passo('fonte embutida', async () => {
    await esperar('fonte carregada', `return document.fonts.status === 'loaded' && document.fonts.check('16px "Saira Variable"')`);
    const fora = await js(`return performance.getEntriesByType('resource').map(r => r.name).filter(n => !/^(tauri|http:\\/\\/tauri\\.localhost|ipc|http:\\/\\/ipc\\.localhost)/.test(n))`);
    if (fora.length) throw new Error('recurso de fora do programa: ' + fora.join(', '));
  });

  await passo('título da janela nativa', async () => {
    await pausa(300);
    const arvore = execFileSync('xwininfo', ['-root', '-tree'], {encoding: 'utf8', env: {...process.env, LC_ALL: 'C.UTF-8'}});
    if (process.env.FUMACA_DEPURAR) console.log(arvore.split('\n').filter(l => /HXF|Alvenaria/i.test(l)).join('\n'));
    if (!arvore.includes('— HXF Alvenaria')) throw new Error('a janela não recebeu o título do projeto');
  });

  await passo('vista 3D', async () => {
    await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key: '3', bubbles: true}))`);
    await esperar('canvas do 3D', `const c = document.querySelector('canvas'); return !!c && c.width > 0`);
    await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key: '1', bubbles: true}))`);
    await esperar('volta à planta', `return !!document.querySelector('.desenho svg')`);
  });

  await passo('abrir recente', async () => {
    await js(`localStorage.setItem('hxf-desktop-recentes', JSON.stringify(arguments[0]))`, [arq, apagado, '/etc/hostname']);
    await wd('POST', `/session/${id}/refresh`, {});
    await esperarRecentes('lista de recentes', l => l.length === 3);
    await escolherRecente(arq);
    await esperar('projeto aberto', `return document.title === 'casa-teste.hxf.json — HXF Alvenaria'`);
    await esperar('descrição no cabeçalho', `return document.querySelector('.cab-projeto strong')?.textContent.includes('Projeto do teste desktop')`);
  });

  await passo('alterado e desfazer', async () => {
    await tecla('z'); // volta ao projeto anterior: diferente do arquivo aberto
    await esperar('"*" no título', `return document.title === 'casa-teste.hxf.json* — HXF Alvenaria'`);
    await tecla('y');
    await esperar('sem "*" depois de refazer', `return document.title === 'casa-teste.hxf.json — HXF Alvenaria'`);
  });

  await passo('Ctrl+S grava no mesmo arquivo', async () => {
    if (JSON.parse(readFileSync(arq, 'utf8')).meta.salvo) throw new Error('o arquivo de teste já tinha meta.salvo');
    await tecla('s');
    // o arquivo é substituído de uma vez (temporário + renomear); a leitura tolera o instante da troca
    const ler = () => { try { return JSON.parse(readFileSync(arq, 'utf8')); } catch { return {meta: {}}; } };
    for (let t = 0; t < 50 && !ler().meta.salvo; t++) await pausa(200);
    if (existsSync(arq + '.gravando.json')) throw new Error('o temporário da gravação ficou para trás');
    const P = JSON.parse(readFileSync(arq, 'utf8'));
    if (!P.meta.salvo || !P.meta.schema || !P.meta.calc || P.meta.descricao !== 'Projeto do teste desktop') throw new Error('gravação incompleta');
  });

  await passo('recente apagado sai da lista', async () => {
    await escolherRecente(apagado);
    await esperar('mensagem de erro', `return document.body.innerText.includes('saiu da lista de recentes')`);
    await esperarRecentes('fora da lista', l => !l.includes(apagado));
  });

  await passo('escopo de arquivos: só .json', async () => {
    await escolherRecente('/etc/hostname');
    await esperarRecentes('leitura recusada', l => !l.includes('/etc/hostname'));
    if (await js(`return document.querySelector('.cab-projeto strong')?.textContent.includes('Projeto do teste desktop')`) !== true) throw new Error('o projeto em edição mudou');
  });

  await passo('cópia de segurança', async () => {
    const copia = join(dados, 'com.hxf.alvenaria', 'copia-de-seguranca.hxf.json');
    for (let t = 0; t < 60 && !existsSync(copia); t++) await pausa(250);
    if (!existsSync(copia)) throw new Error('não gravou ' + copia);
    if (!JSON.parse(readFileSync(copia, 'utf8')).floors?.length) throw new Error('cópia sem pavimentos');
  });
  await passo('interface da pasta e aviso de interface nova', async () => {
    // cópia da interface compilada na pasta: depois de recarregar, a janela usa os arquivos dela
    mkdirSync(pastaInterface, {recursive: true});
    cpSync(join(aqui, '../web/dist'), pastaInterface, {recursive: true});
    await js('location.reload()');
    await esperar('cabeçalho com a interface da pasta', `return !!document.querySelector('.cab-projeto')?.textContent.includes('interface da pasta')`);
    if (await js(`return !!document.querySelector('.aviso-interface')`)) throw new Error('aviso de interface nova sem mudança na pasta');
    // build novo na pasta: o aviso aparece em até 5 s
    const m = JSON.parse(readFileSync(join(pastaInterface, 'hxf-interface.json'), 'utf8'));
    writeFileSync(join(pastaInterface, 'hxf-interface.json'), JSON.stringify({...m, build: m.build + '-teste'}));
    await esperar('aviso de interface nova', `return !!document.querySelector('.aviso-interface')?.textContent.includes('-teste')`);
    // marcador de outro lado nativo: a pasta deixa de valer e volta a interface embutida
    writeFileSync(join(pastaInterface, 'hxf-interface.json'), JSON.stringify({...m, nativo: 999}));
    await js('location.reload()');
    await esperar('volta à interface embutida', `return !!document.querySelector('.cab-projeto') && !document.querySelector('.cab-projeto').textContent.includes('interface da pasta')`);
  });
} catch (e) {
  erros.push('sessão: ' + e.message);
} finally {
  if (id) await wd('DELETE', `/session/${id}`).catch(() => {});
  driver.kill();
}
if (erros.length) { console.error('fumaça do desktop falhou:\n' + erros.join('\n')); process.exit(1); }
console.log(`fumaça do desktop: ok (${feitos.join(', ')})`);
