/**
 * Modelo de dados do arquivo de projeto (esquema 2). Coordenadas em cm, no plano do pavimento;
 * alturas medidas a partir da base do pavimento. Campos `null` = "usar o padrão da configuração".
 */
import type {Cm, KN, MPa} from './unidades';
import type {ClasseAgressividade, GrupoUso} from './norma/nbr6118';

export type Id = string;
interface Segmento { id: Id; name: string; x1: Cm; y1: Cm; x2: Cm; y2: Cm; /** nível intermediário onde foi lançado */ nv?: Id; }

export type TipoParede = 'estrutural' | 'vedacao';
export interface Parede extends Segmento { kind: TipoParede; t: Cm | null; h: Cm | null; /** junta vertical própria (ajuste fino; vazio = a da configuração) */ junta?: Cm | null; }

export interface Abertura { id: Id; wallId: Id; type: 'porta' | 'janela'; /** posição do início ao longo da parede */ pos: Cm; w: Cm; h: Cm; /** peitoril */ sill: Cm; }

export type TipoLaje = 'macica' | 'tre1' | 'tre2' | string;
export interface Laje extends Segmento { tipo: TipoLaje; esp: Cm; /** face inferior */ level: Cm; g: number | null; q: number | null; uso: string; dir: 'bi' | 'x' | 'y'; pp: number | null; }

export interface CargaViga { tipo?: string; P?: KN; q?: number; pos?: Cm; }
export interface Viga extends Segmento { b: Cm; h: Cm; /** topo */ top: Cm; cargas: CargaViga[]; tipoViga?: 'aerea' | 'respaldo' | 'intermediaria'; }

export interface Escada extends Segmento { dir: string; base: Cm; top: Cm; esp: Cm; }
export interface NivelIntermediario { id: Id; name: string; /** cm acima da base do pavimento (face inferior das lajes do nível) */ z: Cm; }
export interface PontoGraute { id: Id; wallId: Id; type: 'ponto' | string; pos: Cm; bar?: string; }
export interface Pilar { id: Id; x: Cm; y: Cm; b?: Cm; h?: Cm; [k: string]: unknown; }

export interface Pavimento {
  id: Id; name: string; /** número de repetições (pavimento tipo) */ repeat: number;
  walls: Parede[]; openings: Abertura[]; slabs: Laje[]; beams: Viga[]; stairs: Escada[]; grout: PontoGraute[]; pillars: Pilar[]; niveis: NivelIntermediario[];
}

export interface Bloco { name: string; /** comprimento nominal */ L: Cm; kind: string; active: boolean; uso?: 'T' | 'L' | string; }
export interface Configuracao {
  system: 'concreto' | 'ceramico' | 'ecologico' | string; family: string;
  joint: Cm; t: Cm; bh: Cm; wallH: Cm; grid: Cm; respaldo: boolean; apoio: Cm; flip: boolean;
  folgaVed: Cm; apoioViga: Cm; coximL: Cm; coximF: number; autoGraute: boolean; barra: string; espelho: Cm;
  blocks: Bloco[]; lines: Record<string, Bloco[]> | null; alt9: (Bloco & {h?: Cm})[] | null;
  canalCada?: number; [k: string]: unknown;
}

export interface ParametrosCalculo {
  gRev: number; qUso: number; pPar: number; vento: boolean; V0: number; S1: number; S3: number; cat: string; classe: string;
  arg: string; argLateral: boolean; aliq: number; grautComp: boolean; matLv: Record<string, {fbk: MPa}>; fbkMin: MPa;
  qEscada: number; vergaMax: number; desaprumo: boolean; [k: string]: unknown;
}
export interface ParametrosConcreto { fck: MPa; fyk: MPa; caa: ClasseAgressividade; grupo: GrupoUso; cLaje: Cm; cViga: Cm; alphaF: number; contMacica: boolean; }

export interface TipoEstaca { id: Id; nome: string; tipo: string; D: Cm; L: number; /** carga admissível informada pelo usuário */ Padm: KN | null; }
export interface ParametrosFundacao {
  tipo: 'estaca' | 'sapata' | 'radier' | 'nenhuma' | string; fck: MPa; cob: Cm; bB: Cm; hB: Cm;
  estacas: TipoEstaca[]; estDef: Id; sigma: number; Es: MPa | null; nu: number; kv: number | null; wlim: number; blim: number;
  els: {blocos: unknown[]; sapatas: unknown[]; baldrames: unknown[]; radiers: unknown[]};
  [k: string]: unknown;
}

export interface Projeto {
  config: Configuracao; floors: Pavimento[]; active?: Id;
  calc: ParametrosCalculo; conc: ParametrosConcreto; fund: ParametrosFundacao;
  meta?: {schema?: number; calc?: string; descricao?: string; [k: string]: unknown};
}
