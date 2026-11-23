/**
 * Detalhamento das escadas (padrão do escritório): planta do lance e corte longitudinal com as armaduras.
 *
 * O cálculo vem do motor (designStair/stairBars, NBR 6118:2026): laje inclinada armada numa direção, biapoiada nas
 * bordas de saída e de chegada; N1 longitudinal inferior com dobras nas pontas (max(10, h − 2c), 9.4.2.3),
 * N2 distribuição (≥ 20% da principal, 20.1 / 19.3.3.2), N3 negativa construtiva nas bordas (¼ do vão).
 *
 * Arranque da escada (critério do escritório, a confirmar pelo revisor): quando a borda de saída do lance do térreo
 * apoia no piso e há fundação lançada, uma barra por N1, da mesma bitola, com traspasse de esperaPhi·φ no lance,
 * embutimento na fundação (altura − cobrimento) e gancho de 90° (hook90), como os arranques das paredes.
 */
import {fmt} from '../unidades';
import {barRow, hook90, type LinhaFerro} from '../motor/norma';
import {stairInfo} from '../motor/paginacao';
import type {ResultadoEscada} from '../motor/concreto';
import {limitesDe, type CamadaId, type Desenho, type Primitiva, type TipoArmadura} from './desenho';
import {ESPERA_PADRAO_PHI} from './modulacao';

const VERMELHO: [number, number, number] = [0.85, 0.1, 0.1];
const T = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false, c: CamadaId = 'texto', rot?: number): Primitiva => ({t: 'texto', c, x, y, h, s, al, negrito, rot});
const L = (c: CamadaId, x1: number, y1: number, x2: number, y2: number, extra: Partial<{tracejado: boolean; cor: [number, number, number]; espessura: number}> = {}): Primitiva => ({t: 'linha', c, x1, y1, x2, y2, ...extra});
/** tipo de armadura nas primitivas da camada de armadura (arquivo .hxfd) */
const K = (arm: TipoArmadura, ps: Primitiva[]): Primitiva[] => ps.map(p => (p.c === 'armadura' ? {...p, arm} : p));

/** geometria do lance para o detalhe (cm): vão horizontal, desnível, degraus e bordas */
export interface GeometriaLance {
  nome: string; el: string; Lh: number; rise: number; n: number; espelho: number; piso: number; h: number; c: number;
  base: number; top: number; largura: number; cosA: number;
  /** retângulo em planta (y para baixo), direção de subida */ r: {x1: number; y1: number; x2: number; y2: number}; dir: string;
  apoios: {saida: string | null; chegada: string | null};
}

/** geometria a partir do resultado do motor (concAll → stairs) */
export function geometriaLance(r: Pick<ResultadoEscada, 'rec' | 'h'>, prefixo: string, C: {espelho?: number}, c: number): GeometriaLance {
  const st = r.rec.st, si = stairInfo(st, C), hz = st.dir === '+x' || st.dir === '-x';
  return {
    nome: st.name, el: prefixo + st.name, Lh: si.along, rise: st.top - st.base, n: si.n, espelho: si.espelho, piso: si.piso, h: r.h, c,
    base: st.base, top: st.top, largura: hz ? si.r.y2 - si.r.y1 : si.r.x2 - si.r.x1, cosA: r.rec.cosA, r: si.r, dir: st.dir,
    apoios: {saida: r.rec.edges.find(e => e.nm === 'saída')?.apoio ?? null, chegada: r.rec.edges.find(e => e.nm === 'chegada')?.apoio ?? null}
  };
}

/** arranque do lance que nasce na fundação: mesma bitola e quantidade de N1 */
export interface ArranqueEscada { pos: string; phi: number; n: number; espera: number; embut: number; gancho: number; comp: number; }
export function arranqueDaEscada(g: GeometriaLance, rows: readonly LinhaFerro[], embut: number, esperaPhi = ESPERA_PADRAO_PHI): ArranqueEscada | null {
  const n1 = rows.find(x => x.el === g.el && x.pos === 'N1'); if (!n1) return null;
  const espera = Math.ceil(esperaPhi * n1.phi / 10), gancho = hook90(n1.phi);
  return {pos: 'N4', phi: n1.phi, n: n1.n, espera, embut, gancho, comp: Math.ceil(espera + embut + gancho)};
}
export const linhaArranqueEscada = (g: GeometriaLance, a: ArranqueEscada): LinhaFerro =>
  barRow(g.el, a.pos, a.phi, a.n, a.comp, `arranque na fundação: espera ${a.espera} + embutimento ${fmt(a.embut)} + gancho ${a.gancho} cm`);

const chamada = (rows: readonly LinhaFerro[], el: string, pos: string): string => {
  const b = rows.find(x => x.el === el && x.pos === pos);
  return b ? `${b.n} ${pos} Ø${fmt(b.phi, 1)} C=${b.comp}` : pos;
};
const espac = (b: LinhaFerro | undefined): string => { const m = b?.obs.match(/c\/\s*([\d,.]+)/); return m ? ` c/${m[1]}` : ''; };

/**
 * Corte longitudinal do lance (coordenadas: s ao longo da subida, z = nível em cm): degraus, laje inclinada,
 * apoios (piso, laje de patamar, parede ou viga), N1 com as dobras, N3 nas duas bordas, N2 em pontos e o arranque.
 */
export function desenhoCorteEscada(g: GeometriaLance, rows: readonly LinhaFerro[], titulo: string, arr: ArranqueEscada | null = null): Desenho {
  const prims: Primitiva[] = [], {Lh, h, c, base, top, n, espelho: e, piso: p} = g;
  const sinA = Math.sqrt(Math.max(0, 1 - g.cosA ** 2)), u = [g.cosA, sinA] as const, nv = [-sinA, g.cosA] as const, hv = h / g.cosA;
  const pt = (o: readonly number[], k: number, m = 0) => [o[0]! + k * u[0] + m * nv[0], o[1]! + k * u[1] + m * nv[1]] as const;
  // degraus e laje (polígono do concreto)
  const deg: number[] = [0, base];
  for (let i = 0; i < n; i++) deg.push(i * p, base + (i + 1) * e, (i + 1) * p, base + (i + 1) * e);
  prims.push({t: 'poli', c: 'concreto', pts: [...deg, Lh, top - hv, 0, base - hv], fechada: true, fundo: [0.88, 0.88, 0.88]});
  // apoios
  const apoio = (lado: 'saida' | 'chegada') => {
    const a = g.apoios[lado], s0 = lado === 'saida' ? 0 : Lh, lev = lado === 'saida' ? base : top, sg = lado === 'saida' ? -1 : 1;
    if (!a) return;
    if (/^laje|piso/.test(a)) {
      const esp = /^laje/.test(a) ? 10 : 12, x2 = s0 + sg * 70;
      prims.push({t: 'poli', c: /^piso/.test(a) && lev <= 1 ? 'fundacao' : 'concreto', pts: [s0, lev, x2, lev, x2, lev - esp, s0, lev - esp], fechada: true, fundo: [0.94, 0.94, 0.94]});
      prims.push(T(s0 + sg * 35, lev - esp - 7, 5, a.replace(/^laje /, 'patamar '), 'centro'));
    } else {
      const zt = lev - hv, x1 = s0 - 7, x2 = s0 + 7;
      const viga = /^viga/.test(a);
      prims.push({t: 'poli', c: viga ? 'concreto' : 'bloco', pts: [x1, zt, x2, zt, x2, zt - 40, x1, zt - 40], fechada: true, fundo: viga ? [0.94, 0.94, 0.94] : [0.81, 0.83, 0.75]});
      prims.push(T(s0 + sg * 12, zt - 25, 5, viga ? a : `parede ${a}`, sg < 0 ? 'dir' : 'esq'));
    }
  };
  apoio('saida'); apoio('chegada');
  // N1: inferior, paralela à face de baixo, com as dobras para cima nas pontas
  const n1 = rows.find(x => x.el === g.el && x.pos === 'N1'), gh = Math.max(10, h - 2 * c);
  const B0 = [0, base - hv] as const, Lin = Lh / g.cosA, cor = {cor: VERMELHO, espessura: 0.9};
  const a0 = pt(B0, c, c), a1 = pt(B0, Lin - c, c), a0h = pt(B0, c, c + gh), a1h = pt(B0, Lin - c, c + gh);
  prims.push(...K('pos', [L('armadura', a0[0], a0[1], a1[0], a1[1], cor), L('armadura', a0[0], a0[1], a0h[0], a0h[1], cor), L('armadura', a1[0], a1[1], a1h[0], a1h[1], cor)]));
  const mid = pt(B0, Lin / 2, c);
  prims.push(...K('pos', [T(mid[0] + 8, mid[1] - 14, 6, `${chamada(rows, g.el, 'N1')}${espac(n1)}`, 'esq', true, 'armadura')]));
  // N2: distribuição em pontos sobre a N1
  const n2 = rows.find(x => x.el === g.el && x.pos === 'N2'), s2 = +(espac(n2).match(/[\d,.]+/)?.[0] ?? '20').replace(',', '.') || 20;
  for (let k = c + s2 / 2; k < Lin - c; k += s2) { const q = pt(B0, k, c + 1.2); prims.push(...K('dist', [{t: 'circulo', c: 'armadura', x: q[0], y: q[1], r: 0.8, fundo: VERMELHO}])); }
  const q2 = pt(B0, Lin * 0.3, c + 1.2);
  prims.push(...K('dist', [L('cota', q2[0], q2[1], q2[0] + 30, q2[1] - 40), T(q2[0] + 31, q2[1] - 44, 6, `${chamada(rows, g.el, 'N2')}${espac(n2)} (distribuição)`, 'esq', true, 'armadura')]));
  // N3: negativa nas duas bordas, junto à face de cima da laje, ¼ do vão horizontal, pernas descendo até a N1
  const n3 = rows.find(x => x.el === g.el && x.pos === 'N3'), T0 = [0, base] as const, l3 = (n3 ? n3.comp - 2 * (h - 2 * c) : 0.25 * Lh) / 1;
  const perna = h - 2 * c;
  for (const [k0, k1] of [[c, c + l3], [Lin - c - l3, Lin - c]] as const) {
    const b0 = pt(T0, k0, -c), b1 = pt(T0, k1, -c), d0 = pt(T0, k0, -c - perna), d1 = pt(T0, k1, -c - perna);
    prims.push(...K('neg', [L('armadura', b0[0], b0[1], b1[0], b1[1], cor), L('armadura', b0[0], b0[1], d0[0], d0[1], cor), L('armadura', b1[0], b1[1], d1[0], d1[1], cor)]));
  }
  const q3 = pt(T0, Lin - c - l3 / 2, -c);
  prims.push(...K('neg', [L('cota', q3[0], q3[1], q3[0] - 20, q3[1] + 30), T(q3[0] - 22, q3[1] + 32, 6, `${chamada(rows, g.el, 'N3')} (negativa, nas 2 bordas)`, 'dir', true, 'armadura')]));
  // arranque: espera ao lado da N1 a partir do ponto em que ela cruza o piso, embutimento vertical na fundação e gancho
  if (arr) {
    const kp = Math.max(c, (hv - (c + 1.6) * g.cosA) / Math.max(sinA, 1e-6)), s1 = pt(B0, kp, c + 1.6), s0 = pt(B0, kp + arr.espera, c + 1.6), zb = base - arr.embut;
    prims.push(...K('long', [L('armadura', s0[0], s0[1], s1[0], s1[1], cor), L('armadura', s1[0], s1[1], s1[0], zb, cor), L('armadura', s1[0], zb, s1[0] - arr.gancho, zb, cor)]));
    prims.push(...K('long', [L('cota', s1[0] - arr.gancho, zb, s1[0] - arr.gancho - 10, zb - 22), T(s1[0] - arr.gancho - 12, zb - 28, 6, `${arr.n} ${arr.pos} Ø${fmt(arr.phi, 1)} C=${arr.comp} (arranque)`, 'dir', true, 'armadura')]));
  }
  // níveis, cotas e espelho/piso
  const nivel = (x: number, z: number, al: 'esq' | 'dir') => prims.push(L('cota', x - 6, z, x + 6, z), {t: 'poli', c: 'cota', pts: [x, z, x - 3, z + 4, x + 3, z + 4], fechada: true}, T(x + (al === 'esq' ? 8 : -8), z + 2, 6, `${z >= 0 ? '+' : ''}${(z / 100).toFixed(2).replace('.', ',')}`, al));
  nivel(-30, base, 'dir'); nivel(Lh + 30, top, 'esq');
  const zc = Math.min(base - hv, top - hv) - 30;
  prims.push(L('cota', 0, zc, Lh, zc), L('cota', 0, zc - 3, 0, zc + 3), L('cota', Lh, zc - 3, Lh, zc + 3), T(Lh / 2, zc - 9, 6, `${fmt(Lh, 0)} (${n} pisos de ${fmt(p, 1)})`, 'centro', false, 'cota'));
  const xc = Lh + 70;
  prims.push(L('cota', xc, base, xc, top), L('cota', xc - 3, base, xc + 3, base), L('cota', xc - 3, top, xc + 3, top), T(xc + 4, (base + top) / 2, 6, `${fmt(top - base, 0)} (${n} espelhos de ${fmt(e, 1)})`, 'esq', false, 'cota'));
  prims.push(T(Lh / 2, zc - 20, 6, `Laje inclinada h = ${fmt(h)} cm · cobrimento ${fmt(c, 1)} cm`, 'centro'));
  return {titulo, prims, limites: limitesDe(prims)};
}

/** planta do lance (y para baixo, como as plantas): contorno, degraus, seta de subida e as chamadas de N1 e N2 */
export function desenhoPlantaEscada(g: GeometriaLance, rows: readonly LinhaFerro[], titulo: string): Desenho {
  const prims: Primitiva[] = [], {r} = g, hz = g.dir === '+x' || g.dir === '-x', W = r.x2 - r.x1, H = r.y2 - r.y1;
  prims.push({t: 'poli', c: 'concreto', pts: [0, 0, W, 0, W, -H, 0, -H], fechada: true});
  for (let i = 1; i < g.n; i++) {
    const k = i * g.piso;
    if (hz) { const x = g.dir === '+x' ? k : W - k; prims.push(L('concreto', x, 0, x, -H)); }
    else { const y = g.dir === '+y' ? k : H - k; prims.push(L('concreto', 0, -y, W, -y)); }
  }
  // seta de subida (sentido da escada)
  const [sx, sy, ex, ey] = hz ? (g.dir === '+x' ? [8, -H / 2, W - 8, -H / 2] : [W - 8, -H / 2, 8, -H / 2]) : (g.dir === '+y' ? [W / 2, -8, W / 2, -H + 8] : [W / 2, -H + 8, W / 2, -8]);
  const ang = Math.atan2(ey - sy, ex - sx), ax = (k: number) => [ex - 7 * Math.cos(ang + k), ey - 7 * Math.sin(ang + k)];
  prims.push(L('referencia', sx, sy, ex, ey), {t: 'poli', c: 'referencia', pts: [ex, ey, ...ax(0.4), ...ax(-0.4)], fechada: true, fundo: [0, 0, 0]}, {t: 'circulo', c: 'referencia', x: sx, y: sy, r: 2});
  prims.push(T(sx + (hz ? 0 : 4), sy + (hz ? 4 : 0), 6, 'SOBE', 'esq', true));
  // chamadas: N1 ao longo da subida, N2 na largura
  const n1 = rows.find(x => x.el === g.el && x.pos === 'N1'), n2 = rows.find(x => x.el === g.el && x.pos === 'N2');
  if (hz) {
    prims.push(...K('pos', [L('armadura', g.c, -H * 0.3, W - g.c, -H * 0.3, {cor: VERMELHO, espessura: 0.9}), T(W / 2, -H * 0.3 + 3, 5.5, `${chamada(rows, g.el, 'N1')}${espac(n1)}`, 'centro', true, 'armadura')]));
    prims.push(...K('dist', [L('armadura', W * 0.88, -g.c, W * 0.88, -H + g.c, {cor: VERMELHO}), T(W * 0.88 - 3, -H / 2, 5.5, `${chamada(rows, g.el, 'N2')}${espac(n2)}`, 'centro', true, 'armadura', 90)]));
  } else {
    prims.push(...K('pos', [L('armadura', W * 0.3, -g.c, W * 0.3, -H + g.c, {cor: VERMELHO, espessura: 0.9}), T(W * 0.3 - 3, -H / 2, 5.5, `${chamada(rows, g.el, 'N1')}${espac(n1)}`, 'centro', true, 'armadura', 90)]));
    prims.push(...K('dist', [L('armadura', g.c, -H * 0.88, W - g.c, -H * 0.88, {cor: VERMELHO}), T(W / 2, -H * 0.88 + 3, 5.5, `${chamada(rows, g.el, 'N2')}${espac(n2)}`, 'centro', true, 'armadura')]));
  }
  prims.push(L('cota', 0, 10, W, 10), T(W / 2, 13, 6, fmt(W, 0), 'centro', false, 'cota'), L('cota', -10, 0, -10, -H), T(-13, -H / 2, 6, fmt(H, 0), 'centro', false, 'cota', 90));
  prims.push(T(W / 2, 24, 7, `${g.nome} · ${g.n} degraus (e = ${fmt(g.espelho, 1)}, p = ${fmt(g.piso, 1)}) · h = ${fmt(g.h)}`, 'centro', true));
  return {titulo, prims, limites: limitesDe(prims)};
}

/** patamar (laje de nível intermediário onde chega ou de onde sai um lance) para o detalhe a 1:25 */
export interface PatamarDetalhe {
  nome: string; /** elemento no quadro (prefixo do pavimento + nome) */ el: string;
  /** retângulo eixo a eixo em planta (cm, y para baixo) */ r: {x1: number; y1: number; x2: number; y2: number};
  h: number; /** nível da face superior (cm, a partir da base do térreo) */ nivel: number; t: number;
  /** paredes de apoio que tocam o patamar (eixo, em planta) */ paredes: {label: string; o: 'H' | 'V'; x1: number; y1: number; L: number; t: number}[];
  /** lances que chegam ou saem do patamar */ lances: {nome: string; r: {x1: number; y1: number; x2: number; y2: number}}[];
}

/**
 * Patamar da escada com as armaduras em planta, a 1:25 (projeto de referência: "Patamar: armaduras inferiores e
 * superiores em planta"). Duas vistas lado a lado:
 * - inferior: todas as barras positivas (ou de distribuição) das duas direções, com a contagem e o comprimento do
 *   quadro (motor/concreto.ts, slabBars: C = vão + t − 2c, n = ⌊(largura − t)/s⌋ + 1 entre as faces dos apoios);
 * - superior: negativas sobre as bordas contínuas (as mesmas que o quadro conta: L para x, B para y) e as negativas de
 *   borda sem continuidade (NBR 6118, 19.3.3.2), que entram 0,15 do vão menor; sem nenhuma, a nota de que o patamar
 *   não leva armadura superior.
 * Paredes de apoio recortadas em volta e os lances que chegam ou saem tracejados, como referência.
 */
export function desenhoPatamar(P: PatamarDetalhe, rows: readonly LinhaFerro[], titulo: string): Desenho {
  const {r} = P, W = r.x2 - r.x1, H = r.y2 - r.y1, m = 30, prims: Primitiva[] = [], h = 5;
  const doEl = rows.filter(q => q.el === P.el);
  const linha = (dd: string, tipos: string[]) => doEl.find(q => tipos.some(t => q.obs.startsWith(`${t} ${dd}`)));
  const chamada = (q: LinhaFerro, s: number | null) => `${q.n} ${q.pos} Ø${fmt(q.phi, 1)}${s ? ` c/${fmt(s, 0)}` : ''} C=${fmt(q.comp, 0)}`;
  const espac = (q: LinhaFerro) => { const m1 = /c\/(\d+)/.exec(q.obs); return m1 ? +m1[1]! : null; };
  const vista = (ox: number, rotulo: string, superior: boolean) => {
    // coordenadas locais: origem no canto (x1, y1) do patamar, y para cima
    const X = (x: number) => ox + x - r.x1, Y = (y: number) => -(y - r.y1);
    const clip = (a: number, b: number, lo: number, hi: number): [number, number] | null => { const p = Math.max(a, lo), q = Math.min(b, hi); return q > p ? [p, q] : null; };
    for (const w of P.paredes) {
      const [ax, bx] = w.o === 'H' ? [w.x1 - w.t / 2, w.x1 + w.L + w.t / 2] : [w.x1 - w.t / 2, w.x1 + w.t / 2];
      const [ay, by] = w.o === 'H' ? [w.y1 - w.t / 2, w.y1 + w.t / 2] : [w.y1 - w.t / 2, w.y1 + w.L + w.t / 2];
      const cx = clip(ax, bx, r.x1 - m, r.x2 + m), cy = clip(ay, by, r.y1 - m, r.y2 + m); if (!cx || !cy) continue;
      prims.push({t: 'poli', c: 'referencia', pts: [X(cx[0]), Y(cy[0]), X(cx[1]), Y(cy[0]), X(cx[1]), Y(cy[1]), X(cx[0]), Y(cy[1])], fechada: true, fundo: [0.88, 0.89, 0.85]});
      const meio = w.o === 'H' ? [X((cx[0] + cx[1]) / 2), Y(cy[0]) + 2] : [X(cx[1]) + 2, Y((cy[0] + cy[1]) / 2)];
      prims.push(T(meio[0]!, meio[1]!, 4, w.label, w.o === 'H' ? 'centro' : 'esq', false, 'referencia'));
    }
    for (const l of P.lances) {
      const cx = clip(l.r.x1, l.r.x2, r.x1 - m, r.x2 + m), cy = clip(l.r.y1, l.r.y2, r.y1 - m, r.y2 + m); if (!cx || !cy) continue;
      const q = [X(cx[0]), Y(cy[0]), X(cx[1]), Y(cy[0]), X(cx[1]), Y(cy[1]), X(cx[0]), Y(cy[1])];
      for (let i = 0; i < 4; i++) prims.push(L('referencia', q[2 * i]!, q[2 * i + 1]!, q[(2 * i + 2) % 8]!, q[(2 * i + 3) % 8]!, {tracejado: true}));
      prims.push(T(X((cx[0] + cx[1]) / 2), Y((cy[0] + cy[1]) / 2) - 2, 4, `lance ${l.nome}`, 'centro', false, 'referencia'));
    }
    prims.push({t: 'poli', c: 'concreto', pts: [X(r.x1), Y(r.y1), X(r.x2), Y(r.y1), X(r.x2), Y(r.y2), X(r.x1), Y(r.y2)], fechada: true});
    prims.push(T(X(r.x1), Y(r.y1) + m + 6, 6, rotulo, 'esq', true));
    // cotas eixo a eixo
    prims.push(L('cota', X(r.x1), Y(r.y2) - m - 6, X(r.x2), Y(r.y2) - m - 6), T(X(r.x1) + W / 2, Y(r.y2) - m - 13, h, fmt(W), 'centro', false, 'cota'));
    prims.push(L('cota', X(r.x1) - m - 6, Y(r.y1), X(r.x1) - m - 6, Y(r.y2)), T(X(r.x1) - m - 8, Y(r.y1) - H / 2 - 2, h, fmt(H), 'dir', false, 'cota'));
    const a = P.t / 2, vermelho = {cor: VERMELHO};
    if (!superior) {
      for (const dd of ['x', 'y'] as const) {
        const q = linha(dd, ['positiva', 'distribuição', 'pré-laje, complemento']); if (!q) continue;
        const kq: TipoArmadura = q.obs.startsWith('distribuição') ? 'dist' : 'pos';
        const s = espac(q), n = Math.max(1, Math.round(q.n)), larg = (dd === 'x' ? H : W) - P.t;
        const cob = (q.comp - (dd === 'x' ? W : H)) / 2; // ponta além do eixo do apoio = t/2 − c
        for (let i = 0; i < n; i++) {
          const o = a + (n > 1 ? larg * i / (n - 1) : larg / 2);
          if (dd === 'x') prims.push(...K(kq, [L('armadura', X(r.x1 - cob), Y(r.y1 + o), X(r.x2 + cob), Y(r.y1 + o), vermelho)]));
          else prims.push(...K(kq, [L('armadura', X(r.x1 + o), Y(r.y1 - cob), X(r.x1 + o), Y(r.y2 + cob), vermelho)]));
        }
        // chamadas afastadas: x junto à primeira barra, a um terço do vão; y ao longo da barra a três quartos da largura
        if (dd === 'x') prims.push(...K(kq, [T(X(r.x1) + W / 3, Y(r.y1 + a) + 2, h, chamada(q, s), 'centro', true, 'armadura')]));
        else { const xb = r.x1 + a + (n > 1 ? larg * Math.round(0.75 * (n - 1)) / (n - 1) : larg / 2); prims.push(...K(kq, [T(X(xb) + 2, Y(r.y1) - H / 2, h, chamada(q, s), 'centro', true, 'armadura', 90)])); }
      }
    } else {
      let algum = false;
      for (const dd of ['x', 'y'] as const) {
        const q = linha(dd, ['negativa']); if (!q) continue;
        algum = true;
        const s = espac(q), n = Math.max(1, Math.round(q.n)), meio = q.comp / 2, larg = dd === 'x' ? H : W;
        for (let i = 0; i < n; i++) {
          const o = n > 1 ? larg * i / (n - 1) : larg / 2;
          if (dd === 'x') prims.push(...K('neg', [L('armadura', X(r.x1 - meio), Y(r.y1 + o), X(r.x1 + meio), Y(r.y1 + o), vermelho)])); // borda L
          else prims.push(...K('neg', [L('armadura', X(r.x1 + o), Y(r.y2 - meio), X(r.x1 + o), Y(r.y2 + meio), vermelho)])); // borda B
        }
        prims.push(...K('neg', [dd === 'x' ? T(X(r.x1) + meio + 3, Y(r.y1) - H / 2, h, chamada(q, s), 'esq', true, 'armadura') : T(X(r.x1) + W / 2, Y(r.y2) - meio - 7, h, chamada(q, s), 'centro', true, 'armadura')]));
      }
      // negativa de borda sem continuidade (NBR 6118, 19.3.3.2): sai do apoio e entra 0,15 do vão menor na laje
      const lados = {esq: 'L', dir: 'R', inf: 'B', sup: 'T'} as const;
      for (const q of doEl.filter(q => q.obs.startsWith('negativa de borda '))) {
        const lado = lados[q.obs.slice('negativa de borda '.length).split(' ')[0] as keyof typeof lados]; if (!lado) continue;
        algum = true;
        const s = espac(q), n = Math.max(1, Math.round(q.n)), emX = lado === 'L' || lado === 'R', larg = emX ? H : W, reta = Math.max(10, q.comp - 2 * Math.max(4, P.h - 5)) - P.t;
        for (let i = 0; i < n; i++) {
          const o = n > 1 ? larg * i / (n - 1) : larg / 2;
          if (lado === 'L') prims.push(...K('neg', [L('armadura', X(r.x1 - a), Y(r.y1 + o), X(r.x1 + reta), Y(r.y1 + o), vermelho)]));
          else if (lado === 'R') prims.push(...K('neg', [L('armadura', X(r.x2 - reta), Y(r.y1 + o), X(r.x2 + a), Y(r.y1 + o), vermelho)]));
          else if (lado === 'B') prims.push(...K('neg', [L('armadura', X(r.x1 + o), Y(r.y1 - a), X(r.x1 + o), Y(r.y1 + reta), vermelho)]));
          else prims.push(...K('neg', [L('armadura', X(r.x1 + o), Y(r.y2 - reta), X(r.x1 + o), Y(r.y2 + a), vermelho)]));
        }
        const pt = lado === 'L' ? [X(r.x1) + reta + 3, Y(r.y1) - H / 2, 'esq'] : lado === 'R' ? [X(r.x2) - reta - 3, Y(r.y1) - H / 2, 'dir'] : lado === 'B' ? [X(r.x1) + W / 2, Y(r.y1) - reta - 7, 'centro'] : [X(r.x1) + W / 2, Y(r.y2) + reta + 3, 'centro'];
        prims.push(...K('neg', [T(pt[0] as number, pt[1] as number, h, chamada(q, s), pt[2] as 'esq' | 'dir' | 'centro', true, 'armadura')]));
      }
      if (!algum) prims.push(T(X(r.x1) + W / 2, Y(r.y1) - H / 2, h, 'Sem armadura superior: bordas apoiadas', 'centro', false));
    }
  };
  vista(0, 'Armadura inferior', false);
  vista(W + 2 * m + 40, 'Armadura superior', true);
  prims.push(T(0, m + 18, 6, `${P.nome} · h = ${fmt(P.h)} cm · nível ${P.nivel >= 0 ? '+' : '−'}${Math.abs(P.nivel / 100).toFixed(2).replace('.', ',')}`, 'esq', true));
  return {titulo, prims, limites: limitesDe(prims)};
}
