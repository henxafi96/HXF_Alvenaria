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
 * Armadura horizontal (detalhamento): em cada fiada, os trechos contínuos de canaleta viram
 *  - cinta (respaldo, cinta a cada X fiadas, apoio de laje ou escada, cinta lançada): barra da premissa
 *    config.barraCinta (padrão 1Ø10), corrida no trecho e ancorada esperaPhi·φ nas paredes que chegam às pontas
 *    (as duas paredes de uma quina ancoram uma na outra: é traspasse, não barra repetida); ponta livre com
 *    cobrimento;
 *  - verga ou contraverga de alvenaria armada: as barras dimensionadas pelo motor (alv.vergas / alv.contra), com o
 *    comprimento do motor (vão + 2·apoio).
 * Vigas de concreto na parede (VR/VI) e vergas de concreto têm detalhe próprio: aparecem no desenho com o nome, mas
 * não entram na relação do aço da parede (o quadro de ferros as conta uma vez, no detalhe delas).
 * Pontos de graute de quina ou encontro ficam com a primeira parede (marcação do motor); na outra aparecem
 * tracejados com o nome da parede dona, sem entrar na relação.
 * Argamassa: estimativa de quantitativo com junta cheia (leito e junta vertical em toda a espessura).
 */
import {fmt} from '../unidades';
import {holeCenters, type Linha, type Peca, type ResultadoPaginacao} from '../motor/paginacao';
import {barRow, type LinhaFerro} from '../motor/norma';
import type {ContravergaAlvenaria, VergaAlvenaria} from '../motor/alvenaria';
import {nomePeca} from '../resultados/quantitativo';
import {apoiosNaElevacao, blocosTransversais, CORES, limitesDe, type CamadaId, type Cor, type Desenho, type Primitiva} from './desenho';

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

/** barra padrão das cintas de canaleta (projeto de referência do escritório: 1Ø10 no respaldo) */
export const BARRA_CINTA_PADRAO = '1Ø10';

/** barra horizontal desenhada: trecho reto [a, b] na fiada k, com as ancoragens nas pontas */
/** tipo 'junta': armadura da junta horizontal acima da fiada k (viga-parede, NBR 16868-1, 11.3.6) */
export interface BarraHorizontal { pos: string; tipo: 'cinta' | 'verga' | 'contraverga' | 'junta'; k: number; a: number; b: number; extA: number; extB: number; n: number; phi: number; comp: number; }

/** trechos contínuos de canaleta (ou bloco J) da fiada k: [início, fim] em u */
export function trechosDeCanaleta(l: Linha, k: number): [number, number][] {
  const out: [number, number][] = [];
  for (const p of l.courses[k]?.pieces ?? []) {
    if (p.grf || !(p.can || p.lb)) continue;
    const u = out[out.length - 1];
    if (u && p.x0 - u[1] <= 1.5) u[1] = p.x1; else out.push([p.x0, p.x1]);
  }
  // fora das vigas de concreto da parede (têm detalhe próprio)
  return out.flatMap(([a, b]) => {
    let segs: [number, number][] = [[a, b]];
    for (const cb of l.cbeams) if (k >= cb.k0 && k <= cb.k1) for (const [x, y] of cb.segs) segs = segs.flatMap(([c, d]) => (y <= c || x >= d ? [[c, d]] : [...(x > c ? [[c, x]] : []), ...(y < d ? [[y, d]] : [])]) as [number, number][]);
    return segs.filter(([c, d]) => d - c > 5);
  });
}

/**
 * Armadura horizontal da parede (ver o cabeçalho): cintas, vergas e contravergas, numeradas a partir de "inicio".
 * vergas/contras: itens de calcStructure (alv.vergas, alv.contra) desta parede e pavimento.
 */
export function barrasHorizontais(l: Linha, el: string, opc: {inicio: number; esperaPhi?: number; barraCinta?: string; cob?: number; apoio: number; rep?: number; vergas: VergaAlvenaria[]; contras: ContravergaAlvenaria[];
  /** canaletas armadas ao cisalhamento no plano (fiada a partir de 0 → barra pedida pelo motor); a cinta dessa fiada usa a maior das duas áreas */
  cisalhamento?: Map<number, {phi: number; A: number}>}): {linhas: LinhaFerro[]; barras: BarraHorizontal[]; notas: string[]} {
  const rep = opc.rep ?? 1, cob = opc.cob ?? 5, bc = lerBarra(opc.barraCinta ?? BARRA_CINTA_PADRAO) ?? {n: 1, phi: 10};
  const ancora = (phi: number) => Math.ceil((opc.esperaPhi ?? ESPERA_PADRAO_PHI) * phi / 10);
  const brutas: Omit<BarraHorizontal, 'pos'>[] = [], notas: string[] = [];
  const vergaDe = (k: number, a: number, b: number) => l.ops.find(o => o.kVerga != null && k >= o.kVerga && k < o.kVerga + Math.max(1, o.vN ?? 1) && a >= o.pos - opc.apoio - 16 && b <= o.pos + o.w + opc.apoio + 16);
  const contraDe = (k: number, a: number, b: number) => l.ops.find(o => o.kContra === k && a >= o.pos - opc.apoio - 16 && b <= o.pos + o.w + opc.apoio + 16);
  // uma verga ou contraverga por abertura, mesmo que a canaleta seja cortada por um encontro de paredes
  const feitas = new Set<string>();
  const abertura = (o: Linha['ops'][number], tipo: 'verga' | 'contraverga', k: number) => {
    const id = tipo[0] + o.id; if (feitas.has(id)) return; feitas.add(id);
    const item = (tipo === 'verga' ? opc.vergas : opc.contras as (VergaAlvenaria | ContravergaAlvenaria)[]).find(v => v.o?.id === o.id); if (!item) return;
    const nome = tipo === 'verga' ? 'Verga' : 'Contraverga';
    if (item.concreto) { notas.push(`${nome} de concreto sobre ${o.type === 'porta' ? 'a porta' : 'a janela'} em ${fmt(o.pos)}: ver o detalhe da viga.`); return; }
    const txt: string = item.rec?.r?.sol?.txt ?? '', bb = lerBarra(txt);
    if (!bb) { if (txt) notas.push(`${nome} em ${fmt(o.pos)}: ${txt}, comprimento ${fmt(o.w + 2 * opc.apoio)} cm.`); return; }
    brutas.push({tipo, k, a: o.pos - opc.apoio, b: o.pos + o.w + opc.apoio, extA: 0, extB: 0, n: bb.n, phi: bb.phi, comp: o.w + 2 * opc.apoio});
    // barra superior da verga para o momento negativo do vento (pórtico equivalente, item 13), na mesma canaleta
    const sup = (item.rec as {vento?: {sup?: {modo: string; txt: string}}} | undefined)?.vento?.sup;
    const bs = sup?.modo === 'barra' ? lerBarra(sup.txt) : null;
    if (bs) { brutas.push({tipo, k, a: o.pos - opc.apoio, b: o.pos + o.w + opc.apoio, extA: 0, extB: 0, n: bs.n, phi: bs.phi, comp: o.w + 2 * opc.apoio}); notas.push(`${nome} em ${fmt(o.pos)}: ${sup!.txt} (momento negativo do vento).`); }
    // viga-parede (NBR 16868-1, 11.3.6; revisor, 23/11/2026): barras nas juntas horizontais a partir da face tracionada
    // até min(0,5·d; 0,5·ℓ_ef), com o comprimento da verga. Verga: da face inferior para cima, pela verga ou pela faixa do
    // vento (a que pede mais juntas). Contraverga (viga invertida, carregada de baixo para cima): a face tracionada é a
    // de cima, e as juntas vão da canaleta para baixo. Contraverga de 1 fiada só chega a ter junta com fiada menor
    // que 0,5·d (hoje não acontece: d = 14 cm), mas a regra fica geral.
    type J = {juntas: number; zona: number; barras: {n: number; phi: number; txt: string} | null};
    const jv = (item.rec?.r as {vigaParede?: {juntas: J}} | undefined)?.vigaParede?.juntas;
    const jf = tipo === 'verga' ? (item.rec as {vento?: {vigaParede?: {juntas: J}}} | undefined)?.vento?.vigaParede?.juntas : undefined;
    const jj = [jv, jf].filter((x): x is J => !!x && x.juntas > 0 && !!x.barras).sort((u, v) => v.juntas - u.juntas)[0];
    if (jj) {
      // tipo 'junta' na fiada kj: junta logo acima da fiada kj
      const fiadas = tipo === 'verga' ? Array.from({length: jj.juntas}, (_, j) => k + j).filter(kj => kj < l.courses.length - 1)
        : Array.from({length: jj.juntas}, (_, j) => k - 1 - j).filter(kj => kj >= 0);
      for (const kj of fiadas) brutas.push({tipo: 'junta', k: kj, a: o.pos - opc.apoio, b: o.pos + o.w + opc.apoio, extA: 0, extB: 0, n: jj.barras!.n, phi: jj.barras!.phi, comp: o.w + 2 * opc.apoio});
      if (fiadas.length) notas.push(`${nome} em ${fmt(o.pos)} (viga-parede): ${jj.barras!.txt} em ${fiadas.length === 1 ? 'uma junta' : fiadas.length + ' juntas'} ${tipo === 'verga' ? 'acima da face inferior' : 'abaixo da face superior'}, até ${fmt(jj.zona)} cm.`);
    }
    // estribos de um ramo da verga de 2 ou mais fiadas (NBR 16868-1, 11.4.3), ao longo do vão livre, dentro dos furos;
    // comprimento: altura da verga menos 2 × 1,5 cm de cobrimento (9.1) mais dois ganchos de max(5 cm, 10φ)
    const est = (item.rec?.r as {est?: {phi: number; s: number; txt: string}} | undefined)?.est;
    const hv = (item.rec as {hv?: number} | undefined)?.hv;
    if (est && hv) {
      const n = Math.floor(o.w / est.s) + 1, comp = hv - 3 + 2 * Math.max(5, est.phi);
      estribos.push({phi: est.phi, n, comp});
      notas.push(`${nome} em ${fmt(o.pos)}: ${est.txt}, ${n} peças ao longo do vão.`);
    }
  };
  const estribos: {phi: number; n: number; comp: number}[] = [];
  for (let k = 0; k < l.courses.length; k++) for (const [a, b] of trechosDeCanaleta(l, k)) {
    const ov = vergaDe(k, a, b), oc = ov ? null : contraDe(k, a, b);
    if (ov || oc) { if (!ov || k === ov.kVerga) abertura((ov ?? oc)!, ov ? 'verga' : 'contraverga', k); continue; }
    // cinta: ancora nas paredes que chegam às pontas (encontro ou quina); ponta livre com cobrimento
    const chegaEm = (u: number) => (u <= -l.t / 2 + 1.5 && l.startO.length > 0) || (u >= l.L + l.t / 2 - 1.5 && l.endO.length > 0) || l.nodes.some(nd => Math.abs(nd.d - u) <= l.t / 2 + 1.5);
    // fiada armada ao cisalhamento no plano (NBR 16868-1, 11.4.3): a barra da cinta não pode ter área menor que a pedida
    const cis = opc.cisalhamento?.get(k), areaBc = bc.n * Math.PI * bc.phi * bc.phi / 400;
    const bk = cis && cis.A > areaBc + 1e-9 ? {n: 1, phi: cis.phi} : bc;
    const extA = chegaEm(a) ? ancora(bk.phi) : 0, extB = chegaEm(b) ? ancora(bk.phi) : 0;
    const reto = b - a - (extA ? 0 : cob) - (extB ? 0 : cob);
    brutas.push({tipo: 'cinta', k, a: a + (extA ? 0 : cob), b: b - (extB ? 0 : cob), extA, extB, n: bk.n, phi: bk.phi, comp: reto + extA + extB});
    // verga ou contraverga dentro de uma cinta corrida: a barra dimensionada vai junto da barra da cinta
    for (const o of l.ops) {
      if (o.kVerga === k && o.pos >= a - 1 && o.pos + o.w <= b + 1) abertura(o, 'verga', k);
      if (o.kContra === k && o.pos >= a - 1 && o.pos + o.w <= b + 1) abertura(o, 'contraverga', k);
    }
  }
  // posições: barras iguais (tipo, Ø, comprimento) na mesma posição
  // a mesma barra com a ancoragem na outra ponta é a mesma posição (ela só é virada na obra)
  const chave = (x: Omit<BarraHorizontal, 'pos'>) => `${x.tipo}|${x.n}|${x.phi}|${Math.ceil(x.comp)}|${Math.min(x.extA, x.extB)}|${Math.max(x.extA, x.extB)}`;
  const grupos = new Map<string, Omit<BarraHorizontal, 'pos'>[]>();
  for (const x of brutas) grupos.set(chave(x), [...(grupos.get(chave(x)) ?? []), x]);
  const linhas: LinhaFerro[] = [], barras: BarraHorizontal[] = [];
  let i = opc.inicio;
  for (const lista of grupos.values()) {
    const x = lista[0]!, pos = 'N' + i++, n = lista.reduce((s2, y) => s2 + y.n, 0);
    const obs = x.tipo === 'junta' ? 'na junta horizontal (viga-parede)' : x.tipo === 'cinta' ? `horizontal na cinta${x.extA || x.extB ? `, ancorada ${fmt(Math.max(x.extA, x.extB))} cm nas paredes que chegam` : ''}` : `${x.tipo} de alvenaria armada`;
    linhas.push(barRow(el, pos, x.phi, n * rep, x.comp, obs));
    for (const y of lista) barras.push({...y, pos});
  }
  // estribos iguais (Ø e comprimento) na mesma posição
  const porEstribo = new Map<string, {phi: number; n: number; comp: number}>();
  for (const e of estribos) { const k = `${e.phi}|${Math.ceil(e.comp)}`, g = porEstribo.get(k); if (g) g.n += e.n; else porEstribo.set(k, {...e}); }
  for (const e of porEstribo.values()) linhas.push(barRow(el, 'N' + i++, e.phi, e.n * rep, e.comp, 'estribo de um ramo de verga de alvenaria armada'));
  return {linhas, barras, notas};
}

/** espessura da laje que se apoia no topo da parede (0 se não há) */
export const lajeNoTopo = (l: Pick<Linha, 'sup' | 'top'>): number => Math.max(0, ...l.sup.filter(x => Math.abs(x.s.level - l.top) <= 1).map(x => x.s.esp));

/**
 * Armadura vertical da parede por posição (N1, N2…): pontos não duplicados agrupados pela especificação da barra.
 * Comprimento = l.top + laje no topo + espera (esperaPhi·φ) quando há pavimento acima.
 */
export function barrasDaParede(l: Linha, el: string, opc: {esperaPhi?: number; temAcima: boolean; rep?: number}): {linhas: LinhaFerro[]; posDoPonto: Map<number, string>} {
  // barra que morre no peitoril (tijolo ecológico, barrasNasAberturas) é outra posição, com o comprimento até lá
  const grupos = new Map<string, {n: number; phi: number; idx: number[]; ate?: number}>();
  l.pts.forEach((p, i) => {
    if (p.dup || p.d < -l.t || p.d > l.L + l.t) return;
    const b = lerBarra(p.bar); if (!b) return;
    const k = `${b.n}|${b.phi}|${p.ate ?? ''}`, g = grupos.get(k) ?? {n: b.n, phi: b.phi, idx: [], ...(p.ate != null ? {ate: p.ate} : {})};
    g.idx.push(i); grupos.set(k, g);
  });
  const linhas: LinhaFerro[] = [], posDoPonto = new Map<number, string>(), esp = lajeNoTopo(l), rep = opc.rep ?? 1;
  [...grupos.values()].sort((a, b) => a.phi - b.phi || a.n - b.n || (a.ate ?? Infinity) - (b.ate ?? Infinity)).forEach((g, i) => {
    const pos = 'N' + (i + 1), espera = opc.temAcima && g.ate == null ? Math.ceil((opc.esperaPhi ?? ESPERA_PADRAO_PHI) * g.phi / 10) : 0;
    if (g.ate != null) linhas.push(barRow(el, pos, g.phi, g.n * g.idx.length * rep, g.ate, 'vertical sob a abertura, até o peitoril'));
    else linhas.push(barRow(el, pos, g.phi, g.n * g.idx.length * rep, l.top + esp + espera, `vertical nos pontos de graute${espera ? `, espera de ${espera} cm` : ''}`));
    g.idx.forEach(j => posDoPonto.set(j, pos));
  });
  return {linhas, posDoPonto};
}

/** armadura de uma parede: relação (verticais e horizontais), posição de cada ponto, dono dos pontos de encontro */
export interface AcoDaParede { linhas: LinhaFerro[]; posDoPonto: Map<number, string>; horizontais?: BarraHorizontal[]; notas?: string[]; donoDoPonto?: Map<number, string>; }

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
export function tabelaDesenho(linhas: string[][], larguras: number[], x: number, yTopo: number, h: number, titulo?: string): {prims: Primitiva[]; altura: number} {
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
export function desenhoModulacao(l: Linha, R: Pick<ResultadoPaginacao, 'ch'>, opc: {bh: number; sistema: string; junta: number; titulo: string; el: string; aco: AcoDaParede; medidas?: boolean}): Desenho {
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
  // blocos das paredes adjacentes que passam por esta parede no encontro: retângulo com X, como na elevação da tela
  for (const b of blocosTransversais(l)) {
    const z0 = b.k * ch, z1 = z0 + bh;
    prims.push(ret('referencia', b.u0, z0, b.u1, z1, CORES.transversal), {t: 'linha', c: 'referencia', x1: b.u0, y1: z0, x2: b.u1, y2: z1}, {t: 'linha', c: 'referencia', x1: b.u0, y1: z1, x2: b.u1, y2: z0});
  }
  for (const b of l.cbeams) for (const [a, c] of b.segs) { prims.push(ret('concreto', a, b.y0, c, b.y1, CORES.concreto)); prims.push(T(a + 4, b.y1 - 9, 6, b.name, 'esq', true)); }
  for (const o of l.ops) {
    prims.push(ret('vao', o.pos, o.sill, o.pos + o.w, o.sill + o.h, CORES.vao));
    prims.push(T(o.pos + o.w / 2, o.sill + o.h / 2 - 4, 8, `${fmt(o.w)}x${fmt(o.h)}${o.sill > 0 ? `x${fmt(o.sill)}` : ''}`, 'centro'));
  }
  for (const p of l.pockets) prims.push(ret('concreto', p.a, p.bot, p.b, p.top));
  // apoios (pedido do dono, 23/11/2026): nome da viga no nicho e contorno do coxim com a chamada
  for (const a of apoiosNaElevacao(l, ch, bh)) {
    if (a.tipo === 'nicho') prims.push(T((a.u0 + a.u1) / 2 + 2.5, (a.z0 + a.z1) / 2, 6, a.nome, 'centro', true, 90));
    else if (a.tipo === 'coxim') prims.push({t: 'poli', c: 'texto', pts: [a.u0, a.z0, a.u1, a.z0, a.u1, a.z1, a.u0, a.z1], fechada: true}, T((a.u0 + a.u1) / 2, a.z0 - 8, 5.5, `COXIM ${a.nome}`, 'centro'));
  }
  for (const p of l.pils) prims.push(ret('concreto', p.a, p.bot, p.b, p.top, CORES.pilar));
  // armadura vertical: linha por ponto e chamada embaixo ("1 (N1)")
  l.pts.forEach((p, i) => {
    const pos = opc.aco.posDoPonto.get(i), b = lerBarra(p.bar), dono = opc.aco.donoDoPonto?.get(i);
    prims.push({t: 'linha', c: 'armadura', arm: 'long', x1: p.d, y1: 0, x2: p.d, y2: p.ate ?? topo + esp, tracejado: !!p.dup, cor: VERMELHO, espessura: 0.7});
    if (pos && b) prims.push({...T(p.d + 2, -4, 5.5, `${b.n} (${pos})`, 'dir', false, 90, 'armadura'), arm: 'long'});
    else if (p.dup && dono) prims.push({...T(p.d + 2, -4, 5, `ver ${dono}`, 'dir', false, 90, 'armadura'), arm: 'long'});
  });
  // armadura horizontal: no meio da canaleta, e a barra desenhada acima da parede com as ancoragens e a chamada
  const yH0 = topo + esp + 34;
  const hs = opc.aco.horizontais ?? [], posH = [...new Set(hs.map(h => h.pos))];
  hs.forEach(h => {
    const zc = h.tipo === 'junta' ? h.k * ch + bh + (ch - bh) / 2 : h.k * ch + bh / 2;
    prims.push({t: 'linha', c: 'armadura', arm: 'pos', x1: h.a - (h.extA ? 0 : 0), y1: zc, x2: h.b, y2: zc, cor: VERMELHO, espessura: 0.7});
  });
  posH.forEach((pos, j) => {
    const h = hs.find(x => x.pos === pos)!, y = yH0 + j * 30, r = opc.aco.linhas.find(x => x.pos === pos)!, s2 = Math.SQRT1_2;
    const pts = [h.a - h.extA * s2, y + h.extA * s2, h.a, y, h.b, y, h.b + h.extB * s2, y + h.extB * s2];
    prims.push({t: 'poli', c: 'armadura', arm: 'pos', pts: h.extA ? (h.extB ? pts : pts.slice(0, 6)) : (h.extB ? pts.slice(2) : pts.slice(2, 6)), fechada: false});
    prims.push({...T((h.a + h.b) / 2, y + 3, 6, `${r.n} Ø${fmt(r.phi, 1)} C=${fmt(r.comp, 0)} (${pos}) · ${h.tipo}${h.tipo === 'cinta' ? ` fiada ${h.k + 1}` : h.tipo === 'junta' ? ` sobre a fiada ${h.k + 1}` : ''}`, 'centro', false, undefined, 'armadura'), arm: 'pos'});
    prims.push(T((h.a + h.b) / 2, y - 8, 5.5, fmt(h.b - h.a, 0), 'centro', false, undefined, 'cota'));
    if (h.extA) prims.push(T(h.a - h.extA * s2 / 2 - 3, y + h.extA * s2 / 2, 5, fmt(h.extA, 0), 'dir', false, undefined, 'cota'));
    if (h.extB) prims.push(T(h.b + h.extB * s2 / 2 + 3, y + h.extB * s2 / 2, 5, fmt(h.extB, 0), 'esq', false, undefined, 'cota'));
  });
  if (posH.length) {
    const yb = yH0 - 14, yt = Math.max(yb + 80, yH0 + posH.length * 30), soRespaldo = hs.every(h => h.tipo === 'cinta' && h.k === l.courses.length - 1);
    prims.push(T(u0 - 32, (yb + yt) / 2, 7, soRespaldo ? 'Respaldo' : 'Horizontais', 'centro', false, 90), {t: 'linha', c: 'texto', x1: u0 - 40, y1: yb, x2: u0 - 18, y2: yb, tracejado: true});
  }
  (opc.aco.notas ?? []).forEach((n, j) => prims.push(T(u0, yH0 + posH.length * 30 + 8 + j * 9, 6, n)));
  // chamadas das posições verticais ao lado da elevação
  opc.aco.linhas.filter(r => [...opc.aco.posDoPonto.values()].includes(String(r.pos))).forEach((r, i) => {
    const x = u1 + 34 + i * 14;
    prims.push({t: 'linha', c: 'armadura', arm: 'long', x1: x, y1: 0, x2: x, y2: topo + esp, cor: VERMELHO, espessura: 0.7});
    prims.push({...T(x - 2, (topo + esp) / 2, 6, `${r.n} Ø${fmt(r.phi, 1)} C=${fmt(r.comp, 0)} (${r.pos})`, 'centro', false, 90, 'armadura'), arm: 'long'});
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
  const nV = new Set(opc.aco.posDoPonto.values()).size, xt = u1 + 46 + nV * 14, Mt = materiaisDaParede(l, opc.sistema, opc.junta), h = 5;
  const linhasM = [['Item', 'Quant.'], ['Argamassa de assentamento (m³)', fmt(Mt.argamassaM3, 2)], ['Graute (m³)', fmt(Mt.grauteM3, 2)], ...Mt.pecas.map(([n, q]) => [n, `${q} pç`])];
  const tm = tabelaDesenho(linhasM, [118, 34], xt, topo + esp, h, `Lista de materiais - ${opc.el}`);
  prims.push(...tm.prims);
  if (opc.aco.linhas.length) {
    const linhasA = [['Aço', 'N', 'Ø (mm)', 'Quant.', 'C.unit (cm)', 'C.total (cm)'], ...opc.aco.linhas.map(r => [r.aco, String(r.pos).replace('N', ''), fmt(r.phi, 1), String(r.n), fmt(r.comp, 0), fmt(r.n * r.comp, 0)])];
    prims.push(...tabelaDesenho(linhasA, [22, 14, 22, 22, 32, 36], xt, topo + esp + tm.altura - 16, h, 'Relação do aço').prims);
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

/** paredes e fundo típicos da canaleta U de concreto (cm): o catálogo do fabricante não traz as medidas internas */
export const CANALETA_TIPICA = {parede: 2.5, fundo: 3};

/** tipo de peça da canaleta detalhada na seção */
export type TipoSecaoCanaleta = 'U' | 'J' | 'U-forma';

/**
 * Seção da canaleta ao lado da modulação das paredes (como no projeto de referência), a 1:5, com o bloco realmente
 * usado (pedido do dono, 11/11/2026):
 * - 'U': canaleta U (vergas, contravergas, cintas e respaldo sem laje de um lado só), cheia de graute;
 * - 'J': respaldo com laje de um lado só (paginação: peça `lb`). A aba do lado oposto à laje sobe a espessura da
 *   laje e serve de fôrma; a lateral do lado da laje fica no topo da fiada. A laje se apoia na parede e é
 *   concretada junto com a cinta (mesma geometria da vista 3D);
 * - 'U-forma': mesma situação do J numa família sem bloco J no catálogo (peça `semJ`): canaleta U com fôrma lateral.
 * Paredes e fundo com as medidas típicas (CANALETA_TIPICA, a conferir com o fabricante). Barra da cinta
 * (config.barraCinta) com o centro a `cob` da face inferior, a mesma hipótese do dimensionamento das vergas armadas
 * (d = h − cob, motor/alvenaria.ts, designBeam). Vergas e contravergas têm a barra própria, indicada na modulação.
 */
export function desenhoSecaoCanaleta(o: {t: number; bh: number; cob: number; barra: {n: number; phi: number}; fgk?: number; tipo?: TipoSecaoCanaleta; laje?: {nome: string; esp: number}; /** bloco J comercial: aba e lado da laje */ jota?: {nome: string; alto: number; baixo: number}}, titulo: string): Desenho {
  const {t, bh, cob, barra} = o, tipo = o.tipo ?? 'U', e = CANALETA_TIPICA.parede, f = CANALETA_TIPICA.fundo, r = barra.phi / 20, h = 1.3;
  const esp = o.laje?.esp ?? 10, comLaje = tipo !== 'U', CONCRETO: Cor = [0.8, 0.82, 0.81];
  // lado da laje: o topo da fiada, ou o lado baixo do J comercial (19/9: a laje se apoia a 9 cm); aba: até o topo da laje
  const jt = tipo === 'J' ? o.jota : undefined, yL = jt ? jt.baixo : bh, aba = jt ? jt.alto : bh + esp, topoLaje = yL + esp;
  const prims: Primitiva[] = [];
  // peça: no J a aba da esquerda (lado oposto à laje) sobe até o topo da laje
  if (tipo === 'J') prims.push({t: 'poli', c: 'canaleta', pts: [0, 0, t, 0, t, yL, t - e, yL, t - e, f, e, f, e, aba, 0, aba], fechada: true, fundo: CORES.j});
  else prims.push({t: 'poli', c: 'canaleta', pts: [0, 0, t, 0, t, bh, t - e, bh, t - e, f, e, f, e, bh, 0, bh], fechada: true, fundo: CORES.canaleta});
  if (!comLaje) prims.push(ret('graute', e, f, t - e, bh, [0.86, 0.88, 0.86]));
  else {
    // concreto da laje e da cinta, concretados juntos: miolo da canaleta + laje apoiada na parede (25 cm desenhados)
    const x0 = tipo === 'J' ? e : 0, xL = t + 25;
    prims.push({t: 'poli', c: 'concreto', pts: [e, f, t - e, f, t - e, yL, xL, yL, xL, topoLaje, x0, topoLaje, x0, Math.min(yL, aba), e, Math.min(yL, aba)], fechada: true, fundo: CONCRETO});
    prims.push({t: 'linha', c: 'concreto', x1: xL, y1: yL, x2: xL, y2: topoLaje, tracejado: true});
    if (tipo === 'U-forma') prims.push(ret('referencia', -2, bh - 4, 0, aba, [0.93, 0.86, 0.72]), T(-2.6, aba - 1, h * 0.85, 'fôrma lateral', 'dir'));
  }
  // barras espaçadas igualmente na largura interna, centro a `cob` da face inferior
  const xs = Array.from({length: barra.n}, (_, i) => e + (t - 2 * e) * (i + 1) / (barra.n + 1));
  for (const x of xs) prims.push({t: 'circulo', c: 'armadura', arm: 'pos', x, y: cob, r, fundo: CORES.grf});
  // cotas: largura (embaixo), altura (à esquerda), cobrimento até o centro da barra (à direita)
  prims.push({t: 'linha', c: 'cota', x1: 0, y1: -3, x2: t, y2: -3}, T(t / 2, -5.2, h, fmt(t), 'centro', false, undefined, 'cota'));
  const xc = tipo === 'U-forma' ? -9 : -3;
  prims.push({t: 'linha', c: 'cota', x1: xc, y1: 0, x2: xc, y2: yL}, T(xc - 0.8, yL / 2 - 0.5, h, fmt(yL), 'dir', false, undefined, 'cota'));
  if (comLaje) prims.push({t: 'linha', c: 'cota', x1: xc, y1: yL, x2: xc, y2: topoLaje}, T(xc - 0.8, yL + esp / 2 - 0.5, h, fmt(esp), 'dir', false, undefined, 'cota'));
  prims.push({t: 'linha', c: 'cota', x1: t + 2, y1: 0, x2: t + 2, y2: cob}, T(t + 2.8, cob / 2 - 0.5, h, `${fmt(cob)} (cob)`, 'esq', false, undefined, 'cota'));
  // chamadas
  const xT = t + (comLaje ? 30 : 10);
  prims.push({t: 'linha', c: 'texto', x1: xs[xs.length - 1]! + r, y1: cob, x2: xT - 1, y2: cob + 3});
  prims.push({...T(xT, cob + 2.5, h, `${barra.n} Ø${fmt(barra.phi, 1)} (cinta)`, 'esq', true, undefined, 'armadura'), arm: 'pos'});
  const peca = tipo === 'J' ? (jt ? `Bloco J ${fmt(t)}×19 (${jt.nome}): aba de ${fmt(jt.alto)} cm, laje apoiada a ${fmt(jt.baixo)} cm` : `Bloco J: aba até o topo da laje (h = ${fmt(aba)} cm)`) : tipo === 'U-forma' ? `Canaleta U ${fmt(t)}×${fmt(bh)} com fôrma lateral` : `Canaleta U ${fmt(t)}×${fmt(bh)}`;
  if (comLaje) {
    prims.push({t: 'linha', c: 'texto', x1: t + 12, y1: yL + esp / 2, x2: xT - 1, y2: topoLaje + 2});
    prims.push(T(xT, topoLaje + 1.5, h, `${o.laje?.nome ?? 'Laje'} h = ${fmt(esp)}: concretada junto com a cinta`, 'esq'));
  } else {
    prims.push({t: 'linha', c: 'texto', x1: t / 2, y1: bh - 3, x2: xT - 1, y2: bh - 1});
    prims.push(T(xT, bh - 1.5, h, `Graute${o.fgk ? ` f_gk ≥ ${fmt(o.fgk)} MPa` : ''}`, 'esq'));
  }
  prims.push(T(xT, bh / 2, h, peca, 'esq'));
  prims.push(T(0, -9, h * 0.85, `Paredes de ${fmt(e)} cm e fundo de ${fmt(f)} cm típicos: conferir com o fabricante.`, 'esq'));
  prims.push(T(0, -11.2, h * 0.85, tipo === 'U' ? 'Vergas e contravergas: barras indicadas na modulação de cada parede.' : 'Respaldo com laje de um lado só.', 'esq'));
  return {titulo, prims, limites: limitesDe(prims)};
}
