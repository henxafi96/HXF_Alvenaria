/**
 * Medição na planta (pedido do dono, 28/11/2026): distância entre dois pontos, só para consulta (não grava cota no
 * projeto), e largura de abertura medida na planta base por dois cliques.
 * Unidades: cm (unidades.ts).
 */
import type {Cm} from '../unidades';
import type {Ponto, PavimentoL, ConfigLancamento, ParedeL} from './edicao';
import {horizontal} from './edicao';

export interface Medida {
  /** distância entre os pontos */ d: Cm;
  /** componentes, em valor absoluto */ dx: Cm; dy: Cm;
}

/** arredonda a 0,1 cm: tira o ruído das coordenadas do DXF sem perder a medida de obra */
const decimo = (v: number): Cm => Math.round(v * 10) / 10;

/** distância entre `a` e `b` e as componentes em x e y, a 0,1 cm */
export function medir(a: Ponto, b: Ponto): Medida {
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
  return {d: decimo(Math.hypot(dx, dy)), dx: decimo(dx), dy: decimo(dy)};
}

/**
 * Largura de vão medida na planta base: a maior componente entre os dois pontos. As paredes são ortogonais, então o
 * vão corre em x ou em y; com os cliques em cantos de faces opostas da parede (ombreira de um lado, ombreira do
 * outro), a componente transversal é a espessura e não entra na largura. Ex.: (0, 0) a (80, 15) → 80 cm.
 */
export function larguraMedida(a: Ponto, b: Ponto): Cm {
  const m = medir(a, b);
  return Math.max(m.dx, m.dy);
}

/** cantos de um retângulo */
const cantos = (x1: Cm, y1: Cm, x2: Cm, y2: Cm): Ponto[] => [{x: x1, y: y1}, {x: x2, y: y1}, {x: x2, y: y2}, {x: x1, y: y2}];

/** cantos das faces de uma parede (eixo ± t/2 nas pontas) */
function cantosParede(w: ParedeL, t: Cm): Ponto[] {
  const x1 = Math.min(w.x1, w.x2), x2 = Math.max(w.x1, w.x2), y1 = Math.min(w.y1, w.y2), y2 = Math.max(w.y1, w.y2);
  return horizontal(w) ? cantos(x1, y1 - t / 2, x2, y1 + t / 2) : cantos(x1 - t / 2, y1, x1 + t / 2, y2);
}

/**
 * Pontos em que o cursor da medição se prende, além dos vértices da planta base: pontas do eixo e cantos das faces das
 * paredes, ombreiras das aberturas nas duas faces, cantos de lajes, escadas e pilares e pontas das vigas.
 */
export function pontosDeMedida(f: Pick<PavimentoL, 'walls' | 'openings' | 'slabs' | 'beams' | 'stairs' | 'pillars'>, C: ConfigLancamento): Ponto[] {
  const out: Ponto[] = [];
  for (const w of f.walls) {
    const t = w.t ?? C.t;
    out.push({x: w.x1, y: w.y1}, {x: w.x2, y: w.y2}, ...cantosParede(w, t));
  }
  for (const o of f.openings) {
    const w = f.walls.find(k => k.id === o.wallId); if (!w) continue;
    const t = w.t ?? C.t, hz = horizontal(w);
    for (const s of [o.pos, o.pos + o.w]) for (const e of [-t / 2, t / 2])
      out.push(hz ? {x: w.x1 + s, y: w.y1 + e} : {x: w.x1 + e, y: w.y1 + s}); // posição ao longo do eixo, a partir de (x1, y1)
  }
  for (const r of [...f.slabs, ...f.stairs]) out.push(...cantos(r.x1, r.y1, r.x2, r.y2));
  for (const v of f.beams) out.push({x: v.x1, y: v.y1}, {x: v.x2, y: v.y2});
  for (const p of f.pillars) out.push(...cantos(p.x - p.bx / 2, p.y - p.by / 2, p.x + p.bx / 2, p.y + p.by / 2));
  return out;
}

/**
 * Prende o ponto da medição no ponto de referência mais próximo a até `tol`; sem nenhum por perto, o ponto fica onde
 * foi clicado (a medição não usa a malha de lançamento, que mudaria a medida).
 */
export function encaixarMedida(p: Ponto, pontos: readonly Ponto[], tol: Cm): Ponto & {preso: boolean} {
  let best: Ponto | null = null, bd = tol;
  for (const q of pontos) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= bd) { bd = d; best = q; } }
  return best ? {x: best.x, y: best.y, preso: true} : {x: p.x, y: p.y, preso: false};
}
