/**
 * Detalhamento da fundação (padrão do escritório): planta de armaduras do radier, seção típica do radier com o
 * arranque da alvenaria e os arranques das paredes do térreo no quadro de ferros.
 *
 * Malhas: do cálculo do radier (fundAll). Na grelha sobre molas, as barras já estão no quadro (N1–N4 nas duas faces,
 * N5–N7 na viga de borda) e as chamadas saem delas; no método rígido, que não lança barras, vale a malha mais
 * pesada entre os painéis em cada face e direção, só como indicação no desenho.
 *
 * Arranques (detalhamento, a confirmar pelo revisor): uma barra em L por ponto de graute do térreo (pontos de quina
 * contam uma vez), com a especificação do ponto: espera esperaPhi·φ acima do topo da fundação + embutimento na
 * fundação (altura − cobrimento) + gancho de 90° com ponta reta ≥ 8φ (NBR 6118, 9.4.2.3: hook90).
 */
import {fmt} from '../unidades';
import {barRow, hook90, type LinhaFerro} from '../motor/norma';
import type {Linha, ResultadoPaginacao} from '../motor/paginacao';
import {limitesDe, type CamadaId, type Desenho, type Primitiva} from './desenho';
import {ESPERA_PADRAO_PHI, lerBarra} from './modulacao';
import type {ResultadoRadier} from '../motor/fundacoes';

const T = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false, c: CamadaId = 'texto', rot?: number): Primitiva => ({t: 'texto', c, x, y, h, s, al, negrito, rot});
const ret = (c: CamadaId, x0: number, y0: number, x1: number, y1: number, fundo?: [number, number, number]): Primitiva => ({t: 'poli', c, pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true, fundo});
const VERMELHO: [number, number, number] = [0.78, 0.16, 0.1];

/** malha de uma face e direção do radier: texto ("Ø8 c/15") e a linha do quadro, quando há */
export interface MalhaRadier { txt: string; row?: LinhaFerro; }
/** malhas do radier (inferior/superior em x e y) a partir do resultado do cálculo */
export function malhasDoRadier(R: ResultadoRadier | null | undefined): Record<'xbot' | 'xtop' | 'ybot' | 'ytop', MalhaRadier | null> {
  const out: Record<string, MalhaRadier | null> = {xbot: null, xtop: null, ybot: null, ytop: null};
  if (R?.mesh) {
    for (const k of Object.keys(out)) {
      const m = R.mesh[k]?.m; if (!m) continue;
      const face = k.endsWith('bot') ? 'inferior' : 'superior', D = k[0];
      out[k] = {txt: m.txt, row: (R.bars ?? []).find(r => r.obs.startsWith(`${face} ${D}`))};
    }
  } else for (const p of R?.panels ?? []) for (const d of p.dirs ?? []) {
    // método rígido (laje invertida): "top" é a face de cima (momento positivo), "bot" a de baixo sobre as paredes
    for (const [face, m] of [['top', d.top], ['bot', d.bot]] as const) {
      const k = `${d.d}${face}`, atual = out[k];
      if (m && (!atual || (m.A ?? 0) > ((atual as {A?: number}).A ?? 0))) out[k] = {txt: m.txt, ...{A: m.A}} as MalhaRadier;
    }
  }
  return out as Record<'xbot' | 'xtop' | 'ybot' | 'ytop', MalhaRadier | null>;
}

const chamadaMalha = (m: MalhaRadier | null, face: string, D: string) => !m ? '' : m.row ? `${m.row.pos} ${m.row.n}Ø${fmt(m.row.phi, 1)} C=${fmt(m.row.comp, 0)} - ${face} ${D} (${m.txt})` : `${face} ${D}: ${m.txt}`;

/**
 * Planta de armaduras do radier: contorno, viga de borda (tracejada), paredes do térreo como referência e uma barra
 * representativa de cada malha (inferior e superior, x e y) com a chamada; chamada da viga de borda.
 */
export function desenhoArmaduraRadier(el: {name: string; x1: number; y1: number; x2: number; y2: number}, R: ResultadoRadier | null | undefined, R0: Pick<ResultadoPaginacao, 'lines'> | null, Fp: {radBb?: number}, titulo: string): Desenho {
  const prims: Primitiva[] = [], x1 = Math.min(el.x1, el.x2), x2 = Math.max(el.x1, el.x2), y1 = -Math.max(el.y1, el.y2), y2 = -Math.min(el.y1, el.y2), bb = Fp.radBb ?? 25;
  prims.push(ret('fundacao', x1, y1, x2, y2));
  for (const [a, b, c, d] of [[x1 + bb, y1 + bb, x2 - bb, y1 + bb], [x2 - bb, y1 + bb, x2 - bb, y2 - bb], [x2 - bb, y2 - bb, x1 + bb, y2 - bb], [x1 + bb, y2 - bb, x1 + bb, y1 + bb]] as const) prims.push({t: 'linha', c: 'fundacao', x1: a, y1: b, x2: c, y2: d, tracejado: true});
  for (const l of R0?.lines ?? []) {
    const t = l.t;
    prims.push(l.o === 'H' ? ret('referencia', l.x1 - t / 2, -(l.y1 + t / 2), l.x1 + l.L + t / 2, -(l.y1 - t / 2)) : ret('referencia', l.x1 - t / 2, -(l.y1 + l.L + t / 2), l.x1 + t / 2, -(l.y1 - t / 2)));
  }
  const M = malhasDoRadier(R), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, hh = 9;
  // inferior: linhas cheias; superior: com ganchos (dobras para baixo), deslocadas
  const barraX = (y: number, ganchos: boolean, txt: string) => { const arm = ganchos ? 'neg' as const : 'pos' as const; prims.push({t: 'poli', c: 'armadura', arm, pts: ganchos ? [x1 + 8, y - 8, x1 + 8, y, x2 - 8, y, x2 - 8, y - 8] : [x1 + 8, y, x2 - 8, y], fechada: false}, {...T(cx, y + 3, hh, txt, 'centro', true, 'armadura'), arm}); };
  const barraY = (x: number, ganchos: boolean, txt: string) => { const arm = ganchos ? 'neg' as const : 'pos' as const; prims.push({t: 'poli', c: 'armadura', arm, pts: ganchos ? [x - 8, y1 + 8, x, y1 + 8, x, y2 - 8, x - 8, y2 - 8] : [x, y1 + 8, x, y2 - 8], fechada: false}, {...T(x + 4, cy, hh, txt, 'centro', true, 'armadura', 90), arm}); };
  // barras representativas afastadas do centro, para as chamadas não se cruzarem
  const dy = (y2 - y1) / 4, dx = (x2 - x1) / 4;
  if (M.xbot) barraX(cy - dy, false, chamadaMalha(M.xbot, 'inferior', 'x'));
  if (M.xtop) barraX(cy + dy, true, chamadaMalha(M.xtop, 'superior', 'x'));
  if (M.ybot) barraY(cx - dx, false, chamadaMalha(M.ybot, 'inferior', 'y'));
  if (M.ytop) barraY(cx + dx, true, chamadaMalha(M.ytop, 'superior', 'y'));
  const vb = (R?.bars ?? []).filter((r: LinhaFerro) => r.el.endsWith('(viga de borda)'));
  if (vb.length) prims.push({...T(x1 + bb + 6, y1 + bb + 6, 8, `Viga de borda: ${vb.map((r: LinhaFerro) => `${r.pos} ${r.n}Ø${fmt(r.phi, 1)}${r.obs.startsWith('estribo') ? ` ${r.obs}` : ''}`).join(' · ')}`, 'esq', false, 'armadura'), arm: 'pos'});
  prims.push(T(x1 + 6, y2 - 16, 11, `${el.name} · h = ${fmt(R?.h ?? 0)} cm`, 'esq', true));
  if (!R?.mesh) prims.push(T(x1 + 6, y2 - 30, 8, 'Método rígido: malhas mais pesadas entre os painéis (ver o memorial); as barras não entram no quadro de ferros.', 'esq'));
  return {titulo, prims, limites: limitesDe(prims)};
}

/**
 * Seção típica do radier na borda (1:20): lastro de brita e lona, radier com as malhas, viga de borda, parede de
 * alvenaria apoiada e o arranque em L com a espera e o embutimento cotados.
 */
export function desenhoSecaoRadier(o: {h: number; bb: number; hb: number; cob: number; t: number; arranque: {phi: number; espera: number; embut: number; gancho: number; pos?: string; n?: number} | null}, titulo: string): Desenho {
  const prims: Primitiva[] = [], {h, bb, hb, cob, t} = o, W = 140, xw = bb / 2;
  prims.push(ret('referencia', -10, -hb - 10, W, -hb, [0.88, 0.86, 0.8]), T(W + 3, -hb - 7, 5, 'lastro de brita (10 cm) e lona plástica'));
  prims.push({t: 'poli', c: 'fundacao', pts: [0, 0, W, 0, W, -h, bb, -h, bb, -hb, 0, -hb], fechada: true, fundo: [0.82, 0.83, 0.82]});
  prims.push({t: 'linha', c: 'armadura', arm: 'pos', x1: cob, y1: -h + cob, x2: W, y2: -h + cob, cor: VERMELHO}, {t: 'linha', c: 'armadura', arm: 'neg', x1: cob, y1: -cob, x2: W, y2: -cob, cor: VERMELHO});
  prims.push(T(W + 3, -cob + 1, 4.5, 'malha superior'), T(W + 3, -h + cob - 5, 4.5, 'malha inferior'));
  // parede (duas fiadas) sobre a viga de borda
  prims.push(ret('bloco', xw - t / 2, 0, xw + t / 2, 19, [0.81, 0.83, 0.75]), ret('bloco', xw - t / 2, 20, xw + t / 2, 39, [0.81, 0.83, 0.75]), T(xw + t / 2 + 3, 30, 5, 'alvenaria'));
  if (o.arranque) {
    const a = o.arranque, emb = a.embut;
    prims.push({t: 'linha', c: 'armadura', arm: 'long', x1: xw, y1: -emb, x2: xw, y2: a.espera, cor: VERMELHO, espessura: 0.9}, {t: 'linha', c: 'armadura', arm: 'long', x1: xw, y1: -emb, x2: xw + a.gancho, y2: -emb, cor: VERMELHO, espessura: 0.9});
    prims.push(T(xw - 4, a.espera / 2, 5, fmt(a.espera, 0), 'dir', false, 'cota'), T(xw - 4, -emb / 2, 5, fmt(emb), 'dir', false, 'cota'), T(xw + a.gancho / 2, -emb - 6, 5, fmt(a.gancho, 0), 'centro', false, 'cota'));
    prims.push({...T(xw + t / 2 + 3, a.espera - 4, 6, `${a.n ? a.n + ' ' : ''}${a.pos ? a.pos + ' ' : ''}Ø${fmt(a.phi, 1)} C=${fmt(Math.ceil(a.espera + emb + a.gancho), 0)} (arranque)`, 'esq', true, 'armadura'), arm: 'long'});
  }
  prims.push({t: 'linha', c: 'cota', x1: W + 40, y1: 0, x2: W + 40, y2: -h}, T(W + 42, -h / 2 - 2, 5, fmt(h), 'esq', false, 'cota'));
  prims.push({t: 'linha', c: 'cota', x1: -6, y1: 0, x2: -6, y2: -hb}, T(-8, -hb / 2 - 2, 5, fmt(hb), 'dir', false, 'cota'));
  prims.push({t: 'linha', c: 'cota', x1: 0, y1: -hb - 16, x2: bb, y2: -hb - 16}, T(bb / 2, -hb - 24, 5, fmt(bb), 'centro', false, 'cota'));
  return {titulo, prims, limites: limitesDe(prims)};
}

/** parâmetros da fundação lidos para o arranque */
export interface ParamArranque { els?: {radiers?: {h: number | null}[]} | null; radH?: number; hB?: number; cob?: number; }
/** embutimento do arranque na fundação: radier (h) ou baldrame (hB), menos o cobrimento */
export const embutimentoArranque = (Fp: ParamArranque | null | undefined): number => {
  const temRadier = (Fp?.els?.radiers ?? []).length > 0, h = temRadier ? ((Fp!.els!.radiers![0]!.h ?? Fp!.radH) || 12) : (Fp?.hB ?? 30);
  return Math.max(5, h - (Fp?.cob ?? 4.5));
};

/**
 * Arranques das paredes do térreo: uma barra em L por ponto de graute (pontos de quina uma vez), agrupadas pela
 * bitola. C = espera (esperaPhi·φ) + embutimento + gancho de 90° (hook90).
 */
export function arranquesDasParedes(R0: Pick<ResultadoPaginacao, 'lines'>, Fp: ParamArranque | null | undefined, esperaPhi = ESPERA_PADRAO_PHI): {linhas: LinhaFerro[]; detalhe: {phi: number; espera: number; embut: number; gancho: number; pos: string; n: number}[]} {
  const por = new Map<number, number>();
  for (const l of R0.lines as Linha[]) {
    if (l.kind === 'vedacao') continue;
    for (const p of l.pts) { if (p.dup || p.d < -l.t || p.d > l.L + l.t) continue; const b = lerBarra(p.bar); if (b) por.set(b.phi, (por.get(b.phi) ?? 0) + b.n); }
  }
  const emb = embutimentoArranque(Fp), linhas: LinhaFerro[] = [], detalhe: {phi: number; espera: number; embut: number; gancho: number; pos: string; n: number}[] = [];
  [...por.entries()].sort((a, b) => a[0] - b[0]).forEach(([phi, n], i) => {
    const espera = Math.ceil(esperaPhi * phi / 10), gancho = hook90(phi), pos = 'N' + (i + 1);
    linhas.push(barRow('Arranques das paredes (fundação)', pos, phi, n, espera + emb + gancho, `arranque em L: espera ${espera} + embutimento ${fmt(emb)} + gancho ${gancho} cm`));
    detalhe.push({phi, espera, embut: emb, gancho, pos, n});
  });
  return {linhas, detalhe};
}

/**
 * Tamanho das placas do radier entre juntas (decisão do revisor, 11/11/2026; NBR 6118 não fixa limite — critério de
 * retração e fissuração por controle construtivo): área até 25 m²; maior dimensão até 6 m (ideal), 8 m (forçando),
 * 10 m (só quando estritamente necessário). Só gera aviso: o usuário posiciona as juntas dividindo o radier em
 * elementos separados.
 */
export const LIMITES_PLACA_RADIER = {area: 25, ideal: 600, forcando: 800, maximo: 1000} as const;
export function avisosPlacasRadier(radiers: readonly {name: string; x1: number; y1: number; x2: number; y2: number}[]): string[] {
  const L = LIMITES_PLACA_RADIER, out: string[] = [];
  for (const r of radiers) {
    const a = Math.abs(r.x2 - r.x1), b = Math.abs(r.y2 - r.y1), A = a * b / 1e4, dm = Math.max(a, b);
    const txt = `${(a / 100).toFixed(2).replace('.', ',')} × ${(b / 100).toFixed(2).replace('.', ',')} m`;
    const p: string[] = [];
    if (A > L.area + 1e-9) p.push(`área ${A.toFixed(1).replace('.', ',')} m² > 25 m²`);
    if (dm > L.maximo + 1e-9) p.push('maior dimensão acima de 10 m (limite máximo)');
    else if (dm > L.forcando + 1e-9) p.push('maior dimensão entre 8 e 10 m (só se estritamente necessário)');
    else if (dm > L.ideal + 1e-9) p.push('maior dimensão entre 6 e 8 m (acima do ideal)');
    if (p.length) out.push(`Placa do radier ${r.name} (${txt}): ${p.join('; ')}. Considere juntas dividindo o radier em placas menores.`);
  }
  return out;
}
