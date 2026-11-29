/**
 * Interface nova na pasta (desktop, pedido do dono de 29/11/2026, como no HXF_OPD): o app usa a interface compilada
 * de Documentos\Projetos Software\HXF_Alvenaria\interface quando ela existe; aqui se verifica, a cada 5 s e ao voltar
 * para a janela, se o build da pasta mudou, para oferecer "Recarregar". O projeto em edição fica no armazenamento da
 * janela; o arquivo aberto e o estado "alterado" atravessam a recarga (e o reinício da atualização) pelo
 * armazenamento da janela.
 *
 * Atualização do programa (opção B): versão nova publicada nos Releases do GitHub, verificada ao abrir e a cada 30 min.
 */
import {useEffect, useState} from 'react';
import {plataforma, type ArquivoSalvo, type InfoInterface, type AtualizacaoDisponivel} from '../plataforma';

const CHAVE_RECARGA = 'hxf-recarga-interface';

export function useInterfaceNova(): {info: InfoInterface | null; nova: string | null} {
  const [info, setInfo] = useState<InfoInterface | null>(null);
  useEffect(() => {
    if (!plataforma.desktop) return;
    let vivo = true;
    const ver = () => { void plataforma.infoInterface().then(i => { if (vivo) setInfo(i); }); };
    ver();
    const t = setInterval(ver, 5000);
    window.addEventListener('focus', ver);
    return () => { vivo = false; clearInterval(t); window.removeEventListener('focus', ver); };
  }, []);
  const b = info?.valida ? info.marcador?.build : undefined;
  return {info, nova: b && b !== __HXF_BUILD__ ? b : null};
}

/** recarrega a janela guardando o arquivo aberto e se havia alteração não salva */
export function recarregarInterface(doc: ArquivoSalvo, alterado: boolean): void {
  guardarRecarga(doc, alterado);
  location.reload();
}
/** guarda o arquivo aberto e o "alterado" para depois de recarregar ou reiniciar */
export function guardarRecarga(doc: ArquivoSalvo, alterado: boolean): void {
  try { localStorage.setItem(CHAVE_RECARGA, JSON.stringify({doc, alterado})); } catch { /* segue sem guardar */ }
}

/** versão nova do programa no GitHub, verificada 3 s depois de abrir e a cada 30 min (desktop) */
export function useAtualizacao(): AtualizacaoDisponivel | null {
  const [disp, setDisp] = useState<AtualizacaoDisponivel | null>(null);
  useEffect(() => {
    if (!plataforma.desktop) return;
    let vivo = true;
    const ver = () => { void plataforma.verificarAtualizacao().then(u => { if (vivo && u) setDisp(u); }); };
    const t0 = setTimeout(ver, 3000), t = setInterval(ver, 30 * 60 * 1000);
    return () => { vivo = false; clearTimeout(t0); clearInterval(t); };
  }, []);
  return disp;
}

/** o que a recarga guardou (uma vez só) */
export function lerRecarga(): {doc: ArquivoSalvo; alterado: boolean} | null {
  try {
    const t = localStorage.getItem(CHAVE_RECARGA); if (!t) return null;
    localStorage.removeItem(CHAVE_RECARGA);
    const r = JSON.parse(t);
    return r && r.doc && typeof r.doc.nome === 'string' ? {doc: {nome: r.doc.nome, caminho: typeof r.doc.caminho === 'string' ? r.doc.caminho : null}, alterado: !!r.alterado} : null;
  } catch { return null; }
}
