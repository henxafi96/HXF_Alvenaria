/**
 * Lajes treliçadas (padrão do escritório): planta de vigotas por pavimento, detalhe de cada tipo de vigota,
 * seção típica da laje e tabelas (blocos de enchimento, área de lajes, treliças).
 *
 * Nada de cálculo novo: treliça, barra adicional, intereixo, capa e número de vigotas por painel vêm de concAll
 * (designSlab e slabBars: n = ⌊largura / intereixo⌋, comprimento = vão + 10 cm). Quantitativos de detalhamento:
 *  - blocos de enchimento: uma fileira por intereixo, ⌈vão / comprimento do bloco⌉ blocos (EPS 100 cm, cerâmico
 *    20 cm), dimensões h − capa × (intereixo − alma);
 *  - treliças em peças de 6 m com +10% de perdas (padrão da lista de materiais do escritório);
 *  - negativo construtivo fixo (decisão do revisor, 11/11/2026): tela soldada Q92 sobre os apoios contínuos entre
 *    painéis (bordas com laje vizinha), numa faixa de 0,25 do vão do painel de cada lado; painéis de 2,45 × 6,00 m
 *    com +10% de perdas; massa nominal da Q92 (Ø4,2 c/15 nas duas direções, NBR 7481) 1,48 kg/m².
 */
import {fmt} from '../unidades';
import type {ResultadoPaginacao} from '../motor/paginacao';
import type {LinhaFerro} from '../motor/norma';
import type {ResultadoLaje} from '../motor/concreto';
import {limitesDe, type CamadaId, type Desenho, type Primitiva, type TipoArmadura} from './desenho';
import {tabelaDesenho} from './modulacao';

const T = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false, c: CamadaId = 'texto', rot?: number): Primitiva => ({t: 'texto', c, x, y, h, s, al, negrito, rot});
/** tipo de armadura nas primitivas da camada de armadura (arquivo .hxfd) */
const K = (arm: TipoArmadura, ps: Primitiva[]): Primitiva[] => ps.map(p => (p.c === 'armadura' ? {...p, arm} : p));
const ret = (c: CamadaId, x0: number, y0: number, x1: number, y1: number, fundo?: [number, number, number]): Primitiva => ({t: 'poli', c, pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true, fundo});

/** um tipo de vigota: painel, direção, quantidade, comprimento, treliça e barra adicional */
export interface TipoVigota {
  nome: string; laje: string; el: string; dd: 'x' | 'y'; n: number; comp: number; trelica: string; hTrelica: number;
  adicional: {n: number; phi: number; comp: number; pos: string} | null;
  /** painel em planta (y para baixo) e posições das vigotas ao longo da largura */ p: {x1: number; y1: number; x2: number; y2: number}; posicoes: number[];
  ie: number; bw: number; capa: number; h: number; ench: string;
}

/** nome do tipo de vigota a partir do painel: L001a → VT001a (VT001ax/VT001ay na bidirecional) */
export const nomeVigota = (painel: string, dd: 'x' | 'y', bidirecional: boolean): string => (painel.startsWith('L') ? 'VT' + painel.slice(1) : 'VT-' + painel) + (bidirecional ? dd : '');

/** tipos de vigota dos painéis treliçados (resultados de concAll do pavimento); el = prefixo + painel, como no quadro */
export function vigotasDosPaineis(lajes: readonly ResultadoLaje[], prefixo: string, rows: readonly LinhaFerro[]): TipoVigota[] {
  const out: TipoVigota[] = [];
  for (const r of lajes) {
    if ((r.tipo !== 'tre1' && r.tipo !== 'tre2') || !r.dirs) continue;
    const p = r.p, sl = p.sl, ie = sl.ie ?? 42, bw = sl.bw ?? 9, el = prefixo + p.name, bi = r.dirs.length > 1;
    for (const d of r.dirs) {
      if (!d.tr) continue;
      const largura = d.dd === 'x' ? p.Ly : p.Lx, n = Math.max(1, Math.floor(largura / ie)), comp = (d.dd === 'x' ? p.Lx : p.Ly) + 10;
      const sobra = (largura - (n - 1) * ie) / 2, posicoes = Array.from({length: n}, (_, i) => sobra + i * ie);
      const ra = rows.find(x => x.el === el && x.obs === `adicional por nervura (${d.dd})`);
      const add = d.add ? {n: +String(d.add.txt).split('Ø')[0]!, phi: +String(d.add.txt).split('Ø')[1]!.replace(',', '.'), comp: ra?.comp ?? comp - 6, pos: String(ra?.pos ?? (d.dd === 'x' ? 'N1' : 'N2'))} : null;
      out.push({nome: nomeVigota(p.name, d.dd, bi), laje: p.name, el, dd: d.dd, n, comp, trelica: d.tr.nome, hTrelica: d.tr.h, adicional: add,
        p: {x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2}, posicoes, ie, bw, capa: sl.capa ?? 4, h: r.h, ench: sl.ench ?? 'eps'});
    }
  }
  return out;
}

/** planta de vigotas do pavimento: paredes, contorno dos painéis, uma linha por vigota e o nome do tipo com o comprimento */
export function desenhoPlantaVigotas(R: Pick<ResultadoPaginacao, 'lines'>, tipos: readonly TipoVigota[], titulo: string, telas: ReturnType<typeof telasNegativas> = []): Desenho {
  const prims: Primitiva[] = [];
  for (const t of telas) {
    prims.push(...K('neg', [{t: 'poli', c: 'armadura', pts: [t.x1, -t.y1, t.x2, -t.y1, t.x2, -t.y2, t.x1, -t.y2], fechada: true, fundo: [0.93, 0.95, 1]}]));
    prims.push(...K('neg', [{t: 'linha', c: 'armadura', x1: t.x1, y1: -t.y1, x2: t.x2, y2: -t.y2, tracejado: true}]));
  }
  // chamada em cada faixa, ao longo do maior lado (faixa vertical → texto girado 90°)
  for (const t of telas) { const v = t.y2 - t.y1 > t.x2 - t.x1; prims.push(...K('neg', [T((t.x1 + t.x2) / 2 + (v ? -4 : 0), -(t.y1 + t.y2) / 2 + (v ? 0 : -4), 9, `Tela ${TELA_NEGATIVA.nome} (negativo)`, 'centro', true, 'armadura', v ? 90 : undefined)])); }
  for (const l of R.lines) {
    const t = l.t;
    prims.push(l.o === 'H' ? ret('referencia', l.x1 - t / 2, -(l.y1 + t / 2), l.x1 + l.L + t / 2, -(l.y1 - t / 2)) : ret('referencia', l.x1 - t / 2, -(l.y1 + l.L + t / 2), l.x1 + t / 2, -(l.y1 - t / 2)));
  }
  const feitos = new Set<string>();
  for (const v of tipos) {
    const p = v.p;
    if (!feitos.has(v.laje)) { prims.push(ret('concreto', p.x1, -p.y2, p.x2, -p.y1)); feitos.add(v.laje); }
    for (const s of v.posicoes) {
      if (v.dd === 'x') prims.push(...K('trel', [{t: 'linha', c: 'armadura', x1: p.x1, y1: -(p.y1 + s), x2: p.x2, y2: -(p.y1 + s)}]));
      else prims.push(...K('trel', [{t: 'linha', c: 'armadura', x1: p.x1 + s, y1: -p.y1, x2: p.x1 + s, y2: -p.y2}]));
    }
    const rot = `${v.nome} - ${v.n} x ${fmt(v.comp, 0)}`, cx = (p.x1 + p.x2) / 2, cy = -(p.y1 + p.y2) / 2;
    if (v.dd === 'x') prims.push(ret('texto', cx - rot.length * 5.5 / 2 - 4, cy - 4, cx + rot.length * 5.5 / 2 + 4, cy + 14, [1, 1, 1]), T(cx, cy, 10, rot, 'centro', true));
    else prims.push(ret('texto', cx - 4, cy - rot.length * 5.5 / 2 - 4, cx + 14, cy + rot.length * 5.5 / 2 + 4, [1, 1, 1]), T(cx + 10, cy, 10, rot, 'centro', true, 'texto', 90));
  }
  return {titulo, prims, limites: limitesDe(prims)};
}

/**
 * Detalhe de um tipo de vigota: treliça em vista (banzos e diagonais) com o comprimento e a chamada; barra adicional
 * por nervura embaixo, com o comprimento do quadro.
 */
export function desenhoVigota(v: TipoVigota): Desenho {
  const prims: Primitiva[] = [], L = v.comp, h = v.hTrelica, passo = 20;
  prims.push(...K('trel', [{t: 'linha', c: 'armadura', x1: 0, y1: h, x2: L, y2: h}, {t: 'linha', c: 'armadura', x1: 0, y1: 0, x2: L, y2: 0}]));
  const pts: number[] = [];
  for (let x = 0, i = 0; x <= L + 0.1; x += passo / 2, i++) pts.push(Math.min(x, L), i % 2 ? h : 0);
  prims.push(...K('trel', [{t: 'poli', c: 'armadura', pts, fechada: false}]));
  prims.push(...K('trel', [T(L / 2, h + 6, 9, `${v.n} ${v.trelica} C=${fmt(L, 0)}`, 'centro', true, 'armadura')]));
  prims.push({t: 'linha', c: 'cota', x1: 0, y1: -10, x2: L, y2: -10}, {t: 'linha', c: 'cota', x1: 0, y1: -14, x2: 0, y2: -6}, {t: 'linha', c: 'cota', x1: L, y1: -14, x2: L, y2: -6}, T(L / 2, -8, 8, fmt(L, 0), 'centro', false, 'cota'));
  if (v.adicional) {
    const a = v.adicional, x0 = (L - a.comp) / 2;
    prims.push(...K('pos', [{t: 'linha', c: 'armadura', x1: x0, y1: -30, x2: x0 + a.comp, y2: -30}, T(L / 2, -27, 8, `${v.n * a.n} ${a.pos} Ø${fmt(a.phi, 1)} C=${fmt(a.comp, 0)} (adicional, ${a.n} por nervura)`, 'centro', true, 'armadura'), T(L / 2, -41, 7, fmt(a.comp, 0), 'centro', false, 'cota')]));
  }
  return {titulo: `${v.nome} (${v.laje}) - ${v.n} unidades`, prims, limites: limitesDe(prims)};
}

/** seção típica da laje treliçada: capa, nervuras com a treliça, enchimento entre elas e as cotas (dois intereixos) */
export function desenhoSecaoTrelicada(v: Pick<TipoVigota, 'ie' | 'bw' | 'capa' | 'h' | 'ench' | 'hTrelica' | 'trelica'>, titulo: string): Desenho {
  const prims: Primitiva[] = [], {ie, bw, capa, h} = v, hn = h - capa, W = 2 * ie + bw;
  prims.push(ret('concreto', 0, hn, W, h, [0.82, 0.83, 0.82]));
  for (let i = 0; i < 3; i++) {
    const x = i * ie;
    prims.push(ret('concreto', x, 0, x + bw, hn, [0.82, 0.83, 0.82]));
    const ht = Math.min(v.hTrelica, h - 1.5), xm = x + bw / 2;
    prims.push(...K('trel', [{t: 'poli', c: 'armadura', pts: [xm - bw * 0.3, 1.5, xm, 1.5 + ht, xm + bw * 0.3, 1.5, xm - bw * 0.3, 1.5], fechada: false}]));
    if (i < 2) prims.push(ret('bloco', x + bw, 0, x + ie, hn, v.ench === 'ceramica' ? [0.9, 0.62, 0.5] : [0.97, 0.97, 0.94]), T(x + bw + (ie - bw) / 2, hn / 2 - 1.5, 3, v.ench === 'ceramica' ? 'Cerâmica' : 'EPS', 'centro'));
  }
  prims.push(...K('dist', [{t: 'linha', c: 'armadura', x1: 1, y1: hn + capa / 2, x2: W - 1, y2: hn + capa / 2, tracejado: true}]));
  const cv = (y0: number, y1: number, rot: string) => prims.push({t: 'linha', c: 'cota', x1: W + 4, y1: y0, x2: W + 4, y2: y1}, {t: 'linha', c: 'cota', x1: W + 2, y1: y0, x2: W + 6, y2: y0}, {t: 'linha', c: 'cota', x1: W + 2, y1: y1, x2: W + 6, y2: y1}, T(W + 7, (y0 + y1) / 2 - 1.2, 3, rot, 'esq', false, 'cota'));
  cv(0, hn, `${fmt(hn)} (enchimento)`); cv(hn, h, `${fmt(capa)} (capa)`);
  prims.push({t: 'linha', c: 'cota', x1: 0, y1: -4, x2: ie, y2: -4}, T(ie / 2, -8, 3, `intereixo ${fmt(ie)}`, 'centro', false, 'cota'));
  prims.push({t: 'linha', c: 'cota', x1: ie, y1: -4, x2: ie + bw, y2: -4}, T(ie + bw / 2, -12, 3, `alma ${fmt(bw)}`, 'centro', false, 'cota'));
  prims.push(T(0, h + 4, 3.2, `H${fmt(h)} · ${v.trelica} · capa com Ø5 c/20 nas duas direções · tela ${TELA_NEGATIVA.nome} sobre os apoios`, 'esq', true));
  return {titulo, prims, limites: limitesDe(prims)};
}

/** tela soldada do negativo das treliçadas (NBR 7481): Q92 = Ø4,2 c/15 × Ø4,2 c/15, 1,48 kg/m², painel 2,45 × 6,00 m */
export const TELA_NEGATIVA = {nome: 'Q92', fio: 4.2, malha: 15, kgm2: 1.48, painel: [2.45, 6.0] as const};

/** faixas de tela negativa sobre os apoios contínuos dos painéis treliçados (planta, y para baixo, cm) */
export function telasNegativas(lajes: readonly ResultadoLaje[]): {laje: string; x1: number; y1: number; x2: number; y2: number; area: number}[] {
  const out: {laje: string; x1: number; y1: number; x2: number; y2: number; area: number}[] = [];
  for (const r of lajes) {
    if ((r.tipo !== 'tre1' && r.tipo !== 'tre2') || !r.p?.edges) continue;
    const p = r.p, e = p.edges!, wx = 0.25 * p.Lx, wy = 0.25 * p.Ly;
    const add = (x1: number, y1: number, x2: number, y2: number) => out.push({laje: p.name, x1, y1, x2, y2, area: (x2 - x1) * (y2 - y1) / 1e4});
    if (e.L?.t === 'E') add(p.x1, p.y1, p.x1 + wx, p.y2);
    if (e.R?.t === 'E') add(p.x2 - wx, p.y1, p.x2, p.y2);
    if (e.B?.t === 'E') add(p.x1, p.y1, p.x2, p.y1 + wy);
    if (e.T?.t === 'E') add(p.x1, p.y2 - wy, p.x2, p.y2);
  }
  return out;
}
/** quantidade de telas: área com +10% em painéis de 2,45 × 6,00 m e o peso dos painéis */
export function quantidadeTelas(area: number): {paineis: number; kg: number} {
  const A = TELA_NEGATIVA.painel[0] * TELA_NEGATIVA.painel[1], paineis = area > 0 ? Math.ceil(area * 1.1 / A - 1e-9) : 0;
  return {paineis, kg: paineis * A * TELA_NEGATIVA.kgm2};
}

/** comprimento do bloco de enchimento (cm): EPS em barras de 100, cerâmico de 20 */
export const comprimentoBloco = (ench: string): number => (ench === 'ceramica' ? 20 : 100);

/** quantidades numéricas da laje treliçada (lista de materiais): enchimento, área por tipo e altura, treliças (m) e área de tela */
export function quantidadesTrelicadas(tipos: readonly TipoVigota[], lajes: readonly ResultadoLaje[]): {
  enchimento: {tipo: string; dim: string; n: number}[]; area: {tipo: string; h: number; A: number; capa: number; ie: number; bw: number}[]; trelicas: {nome: string; h: number; m: number}[]; telas: number;
} {
  const ench = new Map<string, {dim: string; tipo: string; n: number}>();
  for (const v of tipos) {
    if (v.dd === 'y' && tipos.some(o => o.laje === v.laje && o.dd === 'x')) continue;
    const hn = v.h - v.capa, larg = v.ie - v.bw, Lb = comprimentoBloco(v.ench), k = `${v.ench}|${fmt(hn)}|${fmt(larg)}|${Lb}`;
    const e = ench.get(k) ?? {dim: `${fmt(hn)}/${fmt(larg)}/${Lb}`, tipo: v.ench === 'ceramica' ? 'CERÂMICO' : 'EPS', n: 0};
    e.n += v.n * Math.ceil((v.comp - 10) / Lb - 1e-9); ench.set(k, e);
  }
  const area: {tipo: string; h: number; A: number; capa: number; ie: number; bw: number}[] = [];
  for (const r of lajes) if (r.tipo === 'tre1' || r.tipo === 'tre2') {
    const tipo = r.tipo === 'tre2' ? 'bidirecional' : 'unidirecional', sl = r.p.sl ?? {}, o = area.find(x => x.tipo === tipo && x.h === r.h);
    if (o) o.A += r.p.Lx * r.p.Ly / 1e4; else area.push({tipo, h: r.h, A: r.p.Lx * r.p.Ly / 1e4, capa: sl.capa ?? 4, ie: sl.ie ?? 42, bw: sl.bw ?? 9});
  }
  const tr = new Map<string, {h: number; m: number}>();
  for (const v of tipos) { const o = tr.get(v.trelica) ?? {h: v.hTrelica, m: 0}; o.m += v.n * v.comp / 100; tr.set(v.trelica, o); }
  return {enchimento: [...ench.values()], area, trelicas: [...tr.entries()].map(([nome, o]) => ({nome, ...o})), telas: telasNegativas(lajes).reduce((a, t) => a + t.area, 0)};
}

/** tabelas da laje treliçada: blocos de enchimento, área por tipo e altura, e treliças (m e peças de 6 m com +10%) */
export function tabelasTrelicadas(tipos: readonly TipoVigota[], lajes: readonly ResultadoLaje[]): {enchimento: string[][]; area: string[][]; trelicas: string[][]; telas: string[][]} {
  const ench = new Map<string, {dim: string; tipo: string; n: number}>();
  for (const v of tipos) {
    if (v.dd === 'y' && tipos.some(o => o.laje === v.laje && o.dd === 'x')) continue; // bidirecional: blocos contados uma vez
    const hn = v.h - v.capa, larg = v.ie - v.bw, Lb = comprimentoBloco(v.ench), k = `${v.ench}|${fmt(hn)}|${fmt(larg)}|${Lb}`;
    const n = v.n * Math.ceil((v.comp - 10) / Lb - 1e-9), e = ench.get(k) ?? {dim: `${fmt(hn)} x ${fmt(larg)} x ${Lb}`, tipo: v.ench === 'ceramica' ? 'Cerâmico' : 'EPS', n: 0};
    e.n += n; ench.set(k, e);
  }
  const area = new Map<string, number>();
  for (const r of lajes) if (r.tipo === 'tre1' || r.tipo === 'tre2') { const k = `${r.tipo === 'tre2' ? 'Treliçada bidirecional' : 'Treliçada unidirecional'}|${fmt(r.h)}`; area.set(k, (area.get(k) ?? 0) + r.p.Lx * r.p.Ly / 1e4); }
  const tr = new Map<string, number>();
  for (const v of tipos) tr.set(v.trelica, (tr.get(v.trelica) ?? 0) + v.n * v.comp / 100);
  return {
    enchimento: [['Tipo', 'Dimensões h x b x c (cm)', 'Quantidade'], ...[...ench.values()].map(e => [e.tipo, e.dim, String(e.n)])],
    area: [['Tipo', 'Altura (cm)', 'Área (m²)'], ...[...area.entries()].map(([k, a]) => [k.split('|')[0]!, k.split('|')[1]!, fmt(a, 2)])],
    trelicas: [['Treliça', 'Comprimento (m)', 'Peças de 6 m (+10%)'], ...[...tr.entries()].map(([n, m]) => [n, fmt(m, 1), String(Math.ceil(m * 1.1 / 6 - 1e-9))])],
    telas: (() => { const a = telasNegativas(lajes).reduce((s2, t) => s2 + t.area, 0), q = quantidadeTelas(a); return [['Tela (negativo)', 'Área (m²)', 'Painéis 2,45 x 6,00', 'Peso (kg)'], ...(a > 0 ? [[TELA_NEGATIVA.nome, fmt(a, 2), String(q.paineis), fmt(q.kg, 1)]] : [])]; })()
  };
}

/** desenho só com as tabelas da laje treliçada (para ficar junto da planta de vigotas) */
export function desenhoTabelasTrelicadas(t: ReturnType<typeof tabelasTrelicadas>, titulo: string): Desenho {
  const prims: Primitiva[] = [];
  let y = 0;
  for (const [tt, linhas, larg] of [['Blocos de enchimento', t.enchimento, [50, 110, 60]], ['Área de lajes', t.area, [110, 50, 60]], ['Treliças', t.trelicas, [60, 70, 90]], ['Telas soldadas', t.telas, [60, 50, 80, 50]]] as const) {
    if (linhas.length < 2) continue;
    const r = tabelaDesenho(linhas as string[][], [...larg].map(w => w * 1.25), 0, y, 10, tt);
    prims.push(...r.prims); y += r.altura - 24;
  }
  return {titulo, prims, limites: limitesDe(prims)};
}
