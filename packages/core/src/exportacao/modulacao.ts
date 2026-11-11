/**
 * Modulação das paredes (padrão do escritório) e elementos de leitura das plantas de fiadas.
 *
 * Modulação de uma parede: elevação com todas as fiadas (comprimento escrito nos blocos que não são inteiros,
 * canaleta marcada "c"), laje apoiada em corte, vigas/cintas e vãos; armaduras verticais com a chamada de cada
 * ponto e a da posição ao lado; 1ª e 2ª fiadas em planta embaixo, com o nome das paredes que chegam; lista de
 * materiais e relação do aço da parede.
 *
 * Plantas de fiadas: eixos (letras nas paredes horizontais, números nas verticais) com cotas entre eixos,
 * indicação da elevação de cada parede (triângulo com o nome) e vãos anotados "largura x altura" (porta) ou
 * "largura x altura x peitoril" (janela).
 *
 * Armadura vertical (detalhamento, não cálculo): uma barra por ponto de graute, com a especificação do ponto
 * ("1Ø10"); comprimento = altura da parede + espessura da laje apoiada + espera para o pavimento de cima
 * (traspasse em múltiplos de φ, premissa config.esperaPhi, padrão 55φ do escritório, a confirmar pelo revisor).
 * Argamassa: estimativa de quantitativo com junta cheia (leito e junta vertical em toda a espessura).
 */
import {fmt} from '../unidades';
import {holeCenters, type Linha, type Peca, type ResultadoPaginacao} from '../motor/paginacao';
import {barRow, type LinhaFerro} from '../motor/norma';
import {nomePeca} from '../resultados/quantitativo';
import {CORES, limitesDe, type CamadaId, type Cor, type Desenho, type Primitiva} from './desenho';

/** espera padrão das barras verticais, em φ (projeto de referência do escritório: Ø10 → 55 cm) */
export const ESPERA_PADRAO_PHI = 55;

/** armadura em vermelho no PDF e na prévia (no DXF vale a cor da camada) */
const VERMELHO: Cor = [0.78, 0.16, 0.1];
const T = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false, rot?: number, c: CamadaId = 'texto'): Primitiva => ({t: 'texto', c, x, y, h, s, al, negrito, rot});
const ret = (c: CamadaId, x0: number, y0: number, x1: number, y1: number, fundo?: Cor): Primitiva => ({t: 'poli', c, pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true, fundo});
const corPeca = (p: Peca): Cor => p.grf ? CORES.grf : p.lb ? CORES.j : p.can ? CORES.canaleta : ({inteiro: CORES.inteiro, meio: CORES.meio, especial: CORES.especial, compensador: CORES.comp} as Record<string, Cor>)[p.kind] ?? CORES.inteiro;
const camadaPeca = (p: Peca): CamadaId => p.grf ? 'graute' : p.can || p.lb ? 'canaleta' : p.kind === 'especial' ? 'especial' : 'bloco';

/** "1Ø10" → {n: 1, phi: 10}; "2Ø12,5" → {n: 2, phi: 12.5}; sem número → 1 barra */
export function lerBarra(s: string | undefined): {n: number; phi: number} | null {
  const m = /^\s*(\d*)\s*[ØøΦφ]\s*([\d.,]+)/.exec(s ?? '');
  return m ? {n: m[1] ? +m[1] : 1, phi: +m[2]!.replace(',', '.')} : null;
}

/** espessura da laje que se apoia no topo da parede (0 se não há) */
export const lajeNoTopo = (l: Pick<Linha, 'sup' | 'top'>): number => Math.max(0, ...l.sup.filter(x => Math.abs(x.s.level - l.top) <= 1).map(x => x.s.esp));

/**
 * Armadura vertical da parede por posição (N1, N2…): pontos não duplicados agrupados pela especificação da barra.
 * Comprimento = l.top + laje no topo + espera (esperaPhi·φ) quando há pavimento acima.
 */
export function barrasDaParede(l: Linha, el: string, opc: {esperaPhi?: number; temAcima: boolean; rep?: number}): {linhas: LinhaFerro[]; posDoPonto: Map<number, string>} {
  const grupos = new Map<string, {n: number; phi: number; idx: number[]}>();
  l.pts.forEach((p, i) => {
    if (p.dup || p.d < -l.t || p.d > l.L + l.t) return;
    const b = lerBarra(p.bar); if (!b) return;
    const k = `${b.n}|${b.phi}`, g = grupos.get(k) ?? {n: b.n, phi: b.phi, idx: []};
    g.idx.push(i); grupos.set(k, g);
  });
  const linhas: LinhaFerro[] = [], posDoPonto = new Map<number, string>(), esp = lajeNoTopo(l), rep = opc.rep ?? 1;
  [...grupos.values()].sort((a, b) => a.phi - b.phi || a.n - b.n).forEach((g, i) => {
    const pos = 'N' + (i + 1), espera = opc.temAcima ? Math.ceil((opc.esperaPhi ?? ESPERA_PADRAO_PHI) * g.phi / 10) : 0;
    linhas.push(barRow(el, pos, g.phi, g.n * g.idx.length * rep, l.top + esp + espera, `vertical nos pontos de graute${espera ? `, espera de ${espera} cm` : ''}`));
    g.idx.forEach(j => posDoPonto.set(j, pos));
  });
  return {linhas, posDoPonto};
}

/** materiais de uma parede (um pavimento, sem repetições): peças por tipo, graute (m³) e argamassa estimada (m³) */
export function materiaisDaParede(l: Linha, sistema: string, junta: number): {pecas: [string, number][]; grauteM3: number; argamassaM3: number} {
  const n = new Map<string, number>();
  let arg = 0;
  for (const c of l.courses) for (const p of c.pieces) {
    const nome = nomePeca(p, sistema); n.set(nome, (n.get(nome) ?? 0) + 1);
    if (!p.grf && p.kind !== 'comp') arg += (p.L * junta + (c.pieces.length ? 19 : 0) * junta) * l.t;
  }
  return {pecas: [...n.entries()].sort((a, b) => b[1] - a[1]), grauteM3: (l.grautL ?? 0) / 1000, argamassaM3: arg / 1e6};
}

/** tabela desenhada em cm do desenho (para ficar junto da vista); devolve as primitivas e a altura */
function tabela(linhas: string[][], larguras: number[], x: number, yTopo: number, h: number, titulo?: string): {prims: Primitiva[]; altura: number} {
  const out: Primitiva[] = [], alt = h * 2.1, W = larguras.reduce((a, b) => a + b, 0);
  let y = yTopo;
  if (titulo) { out.push(T(x + W / 2, y - h * 1.3, h * 1.25, titulo, 'centro', true)); y -= h * 2; }
  out.push({t: 'linha', c: 'texto', x1: x, y1: y, x2: x + W, y2: y});
  linhas.forEach((ln, i) => {
    const yl = y - (i + 1) * alt;
    let cx = x;
    ln.forEach((s, j) => { const w = larguras[j]!, num = j > 0 && /^[\d.,\s]+$/.test(s); out.push(T(num ? cx + w - h * 0.4 : cx + h * 0.4, yl + alt * 0.3, h, s, num ? 'dir' : 'esq', i === 0)); cx += w; });
    out.push({t: 'linha', c: 'texto', x1: x, y1: yl, x2: x + W, y2: yl});
  });
  let cx = x;
  for (const w of [0, ...larguras]) { cx += w; out.push({t: 'linha', c: 'texto', x1: cx, y1: y, x2: cx, y2: y - linhas.length * alt}); }
  return {prims: out, altura: y - yTopo - linhas.length * alt};
}

/** peças de uma fiada da parede em planta, esticada no eixo u, entre y0 (face de baixo) e y0 + t */
function fiadaEmPlanta(l: Linha, k: number, y0: number, prims: Primitiva[]): void {
  const c = l.courses[k]; if (!c) return;
  const t = l.t, cas = Math.min(2.5, t * 0.18);
  for (const p of c.pieces) {
    prims.push(ret(camadaPeca(p), p.x0, y0, p.x1, y0 + t, corPeca(p)));
    if (!p.can && !p.grf) {
      const cs = holeCenters(p.x0, p.x1 - p.x0), nn = cs.length, comp = nn ? (p.x1 - p.x0 - (nn + 1) * 2.5) / nn : 0;
      cs.forEach((cx, i) => { if (comp > 1) prims.push(ret(p.gc.includes(i) ? 'graute' : 'bloco', cx - comp / 2, y0 + cas, cx + comp / 2, y0 + t - cas, p.gc.includes(i) ? CORES.graute : [1, 1, 1])); });
    }
  }
}

/**
 * Modulação da parede: elevação, chamadas da armadura vertical, 1ª e 2ª fiadas em planta e tabelas (materiais e
 * aço). Desenho em cm, y para cima, origem na base do eixo da parede.
 */
export function desenhoModulacao(l: Linha, R: Pick<ResultadoPaginacao, 'ch'>, opc: {bh: number; sistema: string; junta: number; titulo: string; el: string; aco: {linhas: LinhaFerro[]; posDoPonto: Map<number, string>}; medidas?: boolean}): Desenho {
  const prims: Primitiva[] = [], u0 = -l.t / 2, u1 = l.L + l.t / 2, topo = l.top, esp = lajeNoTopo(l), ch = R.ch, bh = opc.bh;
  // laje apoiada, em corte
  for (const {s, r} of l.sup) {
    if (Math.abs(s.level - topo) > 1) continue;
    const a = Math.max(u0, r[0] - l.t / 2), b = Math.min(u1, r[1] + l.t / 2);
    prims.push(ret('concreto', a, topo, b, topo + s.esp, CORES.concreto));
    prims.push(T(a + 6, topo + s.esp + 14, 8, `LAJE ${s.name}`, 'esq', true), {t: 'linha', c: 'texto', x1: a + 6, y1: topo + s.esp + 11, x2: a + 60, y2: topo + s.esp + 11});
  }
  // fiadas
  l.courses.forEach((c, k) => {
    const z0 = k * ch;
    for (const p of c.pieces) {
      const L = p.x1 - p.x0;
      prims.push(ret(camadaPeca(p), p.x0, z0, p.x1, z0 + bh, corPeca(p)));
      if (!p.can && !p.grf) { const cs = holeCenters(p.x0, L), larg = cs.length ? Math.min(L / cs.length * 0.55, 12) : 0; cs.forEach((cx, i) => { if (p.gc.includes(i)) prims.push(ret('graute', cx - larg / 2, z0, cx + larg / 2, z0 + bh, CORES.graute)); }); }
      if (p.can || p.lb) prims.push(T(p.x0 + L / 2, z0 + bh / 2 - 2.5, 5, 'c', 'centro'));
      else if (!p.grf && (opc.medidas || p.kind !== 'inteiro') && L >= 6) prims.push(T(p.x0 + 1.5, z0 + 1.5, 4.5, fmt(p.L, 0), 'esq', false, undefined, 'cota'));
    }
  });
  for (const b of l.cbeams) for (const [a, c] of b.segs) { prims.push(ret('concreto', a, b.y0, c, b.y1, CORES.concreto)); prims.push(T(a + 4, b.y1 - 9, 6, b.name, 'esq', true)); }
  for (const o of l.ops) {
    prims.push(ret('vao', o.pos, o.sill, o.pos + o.w, o.sill + o.h, CORES.vao));
    prims.push(T(o.pos + o.w / 2, o.sill + o.h / 2 - 4, 8, `${fmt(o.w)}x${fmt(o.h)}${o.sill > 0 ? `x${fmt(o.sill)}` : ''}`, 'centro'));
  }
  for (const p of l.pockets) prims.push(ret('concreto', p.a, p.bot, p.b, p.top));
  for (const p of l.pils) prims.push(ret('concreto', p.a, p.bot, p.b, p.top, CORES.pilar));
  // armadura vertical: linha por ponto e chamada embaixo ("1 (N1)")
  l.pts.forEach((p, i) => {
    const pos = opc.aco.posDoPonto.get(i), b = lerBarra(p.bar);
    prims.push({t: 'linha', c: 'armadura', x1: p.d, y1: 0, x2: p.d, y2: topo + esp, tracejado: !!p.dup, cor: VERMELHO, espessura: 0.7});
    if (pos && b) prims.push(T(p.d + 2, -4, 5.5, `${b.n} (${pos})`, 'dir', false, 90, 'armadura'));
  });
  // chamadas das posições ao lado da elevação
  opc.aco.linhas.forEach((r, i) => {
    const x = u1 + 34 + i * 14;
    prims.push({t: 'linha', c: 'armadura', x1: x, y1: 0, x2: x, y2: topo + esp, cor: VERMELHO, espessura: 0.7});
    prims.push(T(x - 2, (topo + esp) / 2, 6, `${r.n} Ø${fmt(r.phi, 1)} C=${fmt(r.comp, 0)} (${r.pos})`, 'centro', false, 90, 'armadura'));
  });
  // cotas: altura e comprimento
  const xc = u1 + 10;
  prims.push({t: 'linha', c: 'cota', x1: xc, y1: 0, x2: xc, y2: topo}, {t: 'linha', c: 'cota', x1: xc - 3, y1: topo, x2: xc + 3, y2: topo}, {t: 'linha', c: 'cota', x1: xc - 3, y1: 0, x2: xc + 3, y2: 0});
  prims.push(T(xc + 2, topo / 2, 7, fmt(topo), 'centro', false, 90, 'cota'));
  if (esp) prims.push(T(xc + 2, topo + esp / 2 - 3, 6, fmt(esp), 'esq', false, undefined, 'cota'));
  prims.push(T(u0 - 8, -4, 6, 'Fiada 1', 'dir'));
  // 1ª e 2ª fiadas em planta, com o nome das paredes que chegam
  const yF1 = -62 - l.t, yF2 = yF1 - l.t - 46;
  const outras = (d: number): string[] => {
    const n = l.nodes.find(x => Math.abs(x.d - d) < 1);
    const ext = Math.abs(d) < 1 ? l.startO : Math.abs(d - l.L) < 1 ? l.endO : [];
    return [...new Set([...(n?.others ?? []), ...ext].map(o => o.label))];
  };
  const pontos = [0, ...l.nodes.map(n => n.d), l.L].filter((d, i, a) => a.findIndex(x => Math.abs(x - d) < 1) === i);
  for (const [k, y] of [[0, yF1], [1, yF2]] as const) {
    fiadaEmPlanta(l, k, y, prims);
    for (const d of pontos) { const nomes = outras(d); if (nomes.length) prims.push(T(d, y + l.t + 4, 5.5, nomes.join(' / '), 'centro')); }
  }
  // faixas rotuladas à esquerda (Elevação / Fiada 1 / Fiada 2)
  const xr = u0 - 32, faixa = (y0: number, y1: number, rot: string) => {
    prims.push(T(xr, (y0 + y1) / 2, 7, rot, 'centro', false, 90));
    prims.push({t: 'linha', c: 'texto', x1: xr - 8, y1: y0, x2: xr + 14, y2: y0, tracejado: true});
  };
  faixa(-20, topo + esp, 'Elevação'); faixa(yF1 - 12, -20, 'Fiada 1'); faixa(yF2 - 12, yF1 - 12, 'Fiada 2');
  prims.push(T(u0 + (u1 - u0) / 2, yF2 - 26, 7, `${fmt(l.L)} (eixo) · ${fmt(u1 - u0)} (faces)`, 'centro', false, undefined, 'cota'));
  // tabelas à direita: lista de materiais e relação do aço
  const xt = u1 + 46 + opc.aco.linhas.length * 14, Mt = materiaisDaParede(l, opc.sistema, opc.junta), h = 5;
  const linhasM = [['Item', 'Quant.'], ['Argamassa de assentamento (m³)', fmt(Mt.argamassaM3, 2)], ['Graute (m³)', fmt(Mt.grauteM3, 2)], ...Mt.pecas.map(([n, q]) => [n, `${q} pç`])];
  const tm = tabela(linhasM, [118, 34], xt, topo + esp, h, `Lista de materiais - ${opc.el}`);
  prims.push(...tm.prims);
  if (opc.aco.linhas.length) {
    const linhasA = [['Aço', 'N', 'Ø (mm)', 'Quant.', 'C.unit (cm)', 'C.total (cm)'], ...opc.aco.linhas.map(r => [r.aco, String(r.pos).replace('N', ''), fmt(r.phi, 1), String(r.n), fmt(r.comp, 0), fmt(r.n * r.comp, 0)])];
    prims.push(...tabela(linhasA, [22, 14, 22, 22, 32, 36], xt, topo + esp + tm.altura - 16, h, 'Relação do aço').prims);
  }
  return {titulo: opc.titulo, prims, limites: limitesDe(prims)};
}

/** eixos da planta: letras nas linhas horizontais (de cima para baixo), números nas verticais (da esquerda para a direita) */
export function eixosDaPlanta(R: Pick<ResultadoPaginacao, 'lines'>): {letras: {nome: string; y: number}[]; numeros: {nome: string; x: number}[]} {
  const uniq = (v: number[]) => [...new Set(v.map(x => Math.round(x * 10) / 10))].sort((a, b) => a - b);
  const ys = uniq(R.lines.filter(l => l.o === 'H').map(l => l.y1)), xs = uniq(R.lines.filter(l => l.o === 'V').map(l => l.x1));
  const letra = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : 'A' + String.fromCharCode(65 + i - 26));
  return {letras: ys.map((y, i) => ({nome: letra(i), y})), numeros: xs.map((x, i) => ({nome: String(i + 1), x}))};
}

/**
 * Leitura da planta de fiadas (acrescentada ao desenho da fiada, y para cima): eixos com bolinhas e cotas entre
 * eixos, triângulo de indicação da elevação de cada parede e os vãos anotados.
 */
export function leituraDaPlanta(R: Pick<ResultadoPaginacao, 'lines'>, prims: Primitiva[]): void {
  const L = limitesDe(prims.filter(p => p.t !== 'texto')), E = eixosDaPlanta(R), r = 14, ext = 70;
  const xEsq = L.x0 - ext, yTopo = L.y1 + ext;
  for (const e of E.letras) {
    const y = -e.y;
    prims.push({t: 'linha', c: 'eixo', x1: xEsq + r, y1: y, x2: L.x1 + 20, y2: y, tracejado: true});
    prims.push({t: 'circulo', c: 'eixo', x: xEsq, y, r}, T(xEsq, y - 6, 15, e.nome, 'centro', true, undefined, 'eixo'));
  }
  for (const e of E.numeros) {
    prims.push({t: 'linha', c: 'eixo', x1: e.x, y1: L.y0 - 20, x2: e.x, y2: yTopo - r, tracejado: true});
    prims.push({t: 'circulo', c: 'eixo', x: e.x, y: yTopo, r}, T(e.x, yTopo - 6, 15, e.nome, 'centro', true, undefined, 'eixo'));
  }
  // cotas entre eixos: acima (números) e à esquerda (letras)
  const yc = yTopo - r - 16, xc = xEsq + r + 16;
  E.numeros.slice(1).forEach((e, i) => { const a = E.numeros[i]!.x; prims.push({t: 'linha', c: 'cota', x1: a, y1: yc, x2: e.x, y2: yc}, {t: 'linha', c: 'cota', x1: a, y1: yc - 4, x2: a, y2: yc + 4}, {t: 'linha', c: 'cota', x1: e.x, y1: yc - 4, x2: e.x, y2: yc + 4}, T((a + e.x) / 2, yc + 3, 8, fmt(e.x - a), 'centro', false, undefined, 'cota')); });
  E.letras.slice(1).forEach((e, i) => { const a = -E.letras[i]!.y, b = -e.y; prims.push({t: 'linha', c: 'cota', x1: xc, y1: a, x2: xc, y2: b}, {t: 'linha', c: 'cota', x1: xc - 4, y1: a, x2: xc + 4, y2: a}, {t: 'linha', c: 'cota', x1: xc - 4, y1: b, x2: xc + 4, y2: b}, T(xc - 3, (a + b) / 2, 8, fmt(Math.abs(b - a)), 'centro', false, 90, 'cota')); });
  // o nome em negrito da planta da fiada sai: a indicação da elevação leva o nome da parede
  const nomes = new Set(R.lines.map(l => l.label));
  for (let i = prims.length - 1; i >= 0; i--) { const p = prims[i]!; if (p.t === 'texto' && p.negrito && nomes.has(p.s)) prims.splice(i, 1); }
  for (const l of R.lines) {
    // indicação da elevação: triângulo cheio do lado de baixo (horizontais) ou da direita (verticais), apontando para a
    // parede, num ponto longe dos encontros e dos vãos (meio, terços ou quartos do comprimento)
    const livre = (d: number) => l.nodes.every(n => Math.abs(n.d - d) > 45) && l.ops.every(o => d < o.pos - 30 || d > o.pos + o.w + 30);
    const d = [0.5, 1 / 3, 2 / 3, 0.25, 0.75].map(f => f * l.L).find(livre) ?? l.L / 2, off = l.t / 2 + 10, s = 9;
    if (l.o === 'H') { const x = l.x1 + d, y = -(l.y1) - off; prims.push({t: 'poli', c: 'texto', pts: [x - s, y - s * 1.2, x + s, y - s * 1.2, x, y], fechada: true, fundo: [0, 0, 0]}, T(x, y - s * 1.2 - 10, 8, l.label, 'centro')); }
    else { const x = l.x1 + off, y = -(l.y1 + d); prims.push({t: 'poli', c: 'texto', pts: [x + s * 1.2, y - s, x + s * 1.2, y + s, x, y], fechada: true, fundo: [0, 0, 0]}, T(x + s * 1.2 + 10, y, 8, l.label, 'centro', false, 90)); }
    // vãos: largura x altura (x peitoril)
    for (const o of l.ops) {
      const s2 = `${fmt(o.w)}x${fmt(o.h)}${o.sill > 0 ? `x${fmt(o.sill)}` : ''}`, m = o.pos + o.w / 2;
      if (l.o === 'H') prims.push(T(l.x1 + m, -(l.y1) + l.t / 2 + 5, 8, s2, 'centro'));
      else prims.push(T(l.x1 - l.t / 2 - 5, -(l.y1 + m), 8, s2, 'centro', false, 90));
    }
  }
}

/** fiada "de canaleta" mais representativa abaixo do respaldo (a de mais canaletas entre a 3ª e a penúltima), ou null */
export function fiadaDeCanaleta(R: Pick<ResultadoPaginacao, 'lines' | 'maxC'>): number | null {
  let melhor: number | null = null, max = 0;
  for (let k = 2; k < R.maxC - 1; k++) {
    const n = R.lines.reduce((a, l) => a + (l.courses[k]?.pieces.filter(p => p.can || p.lb).length ?? 0), 0);
    if (n > max) { max = n; melhor = k; }
  }
  return melhor;
}
