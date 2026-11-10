/**
 * Tipos mínimos das funções de motor/alvenaria.js usadas por módulos já convertidos para TypeScript.
 * Sai quando alvenaria.js virar TypeScript.
 */
export interface LajeMotor {
  id: string; name: string; tipo?: string; esp: number; level: number; uso?: string; dir?: string;
  x1: number; y1: number; x2: number; y2: number;
  g?: number | null; q?: number | null; pp?: number | null;
  /** treliçadas e alveolares */ capa?: number; ie?: number; bw?: number; ench?: string;
  /** alveolar: capacidade do catálogo (kN/m²) */ capAdm?: number | string | null;
  nv?: string;
}
/** Parâmetros da aba Alvenaria usados pelo concreto. */
export interface ParamAlvenaria { gConc: number; gRev: number; qUso: number; [k: string]: unknown; }
export interface CargasLaje { pp: number; g: number; G: number; Q: number; }
/** Apoio de laje (parede ou viga) preparado pela descida de cargas. */
export interface ApoioLaje {
  type: 'wall' | 'beam' | string; o: 'H' | 'V'; x1: number; y1: number; x2: number; y2: number;
  b?: {top: number; bm: {name: string}}; l?: {top: number; label: string};
}

export function slabPP(sl: Partial<LajeMotor>, P: ParamAlvenaria): number;
export function slabDir(sl: LajeMotor): 'bi' | 'x' | 'y';
export function slabLoads(sl: LajeMotor, P: ParamAlvenaria): CargasLaje;
export function supOK(s: ApoioLaje, sl: {level: number}): boolean;
export const USOS: {k: string; lab: string; q: number}[];

// demais exportações de alvenaria.js, ainda sem tipos (usadas pelos módulos em JS)
export const FBK_LIST: number[];
export const TAB32: number[][];
export function matSpec(fbk: number): any;
export function fpkRatio(fbk: number): number;
export function argOf(fa: number): number;
export const ARG: any[];
export const BARS: any[];
export const TRELICAS: any[];
export const S2TAB: any;
export const FR: any;
export const ALV_PP: Record<string, number>;
export const ONEWAY: string[];
export function defaultCalc(sys?: string): any;
export function calcStructure(S: any, RES: any): any;
export function fmt3(n: number): string;
