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
import type {ResultadoConcreto, ResultadoLaje} from '../motor/concreto';
import type {ResultadoFundacao} from '../motor/fundacoes';
import type {Escada} from '../tipos';
import {hook90, steelSummary, type LinhaFerro} from '../motor/norma';
import {CORES, limitesDe, type CamadaId, type Desenho, type Primitiva, type TipoArmadura} from './desenho';
import {tabelaDesenho} from './modulacao';

const ret = (c: CamadaId, x0: number, y0: number, x1: number, y1: number, extra: {fundo?: [number, number, number]; tracejado?: boolean; arm?: TipoArmadura} = {}): Primitiva[] =>
  marcar(extra.arm, extra.tracejado
    ? [{t: 'linha', c, x1: x0, y1: y0, x2: x1, y2: y0, tracejado: true}, {t: 'linha', c, x1, y1: y0, x2: x1, y2: y1, tracejado: true}, {t: 'linha', c, x1, y1, x2: x0, y2: y1, tracejado: true}, {t: 'linha', c, x1: x0, y1, x2: x0, y2: y0, tracejado: true}]
    : [{t: 'poli', c, pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true, fundo: extra.fundo}]);
/** marca o tipo de armadura nas primitivas (arquivo .hxfd) */
const marcar = (arm: TipoArmadura | undefined, ps: Primitiva[]): Primitiva[] => (arm ? ps.map(p => ({...p, arm})) : ps);
const txt = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false, c: CamadaId = 'texto', arm?: TipoArmadura): Primitiva => ({t: 'texto', c, x, y, h, s, al, negrito, ...(arm ? {arm} : {})});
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

/** seta reta com ponta nas duas extremidades (direção das nervuras / armação da laje) */
function setaDupla(prims: Primitiva[], x0: number, y0: number, x1: number, y1: number): void {
  const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, s = 7;
  prims.push({t: 'linha', c: 'texto', x1: x0, y1: y0, x2: x1, y2: y1});
  for (const [x, y, d] of [[x1, y1, 1], [x0, y0, -1]] as const) prims.push({t: 'poli', c: 'texto', pts: [x, y, x - d * ux * s * 1.6 - uy * s * 0.6, y - d * uy * s * 1.6 + ux * s * 0.6, x - d * ux * s * 1.6 + uy * s * 0.6, y - d * uy * s * 1.6 - ux * s * 0.6], fechada: true, fundo: [1, 1, 1]});
}
/** símbolo de nível em planta (círculo com dois quadrantes cheios) e o valor em metros */
function nivelPlanta(prims: Primitiva[], x: number, y: number, cm: number): void {
  const r = 10, arco = (a0: number) => { const pts = [x, y]; for (let i = 0; i <= 6; i++) { const a = a0 + i * Math.PI / 12; pts.push(x + r * Math.cos(a), y + r * Math.sin(a)); } return pts; };
  prims.push({t: 'circulo', c: 'texto', x, y, r}, {t: 'poli', c: 'texto', pts: arco(0), fechada: true, fundo: [0, 0, 0]}, {t: 'poli', c: 'texto', pts: arco(Math.PI), fechada: true, fundo: [0, 0, 0]});
  prims.push(txt(x + r + 4, y + 2, 12, nivelTxt(cm), 'esq', true), {t: 'linha', c: 'texto', x1: x + r, y1: y, x2: x + r + 60, y2: y});
}
/** cotas encadeadas entre os eixos das paredes, acima (x) e à esquerda (y), e as totais por fora */
function cotasEncadeadas(R: Pick<ResultadoPaginacao, 'lines'>, prims: Primitiva[]): void {
  const L = limitesDe(prims.filter(p => p.t !== 'texto'));
  const xs = [...new Set(R.lines.filter(l => l.o === 'V').map(l => l.x1))].sort((a, b) => a - b), ys = [...new Set(R.lines.filter(l => l.o === 'H').map(l => -l.y1))].sort((a, b) => a - b);
  const yc = L.y1 + 30, xc = L.x0 - 30, tique = (x1: number, y1: number, x2: number, y2: number) => prims.push({t: 'linha', c: 'cota', x1, y1, x2, y2});
  xs.slice(1).forEach((x, i) => { const a = xs[i]!; tique(a, yc, x, yc); tique(a, yc - 4, a, yc + 4); tique(x, yc - 4, x, yc + 4); prims.push(txt((a + x) / 2, yc + 3, 9, fmt(x - a), 'centro', false, 'cota')); });
  ys.slice(1).forEach((y, i) => { const a = ys[i]!; tique(xc, a, xc, y); tique(xc - 4, a, xc + 4, a); tique(xc - 4, y, xc + 4, y); prims.push({...txt(xc - 4, (a + y) / 2, 9, fmt(y - a), 'centro', false, 'cota'), rot: 90} as Primitiva); });
}

/**
 * Planta de formas do pavimento (padrão do escritório, vista de cima): paredes como apoio; vigas cheias com nome,
 * seção e rebaixo (e = topo da viga − topo das paredes, em m); lajes com o círculo (nome e H) e a seta da direção
 * das nervuras ou da armação principal; nível de cada laje; pilares; escadas; cotas encadeadas entre eixos e
 * totais; legenda e as tabelas de vigas e de lajes ao lado.
 * base: cota da base do pavimento (cm, a partir da base do térreo); lajes: resultados de concAll do pavimento.
 */
export function desenhoFormas(R: ResultadoPaginacao, pav: {name: string; stairs?: Escada[]}, titulo: string, C: {espelho?: number} = {}, extra: {base?: number; lajes?: readonly ResultadoLaje[]} = {}): Desenho {
  const prims: Primitiva[] = [...paredes(R)], base = extra.base ?? 0, topoPar = R.lines.length ? Math.max(...R.lines.map(l => l.top)) : 0;
  for (const s of R.slabs) prims.push(...ret('concreto', s.x1, -s.y2, s.x2, -s.y1));
  const linhasV: string[][] = [['Nome', 'Seção (cm)', 'Elevação (m)', 'Nível (m)']];
  for (const v of R.beams) {
    const bm = v.bm, b2 = (+bm.b || 14) / 2, e = (v.top - topoPar) / 100, rot = `${bm.name} ${fmt(bm.b)}x${fmt(bm.h)}${Math.abs(e) > 0.004 ? ` e=${fmt(e, 2)}` : ''}`;
    if (v.bo === 'H') prims.push(...ret('concreto', Math.min(bm.x1, bm.x2), -(bm.y1 + b2), Math.max(bm.x1, bm.x2), -(bm.y1 - b2), {fundo: [0.72, 0.74, 0.72]}), txt((bm.x1 + bm.x2) / 2, -bm.y1 + b2 + 4, 10, rot, 'centro', false, 'concreto'));
    else prims.push(...ret('concreto', bm.x1 - b2, -Math.max(bm.y1, bm.y2), bm.x1 + b2, -Math.min(bm.y1, bm.y2), {fundo: [0.72, 0.74, 0.72]}), {...txt(bm.x1 - b2 - 4, -(bm.y1 + bm.y2) / 2, 10, rot, 'centro', false, 'concreto'), rot: 90} as Primitiva);
    linhasV.push([bm.name, `${fmt(bm.b)}x${fmt(bm.h)}`, decimais(e, 2), decimais((base + v.top) / 100, 2)]);
  }
  const linhasL: string[][] = [['Nome', 'Tipo', 'Altura (cm)', 'Nível (m)', 'Peso próprio', 'Adicional', 'Acidental']];
  for (const s of R.slabs) {
    const cx = (s.x1 + s.x2) / 2, cy = -(s.y1 + s.y2) / 2, r = 30, dir = String(s.dir ?? 'bi');
    prims.push({t: 'circulo', c: 'texto', x: cx, y: cy, r, fundo: [1, 1, 1]}, txt(cx, cy + 2, 13, s.name, 'centro', true), txt(cx, cy - 14, 10, `H=${fmt(s.esp)}`, 'centro', true));
    const w = Math.min(90, (s.x2 - s.x1) / 2 - 10), hh = Math.min(90, (s.y2 - s.y1) / 2 - 10);
    if (dir !== 'y' && w > r + 10) { setaDupla(prims, cx + r, cy, cx + w, cy); setaDupla(prims, cx - r, cy, cx - w, cy); }
    if (dir !== 'x' && hh > r + 10) { setaDupla(prims, cx, cy + r, cx, cy + hh); setaDupla(prims, cx, cy - r, cx, cy - hh); }
    const nv = base + s.level + s.esp;
    nivelPlanta(prims, s.x1 + 30, -s.y2 + 30, nv);
    const res = extra.lajes?.find(x => x.p?.sl?.name === s.name || x.p?.slabName === s.name), ld = res?.ld;
    linhasL.push([s.name, NOME_LAJE[String(s.tipo)] ?? String(s.tipo), fmt(s.esp), decimais(nv / 100, 2), ld ? decimais(ld.pp, 2) : '-', ld ? decimais(ld.g, 2) : (s.g != null ? decimais(+s.g, 2) : '-'), ld ? decimais(ld.Q, 2) : (s.q != null ? decimais(+s.q, 2) : '-')]);
  }
  for (const p of R.pillars) {
    const r = pillarRect(p.pl);
    prims.push(...ret('concreto', r.x1, -r.y2, r.x2, -r.y1, {fundo: CORES.pilar}), txt(r.x2 + 3, -r.y2 - 1, 9, `${p.pl.name} ${fmt(r.x2 - r.x1)}x${fmt(r.y2 - r.y1)}`, 'esq', false, 'concreto'));
  }
  for (const e of pav.stairs ?? []) {
    const si = stairInfo(e, C), r = si.r, emX = e.dir === '+x' || e.dir === '-x';
    prims.push(...ret('concreto', r.x1, -r.y2, r.x2, -r.y1, {fundo: [1, 1, 1]}));
    for (let i = 1; i < si.n; i++) {
      const d = i * si.piso;
      prims.push(emX ? {t: 'linha', c: 'concreto', x1: r.x1 + d, y1: -r.y1, x2: r.x1 + d, y2: -r.y2} : {t: 'linha', c: 'concreto', x1: r.x1, y1: -(r.y1 + d), x2: r.x2, y2: -(r.y1 + d)});
    }
    const [a, b] = e.dir === '+x' ? [[r.x1 + 8, -(r.y1 + r.y2) / 2], [r.x2 - 8, -(r.y1 + r.y2) / 2]] : e.dir === '-x' ? [[r.x2 - 8, -(r.y1 + r.y2) / 2], [r.x1 + 8, -(r.y1 + r.y2) / 2]]
      : e.dir === '+y' ? [[(r.x1 + r.x2) / 2, -(r.y1 + 8)], [(r.x1 + r.x2) / 2, -(r.y2 - 8)]] : [[(r.x1 + r.x2) / 2, -(r.y2 - 8)], [(r.x1 + r.x2) / 2, -(r.y1 + 8)]];
    prims.push({t: 'linha', c: 'texto', x1: a![0]!, y1: a![1]!, x2: b![0]!, y2: b![1]!}, {t: 'circulo', c: 'texto', x: b![0]!, y: b![1]!, r: 2.5, fundo: [0, 0, 0]});
    prims.push(txt(r.x1, -r.y1 + 4, 9, `${e.name} sobe · ${si.n} x ${fmt(si.espelho, 1)}/${fmt(si.piso, 1)} · laje ${fmt(e.esp)}`, 'esq', true));
  }
  cotasEncadeadas(R, prims);
  cotas(prims);
  // legenda e tabelas à direita
  const L0 = limitesDe(prims), xt = L0.x1 + 40;
  let yt = L0.y1;
  prims.push(txt(xt, yt - 10, 11, 'Legenda das vigas e paredes', 'esq', true));
  prims.push(...ret('concreto', xt, yt - 34, xt + 40, yt - 22, {fundo: [0.72, 0.74, 0.72]}), txt(xt + 48, yt - 32, 9, 'Viga'));
  prims.push(...ret('referencia', xt, yt - 54, xt + 40, yt - 42), txt(xt + 48, yt - 52, 9, 'Parede de alvenaria sem viga de concreto'));
  yt -= 80;
  if (linhasV.length > 1) { const tv = tabelaDesenho(linhasV, [70, 70, 70, 60], xt, yt, 8, 'Vigas'); prims.push(...tv.prims); yt += tv.altura - 30; }
  if (linhasL.length > 1) { const tl = tabelaDesenho(linhasL, [60, 110, 60, 60, 70, 60, 60], xt, yt, 8, 'Lajes (cargas em kN/m²)'); prims.push(...tl.prims); }
  return {titulo, prims, limites: limitesDe(prims)};
}

/** linhas do quadro de ferros de um elemento e posição */
export const linhasDe = (rows: readonly LinhaFerro[], el: string, pos?: string) => rows.filter(r => r.el === el && (pos == null || r.pos === pos));
/** "N1 2Ø10 C=388" (quantidade total do quadro, já com as repetições do pavimento tipo) */
export function chamada(r: LinhaFerro | undefined, extra = ''): string {
  return r ? `${r.pos} ${r.n}Ø${bitola(r.phi)}${extra} C=${fmt(r.comp, 0)}` : '';
}

/**
 * Armação das lajes do pavimento: por painel e direção, uma barra representativa da armadura positiva (horizontal
 * para x, vertical para y) e, nas bordas contínuas, a negativa sobre o apoio com o comprimento do quadro. Lajes
 * treliçadas: sentido das nervuras e treliça; a capa vai no quadro.
 */
export function desenhoArmacaoLajes(R: ResultadoPaginacao, lajes: readonly ResultadoLaje[], rows: readonly LinhaFerro[], prefixo: string, titulo: string): Desenho {
  const prims: Primitiva[] = [...paredes(R)];
  for (const r of lajes) {
    const p = r.p, el = prefixo + p.name, x1 = p.x1, x2 = p.x2, y1 = -p.y2, y2 = -p.y1, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    prims.push(...ret('concreto', x1, y1, x2, y2));
    prims.push(txt(x1 + 12, y2 - 24, 11, `${p.name} · h = ${fmt(r.h)}`, 'esq', true));
    if (!r.dirs) continue;
    if (r.tipo === 'tre1' || r.tipo === 'tre2') {
      r.dirs.forEach((d, i) => {
        if (!d.tr) return;
        const o = i * 14;
        if (d.dd === 'x') prims.push({t: 'linha', c: 'armadura', arm: 'trel', x1: x1 + 10, y1: cy - o, x2: x2 - 10, y2: cy - o}, txt(cx, cy - o + 3, 9, `nervuras em x · ${d.tr.nome}${d.add ? ' + ' + d.add.txt : ''}`, 'centro', false, 'armadura', 'trel'));
        else prims.push({t: 'linha', c: 'armadura', arm: 'trel', x1: cx + o, y1: y1 + 10, x2: cx + o, y2: y2 - 10}, txt(cx + o + 3, cy - 20, 9, `nervuras em y · ${d.tr.nome}${d.add ? ' + ' + d.add.txt : ''}`, 'esq', false, 'armadura', 'trel'));
        // negativas na capa sobre as vigotas: engaste (Bastos 11.1 b) e borda sem continuidade (NBR 6118, 19.3.3.2)
        const negs = linhasDe(rows, el).filter(q => q.obs.startsWith(`negativa sobre o engaste ${d.dd}`) || q.obs.startsWith(`negativa de borda ${d.dd}`));
        negs.forEach((q, j) => prims.push(txt(cx, (d.dd === 'x' ? cy - o : cy) - 16 - 11 * (j + i), 8, `${chamada(q, '')} — ${q.obs}`, 'centro', false, 'armadura', 'neg')));
      });
      // nervuras transversais: linha na posição (a partir da borda inicial do painel) com a chamada da armadura inferior
      if (r.nervTrans) for (const u of r.nervTrans.pos) {
        const q = linhasDe(rows, el).find(x => x.obs.startsWith(`nervura transversal ${r.nervTrans!.dd}, inferior`)), rot = `NT ${fmt(r.nervTrans.b)}×${fmt(r.nervTrans.h)}: ${chamada(q, '') || r.nervTrans.inf.txt}`;
        if (r.nervTrans.dd === 'x') { const y = y2 - u; prims.push({t: 'linha', c: 'armadura', arm: 'pos', x1: x1 + 4, y1: y, x2: x2 - 4, y2: y}, txt(cx, y + 3, 8, rot, 'centro', false, 'armadura', 'pos')); }
        else { const x = x1 + u; prims.push({t: 'linha', c: 'armadura', arm: 'pos', x1: x, y1: y1 + 4, x2: x, y2: y2 - 4}, txt(x + 3, cy + 30, 8, rot, 'esq', false, 'armadura', 'pos')); }
      }
      continue;
    }
    for (const d of r.dirs) {
      if (!d.mp) continue;
      const pos = linhasDe(rows, el).find(q => q.obs.startsWith(`${d.dist ? 'distribuição' : 'positiva'} ${d.dd}`) || q.obs.startsWith(`pré-laje, complemento ${d.dd}`));
      const rot = chamada(pos, ` c/${fmt(d.mp.s, 0)}`) || d.mp.txt, kp: TipoArmadura = d.dist ? 'dist' : 'pos';
      if (d.dd === 'x') {
        const y = cy - 10;
        prims.push({t: 'linha', c: 'armadura', arm: kp, x1: x1 + 4, y1: y, x2: x2 - 4, y2: y});
        prims.push(txt(cx, y + 3, 9, rot, 'centro', false, 'armadura', kp));
      } else {
        const x = cx + 10;
        prims.push({t: 'linha', c: 'armadura', arm: kp, x1: x, y1: y1 + 4, x2: x, y2: y2 - 4});
        prims.push(txt(x + 3, cy + 20, 9, rot, 'esq', false, 'armadura', kp));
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
          prims.push({t: 'poli', c: 'armadura', arm: 'neg', pts: [a, y - gancho, a, y, b, y, b, y - gancho], fechada: false});
          prims.push(txt(x1, y + 3, 9, rotN, 'centro', false, 'armadura', 'neg'));
        } else {
          const x = cx - 18, a = y2 - reta / 2, b = y2 + reta / 2;
          prims.push({t: 'poli', c: 'armadura', arm: 'neg', pts: [x + gancho, a, x, a, x, b, x + gancho, b], fechada: false});
          prims.push(txt(x - 3, y2 - reta / 2 - 9, 9, rotN, 'dir', false, 'armadura', 'neg'));
        }
      }
    }
  }
  // negativas de borda sem continuidade (maciça e pré-laje; NBR 6118, 19.3.3.2): barra com ganchos saindo do apoio
  for (const r of lajes) {
    const p = r.p, el = prefixo + p.name, x1 = p.x1, x2 = p.x2, y1 = -p.y2, y2 = -p.y1, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    for (const b of r.bordasNeg ?? []) {
      const nome = ({L: 'esq', R: 'dir', B: 'inf', T: 'sup'} as const)[b.lado], q = linhasDe(rows, el).find(x => x.obs.startsWith(`negativa de borda ${nome}`));
      const Lb = q?.comp ?? 0.15 * Math.min(p.Lx, p.Ly), g = Math.max(4, r.h - 5), reta = Math.max(15, Lb - 2 * g), rot = chamada(q, ` c/${fmt(b.mn.s, 0)}`) || b.mn.txt;
      // em planta: L em x = x1, R em x2, B (y1 do painel) embaixo, T em cima; a barra sai do eixo do apoio para dentro
      if (b.lado === 'L' || b.lado === 'R') {
        const x0 = b.lado === 'L' ? x1 : x2, s = b.lado === 'L' ? 1 : -1, y = cy + 30;
        prims.push({t: 'poli', c: 'armadura', arm: 'neg', pts: [x0, y - g, x0, y, x0 + s * reta, y, x0 + s * reta, y - g], fechada: false});
        prims.push(txt(x0 + s * reta / 2, y + 3, 8, rot, 'centro', false, 'armadura', 'neg'));
      } else {
        const y0 = b.lado === 'B' ? y2 : y1, s = b.lado === 'B' ? -1 : 1, x = cx + 30;
        prims.push({t: 'poli', c: 'armadura', arm: 'neg', pts: [x + g, y0, x, y0, x, y0 + s * reta, x + g, y0 + s * reta], fechada: false});
        prims.push(txt(x + 3, y0 + s * reta / 2, 8, rot, 'esq', false, 'armadura', 'neg'));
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
  /** nome das paredes de apoio nas pontas e largura do apoio (cm) */ apoios?: [string | null, string | null]; larguraApoio?: number;
  /** nível do topo (cm, a partir da base do térreo) */ topo?: number;
}
/** escala da seção transversal (padrão do escritório: elevação 1:50, seção 1:25) */
export const ESCALA_SECAO = 25;

const nivelTxt = (cm: number) => `${cm >= 0 ? '+' : ''}${decimais(cm / 100, 2)}`;
/** símbolo de nível em elevação: triângulo apontando para a linha, com o valor em metros */
function simboloNivel(prims: Primitiva[], x: number, y: number, cm: number, k = 1): void {
  const s = 5 * k;
  prims.push({t: 'poli', c: 'cota', pts: [x - s, y + s * 1.4, x + s, y + s * 1.4, x, y], fechada: true}, {t: 'linha', c: 'cota', x1: x - s * 1.6, y1: y + s * 1.4, x2: x + 22 * k, y2: y + s * 1.4});
  prims.push(txt(x - s * 1.6, y + s * 1.4 + 2 * k, 8 * k, nivelTxt(cm), 'esq', false, 'cota'));
}
/** barra desenhada à parte: trecho reto com as dobras (para cima ou para baixo), cotas parciais e a chamada */
function barraDesenhada(prims: Primitiva[], x0: number, x1: number, y: number, dobra: number, para: 1 | -1, chamadaTxt: string, arm: TipoArmadura): void {
  prims.push({t: 'poli', c: 'armadura', arm, pts: dobra ? [x0, y + para * dobra, x0, y, x1, y, x1, y + para * dobra] : [x0, y, x1, y], fechada: false});
  prims.push(txt((x0 + x1) / 2, y + (para > 0 ? -12 : 4), 9, chamadaTxt, 'centro', true, 'armadura', arm));
  prims.push(txt((x0 + x1) / 2, y + (para > 0 ? 3 : -11), 8, fmt(x1 - x0, 0), 'centro', false, 'cota'));
  if (dobra) { prims.push(txt(x0 - 3, y + para * dobra / 2 - 3, 7, fmt(dobra, 0), 'dir', false, 'cota'), txt(x1 + 3, y + para * dobra / 2 - 3, 7, fmt(dobra, 0), 'esq', false, 'cota')); }
}

/**
 * Elevação da viga (padrão do escritório): concreto com os estribos e as barras longitudinais, nível do topo,
 * marca do corte A-A, cotas dos apoios e do vão com a seção e a quantidade de estribos, nome das paredes de apoio;
 * barras desenhadas à parte, com as dobras cotadas e a chamada (inferior embaixo, superior em cima).
 */
export function desenhoViga(V: VigaDetalhe, rows: readonly LinhaFerro[]): Desenho {
  const prims: Primitiva[] = [], {L, b, h, c} = V, P = {inf: 'N1', sup: 'N2', est: 'N3', pele: 'N4', ...V.pos};
  const r = (pos: string) => linhasDe(rows, V.el, pos)[0];
  const cham = (row: LinhaFerro | undefined, alt: {n: number; d: number}) => row ? chamada(row) : `${alt.n}Ø${bitola(alt.d)}`;
  prims.push(...ret('concreto', 0, 0, L, h, {fundo: [0.82, 0.83, 0.82]}));
  if (V.est) {
    const n = Math.max(2, Math.floor((L - 2 * c) / V.est.s) + 1), passo = (L - 2 * c) / (n - 1);
    for (let i = 0; i < n; i++) prims.push({t: 'linha', c: 'armadura', arm: 'est', x1: c + i * passo, y1: c, x2: c + i * passo, y2: h - c});
  }
  const g = (d: number) => (V.ganchos ? Math.min(h - 2 * c, hook90(d)) : 0);
  if (V.inf) prims.push({t: 'poli', c: 'armadura', arm: 'pos', pts: g(V.inf.d) ? [c, c + 1 + g(V.inf.d), c, c + 1, L - c, c + 1, L - c, c + 1 + g(V.inf.d)] : [c, c + 1, L - c, c + 1], fechada: false});
  if (V.sup) prims.push({t: 'poli', c: 'armadura', arm: 'neg', pts: g(V.sup.d) ? [c, h - c - 1 - g(V.sup.d), c, h - c - 1, L - c, h - c - 1, L - c, h - c - 1 - g(V.sup.d)] : [c, h - c - 1, L - c, h - c - 1], fechada: false});
  if (V.pele) prims.push({t: 'linha', c: 'armadura', arm: 'dist', x1: c, y1: h / 2, x2: L - c, y2: h / 2, tracejado: true});
  // nível do topo e corte A-A
  if (V.topo != null) simboloNivel(prims, Math.min(L * 0.15, 40), h, V.topo);
  const xa = L * 0.62;
  prims.push({t: 'linha', c: 'cota', x1: xa, y1: h + 4, x2: xa, y2: h + 14}, {t: 'linha', c: 'cota', x1: xa, y1: h + 14, x2: xa + 8, y2: h + 14}, txt(xa + 10, h + 11, 8, 'A'));
  prims.push({t: 'linha', c: 'cota', x1: xa, y1: -4, x2: xa, y2: -14}, {t: 'linha', c: 'cota', x1: xa, y1: -14, x2: xa + 8, y2: -14}, txt(xa + 10, -17, 8, 'A'));
  // apoios e vão: cotas, seção e estribos
  const ap = V.larguraApoio ?? 0, y1 = -26, y2 = -56;
  const marcas = ap ? [0, ap, L - ap, L] : [0, L];
  for (const x of marcas) prims.push({t: 'linha', c: 'cota', x1: x, y1: y1 - 4, x2: x, y2: y1 + 4});
  prims.push({t: 'linha', c: 'cota', x1: 0, y1, x2: L, y2: y1});
  if (ap) prims.push(txt(ap / 2, y1 + 3, 7, fmt(ap), 'centro', false, 'cota'), txt(L - ap / 2, y1 + 3, 7, fmt(ap), 'centro', false, 'cota'));
  prims.push(txt(L / 2, y1 + 3, 8, fmt(L - 2 * ap), 'centro', false, 'cota'), txt(L / 2, y1 - 10, 8, `${fmt(b)} x ${fmt(h)}`, 'centro', false, 'cota'));
  prims.push({t: 'linha', c: 'cota', x1: 0, y1: y2, x2: L, y2: y2}, {t: 'linha', c: 'cota', x1: 0, y1: y2 - 4, x2: 0, y2: y2 + 4}, {t: 'linha', c: 'cota', x1: L, y1: y2 - 4, x2: L, y2: y2 + 4});
  prims.push(txt(L / 2, y2 + 3, 8, fmt(L), 'centro', false, 'cota'));
  if (V.est) { const re = r(P.est); prims.push(txt(L / 2, y2 - 11, 9, `${re ? `${re.n} ${re.pos}` : ''} c/${fmt(V.est.s, 0)}`.trim(), 'centro', true, 'armadura', 'est')); }
  if (V.apoios?.[0]) prims.push(txt(2, -6, 7, V.apoios[0]));
  if (V.apoios?.[1]) prims.push(txt(L - 2, -6, 7, V.apoios[1], 'dir'));
  // barras à parte: inferior embaixo (dobras para cima), superior em cima (dobras para baixo)
  if (V.inf) barraDesenhada(prims, c, L - c, -100, g(V.inf.d), 1, cham(r(P.inf), V.inf), 'pos');
  if (V.sup) barraDesenhada(prims, c, L - c, h + 42, g(V.sup.d), -1, cham(r(P.sup), V.sup), 'neg');
  if (V.pele) { const rp = r(P.pele); prims.push(txt(L / 2, -126, 8, `${rp ? chamada(rp) : `${V.pele.n}Ø${bitola(V.pele.d)}`} (pele, 2 faces)`, 'centro', false, 'armadura', 'dist')); }
  return {titulo: V.titulo, prims, limites: limitesDe(prims)};
}

/**
 * Seção A-A da viga (desenhada na própria escala, 1:25): concreto, estribo, barras e cotas; ao lado, o estribo
 * aberto com as medidas internas e a chamada.
 */
export function desenhoSecaoViga(V: VigaDetalhe, rows: readonly LinhaFerro[]): Desenho {
  const prims: Primitiva[] = [], {b, h, c} = V, P = {est: 'N3', ...V.pos}, re = linhasDe(rows, V.el, P.est)[0];
  prims.push(...ret('concreto', 0, 0, b, h, {fundo: [0.82, 0.83, 0.82]}));
  const de = V.est ? V.est.d / 10 : 0;
  if (V.est) prims.push(...ret('armadura', c, c, b - c, h - c, {arm: 'est'}));
  const fileira = (n: number, d: number, y: number, arm: TipoArmadura) => {
    const rr = d / 20, xa = c + de + rr, xb = b - c - de - rr;
    for (let i = 0; i < n; i++) prims.push({t: 'circulo', c: 'armadura', arm, x: n === 1 ? (xa + xb) / 2 : xa + (xb - xa) * i / (n - 1), y, r: Math.max(rr, 0.4), fundo: CORES.grf});
  };
  if (V.inf) fileira(V.inf.n, V.inf.d, c + de + V.inf.d / 20, 'pos');
  if (V.sup) fileira(V.sup.n, V.sup.d, h - c - de - V.sup.d / 20, 'neg');
  if (V.pele) fileira(2, V.pele.d, h / 2, 'dist');
  prims.push({t: 'linha', c: 'cota', x1: 0, y1: -6, x2: b, y2: -6}, txt(b / 2, -14, 5, fmt(b), 'centro', false, 'cota'));
  prims.push({t: 'linha', c: 'cota', x1: -6, y1: 0, x2: -6, y2: h}, txt(-9, h / 2, 5, fmt(h), 'dir', false, 'cota'));
  // estribo aberto ao lado
  if (V.est) {
    const x0 = b + 22, wi = b - 2 * c, hi = h - 2 * c;
    prims.push(...ret('armadura', x0, c, x0 + wi, c + hi, {arm: 'est'}));
    prims.push(txt(x0 + wi / 2, c - 6, 4.5, fmt(wi), 'centro', false, 'cota'), txt(x0 + wi + 2, c + hi / 2, 4.5, fmt(hi), 'esq', false, 'cota'));
    prims.push(txt(x0 + wi / 2, c - 13, 4.5, re ? `${re.n} ${re.pos} Ø${bitola(re.phi)} C=${fmt(re.comp, 0)}` : `Ø${bitola(V.est.d)} c/${fmt(V.est.s, 0)}`, 'centro', true, 'armadura', 'est'));
  }
  return {titulo: `Seção A-A - ${V.titulo}`, prims, limites: limitesDe(prims)};
}

/** vigas a detalhar do projeto: aéreas, de respaldo/intermediárias (por trecho), vergas de concreto e baldrames */
export function vigasParaDetalhe(S: {floors: {id: string; name: string}[]; config: {t: number; apoio: number}}, conc: ResultadoConcreto | null | undefined, fund: ResultadoFundacao | null | undefined, bases: Record<string, number> = {}): VigaDetalhe[] {
  const out: VigaDetalhe[] = [], multi = S.floors.length > 1, pre = (f: {name: string}) => (multi ? f.name + ' · ' : '');
  const cV = conc?.Pc?.cViga ?? 3, t = S.config.t, z = (f: {id: string}) => bases[f.id] ?? 0;
  for (const v of conc?.beams ?? []) {
    const ends = v.br?.sb?.ends, ap = (i: number) => ends?.[i]?.[0]?.l?.label ?? null;
    out.push({titulo: `${pre(v.floor)}${v.name}`, el: pre(v.floor) + v.name, L: v.spec.L + t, b: v.spec.b, h: v.spec.h, c: cV, inf: v.bars ? {n: v.bars.n, d: v.bars.d} : null, sup: v.top ?? {n: 2, d: 6.3}, est: v.est ? {d: v.est.d, s: v.est.s} : null, pele: v.pele ? {n: v.pele.n, d: v.pele.d} : null, ganchos: true,
      apoios: [ap(0), ap(1)], larguraApoio: t, topo: (() => { const tp = v.br?.sb?.b?.top ?? v.br?.bm?.top; return tp != null ? z(v.floor) + tp : undefined; })()});
  }
  for (const v of (conc?.vergas ?? []).filter(v => !v.viaViga)) {
    const el = pre(v.floor) + 'Verga ' + v.name.split(' · ')[0] + ' ' + v.v.l.label;
    out.push({titulo: el, el, L: v.v.o.w + 2 * S.config.apoio, b: v.spec.b, h: v.spec.h, c: cV, inf: v.bars ? {n: v.bars.n, d: v.bars.d} : null, sup: v.top ?? {n: 2, d: 6.3}, est: v.est ? {d: v.est.d, s: v.est.s} : null, pele: v.pele ? {n: v.pele.n, d: v.pele.d} : null, ganchos: true,
      larguraApoio: S.config.apoio, topo: z(v.floor) + v.v.o.sill + v.v.o.h + v.spec.h});
  }
  for (const cb of conc?.cintas ?? []) {
    const segs = cb.cb.segs;
    segs.forEach(([a, b], i) => out.push({
      titulo: `${pre(cb.floor)}${cb.name}${segs.length > 1 ? ` (trecho ${i + 1})` : ''}`, el: pre(cb.floor) + cb.name, L: b - a, b: cb.b, h: cb.h, c: cV,
      inf: {n: cb.inf.n, d: cb.inf.d}, sup: {n: cb.sup.n, d: cb.sup.d}, est: {d: 5, s: cb.est.s}, ganchos: false, topo: z(cb.floor) + cb.cb.y1}));
  }
  const cF = fund?.Fp?.cob ?? 4.5;
  for (const r of fund?.beams ?? []) {
    if (!r.vb) continue;
    out.push({titulo: r.vb.name, el: r.vb.name, L: (r.L ?? 0) + r.b, b: r.b, h: r.h, c: cF, inf: r.inf?.d ? {n: r.inf.n, d: r.inf.d} : null, sup: r.sup?.d ? {n: r.sup.n, d: r.sup.d} : null,
      est: r.est?.s ? {d: r.est.d, s: r.est.s} : r.corr ? {d: 5, s: 20} : null, pele: r.pele ? {n: r.pele.n, d: r.pele.d} : null, ganchos: true, topo: 0});
  }
  return out.filter(v => v.L > 0 && v.h > 0);
}

/**
 * Resumo do aço com perdas (padrão do escritório): por aço e bitola, comprimento, comprimento com +10%, barras de
 * 12 m (arredondadas para cima) e peso das barras compradas (barras × 12 m × massa linear da NBR 7480).
 */
export function resumoComPerdas(rows: readonly LinhaFerro[], perda = 0.1, barra = 12): {aco: string; phi: number; m: number; mPerda: number; barras: number; kg: number}[] {
  return steelSummary([...rows]).map(r => {
    const kgm = r.m > 0 ? r.kg / r.m : 0, mPerda = r.m * (1 + perda), barras = Math.ceil(mPerda / barra - 1e-9);
    return {aco: r.aco, phi: r.phi, m: r.m, mPerda, barras, kg: barras * barra * kgm};
  });
}

/**
 * Volume de concreto (m³) e área de forma (m²) das vigas e lajes maciças de concreto: vigas aéreas com fundo e duas
 * laterais; cintas e vigas dentro das canaletas sem forma (a canaleta é a forma); lajes maciças com o fundo.
 */
export function concretoEForma(conc: ResultadoConcreto | null | undefined, t: number): {item: string; concreto: number; forma: number}[] {
  const out: {item: string; concreto: number; forma: number}[] = [];
  const vigas = (conc?.beams ?? []).reduce((a: {v: number; f: number}, v) => { const L = v.spec.L + t; return {v: a.v + v.spec.b * v.spec.h * L / 1e6, f: a.f + (2 * v.spec.h + v.spec.b) * L / 1e4}; }, {v: 0, f: 0});
  if (vigas.v) out.push({item: 'Vigas', concreto: vigas.v, forma: vigas.f});
  const cintas = (conc?.cintas ?? []).reduce((a: number, c) => a + (c.vol ?? 0), 0);
  if (cintas) out.push({item: 'Vigas e cintas nas canaletas', concreto: cintas, forma: 0});
  const lajes = (conc?.slabs ?? []).filter(r => r.tipo === 'macica').reduce((a: {v: number; f: number}, r) => { const A = r.p.Lx * r.p.Ly / 1e4; return {v: a.v + A * r.h / 100, f: a.f + A}; }, {v: 0, f: 0});
  if (lajes.v) out.push({item: 'Lajes maciças', concreto: lajes.v, forma: lajes.f});
  return out;
}

/** linhas do quadro de ferros para a prancha: cabeçalho e uma linha por posição */
export function linhasQuadroFerros(rows: readonly LinhaFerro[]): string[][] {
  return [['Elemento', 'Pos.', 'Aço', 'Ø (mm)', 'Quant.', 'Comp. (cm)', 'Total (m)'],
    ...rows.map(r => [r.el, String(r.pos), r.aco, bitola(r.phi), fmt(r.n, 0), fmt(r.comp, 0), decimais(r.tot, 2)])];
}

