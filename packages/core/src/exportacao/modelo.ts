/**
 * Opções de exportação (decisão do dono de 22/11/2026: as pranchas passam a ser montadas no HXF_OPD). O que sobra
 * aqui é o que os desenhos, o DXF dos desenhos, a lista de materiais e o memorial precisam:
 *  - escalas recomendadas das plantas e das elevações (vão no arquivo .hxfd; o OPD pode mudar);
 *  - medidas dos blocos nos desenhos;
 *  - desenhos incluídos;
 *  - camadas e unidade do DXF;
 *  - notas de projeto adicionais;
 *  - responsável técnico (memorial, lista de materiais e campos do selo no .hxfd).
 */
import {CAMADAS_PADRAO, type CamadaId} from './desenho';

export interface ModeloExportacao {
  empresa: string; responsavel: string; registro: string;
  /** contato do responsável (telefone, e-mail), uma informação por linha */
  contato?: string;
  /** notas de projeto adicionais, uma por linha (somadas às geradas do projeto) */
  notas: string;
  escalaPlanta: number; escalaElevacao: number;
  unidadeDxf: 'mm' | 'cm' | 'm'; medidas: boolean;
  camadas: Record<CamadaId, {nome: string; cor: number}>;
  /** desenhos incluídos (a chave "pranchas" é a dos arquivos antigos) */
  desenhos: {fiada1: boolean; fiada2: boolean; elevacoes: boolean; fundacao: boolean; formas: boolean; armacao: boolean; vistas3d: boolean};
}
export interface DadosProjeto { obra: string; cliente: string; endereco: string; revisao: string; data: string; preliminar: boolean; }

/** escalas oferecidas para plantas e elevações */
export const ESCALAS = [20, 25, 50, 75, 100, 125, 200, 250] as const;

export function modeloPadrao(): ModeloExportacao {
  return {
    empresa: '', responsavel: '', registro: '', notas: '', escalaPlanta: 50, escalaElevacao: 25, unidadeDxf: 'cm', medidas: false,
    camadas: Object.fromEntries(Object.entries(CAMADAS_PADRAO).map(([k, v]) => [k, {nome: v.nome, cor: v.cor}])) as ModeloExportacao['camadas'],
    desenhos: {fiada1: true, fiada2: true, elevacoes: true, fundacao: true, formas: true, armacao: true, vistas3d: true}
  };
}

/**
 * Modelo guardado (inclusive o antigo, de quando havia pranchas): completa com o padrão e descarta o que era da folha
 * (formato, leiaute, folha própria, campos do carimbo, escala automática).
 */
export function normalizarModelo(salvo: unknown): ModeloExportacao {
  const P = modeloPadrao();
  if (!salvo || typeof salvo !== 'object') return P;
  const s = salvo as Record<string, any>;
  const txt = (k: 'empresa' | 'responsavel' | 'registro' | 'notas') => (typeof s[k] === 'string' ? s[k] : P[k]);
  const esc = (v: unknown, p: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : p);
  const inc = {...P.desenhos};
  for (const k of Object.keys(inc) as (keyof typeof inc)[]) { const v = s.desenhos?.[k] ?? s.pranchas?.[k]; if (typeof v === 'boolean') inc[k] = v; }
  const camadas = {...P.camadas};
  for (const k of Object.keys(camadas) as CamadaId[]) {
    const c = s.camadas?.[k];
    if (c && typeof c.nome === 'string' && Number.isFinite(c.cor)) camadas[k] = {nome: c.nome, cor: c.cor};
  }
  return {
    empresa: txt('empresa'), responsavel: txt('responsavel'), registro: txt('registro'), notas: txt('notas'),
    ...(typeof s.contato === 'string' ? {contato: s.contato} : {}),
    escalaPlanta: esc(s.escalaPlanta, P.escalaPlanta), escalaElevacao: esc(s.escalaElevacao, P.escalaElevacao),
    unidadeDxf: s.unidadeDxf === 'mm' || s.unidadeDxf === 'm' ? s.unidadeDxf : 'cm', medidas: s.medidas === true,
    camadas, desenhos: inc
  };
}

export const escalaTexto = (e: number): string => `1:${e}`;
