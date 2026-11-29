/**
 * Interface nova na pasta (desktop, pedido do dono de 29/11/2026, como no HXF_OPD): o app usa a interface compilada
 * de Documentos\Projetos Software\HXF_Alvenaria\interface quando ela existe; aqui se verifica, a cada 5 s e ao voltar
 * para a janela, se o build da pasta mudou, para oferecer "Recarregar". O projeto em edição fica no armazenamento da
 * janela; o arquivo aberto e o estado "alterado" atravessam a recarga pelo sessionStorage.
 */
import {useEffect, useState} from 'react';
import {plataforma, type ArquivoSalvo, type InfoInterface} from '../plataforma';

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
  try { sessionStorage.setItem(CHAVE_RECARGA, JSON.stringify({doc, alterado})); } catch { /* segue sem guardar */ }
  location.reload();
}

/** o que a recarga guardou (uma vez só) */
export function lerRecarga(): {doc: ArquivoSalvo; alterado: boolean} | null {
  try {
    const t = sessionStorage.getItem(CHAVE_RECARGA); if (!t) return null;
    sessionStorage.removeItem(CHAVE_RECARGA);
    const r = JSON.parse(t);
    return r && r.doc && typeof r.doc.nome === 'string' ? {doc: {nome: r.doc.nome, caminho: typeof r.doc.caminho === 'string' ? r.doc.caminho : null}, alterado: !!r.alterado} : null;
  } catch { return null; }
}
