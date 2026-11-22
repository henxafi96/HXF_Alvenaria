/**
 * Formato HXF Desenhos (.hxfd), versão 1: tipos. A especificação é FORMATO.md; os nomes das chaves de geometria são
 * os das entidades neutras do HXF_CAD e do HXF_OPD (DrawingRecorder), para o leitor copiar sem conversão.
 */

export const FORMATO_HXFD = 'HXF-DESENHOS';
export const VERSAO_HXFD = 1;
export const EXTENSAO_HXFD = '.hxfd';
export const MIME_HXFD = 'application/vnd.hxf.desenhos+json';

export type P2 = [number, number];

/** função do traço na plotagem (§6.2) */
export type Funcao = 'corte' | 'vista' | 'oculto' | 'armadura' | 'cota' | 'eixo' | 'auxiliar' | 'hachura' | 'texto';
export const FUNCOES: readonly Funcao[] = ['corte', 'vista', 'oculto', 'armadura', 'cota', 'eixo', 'auxiliar', 'hachura', 'texto'];

/** tipo de armadura: as chaves de REBAR_KINDS do HXF_OPD */
export type TipoArmadura = 'pos' | 'neg' | 'est' | 'long' | 'dist' | 'trel';
export const TIPOS_ARMADURA: readonly TipoArmadura[] = ['pos', 'neg', 'est', 'long', 'dist', 'trel'];

export type TipoDesenho = 'planta' | 'elevacao' | 'corte' | 'secao' | 'detalhe' | 'perspectiva' | 'tabela';
export const TIPOS_DESENHO: readonly TipoDesenho[] = ['planta', 'elevacao', 'corte', 'secao', 'detalhe', 'perspectiva', 'tabela'];

/** famílias recomendadas, na ordem de emissão */
export const FAMILIAS_RECOMENDADAS = ['Paredes', 'Fundação', 'Formas', 'Lajes', 'Escadas', 'Vigas', 'Pilares', 'Detalhes', 'Vistas 3D'] as const;

interface BaseEntidade {
  /** #rrggbb do programa de origem */
  color?: string;
  /** espessura (mm de papel) */
  w?: number;
  /** tracejado [traço, espaço] (mm de papel) */
  dash?: [number, number] | null;
  funcao?: Funcao;
  kind?: TipoArmadura;
  camada?: string;
  elemento?: string;
}

export type Entidade = BaseEntidade & (
  | {k: 'pl'; pts: P2[]; closed?: boolean}
  | {k: 'fill'; pts: P2[]; rings?: P2[][]; alpha?: number}
  | {k: 'circle'; c: P2; r: number; fill?: boolean}
  | {k: 'text'; p: P2; s: string; h: number; align?: 'left' | 'center' | 'right'; rot?: number; bold?: boolean; font?: 'title'}
);

export interface Limites { x0: number; y0: number; x1: number; y1: number; }

export interface Pavimento { id: string; nome: string; ordem: number; repeticoes?: number; cota?: number; }

export interface DesenhoHxfd {
  id: string;
  titulo: string;
  familia: string;
  tipo: TipoDesenho;
  pavimento: string | null;
  grupo?: string | null;
  /** 1:n recomendada; null = sem escala */
  escala: number | null;
  limites: Limites;
  elementos?: string[];
  entidades: Entidade[];
}

export interface Propriedade { chave: string; rotulo: string; valor: number | string | boolean; unidade?: string; }

export interface Elemento { id: string; tipo: string; nome: string; pavimento: string | null; propriedades: Propriedade[]; }

export interface Barra {
  elemento: string | null;
  nomeElemento: string;
  posicao: string;
  aco: 'CA-50' | 'CA-60';
  /** mm */ diametro: number;
  quantidade: number;
  /** cm */ comprimento: number;
  /** m */ total: number;
  obs?: string;
}

export interface Coluna { titulo: string; unidade?: string; tipo: 'texto' | 'numero' | 'cor'; casas?: number; }
export type Celula = string | number | null;
export interface Tabela { id: string; titulo: string; pavimento?: string | null; colunas: Coluna[]; linhas: Celula[][]; total?: Celula[]; }

export interface ArquivoHxfd {
  formato: typeof FORMATO_HXFD;
  versao: number;
  gerador: {programa: string; versao: string; calculo?: string; disciplina?: string};
  criado: string;
  projeto: Partial<Record<'nome' | 'cliente' | 'endereco' | 'revisao' | 'data' | 'empresa' | 'responsavel' | 'registro' | 'contato', string>>;
  situacao: {preliminar: boolean; pendencias: string[]};
  pavimentos: Pavimento[];
  desenhos: DesenhoHxfd[];
  elementos?: Elemento[];
  barras?: Barra[];
  tabelas?: Tabela[];
  notas?: string[];
}
