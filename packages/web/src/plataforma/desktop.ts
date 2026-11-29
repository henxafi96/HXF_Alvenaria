/**
 * Plataforma do app desktop (Tauri 2, decisão do dono de 22/11/2026): caixas de diálogo do sistema para abrir e
 * salvar, gravação direta no disco, título da janela, confirmação ao fechar e cópia de segurança na pasta de dados do
 * programa. Os módulos do Tauri só são carregados aqui, então a versão do navegador não os baixa.
 */
import type {ArquivoAberto, AtualizacaoDisponivel, InfoInterface, Plataforma} from './tipos';
import {nomeDoCaminho} from './documento';

const CHAVE_RECENTES = 'hxf-desktop-recentes';
const COPIA = 'copia-de-seguranca.hxf.json';
const FILTRO_PROJETO = [{name: 'Projeto HXF Alvenaria', extensions: ['json']}];

const dialogo = () => import('@tauri-apps/plugin-dialog');
const fs = () => import('@tauri-apps/plugin-fs');
const janela = async () => (await import('@tauri-apps/api/window')).getCurrentWindow();

/** caixa "Salvar como"; garante a extensão pedida quando o usuário digita o nome sem ela */
async function escolherOnde(nome: string, filtros: {name: string; extensions: string[]}[], ext: string): Promise<string | null> {
  const {save} = await dialogo();
  const c = await save({defaultPath: nome, filters: filtros});
  if (!c) return null;
  return c.toLowerCase().endsWith(ext.toLowerCase()) ? c : c + ext;
}

export const desktop: Plataforma = {
  desktop: true,
  async abrirProjeto() {
    const {open} = await dialogo();
    const c = await open({multiple: false, directory: false, filters: FILTRO_PROJETO});
    return typeof c === 'string' ? desktop.lerProjeto(c) : null;
  },
  async lerProjeto(caminho): Promise<ArquivoAberto> {
    const {readTextFile} = await fs();
    return {texto: await readTextFile(caminho), nome: nomeDoCaminho(caminho), caminho};
  },
  async salvarProjeto(texto, nomeSugerido, caminho) {
    const destino = caminho ?? await escolherOnde(nomeSugerido, FILTRO_PROJETO, '.json');
    if (!destino) return null;
    // gravação atômica: primeiro num temporário ao lado, depois o temporário substitui o arquivo; uma queda no meio não
    // deixa o projeto pela metade
    const {writeTextFile, rename} = await fs(), tmp = destino + '.gravando.json';
    await writeTextFile(tmp, texto);
    await rename(tmp, destino);
    return {nome: nomeDoCaminho(destino), caminho: destino};
  },
  async salvarArquivo(bytes, nomeSugerido, filtro) {
    const ext = '.' + filtro.extensoes[0]!;
    const destino = await escolherOnde(nomeSugerido, [{name: filtro.nome, extensions: filtro.extensoes}], ext);
    if (!destino) return false;
    const {writeFile} = await fs();
    await writeFile(destino, bytes);
    return true;
  },
  async confirmar(mensagem, titulo, sim, nao) {
    const {ask} = await dialogo();
    return ask(mensagem, {title: titulo, kind: 'warning', okLabel: sim, cancelLabel: nao});
  },
  definirTitulo(titulo) {
    document.title = titulo;
    void janela().then(j => j.setTitle(titulo)).catch(() => { /* janela fechando */ });
  },
  aoPedirFechar(podeFechar) {
    let desligar: (() => void) | null = null, cancelado = false;
    // o Tauri espera o retorno do tratador; sem preventDefault, a janela fecha
    void janela().then(j => j.onCloseRequested(async ev => { if (!(await podeFechar())) ev.preventDefault(); }))
      .then(f => { if (cancelado) f(); else desligar = f; });
    return () => { cancelado = true; desligar?.(); };
  },
  async copiaDeSeguranca(texto) {
    const {writeTextFile, mkdir, exists, BaseDirectory} = await fs();
    if (!(await exists('', {baseDir: BaseDirectory.AppData}))) await mkdir('', {baseDir: BaseDirectory.AppData, recursive: true});
    await writeTextFile(COPIA, texto, {baseDir: BaseDirectory.AppData});
  },
  lerRecentes() {
    try { const l = JSON.parse(localStorage.getItem(CHAVE_RECENTES) || '[]'); return Array.isArray(l) ? l.filter(x => typeof x === 'string') : []; }
    catch { return []; }
  },
  gravarRecentes(lista) {
    try { localStorage.setItem(CHAVE_RECENTES, JSON.stringify(lista)); } catch { /* sem armazenamento */ }
  },
  async infoInterface() {
    try { const {invoke} = await import('@tauri-apps/api/core'); return await invoke<InfoInterface>('interface_info'); }
    catch { return null; /* executável antigo, sem o comando */ }
  },
  // atualização pelos Releases do GitHub (plugin updater): o instalador novo é conferido pela chave pública do
  // tauri.conf.json; no Windows, o NSIS instala sem perguntar e o programa reinicia
  async verificarAtualizacao(): Promise<AtualizacaoDisponivel | null> {
    try {
      const {check} = await import('@tauri-apps/plugin-updater');
      const u = await check();
      if (!u) return null;
      return {
        versao: u.version, atual: u.currentVersion, notas: u.body ?? null,
        async instalar(progresso) {
          let total = 0, baixado = 0;
          await u.downloadAndInstall(ev => {
            if (ev.event === 'Started') { total = ev.data.contentLength ?? 0; progresso?.(total ? 0 : null); }
            else if (ev.event === 'Progress') { baixado += ev.data.chunkLength; progresso?.(total ? Math.min(1, baixado / total) : null); }
          });
          const {relaunch} = await import('@tauri-apps/plugin-process');
          await relaunch();
        }
      };
    } catch { return null; /* sem internet, sem versão publicada ou executável sem o plugin */ }
  }
};
