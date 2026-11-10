/**
 * Desenhos de formas e armação para os entregáveis: planta de formas por pavimento, armação das lajes por
 * pavimento, elevação e seção das vigas (aéreas, de respaldo/intermediárias, vergas de concreto e baldrames) e
 * linhas do quadro de ferros.
 *
 * Não há cálculo novo aqui: barras, bitolas, espaçamentos e comprimentos vêm do quadro de ferros do motor
 * (concAll e fundAll), procurados pelo nome do elemento e pela posição (N1, N2…), para o desenho e o quadro
 * baterem. Convenções de representação (NBR 7191, desenho de armaduras): barra em traço contínuo com a posição,
 * quantidade, bitola, espaçamento e comprimento (ex.: "N1 2Ø10 C=388"); estribos em vista e a seção transversal ao
 * lado. Planta de formas vista de cima, com as vigas sob a laje tracejadas.
 */
import {fmt} from '../unidades';
import {pillarRect, stairInfo, type ResultadoPaginacao} from '../motor/paginacao';
import {hook90, type LinhaFerro} from '../motor/norma';
import {CORES, limitesDe, type CamadaId, type Desenho, type Primitiva} from './desenho';

const ret = (c: CamadaId, x0: number, y0: number, x1: number, y1: number, extra: {fundo?: [number, number, number]; tracejado?: boolean} = {}): Primitiva[] =>
  extra.tracejado
    ? [{t: 'linha', c, x1: x0, y1: y0, x2: x1, y2: y0, tracejado: true}, {t: 'linha', c, x1, y1: y0, x2: x1, y2: y1, tracejado: true}, {t: 'linha', c, x1, y1, x2: x0, y2: y1, tracejado: true}, {t: 'linha', c, x1: x0, y1, x2: x0, y2: y0, tracejado: true}]
    : [{t: 'poli', c, pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true, fundo: extra.fundo}];
const txt = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false, c: CamadaId = 'texto'): Primitiva => ({t: 'texto', c, x, y, h, s, al, negrito});
/** número com casas fixas e vírgula (tabelas: 17,00 e não 17) */
export const decimais = (v: number, casas: number): string => v.toFixed(casas).replace('.', ',');
/** bitola como se escreve na prancha: 6,3 · 8 · 10 */
export const bitola = (d: number): string => fmt(d, 1);

/** paredes do pavimento (faces) como referência; y da planta para cima */
function paredes(R: ResultadoPaginacao, c: CamadaId = 'referencia'): Primitiva[] {
  return R.lines.flatMap(l => {
    const t = l.t;
    return l.o === 'H' ? ret(c, l.x1 - t / 2, -(l.y1 + t / 2), l.x1 + l.L + t / 2, -(l.y1 - t / 2)) : ret(c, l.x1 - t / 2, -(l.y1 + l.L + t / 2), l.x1 + t / 2, -(l.y1 - t / 2));
  });
}
function cotas(prims: Primitiva[]): void {
  const L = limitesDe(prims.filter(p => p.t !== 'texto'));
  const yb = L.y0 - 30, xl = L.x0 - 30;
  prims.push({t: 'linha', c: 'cota', x1: L.x0, y1: yb, x2: L.x1, y2: yb}, {t: 'linha', c: 'cota', x1: L.x0, y1: yb - 5, x2: L.x0, y2: yb + 5}, {t: 'linha', c: 'cota', x1: L.x1, y1: yb - 5, x2: L.x1, y2: yb + 5});
  prims.push(txt((L.x0 + L.x1) / 2, yb + 4, 9, fmt(L.x1 - L.x0), 'centro', false, 'cota'));
  prims.push({t: 'linha', c: 'cota', x1: xl, y1: L.y0, x2: xl, y2: L.y1}, {t: 'linha', c: 'cota', x1: xl - 5, y1: L.y0, x2: xl + 5, y2: L.y0}, {t: 'linha', c: 'cota', x1: xl - 5, y1: L.y1, x2: xl + 5, y2: L.y1});
  prims.push(txt(xl - 4, (L.y0 + L.y1) / 2, 9, fmt(L.y1 - L.y0), 'dir', false, 'cota'));
}

const NOME_LAJE: Record<string, string> = {macica: 'maciça', tre1: 'treliçada unidirecional', tre2: 'treliçada bidirecional', prelaje: 'pré-laje', alveolar: 'alveolar'};

/**
 * Planta de formas do pavimento (vista de cima): paredes estruturais como apoio, contorno das lajes com nome,
 * espessura, tipo e nível; vigas tracejadas (sob a laje) com a seção; pilares cheios; escadas com o sentido da
 * subida.
 */
export function desenhoFormas(R: ResultadoPaginacao, pav: {name: string; stairs?: any[]}, titulo: string, C: {espelho?: number} = {}): Desenho {
  const prims: Primitiva[] = [...paredes(R)];
  for (const s of R.slabs) {
    prims.push(...ret('concreto', s.x1, -s.y2, s.x2, -s.y1));
    // nome no canto superior esquerdo da laje, longe das vigas e escadas que costumam passar pelo meio
    prims.push(txt(s.x1 + 12, -s.y1 - 24, 11, `${s.name} · h = ${fmt(s.esp)}`, 'esq', true));
    prims.push(txt(s.x1 + 12, -s.y1 - 38, 9, `${NOME_LAJE[String(s.tipo)] ?? String(s.tipo)} · fundo a +${fmt(s.level)}`, 'esq'));
  }
  for (const v of R.beams) {
    const bm = v.bm, b2 = (+bm.b || 14) / 2;
    if (v.bo === 'H') prims.push(...ret('concreto', Math.min(bm.x1, bm.x2), -(bm.y1 + b2), Math.max(bm.x1, bm.x2), -(bm.y1 - b2), {tracejado: true}), txt((bm.x1 + bm.x2) / 2, -bm.y1 + b2 + 3, 9, `${bm.name} ${fmt(bm.b)}×${fmt(bm.h)}`, 'centro', false, 'concreto'));
    else prims.push(...ret('concreto', bm.x1 - b2, -Math.max(bm.y1, bm.y2), bm.x1 + b2, -Math.min(bm.y1, bm.y2), {tracejado: true}), txt(bm.x1 + b2 + 3, -(bm.y1 + bm.y2) / 2, 9, `${bm.name} ${fmt(bm.b)}×${fmt(bm.h)}`, 'esq', false, 'concreto'));
  }
  for (const p of R.pillars) {
    const r = pillarRect(p.pl);
    prims.push(...ret('concreto', r.x1, -r.y2, r.x2, -r.y1, {fundo: CORES.pilar}), txt(r.x2 + 3, -r.y2 - 1, 9, `${p.pl.name} ${fmt(r.x2 - r.x1)}×${fmt(r.y2 - r.y1)}`, 'esq', false, 'concreto'));
  }
  for (const e of pav.stairs ?? []) {
    const si = stairInfo(e, C), r = si.r, emX = e.dir === '+x' || e.dir === '-x';
    prims.push(...ret('concreto', r.x1, -r.y2, r.x2, -r.y1));
    for (let i = 1; i < si.n; i++) {
      const d = i * si.piso;
      prims.push(emX ? {t: 'linha', c: 'concreto', x1: r.x1 + d, y1: -r.y1, x2: r.x1 + d, y2: -r.y2} : {t: 'linha', c: 'concreto', x1: r.x1, y1: -(r.y1 + d), x2: r.x2, y2: -(r.y1 + d)});
    }
    const [a, b] = e.dir === '+x' ? [[r.x1 + 8, -(r.y1 + r.y2) / 2], [r.x2 - 8, -(r.y1 + r.y2) / 2]] : e.dir === '-x' ? [[r.x2 - 8, -(r.y1 + r.y2) / 2], [r.x1 + 8, -(r.y1 + r.y2) / 2]]
      : e.dir === '+y' ? [[(r.x1 + r.x2) / 2, -(r.y1 + 8)], [(r.x1 + r.x2) / 2, -(r.y2 - 8)]] : [[(r.x1 + r.x2) / 2, -(r.y2 - 8)], [(r.x1 + r.x2) / 2, -(r.y1 + 8)]];
    prims.push({t: 'linha', c: 'texto', x1: a![0]!, y1: a![1]!, x2: b![0]!, y2: b![1]!}, {t: 'circulo', c: 'texto', x: b![0]!, y: b![1]!, r: 2.5, fundo: [0, 0, 0]});
    prims.push(txt(r.x1, -r.y1 + 4, 9, `${e.name} sobe · ${si.n} × ${fmt(si.espelho, 1)}/${fmt(si.piso, 1)} · laje ${fmt(e.esp)}`, 'esq', true));
  }
  cotas(prims);
  return {titulo, prims, limites: limitesDe(prims)};
}

/** linhas do quadro de ferros de um elemento e posição */
const linhasDe = (rows: readonly LinhaFerro[], el: string, pos?: string) => rows.filter(r => r.el === el && (pos == null || r.pos === pos));
/** "N1 2Ø10 C=388" (quantidade total do quadro, já com as repetições do pavimento tipo) */
function chamada(r: LinhaFerro | undefined, extra = ''): string {
  return r ? `${r.pos} ${r.n}Ø${bitola(r.phi)}${extra} C=${fmt(r.comp, 0)}` : '';
}

/**
 * Armação das lajes do pavimento: por painel e direção, uma barra representativa da armadura positiva (horizontal
 * para x, vertical para y) e, nas bordas contínuas, a negativa sobre o apoio com o comprimento do quadro. Lajes
 * treliçadas: sentido das nervuras e treliça; a capa vai no quadro.
 */
export function desenhoArmacaoLajes(R: ResultadoPaginacao, lajes: readonly any[], rows: readonly LinhaFerro[], prefixo: string, titulo: string): Desenho {
  const prims: Primitiva[] = [...paredes(R)];
  for (const r of lajes) {
    const p = r.p, el = prefixo + p.name, x1 = p.x1, x2 = p.x2, y1 = -p.y2, y2 = -p.y1, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    prims.push(...ret('concreto', x1, y1, x2, y2));
    prims.push(txt(x1 + 12, y2 - 24, 11, `${p.name} · h = ${fmt(r.h)}`, 'esq', true));
    if (!r.dirs) continue;
    if (r.tipo === 'tre1' || r.tipo === 'tre2') {
      r.dirs.forEach((d: any, i: number) => {
        if (!d.tr) return;
        const o = i * 14;
        if (d.dd === 'x') prims.push({t: 'linha', c: 'armadura', x1: x1 + 10, y1: cy - o, x2: x2 - 10, y2: cy - o}, txt(cx, cy - o + 3, 9, `nervuras em x · ${d.tr.nome}${d.add ? ' + ' + d.add.txt : ''}`, 'centro', false, 'armadura'));
        else prims.push({t: 'linha', c: 'armadura', x1: cx + o, y1: y1 + 10, x2: cx + o, y2: y2 - 10}, txt(cx + o + 3, cy - 20, 9, `nervuras em y · ${d.tr.nome}${d.add ? ' + ' + d.add.txt : ''}`, 'esq', false, 'armadura'));
      });
      continue;
    }
    for (const d of r.dirs) {
      if (!d.mp) continue;
      const pos = linhasDe(rows, el).find(q => q.obs.startsWith(`${d.dist ? 'distribuição' : 'positiva'} ${d.dd}`) || q.obs.startsWith(`pré-laje, complemento ${d.dd}`));
      const rot = chamada(pos, ` c/${fmt(d.mp.s, 0)}`) || d.mp.txt;
      if (d.dd === 'x') {
        const y = cy - 10;
        prims.push({t: 'linha', c: 'armadura', x1: x1 + 4, y1: y, x2: x2 - 4, y2: y});
        prims.push(txt(cx, y + 3, 9, rot, 'centro', false, 'armadura'));
      } else {
        const x = cx + 10;
        prims.push({t: 'linha', c: 'armadura', x1: x, y1: y1 + 4, x2: x, y2: y2 - 4});
        prims.push(txt(x + 3, cy + 20, 9, rot, 'esq', false, 'armadura'));
      }
      // negativa sobre a borda contínua (a mesma que o quadro conta: L para x, B para y)
      if (d.mn) {
        const borda = d.dd === 'x' ? 'L' : 'B';
        if (p.edges?.[borda]?.t !== 'E') continue;
        const neg = linhasDe(rows, el).find(q => q.obs.startsWith(`negativa ${d.dd}`)), Ln = neg?.comp ?? 0.25 * (d.dd === 'x' ? p.Lx : p.Ly) * 2;
        const reta = Math.max(20, Ln - 2 * Math.max(5, r.h - 5)), gancho = Math.max(4, r.h - 5);
        const rotN = chamada(neg, ` c/${fmt(d.mn.s, 0)}`) || d.mn.txt;
        if (d.dd === 'x') {
          const y = cy + 18, a = x1 - reta / 2, b = x1 + reta / 2;
          prims.push({t: 'poli', c: 'armadura', pts: [a, y - gancho, a, y, b, y, b, y - gancho], fechada: false});
          prims.push(txt(x1, y + 3, 9, rotN, 'centro', false, 'armadura'));
        } else {
          const x = cx - 18, a = y2 - reta / 2, b = y2 + reta / 2;
          prims.push({t: 'poli', c: 'armadura', pts: [x + gancho, a, x, a, x, b, x + gancho, b], fechada: false});
          prims.push(txt(x - 3, y2 - reta / 2 - 9, 9, rotN, 'dir', false, 'armadura'));
        }
      }
    }
  }
  cotas(prims);
  return {titulo, prims, limites: limitesDe(prims)};
}

/** viga para o detalhe de armação; as barras e comprimentos vêm das linhas do quadro (el + posição) */
export interface VigaDetalhe {
  titulo: string; el: string; /** comprimento de concreto (cm) */ L: number; b: number; h: number; c: number;
  inf: {n: number; d: number} | null; sup: {n: number; d: number} | null; est: {d: number; s: number} | null;
  pele?: {n: number; d: number} | null; ganchos: boolean;
  /** posições no quadro (padrão N1 inferior, N2 superior, N3 estribo, N4 pele) */
  pos?: {inf?: string; sup?: string; est?: string; pele?: string};
}
/** fator de ampliação da seção transversal desenhada ao lado da elevação */
export const AMPLIA_SECAO = 2.5;

/**
 * Elevação da viga com a armadura longitudinal (ganchos de 90° quando há), os estribos no espaçamento e as chamadas
 * do quadro; ao lado, a seção transversal ampliada 2,5× com estribo e barras.
 */
export function desenhoViga(V: VigaDetalhe, rows: readonly LinhaFerro[]): Desenho {
  const prims: Primitiva[] = [], {L, b, h, c} = V, P = {inf: 'N1', sup: 'N2', est: 'N3', pele: 'N4', ...V.pos};
  const r = (pos: string) => linhasDe(rows, V.el, pos)[0];
  prims.push(...ret('concreto', 0, 0, L, h));
  // estribos em vista
  if (V.est) {
    const n = Math.max(2, Math.floor((L - 2 * c) / V.est.s) + 1), passo = (L - 2 * c) / (n - 1);
    for (let i = 0; i < n; i++) prims.push({t: 'linha', c: 'armadura', x1: c + i * passo, y1: c, x2: c + i * passo, y2: h - c});
    const re = r(P.est);
    prims.push(txt(L / 2, -26, 9, `${re ? `${re.pos} ${re.n}Ø${bitola(re.phi)}` : `Ø${bitola(V.est.d)}`} c/${fmt(V.est.s, 0)}${re ? ` C=${fmt(re.comp, 0)}` : ''} (estribos)`, 'centro', false, 'armadura'));
  }
  const barra = (y: number, para: 1 | -1, d: number) => {
    const g = V.ganchos ? Math.min(h - 2 * c, hook90(d)) : 0;
    prims.push({t: 'poli', c: 'armadura', pts: g ? [c, y + para * g, c, y, L - c, y, L - c, y + para * g] : [c, y, L - c, y], fechada: false});
  };
  if (V.inf) { barra(c + 1, 1, V.inf.d); const ri = r(P.inf); prims.push(txt(L / 2, -13, 9, ri ? chamada(ri) + ' (inferior)' : `${V.inf.n}Ø${bitola(V.inf.d)} (inferior)`, 'centro', false, 'armadura')); }
  if (V.sup) { barra(h - c - 1, -1, V.sup.d); const rs = r(P.sup); prims.push(txt(L / 2, h + 4, 9, rs ? chamada(rs) + ' (superior)' : `${V.sup.n}Ø${bitola(V.sup.d)} (superior)`, 'centro', false, 'armadura')); }
  if (V.pele) { prims.push({t: 'linha', c: 'armadura', x1: c, y1: h / 2, x2: L - c, y2: h / 2, tracejado: true}); const rp = r(P.pele); if (rp) prims.push(txt(c + 4, h / 2 + 2, 6, chamada(rp) + ' (pele, 2 faces)', 'esq', false, 'armadura')); }
  // cotas
  prims.push({t: 'linha', c: 'cota', x1: 0, y1: -36, x2: L, y2: -36}, {t: 'linha', c: 'cota', x1: 0, y1: -40, x2: 0, y2: -32}, {t: 'linha', c: 'cota', x1: L, y1: -40, x2: L, y2: -32});
  prims.push(txt(L / 2, -50, 9, fmt(L), 'centro', false, 'cota'));
  // seção transversal ampliada
  const k = AMPLIA_SECAO, x0 = L + 40, B = b * k, H = h * k;
  prims.push(...ret('concreto', x0, 0, x0 + B, H));
  if (V.est) prims.push(...ret('armadura', x0 + c * k, c * k, x0 + B - c * k, H - c * k));
  const fileira = (n: number, d: number, y: number) => {
    const rr = d / 20 * k, xa = x0 + (c + d / 20) * k + (V.est ? V.est.d / 10 * k : 0), xb = x0 + B - (xa - x0);
    for (let i = 0; i < n; i++) prims.push({t: 'circulo', c: 'armadura', x: n === 1 ? (xa + xb) / 2 : xa + (xb - xa) * i / (n - 1), y, r: Math.max(rr, 0.8), fundo: CORES.grf});
  };
  const off = (V.est ? V.est.d / 10 : 0);
  if (V.inf) fileira(V.inf.n, V.inf.d, (c + off + V.inf.d / 20) * k);
  if (V.sup) fileira(V.sup.n, V.sup.d, H - (c + off + V.sup.d / 20) * k);
  if (V.pele) { fileira(2, V.pele.d, H / 2); }
  prims.push(txt(x0 + B / 2, -13, 9, `${fmt(b)}×${fmt(h)}`, 'centro', false, 'cota'));
  prims.push(txt(x0, H + 4, 9, `Seção (ampliada ${fmt(k, 1)}×)`, 'esq', true));
  return {titulo: V.titulo, prims, limites: limitesDe(prims)};
}

/** vigas a detalhar do projeto: aéreas, de respaldo/intermediárias (por trecho), vergas de concreto e baldrames */
export function vigasParaDetalhe(S: {floors: {id: string; name: string}[]; config: {t: number; apoio: number}}, conc: any | null, fund: any | null): VigaDetalhe[] {
  const out: VigaDetalhe[] = [], multi = S.floors.length > 1, pre = (f: {name: string}) => (multi ? f.name + ' · ' : '');
  const cV = conc?.Pc?.cViga ?? 3, t = S.config.t;
  for (const v of conc?.beams ?? []) {
    out.push({titulo: `${pre(v.floor)}${v.name}`, el: pre(v.floor) + v.name, L: v.spec.L + t, b: v.spec.b, h: v.spec.h, c: cV, inf: v.bars ? {n: v.bars.n, d: v.bars.d} : null, sup: v.top ?? {n: 2, d: 6.3}, est: v.est ? {d: v.est.d, s: v.est.s} : null, pele: v.pele ? {n: v.pele.n, d: v.pele.d} : null, ganchos: true});
  }
  for (const v of (conc?.vergas ?? []).filter((v: any) => !v.viaViga)) {
    const el = pre(v.floor) + 'Verga ' + v.name.split(' · ')[0] + ' ' + v.v.l.label;
    out.push({titulo: el, el, L: v.v.o.w + 2 * S.config.apoio, b: v.spec.b, h: v.spec.h, c: cV, inf: v.bars ? {n: v.bars.n, d: v.bars.d} : null, sup: v.top ?? {n: 2, d: 6.3}, est: v.est ? {d: v.est.d, s: v.est.s} : null, pele: v.pele ? {n: v.pele.n, d: v.pele.d} : null, ganchos: true});
  }
  for (const cb of conc?.cintas ?? []) {
    const segs: [number, number][] = cb.cb.segs;
    segs.forEach(([a, b]: [number, number], i: number) => out.push({
      titulo: `${pre(cb.floor)}${cb.name}${segs.length > 1 ? ` (trecho ${i + 1})` : ''}`, el: pre(cb.floor) + cb.name, L: b - a, b: cb.b, h: cb.h, c: cV,
      inf: {n: cb.inf.n, d: cb.inf.d}, sup: {n: cb.sup.n, d: cb.sup.d}, est: {d: 5, s: cb.est.s}, ganchos: false}));
  }
  const cF = fund?.Fp?.cob ?? 4.5;
  for (const r of fund?.beams ?? []) {
    if (!r.vb) continue;
    out.push({titulo: r.vb.name, el: r.vb.name, L: (r.L ?? 0) + r.b, b: r.b, h: r.h, c: cF, inf: r.inf?.d ? {n: r.inf.n, d: r.inf.d} : null, sup: r.sup?.d ? {n: r.sup.n, d: r.sup.d} : null,
      est: r.est?.s ? {d: r.est.d, s: r.est.s} : r.corr ? {d: 5, s: 20} : null, pele: r.pele ? {n: r.pele.n, d: r.pele.d} : null, ganchos: true});
  }
  return out.filter(v => v.L > 0 && v.h > 0);
}

/** linhas do quadro de ferros para a prancha: cabeçalho e uma linha por posição */
export function linhasQuadroFerros(rows: readonly LinhaFerro[]): string[][] {
  return [['Elemento', 'Pos.', 'Aço', 'Ø (mm)', 'Quant.', 'Comp. (cm)', 'Total (m)'],
    ...rows.map(r => [r.el, String(r.pos), r.aco, bitola(r.phi), fmt(r.n, 0), fmt(r.comp, 0), decimais(r.tot, 2)])];
}

