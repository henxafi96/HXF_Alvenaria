/**
 * Plataforma do navegador (desenvolvimento e testes): abrir por seletor de arquivo, salvar por download. O projeto em
 * edição já fica no armazenamento do navegador (App.tsx), então não há cópia de segurança à parte nem recentes.
 */
import type {Plataforma} from './tipos';

/** baixa bytes ou texto como arquivo */
export function baixar(nome: string, dado: Uint8Array | string, tipo: string): void {
  const url = URL.createObjectURL(new Blob([dado as BlobPart], {type: tipo}));
  const a = document.createElement('a'); a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const navegador: Plataforma = {
  desktop: false,
  abrirProjeto: () => new Promise(resolver => {
    const entrada = document.createElement('input');
    entrada.type = 'file'; entrada.accept = '.json,application/json'; entrada.hidden = true;
    entrada.setAttribute('aria-label', 'Arquivo do projeto');
    const fim = (v: Awaited<ReturnType<Plataforma['abrirProjeto']>>) => { entrada.remove(); resolver(v); };
    entrada.addEventListener('change', async () => {
      const f = entrada.files?.[0];
      fim(f ? {texto: await f.text(), nome: f.name, caminho: null} : null);
    });
    entrada.addEventListener('cancel', () => fim(null));
    document.body.appendChild(entrada);
    entrada.click();
  }),
  lerProjeto: async () => { throw new Error('Arquivos recentes só existem no programa instalado.'); },
  salvarProjeto: async (texto, nome) => { baixar(nome, texto, 'application/json'); return {nome, caminho: null}; },
  salvarArquivo: async (bytes, nome, filtro) => { baixar(nome, bytes, filtro.tipo); return true; },
  confirmar: async mensagem => window.confirm(mensagem),
  definirTitulo: titulo => { document.title = titulo; },
  aoPedirFechar: () => () => {},
  copiaDeSeguranca: async () => {},
  lerRecentes: () => [],
  gravarRecentes: () => {},
  infoInterface: async () => null,
  verificarAtualizacao: async () => null
};
