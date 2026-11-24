/**
 * Desenhos vetoriais para os entregáveis (DXF e PDF): primitivas simples com camada, em cm e com o eixo y para cima
 * (como no DXF e no PDF). A planta do programa tem y para baixo, por isso as plantas trocam o sinal de y.
 *
 * Desenhos gerados: planta de uma fiada (marcação e 2ª fiada), elevação de parede (paginação) e locação da fundação.
 * As peças usam as cores da identidade visual; as camadas seguem o modelo de exportação (nome e cor ACI do DXF).
 */
import {fmt} from '../unidades';
import {pillarRect, holeCenters, type Linha, type ResultadoPaginacao, type Peca} from '../motor/paginacao';
import {estType} from '../motor/fundacoes';
import {posicoesEstacas} from '../resultados/modelo3d';
import type {ElementosFundacao, ParamFund, ResultadoFundacao} from '../motor/fundacoes';

export type Cor = [number, number, number];
export type CamadaId = 'bloco' | 'especial' | 'canaleta' | 'graute' | 'armadura' | 'vao' | 'concreto' | 'fundacao' | 'estaca' | 'referencia' | 'cota' | 'eixo' | 'texto';
/**
 * Tipo de armadura de uma barra desenhada (mesmas chaves do HXF_OPD, REBAR_KINDS): pos positiva/inferior, neg
 * negativa/superior, est estribos e grampos, long longitudinal de pilares, estacas e verticais da alvenaria, dist
 * distribuição, construtiva e pele, trel treliças. Vai no arquivo .hxfd para a plotagem por tipo.
 */
export type TipoArmadura = 'pos' | 'neg' | 'est' | 'long' | 'dist' | 'trel';
export type Primitiva = {arm?: TipoArmadura} & (
  | {t: 'linha'; c: CamadaId; x1: number; y1: number; x2: number; y2: number; tracejado?: boolean; /** cor no PDF (no DXF vale a da camada) */ cor?: Cor; espessura?: number}
  | {t: 'poli'; c: CamadaId; pts: number[]; fechada: boolean; fundo?: Cor; /** face cheia também no DXF (SOLID com a cor ACI mais próxima do fundo; só 3 ou 4 vértices, convexa) */ solido?: boolean; /** só o preenchimento, sem a linha do contorno */ semContorno?: boolean; /** espessura do contorno (pt) */ espessura?: number; /** furos do preenchimento (outros anéis, par-ímpar) */ aneis?: number[][]}
  | {t: 'circulo'; c: CamadaId; x: number; y: number; r: number; fundo?: Cor}
  | {t: 'texto'; c: CamadaId; x: number; y: number; h: number; s: string; al?: 'esq' | 'centro' | 'dir'; negrito?: boolean; /** giro em graus, anti-horário */ rot?: number; /** cor no PDF e no DXF (padrão: preto / cor da camada) */ cor?: Cor; /** fonte dos títulos (Chakra Petch no DXF; no PDF, Helvetica) */ fonte?: 'titulo'});
export interface Limites { x0: number; y0: number; x1: number; y1: number; }
export interface Desenho { titulo: string; prims: Primitiva[]; limites: Limites; /** perspectiva: o título sai como "SEM ESCALA" */ semEscala?: boolean; }

/** camadas padrão: nome no DXF e cor ACI (1 vermelho, 2 amarelo, 3 verde, 4 ciano, 5 azul, 6 magenta, 7 branco/preto, 8 e 9 cinzas, 30 laranja) */
export const CAMADAS_PADRAO: Record<CamadaId, {nome: string; cor: number; descricao: string}> = {
  bloco: {nome: 'HXF-BLOCO', cor: 8, descricao: 'Blocos inteiros, meios e compensadores'},
  especial: {nome: 'HXF-BLOCO-ESPECIAL', cor: 4, descricao: 'Blocos de encontro (T e L)'},
  canaleta: {nome: 'HXF-CANALETA', cor: 30, descricao: 'Canaletas U e blocos J'},
  graute: {nome: 'HXF-GRAUTE', cor: 3, descricao: 'Furos grauteados e preenchimentos'},
  armadura: {nome: 'HXF-ARMADURA', cor: 1, descricao: 'Armaduras verticais'},
  vao: {nome: 'HXF-VAO', cor: 4, descricao: 'Portas e janelas'},
  concreto: {nome: 'HXF-CONCRETO', cor: 9, descricao: 'Vigas, pilares e cintas de concreto'},
  fundacao: {nome: 'HXF-FUNDACAO', cor: 5, descricao: 'Blocos, sapatas, baldrames e radier'},
  estaca: {nome: 'HXF-ESTACA', cor: 1, descricao: 'Estacas'},
  referencia: {nome: 'HXF-REFERENCIA', cor: 8, descricao: 'Paredes de referência na fundação'},
  cota: {nome: 'HXF-COTA', cor: 2, descricao: 'Cotas'},
  eixo: {nome: 'HXF-EIXO', cor: 1, descricao: 'Eixos das paredes (A, B… e 1, 2…)'},
  texto: {nome: 'HXF-TEXTO', cor: 7, descricao: 'Nomes e textos'}
};

const hex = (h: string): Cor => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
/** cores da identidade visual (claude/identidade-visual.md) */
export const CORES = {
  inteiro: hex('#cfd4bf'), meio: hex('#a8d3ba'), especial: hex('#6f9c94'), comp: hex('#d9b45a'), canaleta: hex('#f7a37f'), j: hex('#e98559'),
  grf: hex('#7c1614'), graute: hex('#065148'), vao: hex('#ffffff'), concreto: hex('#b7beb9'), pilar: hex('#55635e'), fundacao: hex('#f7c9b2'), radier: hex('#d8e6e2'),
  /** bloco de outra parede que passa no encontro (marcado com X) */ transversal: hex('#e6e9e4')
};
export const corPeca = (p: Peca): Cor => p.grf ? CORES.grf : p.lb ? CORES.j : p.can ? CORES.canaleta : ({inteiro: CORES.inteiro, meio: CORES.meio, especial: CORES.especial, compensador: CORES.comp} as Record<string, Cor>)[p.kind] ?? CORES.inteiro;
export const camadaPeca = (p: Peca): CamadaId => p.grf ? 'graute' : p.can || p.lb ? 'canaleta' : p.kind === 'especial' ? 'especial' : 'bloco';

const ret = (c: CamadaId, x0: number, y0: number, x1: number, y1: number, fundo?: Cor): Primitiva => ({t: 'poli', c, pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true, fundo});
/** limites das primitivas (texto pela posição e uma largura estimada) */
export function limitesDe(prims: Primitiva[]): Limites {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const p = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const q of prims) {
    if (q.t === 'linha') { p(q.x1, q.y1); p(q.x2, q.y2); }
    else if (q.t === 'poli') for (let i = 0; i < q.pts.length; i += 2) p(q.pts[i]!, q.pts[i + 1]!);
    else if (q.t === 'circulo') { p(q.x - q.r, q.y - q.r); p(q.x + q.r, q.y + q.r); }
    else { const w = q.s.length * q.h * 0.55, a = q.al === 'centro' ? w / 2 : q.al === 'dir' ? w : 0; p(q.x - a, q.y); p(q.x - a + w, q.y + q.h); }
  }
  return Number.isFinite(x0) ? {x0, y0, x1, y1} : {x0: 0, y0: 0, x1: 1, y1: 1};
}

/** ponto da parede: u ao longo do eixo a partir do nó inicial, v na espessura (planta com y para baixo) → y para cima */
const pontoParede = (l: Linha, u: number, v: number): [number, number] => l.o === 'H' ? [l.x1 + u, -(l.y1 + v)] : [l.x1 + v, -(l.y1 + u)];
function retParede(l: Linha, u0: number, u1: number, v0: number, v1: number, c: CamadaId, fundo?: Cor): Primitiva {
  const a = pontoParede(l, u0, v0), b = pontoParede(l, u1, v1);
  return ret(c, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), fundo);
}

/**
 * Planta da fiada k (0 = primeira, a de marcação): peças com as cores por tipo, furos grauteados, armaduras e o
 * nome das paredes; opcionalmente o comprimento de cada peça.
 */
export function desenhoFiada(R: ResultadoPaginacao, k: number, titulo: string, medidas = false): Desenho {
  const prims: Primitiva[] = [];
  for (const l of R.lines) {
    const c = l.courses[k]; if (!c) continue;
    const t = l.t, cas = Math.min(2.5, t * 0.18), larg = t - 2 * cas;
    for (const p of c.pieces) {
      prims.push(retParede(l, p.x0, p.x1, -t / 2, t / 2, camadaPeca(p), corPeca(p)));
      if (!p.can && !p.grf) {
        const cs = holeCenters(p.x0, p.x1 - p.x0), n = cs.length, comp = n ? (p.x1 - p.x0 - (n + 1) * 2.5) / n : 0;
        cs.forEach((cx, i) => { if (p.gc.includes(i) && comp > 1) prims.push(retParede(l, cx - comp / 2, cx + comp / 2, -larg / 2, larg / 2, 'graute', CORES.graute)); });
      }
      if (medidas && p.x1 - p.x0 >= 9 && !p.grf) { const [x, y] = pontoParede(l, (p.x0 + p.x1) / 2, 0); prims.push({t: 'texto', c: 'cota', x, y: y - 1.5, h: 3.5, s: fmt(p.x1 - p.x0), al: 'centro'}); }
    }
    for (const q of l.pts) { const [x, y] = pontoParede(l, q.d, 0); prims.push({t: 'circulo', c: 'armadura', arm: 'long', x, y, r: 0.8, fundo: CORES.grf}); }
    const [lx, ly] = l.o === 'H' ? pontoParede(l, l.L / 2, -t / 2 - 14) : pontoParede(l, l.L / 2, -t / 2 - 22);
    prims.push({t: 'texto', c: 'texto', x: lx, y: ly, h: 10, s: l.label, al: 'centro', negrito: true});
  }
  cotasGerais(prims);
  return {titulo, prims, limites: limitesDe(prims)};
}

/** cotas totais do conjunto (embaixo e à esquerda) */
function cotasGerais(prims: Primitiva[]): void {
  const L = limitesDe(prims.filter(p => p.t !== 'texto'));
  const yb = L.y0 - 30, xl = L.x0 - 30;
  prims.push({t: 'linha', c: 'cota', x1: L.x0, y1: yb, x2: L.x1, y2: yb}, {t: 'linha', c: 'cota', x1: L.x0, y1: yb - 5, x2: L.x0, y2: yb + 5}, {t: 'linha', c: 'cota', x1: L.x1, y1: yb - 5, x2: L.x1, y2: yb + 5});
  prims.push({t: 'texto', c: 'cota', x: (L.x0 + L.x1) / 2, y: yb + 4, h: 9, s: `${fmt(L.x1 - L.x0)}`, al: 'centro'});
  prims.push({t: 'linha', c: 'cota', x1: xl, y1: L.y0, x2: xl, y2: L.y1}, {t: 'linha', c: 'cota', x1: xl - 5, y1: L.y0, x2: xl + 5, y2: L.y0}, {t: 'linha', c: 'cota', x1: xl - 5, y1: L.y1, x2: xl + 5, y2: L.y1});
  prims.push({t: 'texto', c: 'cota', x: xl - 4, y: (L.y0 + L.y1) / 2, h: 9, s: `${fmt(L.y1 - L.y0)}`, al: 'dir'});
}

/** bloco de outra parede visto na elevação: fiada k, trecho u0–u1 ao longo do eixo e o nome da parede */
export interface BlocoTransversal { k: number; u0: number; u1: number; parede: string; }
const PASSA = new Set(['enc', 'tela']);
/**
 * Blocos das paredes perpendiculares que atravessam esta parede (canto ou encontro em que a outra passa): nas fiadas
 * em que a peça desta parede para na face da outra, o trecho fica com o bloco da outra parede, desenhado com um X
 * (pedido do dono de 12/11/2026). O bloco ocupa a espessura da outra parede, centrada no eixo
 * dela. Onde a outra parede tem viga de concreto naquela fiada, não há bloco.
 */
export function blocosTransversais(l: Linha): BlocoTransversal[] {
  const out: BlocoTransversal[] = [];
  const esp = (os: Linha[]) => Math.max(...os.map(o => o.t));
  const viga = (os: Linha[], k: number) => os.some(o => (o.cbeams ?? []).some(b => k >= b.k0 && k <= b.k1 && b.segs.length));
  const nomes = (os: Linha[]) => os.map(o => o.label).join(', ');
  l.courses.forEach((c, k) => {
    const ps = c.pieces; if (!ps.length) return;
    if (l.startO.length && PASSA.has(ps[0]!.endA ?? '') && !viga(l.startO, k)) { const ot = esp(l.startO); out.push({k, u0: -ot / 2, u1: ot / 2, parede: nomes(l.startO)}); }
    if (l.endO.length && PASSA.has(ps[ps.length - 1]!.endB ?? '') && !viga(l.endO, k)) { const ot = esp(l.endO); out.push({k, u0: l.L - ot / 2, u1: l.L + ot / 2, parede: nomes(l.endO)}); }
    for (const n of l.nodes) {
      if (!n.others.length || viga(n.others, k)) continue;
      const ot = esp(n.others), a = n.d - ot / 2;
      if (ps.some(p => p.x0 < n.d - 0.5 && p.x1 > n.d + 0.5)) continue; // esta parede passa no nó
      if (!ps.some(p => (p.endB === 'no' || p.endB === 'tela') && p.x1 <= a + 0.01 && p.x1 > a - 4)) continue;
      out.push({k, u0: a, u1: n.d + ot / 2, parede: nomes(n.others)});
    }
  });
  return out;
}

/** elevação da parede (paginação): peças por fiada, graute, armaduras, vãos, vigas de concreto, nichos e pilares */
export function desenhoElevacao(l: Linha, ch: number, bh: number, medidas = false): Desenho {
  const prims: Primitiva[] = [], u0 = -l.t / 2, u1 = l.L + l.t / 2, topo = l.top;
  l.courses.forEach((c, k) => {
    const z0 = k * ch;
    for (const p of c.pieces) {
      const L = p.x1 - p.x0;
      prims.push(ret(camadaPeca(p), p.x0, z0, p.x1, z0 + bh, corPeca(p)));
      if (!p.can && !p.grf) { const cs = holeCenters(p.x0, L), larg = cs.length ? Math.min(L / cs.length * 0.55, 12) : 0; cs.forEach((cx, i) => { if (p.gc.includes(i)) prims.push(ret('graute', cx - larg / 2, z0, cx + larg / 2, z0 + bh, CORES.graute)); }); }
      if (medidas && L >= 9 && !p.grf) prims.push({t: 'texto', c: 'cota', x: p.x0 + L / 2, y: z0 + bh / 2 - 2, h: 4.5, s: fmt(L), al: 'centro'});
    }
    prims.push({t: 'texto', c: 'texto', x: u0 - 6, y: z0 + bh / 2 - 3, h: 6, s: String(k + 1), al: 'dir'});
  });
  // blocos das paredes que atravessam esta (retângulo com X)
  for (const b of blocosTransversais(l)) {
    const z0 = b.k * ch, z1 = z0 + bh;
    prims.push(ret('referencia', b.u0, z0, b.u1, z1), {t: 'linha', c: 'referencia', x1: b.u0, y1: z0, x2: b.u1, y2: z1}, {t: 'linha', c: 'referencia', x1: b.u0, y1: z1, x2: b.u1, y2: z0});
  }
  for (const b of l.cbeams) for (const [a, c] of b.segs) { prims.push(ret('concreto', a, b.y0, c, b.y1, CORES.concreto)); prims.push({t: 'texto', c: 'texto', x: a + 4, y: b.y1 - 9, h: 6, s: b.name}); }
  for (const o of l.ops) { prims.push(ret('vao', o.pos, o.sill, o.pos + o.w, o.sill + o.h, CORES.vao)); prims.push({t: 'texto', c: 'texto', x: o.pos + o.w / 2, y: o.sill + o.h / 2 - 4, h: 8, s: `${o.type === 'porta' ? 'P' : 'J'} ${fmt(o.w)}×${fmt(o.h)}`, al: 'centro'}); }
  for (const p of l.pockets) prims.push(ret('concreto', p.a, p.bot, p.b, p.top));
  for (const p of l.pils) prims.push(ret('concreto', p.a, p.bot, p.b, p.top, CORES.pilar));
  for (const p of l.pts) prims.push({t: 'linha', c: 'armadura', arm: 'long', x1: p.d, y1: 0, x2: p.d, y2: p.ate ?? topo, tracejado: !p.manual});
  prims.push({t: 'linha', c: 'cota', x1: u0, y1: -15, x2: u1, y2: -15});
  prims.push({t: 'texto', c: 'cota', x: (u0 + u1) / 2, y: -27, h: 8, s: `${fmt(l.L)} (eixo) · ${fmt(u1 - u0)} (faces)`, al: 'centro'});
  prims.push({t: 'linha', c: 'cota', x1: u1 + 10, y1: 0, x2: u1 + 10, y2: topo});
  prims.push({t: 'texto', c: 'cota', x: u1 + 14, y: topo - 4, h: 8, s: fmt(topo)});
  prims.push({t: 'texto', c: 'texto', x: u0, y: topo + 12, h: 12, s: `${l.label}${l.kind === 'vedacao' ? ' (vedação)' : ''} · ${l.nC} fiadas`, negrito: true});
  return {titulo: `Elevação ${l.label}`, prims, limites: limitesDe(prims)};
}

/** locação da fundação: paredes do primeiro pavimento como referência, blocos com estacas, sapatas, baldrames e radier */
export function desenhoFundacao(R0: ResultadoPaginacao, els: ElementosFundacao, K: Partial<Pick<ResultadoFundacao, 'radiers' | 'sapatas' | 'blocks'>> | null, Fp: Pick<ParamFund, 'radH' | 'bB' | 'hB' | 'estacas' | 'estDef'>): Desenho {
  const prims: Primitiva[] = [];
  const res = <T extends object>(lista: readonly T[] | undefined, id: string, campo = 'el') => lista?.find(r => (r as Record<string, {id?: string} | undefined>)[campo]?.id === id);
  for (const l of R0.lines) prims.push(retParede(l, -l.t / 2, l.L + l.t / 2, -l.t / 2, l.t / 2, 'referencia'));
  for (const o of els.radiers) {
    prims.push(ret('fundacao', o.x1, -o.y2, o.x2, -o.y1, CORES.radier));
    const r = res(K?.radiers, o.id);
    prims.push({t: 'texto', c: 'texto', x: o.x1 + 8, y: -o.y1 - 16, h: 10, s: `${o.name} · h = ${fmt(r?.h ?? o.h ?? Fp.radH)}`, negrito: true});
  }
  for (const o of els.baldrames) {
    const b = Math.max(10, o.b || Fp.bB), h = Math.max(20, o.h || Fp.hB), hz = o.y1 === o.y2;
    prims.push(hz ? ret('fundacao', o.x1 - b / 2, -o.y1 - b / 2, o.x2 + b / 2, -o.y1 + b / 2) : ret('fundacao', o.x1 - b / 2, -o.y2 - b / 2, o.x1 + b / 2, -o.y1 + b / 2));
    const mx = hz ? (o.x1 + o.x2) / 2 : o.x1 + b / 2 + 4, my = hz ? -o.y1 + b / 2 + 4 : -(o.y1 + o.y2) / 2;
    prims.push({t: 'texto', c: 'texto', x: mx, y: my, h: 8, s: `${o.name} ${fmt(b)}×${fmt(h)}${o.corrida ? ' + SC' : ''}`, al: hz ? 'centro' : 'esq'});
  }
  for (const o of els.sapatas) {
    const r = res(K?.sapatas, o.id), B = r?.B ?? o.B ?? 60;
    prims.push(ret('fundacao', o.x - B / 2, -o.y - B / 2, o.x + B / 2, -o.y + B / 2, CORES.fundacao));
    prims.push({t: 'texto', c: 'texto', x: o.x, y: -o.y + B / 2 + 4, h: 8, s: `${o.name} ${fmt(B)}×${fmt(B)}`, al: 'centro'});
  }
  for (const o of els.blocos) {
    const r = res(K?.blocks, o.id), [w, h] = r ? (o.dir === 'y' ? [r.b!, r.a!] : [r.a!, r.b!]) : [60, 60];
    const E = estType(Fp, o.est), D = E.D, n = Math.max(1, Math.min(4, +o.n || 1)), e = r?.e ?? Math.max(3 * D, D + 60);
    prims.push(ret('fundacao', o.x - w / 2, -o.y - h / 2, o.x + w / 2, -o.y + h / 2, CORES.fundacao));
    for (const [u, v] of posicoesEstacas(n, e)) { const cx = o.x + (o.dir === 'y' ? v : u), cy = -(o.y + (o.dir === 'y' ? u : v)); prims.push({t: 'circulo', c: 'estaca', x: cx, y: cy, r: D / 2}); prims.push({t: 'linha', c: 'estaca', x1: cx - D / 2, y1: cy, x2: cx + D / 2, y2: cy}, {t: 'linha', c: 'estaca', x1: cx, y1: cy - D / 2, x2: cx, y2: cy + D / 2}); }
    prims.push({t: 'texto', c: 'texto', x: o.x + w / 2 + 3, y: -o.y + h / 2 + 2, h: 8, s: `${o.name} ${E.nome}${n > 1 ? ' ×' + n : ''}`});
  }
  for (const p of R0.pillars ?? []) { const r = pillarRect(p.pl); prims.push(ret('concreto', r.x1, -r.y2, r.x2, -r.y1, CORES.pilar)); }
  cotasGerais(prims);
  return {titulo: 'Locação da fundação', prims, limites: limitesDe(prims)};
}

/** apoio indicado na elevação: trecho u0–u1 ao longo do eixo, alturas z0–z1 (cm) e o nome do elemento apoiado */
export interface ApoioElevacao { tipo: 'nicho' | 'coxim' | 'lajeJ'; u0: number; u1: number; z0: number; z1: number; nome: string; }
/**
 * Apoios para indicar na elevação e na modulação da parede (pedido do dono de 23/11/2026):
 * - nicho da viga aérea (l.pockets), com o nome da viga;
 * - coxim grauteado sob a viga (l.coxins, fiadas k0 a k1: z0 = k0·ch, z1 = k1·ch + bh), com o nome da viga;
 * - laje apoiada nos blocos J da fiada de respaldo: trechos contínuos de J agrupados pela laje do topo (nível a ±1 cm
 *   do topo da parede) que cobre o trecho (faixa apoiada l.sup.r alargada em t/2), com o nome da laje.
 */
export function apoiosNaElevacao(l: Linha, ch: number, bh: number): ApoioElevacao[] {
  const out: ApoioElevacao[] = [];
  for (const p of l.pockets) out.push({tipo: 'nicho', u0: p.a, u1: p.b, z0: p.bot, z1: p.top, nome: p.name});
  for (const c of l.coxins) out.push({tipo: 'coxim', u0: c.a, u1: c.b, z0: c.k0 * ch, z1: c.k1 * ch + bh, nome: c.name});
  const k = l.courses.length - 1, ps = l.courses[k]?.pieces ?? [];
  const lajes = l.sup.filter(x => Math.abs(x.s.level - l.top) <= 1);
  const lajeDe = (a: number, b: number) => {
    let melhor: string | null = null, ov = 0;
    for (const x of lajes) { const o = Math.min(b, x.r[1] + l.t / 2) - Math.max(a, x.r[0] - l.t / 2); if (o > ov + 1e-9) { ov = o; melhor = x.s.name; } }
    return melhor;
  };
  const z0 = k * ch, z1 = z0 + bh;
  for (const p of ps) {
    if (!p.lb) continue;
    const nome = lajeDe(p.x0, p.x1); if (!nome) continue;
    const ult = out[out.length - 1];
    if (ult && ult.tipo === 'lajeJ' && ult.nome === nome && p.x0 - ult.u1 < 2.5) ult.u1 = p.x1;
    else out.push({tipo: 'lajeJ', u0: p.x0, u1: p.x1, z0, z1, nome});
  }
  return out;
}
