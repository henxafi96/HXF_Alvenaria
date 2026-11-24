/**
 * Detalhamento dos elementos de fundação, exceto as estacas (pedido do dono, 23/11/2026): blocos sobre estacas,
 * sapatas isoladas e sapatas corridas sob as baldrames. Cada desenho traz planta e corte (ou a seção transversal),
 * na escala das seções (1:25), com as barras do quadro de ferros da fundação (fundAll) e as cotas.
 *
 * Geometria de cálculo (motor/fundacoes.ts):
 * - bloco de 1 estaca: a × a × h, estaca centrada, embutida 10 cm; estribos horizontais fechados (N1) e verticais nas
 *   2 direções (N2);
 * - bloco de 2 estacas: a (ao longo do eixo das estacas) × b × h, estacas a ±e/2; tirante N1 sobre as estacas com
 *   ganchos até o topo, estribos verticais N2, estribos horizontais (pele) N3, malha de distribuição N4/N5
 *   (NBR 6118, 22.7.4.1.2);
 * - blocos de 3 e 4 estacas (Blévot): estacas em triângulo equilátero ou quadrado de lado e; faixas N1 sobre as
 *   estacas, malha inferior N2/N4, estribos horizontais N3;
 * - sapata isolada: B × B × h (rígida, h ≥ (B − a)/3), malha N1 nas duas direções com ganchos;
 * - sapata corrida: B_c × h_c sob a baldrame b × h, armadura transversal N5 com ganchos e longitudinal N6.
 * Lastro de concreto magro de 5 cm sob todos (NBR 6122:2022, 7.7.3 e 8.5.5).
 */
import {fmt} from '../unidades';
import {hook90, type LinhaFerro} from '../motor/norma';
import type {BlocoLancado, ResultadoBaldrame, SapataLancada} from '../motor/fundacoes';
import {CORES, limitesDe, type CamadaId, type Desenho, type Primitiva, type TipoArmadura} from './desenho';
import {chamada, linhasDe} from './estrutura';

const LASTRO = 5;
const CINZA: [number, number, number] = [0.82, 0.83, 0.82];
const T = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false, c: CamadaId = 'texto', arm?: TipoArmadura): Primitiva => ({t: 'texto', c, x, y, h, s, al, negrito, ...(arm ? {arm} : {})});
const R = (c: CamadaId, x0: number, y0: number, x1: number, y1: number, extra: {fundo?: [number, number, number]; tracejado?: boolean; arm?: TipoArmadura} = {}): Primitiva =>
  ({t: 'poli', c, pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true, ...(extra.fundo ? {fundo: extra.fundo} : {}), ...(extra.arm ? {arm: extra.arm} : {})});
const L = (c: CamadaId, x1: number, y1: number, x2: number, y2: number, extra: {tracejado?: boolean; arm?: TipoArmadura} = {}): Primitiva => ({t: 'linha', c, x1, y1, x2, y2, ...extra});
/** cota horizontal (y) ou vertical (x) com o valor */
function cotaH(prims: Primitiva[], x0: number, x1: number, y: number, txt?: string): void {
  prims.push(L('cota', x0, y, x1, y), L('cota', x0, y - 3, x0, y + 3), L('cota', x1, y - 3, x1, y + 3), T((x0 + x1) / 2, y + 2, 6, txt ?? fmt(x1 - x0), 'centro', false, 'cota'));
}
function cotaV(prims: Primitiva[], y0: number, y1: number, x: number, txt?: string): void {
  prims.push(L('cota', x, y0, x, y1), L('cota', x - 3, y0, x + 3, y0), L('cota', x - 3, y1, x + 3, y1), T(x - 3, (y0 + y1) / 2 - 2, 6, txt ?? fmt(y1 - y0), 'dir', false, 'cota'));
}
/** lastro sob uma peça de x0 a x1 com a base em y (hachura simples) */
function lastro(prims: Primitiva[], x0: number, x1: number, y: number): void {
  prims.push(R('fundacao', x0 - 5, y - LASTRO, x1 + 5, y, {fundo: CORES.fundacao}));
  prims.push(T(x1 + 8, y - LASTRO + 0.5, 5, `lastro de concreto magro ${LASTRO} cm`, 'esq', false, 'cota'));
}
/** lista das posições do elemento embaixo do desenho: "N1 2Ø10 C=225 - tirante sobre as estacas" */
function legenda(prims: Primitiva[], rows: readonly LinhaFerro[], el: string, x: number, y: number): void {
  linhasDe(rows, el).forEach((r, i) => prims.push(T(x, y - i * 9, 6.5, `${chamada(r)} - ${r.obs}`, 'esq', false, 'armadura', r.obs.startsWith('estribo') ? 'est' : r.obs.includes('malha inferior') || r.obs.includes('distribuição') ? 'dist' : 'pos')));
}

/** estacas do bloco em coordenadas locais (eixo das estacas em x, centro do retângulo em 0, cm) */
export function estacasDoBloco(n: number, e: number): [number, number][] {
  if (n <= 1) return [[0, 0]];
  if (n === 2) return [[-e / 2, 0], [e / 2, 0]];
  if (n === 3) { const h = e * Math.sqrt(3) / 2, y0 = -h / 2; return [[-e / 2, y0], [e / 2, y0], [0, y0 + h]]; }
  return [[-e / 2, -e / 2], [e / 2, -e / 2], [e / 2, e / 2], [-e / 2, e / 2]];
}

/** blocos iguais (mesmas estacas, dimensões e linhas do quadro) agrupados num só desenho */
export function gruposDeBlocos(blocos: readonly BlocoLancado[], rows: readonly LinhaFerro[]): {nomes: string[]; bl: BlocoLancado}[] {
  const out: {chave: string; nomes: string[]; bl: BlocoLancado}[] = [];
  for (const bl of blocos) {
    const ferros = linhasDe(rows, bl.name).map(r => [r.pos, r.phi, r.n, r.comp].join(':')).join('|');
    const chave = [bl.n, bl.a, bl.b, bl.h, bl.e ?? 0, bl.E?.D, ferros].join('#');
    const g = out.find(x => x.chave === chave);
    if (g) g.nomes.push(bl.name); else out.push({chave, nomes: [bl.name], bl});
  }
  return out.map(({nomes, bl}) => ({nomes, bl}));
}
const tituloGrupo = (tipo: string, nomes: string[]) => `${tipo} ${nomes[0]}${nomes.length > 1 ? ` (iguais: ${nomes.join(', ')})` : ''}`;

/**
 * Bloco sobre estacas: planta (contorno, estacas tracejadas, armadura principal sobre as estacas) e corte A
 * (concreto, estacas embutidas 10 cm, tirante com ganchos até o topo, estribos horizontais, lastro), com cotas e a
 * lista das posições do quadro. Para grupos de blocos iguais, um desenho só.
 */
export function desenhoBloco(nomes: string[], bl: BlocoLancado, rows: readonly LinhaFerro[], cob: number): Desenho {
  const prims: Primitiva[] = [], n = bl.n, a = bl.a ?? 60, b = bl.b ?? a, h = bl.h ?? 40, e = bl.e ?? 0, D = bl.E?.D ?? 30, c = cob;
  const est = estacasDoBloco(n, e), el = bl.name;
  // ---------- planta (centro em 0, 0)
  prims.push(T(-a / 2, b / 2 + 16, 8, 'PLANTA', 'esq', true));
  prims.push(R('concreto', -a / 2, -b / 2, a / 2, b / 2, {fundo: CINZA}));
  for (const [x, y] of est) prims.push({t: 'circulo', c: 'estaca', x, y, r: D / 2}, L('eixo', x - D / 2 - 4, y, x + D / 2 + 4, y), L('eixo', x, y - D / 2 - 4, x, y + D / 2 + 4));
  const r1 = linhasDe(rows, el, 'N1')[0];
  if (n === 1) {
    prims.push(R('armadura', -a / 2 + c, -b / 2 + c, a / 2 - c, b / 2 - c, {arm: 'est'}));
    prims.push(T(-a / 2 + c + 2, b / 2 - c - 8, 6, r1 ? String(r1.pos) : 'N1', 'esq', false, 'armadura', 'est'));
  } else {
    // armadura principal: n = 2, faixa ao longo do eixo; n = 3 e 4, faixas sobre os lados entre estacas
    const nb = bl.bars?.n ?? 2, sp = Math.min(5, D / Math.max(1, nb));
    const lados: [[number, number], [number, number]][] = n === 2 ? [[est[0]!, est[1]!]] : est.map((p, i) => [p, est[(i + 1) % est.length]!] as [[number, number], [number, number]]);
    for (const [p, q] of lados) {
      const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
      const ext = n === 2 ? (a - 2 * c - len) / 2 : 20;
      for (let k = 0; k < nb; k++) {
        const o = (k - (nb - 1) / 2) * sp;
        prims.push(L('armadura', p[0] - ux * ext + nx * o, p[1] - uy * ext + ny * o, q[0] + ux * ext + nx * o, q[1] + uy * ext + ny * o, {arm: 'pos'}));
      }
    }
    if (r1) prims.push(T(0, n === 2 ? D / 2 + 6 : -b / 2 + 5, 6.5, `${chamada(r1)}${n > 2 ? ` (${n} faixas)` : ''}`, 'centro', true, 'armadura', 'pos'));
  }
  cotaH(prims, -a / 2, a / 2, -b / 2 - 12);
  cotaV(prims, -b / 2, b / 2, -a / 2 - 12);
  if (n >= 2) cotaH(prims, est[0]![0], est[1]![0], b / 2 + 6, `e = ${fmt(e)}`);
  prims.push(T(-a / 2, -b / 2 - 26, 6, n === 2 ? `eixo das estacas na direção ${String(bl.el?.dir ?? 'x').toUpperCase()}` : `${n} estaca(s) Ø${fmt(D)} (${bl.E?.nome ?? ''})`.trim(), 'esq', false, 'cota'));
  // ---------- corte A (base do bloco em y = −h/2, ao lado da planta)
  const x0 = a / 2 + 70 + a / 2, y0 = -h / 2, X = (u: number) => x0 + u;
  prims.push(T(X(-a / 2), y0 + h + 16, 8, 'CORTE A', 'esq', true));
  prims.push(R('concreto', X(-a / 2), y0, X(a / 2), y0 + h, {fundo: CINZA}));
  lastro(prims, X(-a / 2), X(a / 2), y0);
  const xs = [...new Set(est.map(p => Math.round(p[0] * 10) / 10))];
  for (const x of xs) { prims.push(R('estaca', X(x - D / 2), y0 - 40, X(x + D / 2), y0, {fundo: [1, 1, 1]}), R('estaca', X(x - D / 2), y0, X(x + D / 2), y0 + 10)); prims.push(L('estaca', X(x - D / 2 - 4), y0 - 40, X(x + D / 2 + 4), y0 - 44, {tracejado: true})); }
  if (n === 1) {
    // estribos horizontais fechados (N1) e verticais (N2) em gaiola
    const s1 = 10, k1 = Math.floor((h - 2 * c) / s1) + 1;
    for (let k = 0; k < k1; k++) prims.push(L('armadura', X(-a / 2 + c), y0 + c + k * s1, X(a / 2 - c), y0 + c + k * s1, {arm: 'est'}));
    prims.push({t: 'poli', c: 'armadura', arm: 'est', pts: [X(-a / 2 + c), y0 + h - c, X(-a / 2 + c), y0 + c, X(a / 2 - c), y0 + c, X(a / 2 - c), y0 + h - c], fechada: false});
  } else {
    const g = h - 2 * c, yb = y0 + c + 10; // acima do topo das estacas embutidas
    prims.push({t: 'poli', c: 'armadura', arm: 'pos', pts: [X(-a / 2 + c), yb + g - 10, X(-a / 2 + c), yb, X(a / 2 - c), yb, X(a / 2 - c), yb + g - 10], fechada: false});
    // estribos horizontais (pele) c/15 acima do tirante
    for (let y = yb + 15; y <= y0 + h - c + 1e-9; y += 15) prims.push(L('armadura', X(-a / 2 + c), y, X(a / 2 - c), y, {arm: 'est', tracejado: true}));
  }
  cotaH(prims, X(-a / 2), X(a / 2), y0 - LASTRO - 12);
  cotaV(prims, y0, y0 + h, X(a / 2) + 14);
  prims.push(T(X(a / 2) + 18, y0 + 6, 5.5, 'estaca embutida 10 cm', 'esq', false, 'cota'));
  // lista das posições
  legenda(prims, rows, el, -a / 2, Math.min(-b / 2 - 40, y0 - LASTRO - 30));
  return {titulo: tituloGrupo('Bloco', nomes), prims, limites: limitesDe(prims)};
}

/** sapatas iguais agrupadas (mesmas dimensões e malha) */
export function gruposDeSapatas(sapatas: readonly SapataLancada[], rows: readonly LinhaFerro[]): {nomes: string[]; sp: SapataLancada}[] {
  const out: {chave: string; nomes: string[]; sp: SapataLancada}[] = [];
  for (const sp of sapatas) {
    const chave = [sp.B, sp.h, linhasDe(rows, sp.name).map(r => [r.pos, r.phi, r.n, r.comp].join(':')).join('|')].join('#');
    const g = out.find(x => x.chave === chave);
    if (g) g.nomes.push(sp.name); else out.push({chave, nomes: [sp.name], sp});
  }
  return out.map(({nomes, sp}) => ({nomes, sp}));
}

/**
 * Sapata isolada: planta com a malha nas duas direções (todas as barras) e o apoio da baldrame (tracejado), e
 * corte A com a malha (barras de uma direção com ganchos, a outra em seção), lastro e cotas.
 */
export function desenhoSapata(nomes: string[], sp: SapataLancada, rows: readonly LinhaFerro[], cob: number, bB: number): Desenho {
  const prims: Primitiva[] = [], B = sp.B, h = sp.h, c = cob, el = sp.name, m = sp.mt, r1 = linhasDe(rows, el, 'N1')[0];
  const nb = Math.floor((B - 2 * c) / m.s) + 1, passo = (B - 2 * c) / Math.max(1, nb - 1);
  prims.push(T(-B / 2, B / 2 + 16, 8, 'PLANTA', 'esq', true));
  prims.push(R('concreto', -B / 2, -B / 2, B / 2, B / 2, {fundo: CINZA}));
  for (let k = 0; k < nb; k++) {
    const u = -B / 2 + c + k * passo;
    prims.push(L('armadura', -B / 2 + c, u, B / 2 - c, u, {arm: 'pos'}), L('armadura', u, -B / 2 + c, u, B / 2 - c, {arm: 'pos'}));
  }
  prims.push(R('referencia', -bB / 2, -bB / 2, bB / 2, bB / 2), T(bB / 2 + 2, bB / 2 + 2, 5.5, 'baldrame', 'esq', false, 'cota'));
  cotaH(prims, -B / 2, B / 2, -B / 2 - 12);
  cotaV(prims, -B / 2, B / 2, -B / 2 - 12);
  // corte A
  const x0 = B + 70, y0 = -h / 2, X = (u: number) => x0 + u, g = hook90(m.d);
  prims.push(T(X(-B / 2), y0 + h + 30, 8, 'CORTE A', 'esq', true));
  prims.push(R('concreto', X(-B / 2), y0, X(B / 2), y0 + h, {fundo: CINZA}));
  prims.push(R('referencia', X(-bB / 2), y0 + h, X(bB / 2), y0 + h + 20), T(X(bB / 2) + 2, y0 + h + 8, 5.5, 'baldrame', 'esq', false, 'cota'));
  lastro(prims, X(-B / 2), X(B / 2), y0);
  const yb = y0 + c + m.d / 20;
  prims.push({t: 'poli', c: 'armadura', arm: 'pos', pts: [X(-B / 2 + c), yb + Math.min(g, h - 2 * c), X(-B / 2 + c), yb, X(B / 2 - c), yb, X(B / 2 - c), yb + Math.min(g, h - 2 * c)], fechada: false});
  for (let k = 0; k < nb; k++) prims.push({t: 'circulo', c: 'armadura', arm: 'pos', x: X(-B / 2 + c + k * passo), y: yb + m.d / 10, r: Math.max(m.d / 20, 0.4), fundo: CORES.grf});
  cotaH(prims, X(-B / 2), X(B / 2), y0 - LASTRO - 12);
  cotaV(prims, y0, y0 + h, X(B / 2) + 14);
  legenda(prims, rows, el, -B / 2, -B / 2 - 40);
  return {titulo: tituloGrupo('Sapata', nomes), prims, limites: limitesDe(prims)};
}

/**
 * Seção transversal da sapata corrida sob a baldrame: sapata B_c × h_c com a armadura transversal (N5, ganchos) e a
 * longitudinal de distribuição (N6, em seção), baldrame b × h com as barras e o estribo, lastro e cotas.
 */
export function desenhoSapataCorrida(r: ResultadoBaldrame, rows: readonly LinhaFerro[], cob: number): Desenho {
  const prims: Primitiva[] = [], Bc = r.Bc ?? 60, hc = r.hc ?? 25, b = r.b, h = r.h, c = cob, el = r.vb.name, elC = `${el} (sapata corrida)`;
  prims.push(R('concreto', -Bc / 2, 0, Bc / 2, hc, {fundo: CINZA}));
  prims.push(R('concreto', -b / 2, hc, b / 2, hc + h, {fundo: CINZA}));
  lastro(prims, -Bc / 2, Bc / 2, 0);
  // sapata: N5 transversal com ganchos; N6 longitudinal em seção
  if (r.mt) {
    const g = Math.min(hook90(r.mt.d), hc - 2 * c), yb = c + r.mt.d / 20;
    prims.push({t: 'poli', c: 'armadura', arm: 'pos', pts: [-Bc / 2 + c, yb + g, -Bc / 2 + c, yb, Bc / 2 - c, yb, Bc / 2 - c, yb + g], fechada: false});
    const n6 = r.ml?.n ?? 0, d6 = r.ml?.d ?? 6.3;
    for (let k = 0; k < n6; k++) prims.push({t: 'circulo', c: 'armadura', arm: 'dist', x: n6 === 1 ? 0 : -Bc / 2 + c + 3 + (Bc - 2 * c - 6) * k / (n6 - 1), y: yb + r.mt.d / 10 + d6 / 20, r: Math.max(d6 / 20, 0.4), fundo: CORES.grf});
    const r5 = linhasDe(rows, elC, 'N5')[0], r6 = linhasDe(rows, elC, 'N6')[0];
    if (r5) prims.push(T(0, -LASTRO - 26, 6.5, `${chamada(r5)} - transversal ${r.mt.txt}`, 'centro', true, 'armadura', 'pos'));
    if (r6) prims.push(T(0, -LASTRO - 35, 6.5, `${chamada(r6)} - longitudinal (distribuição)`, 'centro', true, 'armadura', 'dist'));
  }
  // baldrame: estribo, inferior e superior
  const ye = hc;
  prims.push(R('armadura', -b / 2 + c, ye + c, b / 2 - c, ye + h - c, {arm: 'est'}));
  const fileira = (n: number, d: number, y: number, arm: TipoArmadura) => { const rr = d / 20, xa = -b / 2 + c + 0.5 + rr, xb = b / 2 - c - 0.5 - rr; for (let i = 0; i < n; i++) prims.push({t: 'circulo', c: 'armadura', arm, x: n === 1 ? 0 : xa + (xb - xa) * i / (n - 1), y, r: Math.max(rr, 0.4), fundo: CORES.grf}); };
  const inf = r.inf && 'd' in r.inf && r.inf.d ? r.inf : null, sup = r.sup && 'd' in r.sup && r.sup.d ? r.sup : null;
  if (inf) fileira(inf.n, inf.d, ye + c + 0.5 + inf.d / 20, 'pos');
  if (sup) fileira(sup.n, sup.d, ye + h - c - 0.5 - sup.d / 20, 'neg');
  const lb = linhasDe(rows, el);
  lb.forEach((q, i) => prims.push(T(b / 2 + 14, ye + h - 4 - i * 8, 6, chamada(q) + ` - ${q.obs}`, 'esq', false, 'armadura', q.pos === 'N3' ? 'est' : q.pos === 'N2' ? 'neg' : 'pos')));
  prims.push(T(-b / 2, ye + h + 10, 7, `${el} ${fmt(b)} x ${fmt(h)}`, 'esq', true));
  cotaH(prims, -Bc / 2, Bc / 2, -LASTRO - 12);
  cotaV(prims, 0, hc, -Bc / 2 - 12);
  cotaV(prims, hc, hc + h, -b / 2 - 12);
  return {titulo: `Seção da sapata corrida sob ${el}`, prims, limites: limitesDe(prims)};
}
