/** Operações que dependem de onde o programa roda: navegador (desenvolvimento e testes) ou app desktop (Tauri). */

export interface ArquivoAberto {
  texto: string;
  /** nome do arquivo, para o título */
  nome: string;
  /** caminho no disco (desktop); null no navegador */
  caminho: string | null;
}

export interface ArquivoSalvo {
  nome: string;
  caminho: string | null;
}

export interface FiltroArquivo {
  nome: string;
  extensoes: string[];
  /** tipo MIME, para o download no navegador */
  tipo: string;
}

/** de onde veio a interface do app desktop e o marcador que está na pasta agora */
export interface InfoInterface {
  origem: 'pasta' | 'embutida';
  pasta: string | null;
  /** a pasta tem uma interface compatível com este executável */
  valida: boolean;
  marcador: {build?: string; versao?: string; commit?: string; data?: string; nativo?: number} | null;
  /** versão do lado nativo e do executável instalado */
  nativo: number; versao: string;
}

export interface Plataforma {
  readonly desktop: boolean;
  /** escolher e ler um projeto; null se o usuário cancelar */
  abrirProjeto(): Promise<ArquivoAberto | null>;
  /** ler um projeto pelo caminho (lista de recentes, desktop) */
  lerProjeto(caminho: string): Promise<ArquivoAberto>;
  /**
   * Gravar o projeto. Com `caminho`, grava por cima sem perguntar (desktop); sem ele, pede o lugar ("Salvar como")
   * ou, no navegador, baixa o arquivo. null se o usuário cancelar.
   */
  salvarProjeto(texto: string, nomeSugerido: string, caminho: string | null): Promise<ArquivoSalvo | null>;
  /** gravar um entregável (.hxfd, DXF, .xlsx, .docx); false se o usuário cancelar */
  salvarArquivo(bytes: Uint8Array, nomeSugerido: string, filtro: FiltroArquivo): Promise<boolean>;
  /** pergunta sim/não; true na resposta afirmativa */
  confirmar(mensagem: string, titulo: string, sim: string, nao: string): Promise<boolean>;
  definirTitulo(titulo: string): void;
  /**
   * Registrar o que fazer quando o usuário pede para fechar a janela (desktop). `podeFechar` devolve false para
   * manter a janela aberta. Devolve a função que cancela o registro.
   */
  aoPedirFechar(podeFechar: () => Promise<boolean>): () => void;
  /** cópia de segurança do projeto em edição na pasta de dados do programa (desktop; no navegador não faz nada) */
  copiaDeSeguranca(texto: string): Promise<void>;
  /** lista de recentes guardada entre as sessões */
  lerRecentes(): string[];
  gravarRecentes(lista: string[]): void;
  /** interface carregada da pasta ou embutida (desktop); null no navegador */
  infoInterface(): Promise<InfoInterface | null>;
  /** versão nova publicada no GitHub (desktop); null sem versão nova, sem internet ou no navegador */
  verificarAtualizacao(): Promise<AtualizacaoDisponivel | null>;
}

/** versão nova do programa: instalar baixa, confere a assinatura, instala e reinicia */
export interface AtualizacaoDisponivel {
  versao: string; atual: string; notas: string | null;
  /** `progresso` recebe a fração baixada (0 a 1), quando o tamanho é conhecido */
  instalar(progresso?: (fracao: number | null) => void): Promise<void>;
}
