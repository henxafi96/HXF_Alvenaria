/**
 * Sólidos dos elementos de concreto e da fundação para a vista 3D.
 *
 * Só geometria: as dimensões vêm do lançamento e dos resultados do motor (paginação e fundações), sem critério
 * normativo novo. Coordenadas em cm: x e y da planta, z para cima a partir da base do pavimento (ou do térreo, na
 * fundação). A cota de topo dos elementos da fundação é uma convenção de representação, não de cálculo:
 *  - baldrame e radier com o topo em z = 0 (base das paredes do térreo);
 *  - blocos e sapatas isoladas com o topo no fundo do baldrame padrão (z = −hB), estacas a partir do fundo do bloco;
 *  - sapata corrida sob o próprio baldrame.
 */
import type {Cm} from '../unidades';
import {pillarRect, stairInfo, type ResultadoPaginacao} from '../motor/paginacao';
import {estType} from '../motor/fundacoes';
import type {ElementosFundacao, ParamFund, ResultadoFundacao} from '../motor/fundacoes';

export type Ponto3 = readonly [number, number, number];
/** caixa alinhada aos eixos, cilindro vertical ou sólido de 8 vértices (anel de baixo e anel de cima, mesma ordem) */
export type Forma =
  | {t: 'caixa'; x1: Cm; y1: Cm; z1: Cm; x2: Cm; y2: Cm; z2: Cm}
  | {t: 'cilindro'; x: Cm; y: Cm; r: Cm; z1: Cm; z2: Cm}
  | {t: 'solido'; v: Ponto3[]};

export type TipoSolido = 'viga' | 'pilar' | 'escada' | 'baldrame' | 'sapataCorrida' | 'bloco' | 'estaca' | 'sapata' | 'radier' | 'vigaBorda';
/** um sólido e o elemento do projeto que ele representa (para a seleção) */
export interface Solido { tipo: TipoSolido; nome: string; forma: Forma; el: {tipo: 'viga' | 'pilar' | 'escada' | 'bloco' | 'sapata' | 'baldrame' | 'radier'; id: string}; }

const caixa = (x1: Cm, y1: Cm, z1: Cm, x2: Cm, y2: Cm, z2: Cm): Forma => ({t: 'caixa', x1: Math.min(x1, x2), y1: Math.min(y1, y2), z1: Math.min(z1, z2), x2: Math.max(x1, x2), y2: Math.max(y1, y2), z2: Math.max(z1, z2)});

/** área com sinal do anel no plano xy (positiva no sentido anti-horário visto de cima) */
const areaXY = (a: readonly Ponto3[]): number => a.reduce((s, p, i) => { const q = a[(i + 1) % a.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
/** sólido de 8 vértices com os anéis no sentido anti-horário visto de cima, para as faces apontarem para fora */
function solido(baixo: Ponto3[], cima: Ponto3[]): Forma {
  return areaXY(baixo) < 0 ? {t: 'solido', v: [...baixo].reverse().concat([...cima].reverse())} : {t: 'solido', v: [...baixo, ...cima]};
}

/** faces de um sólido de 8 vértices, com a normal para fora (índices dos vértices) */
export const FACES_SOLIDO: readonly (readonly number[])[] = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];

/** volume em cm³ (sólido: soma dos tetraedros das faces em leque, teorema da divergência) */
export function volume(f: Forma): number {
  if (f.t === 'caixa') return (f.x2 - f.x1) * (f.y2 - f.y1) * (f.z2 - f.z1);
  if (f.t === 'cilindro') return Math.PI * f.r * f.r * (f.z2 - f.z1);
  let V = 0;
  for (const face of FACES_SOLIDO) {
    const p0 = f.v[face[0]!]!;
    for (let i = 1; i + 1 < face.length; i++) {
      const a = f.v[face[i]!]!, b = f.v[face[i + 1]!]!;
      V += (p0[0] * (a[1] * b[2] - a[2] * b[1]) - p0[1] * (a[0] * b[2] - a[2] * b[0]) + p0[2] * (a[0] * b[1] - a[1] * b[0])) / 6;
    }
  }
  return V;
}

/** limites [mín, máx] de uma forma, por eixo */
export function limitesForma(f: Forma): {min: Ponto3; max: Ponto3} {
  if (f.t === 'caixa') return {min: [f.x1, f.y1, f.z1], max: [f.x2, f.y2, f.z2]};
  if (f.t === 'cilindro') return {min: [f.x - f.r, f.y - f.r, f.z1], max: [f.x + f.r, f.y + f.r, f.z2]};
  const m = [0, 1, 2].map(i => Math.min(...f.v.map(p => p[i]!))), M = [0, 1, 2].map(i => Math.max(...f.v.map(p => p[i]!)));
  return {min: [m[0]!, m[1]!, m[2]!], max: [M[0]!, M[1]!, M[2]!]};
}

/**
 * Posição das estacas no bloco, em relação ao centro, com espaçamento e entre eixos: 1 no centro; 2 alinhadas;
 * 3 em triângulo equilátero (centro de gravidade no centro do bloco); 4 em quadrado. Mesma disposição da planta
 * de locação (o motor dimensiona o bloco com esse arranjo).
 */
export function posicoesEstacas(n: number, e: Cm): [Cm, Cm][] {
  const k = Math.max(1, Math.min(4, Math.round(n) || 1));
  if (k === 1) return [[0, 0]];
  if (k === 2) return [[-e / 2, 0], [e / 2, 0]];
  if (k === 3) return [[-e / 2, -e * Math.sqrt(3) / 6], [e / 2, -e * Math.sqrt(3) / 6], [0, e * Math.sqrt(3) / 3]];
  return [[-e / 2, -e / 2], [e / 2, -e / 2], [-e / 2, e / 2], [e / 2, e / 2]];
}

/**
 * Lance de escada: laje inclinada de espessura esp (medida na perpendicular, logo esp/cos α na vertical) e os
 * degraus em cunha por cima dela. O piso e o espelho saem de stairInfo do motor (o mesmo da planta).
 */
export function solidosEscada(e: {id: string; name: string; x1: Cm; y1: Cm; x2: Cm; y2: Cm; dir: string; base: Cm; top: Cm; esp: Cm}, C: {espelho?: number}): Solido[] {
  const si = stairInfo(e, C), r = si.r, el = {tipo: 'escada' as const, id: e.id};
  const emX = e.dir === '+x' || e.dir === '-x', w0 = emX ? r.y1 : r.x1, w1 = emX ? r.y2 : r.x2;
  // (s ao longo da subida, w na largura, z) → (x, y, z)
  const P = (s: number, w: number, z: number): Ponto3 =>
    e.dir === '+x' ? [r.x1 + s, w, z] : e.dir === '-x' ? [r.x2 - s, w, z] : e.dir === '+y' ? [w, r.y1 + s, z] : [w, r.y2 - s, z];
  const L = si.along, sobe = e.top - e.base, ev = e.esp * Math.hypot(L, sobe) / Math.max(1e-9, L);
  const zl = (s: number) => e.base + sobe * s / Math.max(1e-9, L);
  const out: Solido[] = [{tipo: 'escada', nome: e.name, el,
    forma: solido([P(0, w0, zl(0) - ev), P(L, w0, zl(L) - ev), P(L, w1, zl(L) - ev), P(0, w1, zl(0) - ev)], [P(0, w0, zl(0)), P(L, w0, zl(L)), P(L, w1, zl(L)), P(0, w1, zl(0))])}];
  for (let i = 0; i < si.n; i++) {
    const s0 = i * si.piso, s1 = (i + 1) * si.piso, z0 = e.base + i * si.espelho, z1 = z0 + si.espelho;
    out.push({tipo: 'escada', nome: `${e.name} degrau ${i + 1}`, el,
      forma: solido([P(s0, w0, z0), P(s1, w0, z1), P(s1, w1, z1), P(s0, w1, z0)], [P(s0, w0, z1), P(s1, w0, z1), P(s1, w1, z1), P(s0, w1, z1)])});
  }
  return out;
}

/**
 * Elementos de concreto de um pavimento, com z a partir da base dele: vigas lançadas (seção b × h, fundo em
 * top − h, como na paginação), pilares (retângulo e alturas da paginação) e escadas. As vigas de respaldo e as
 * intermediárias dentro das canaletas já aparecem como concreto da cinta nos blocos.
 */
export function solidosPavimento(R: Pick<ResultadoPaginacao, 'beams' | 'pillars'>, escadas: readonly Parameters<typeof solidosEscada>[0][], C: {espelho?: number}): Solido[] {
  const out: Solido[] = [];
  for (const v of R.beams) {
    const bm = v.bm, b2 = (+bm.b || 14) / 2;
    const f = v.bo === 'H' ? caixa(bm.x1, bm.y1 - b2, v.bot, bm.x2, bm.y1 + b2, v.top) : caixa(bm.x1 - b2, bm.y1, v.bot, bm.x1 + b2, bm.y2, v.top);
    out.push({tipo: 'viga', nome: bm.name, forma: f, el: {tipo: 'viga', id: bm.id}});
  }
  for (const p of R.pillars) {
    const r = pillarRect(p.pl);
    out.push({tipo: 'pilar', nome: p.pl.name, forma: caixa(r.x1, r.y1, p.bot, r.x2, r.y2, p.top), el: {tipo: 'pilar', id: p.pl.id}});
  }
  for (const e of escadas) out.push(...solidosEscada(e, C));
  return out;
}

/** h0 da sapata: altura da base prismática, h/3 e no mínimo 20 cm (prática usual para a sapata rígida chanfrada) */
export const alturaBaseSapata = (h: Cm): Cm => Math.min(h, Math.max(20, Math.ceil(h / 3 / 5 - 1e-9) * 5));

/**
 * Fundação: radier com viga de borda, baldrames (e sapatas corridas), sapatas isoladas chanfradas, blocos e
 * estacas. Dimensões do resultado do motor (K) quando há; senão as do lançamento ou os valores padrão de Fp.
 */
export function solidosFundacao(els: ElementosFundacao, K: Partial<Pick<ResultadoFundacao, 'radiers' | 'sapatas' | 'blocks' | 'beams'>> | null, Fp: Pick<ParamFund, 'radH' | 'bB' | 'hB' | 'radBb' | 'radHb' | 'estacas' | 'estDef'>): Solido[] {
  const out: Solido[] = [];
  const res = <T extends object>(lista: readonly T[] | undefined, id: string, campo = 'el') => lista?.find(r => (r as Record<string, {id?: string} | undefined>)[campo]?.id === id);
  const hB = Math.max(20, +Fp.hB || 30), bB = Math.max(10, +Fp.bB || 15);
  for (const o of els.radiers) {
    const r = res(K?.radiers, o.id), h = Math.max(8, r?.h ?? o.h ?? Fp.radH ?? 12), el = {tipo: 'radier' as const, id: o.id};
    const x1 = Math.min(o.x1, o.x2), x2 = Math.max(o.x1, o.x2), y1 = Math.min(o.y1, o.y2), y2 = Math.max(o.y1, o.y2);
    out.push({tipo: 'radier', nome: o.name, forma: caixa(x1, y1, -h, x2, y2, 0), el});
    const bb = Math.max(10, +Fp.radBb || 25), hb = Math.max(h, +Fp.radHb || 30);
    if (hb > h) for (const f of [caixa(x1, y1, -hb, x2, y1 + bb, -h), caixa(x1, y2 - bb, -hb, x2, y2, -h), caixa(x1, y1 + bb, -hb, x1 + bb, y2 - bb, -h), caixa(x2 - bb, y1 + bb, -hb, x2, y2 - bb, -h)])
      out.push({tipo: 'vigaBorda', nome: `${o.name} viga de borda`, forma: f, el});
  }
  for (const o of els.baldrames) {
    const r = res(K?.beams, o.id, 'vb'), b = Math.max(10, r?.b ?? o.b ?? bB), h = Math.max(20, r?.h ?? o.h ?? hB), hz = o.y1 === o.y2, el = {tipo: 'baldrame' as const, id: o.id};
    const seg = (w: number, z1: number, z2: number) => hz ? caixa(o.x1 - b / 2, o.y1 - w / 2, z1, o.x2 + b / 2, o.y1 + w / 2, z2) : caixa(o.x1 - w / 2, o.y1 - b / 2, z1, o.x1 + w / 2, o.y2 + b / 2, z2);
    out.push({tipo: 'baldrame', nome: o.name, forma: seg(b, -h, 0), el});
    const Bc = r?.Bc ?? o.Bc, hc = r?.hc;
    if (o.corrida && Bc! > 0) out.push({tipo: 'sapataCorrida', nome: `${o.name} sapata corrida`, forma: seg(Bc!, -h - Math.max(20, hc ?? 25), -h), el});
  }
  for (const o of els.sapatas) {
    const r = res(K?.sapatas, o.id), B = Math.max(30, r?.B ?? o.B ?? 60), h = Math.max(20, r?.h ?? o.h ?? 25), el = {tipo: 'sapata' as const, id: o.id};
    const h0 = alturaBaseSapata(h), z2 = -hB, z1 = z2 - h, a = Math.min(B, bB + 5) / 2;
    out.push({tipo: 'sapata', nome: o.name, forma: caixa(o.x - B / 2, o.y - B / 2, z1, o.x + B / 2, o.y + B / 2, z1 + h0), el});
    if (h > h0) out.push({tipo: 'sapata', nome: o.name, el, forma: solido(
      [[o.x - B / 2, o.y - B / 2, z1 + h0], [o.x + B / 2, o.y - B / 2, z1 + h0], [o.x + B / 2, o.y + B / 2, z1 + h0], [o.x - B / 2, o.y + B / 2, z1 + h0]],
      [[o.x - a, o.y - a, z2], [o.x + a, o.y - a, z2], [o.x + a, o.y + a, z2], [o.x - a, o.y + a, z2]])});
  }
  for (const o of els.blocos) {
    const r = res(K?.blocks, o.id), E = estType(Fp, o.est), D = E.D, n = Math.max(1, Math.min(4, +o.n || 1));
    const [w, d] = r?.a ? (o.dir === 'y' ? [r.b!, r.a] : [r.a, r.b!]) : [60, 60], h = Math.max(30, r?.h ?? 40), e = r?.e ?? Math.max(3 * D, D + 60);
    const el = {tipo: 'bloco' as const, id: o.id}, z2 = -hB, z1 = z2 - h;
    out.push({tipo: 'bloco', nome: o.name, forma: caixa(o.x - w / 2, o.y - d / 2, z1, o.x + w / 2, o.y + d / 2, z2), el});
    const Lc = Math.max(100, (E.L || 6) * 100); // comprimento da estaca: m → cm
    posicoesEstacas(n, e).forEach(([u, v], i) => out.push({tipo: 'estaca', nome: `${o.name} estaca ${i + 1}`, el,
      forma: {t: 'cilindro', x: o.x + (o.dir === 'y' ? v : u), y: o.y + (o.dir === 'y' ? u : v), r: D / 2, z1: z1 - Lc, z2: z1 + 5}}));
  }
  return out;
}
