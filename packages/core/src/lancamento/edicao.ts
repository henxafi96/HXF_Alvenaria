/**
 * Lançamento e edição de elementos em planta (paredes, aberturas, lajes, vigas, escadas, graute e pilares).
 *
 * Funções puras sobre os dados de um pavimento, sem interface: a tela chama estas funções e guarda o resultado.
 * As regras de modulação vêm do protótipo 0.11.0 (ui.js: addOpening, addGrout, pilar, "Ajustar à modulação"),
 * que seguem a coordenação modular da NBR 15961-1 / NBR 16868-1 (item 5: vãos e encontros na malha de juntas)
 * e o Manual de Parsekian & Medeiros (cap. 2: modulação com o módulo M = meio bloco + junta).
 *
 * Unidades: cm (convenção de `unidades.ts`). As funções que recebem um pavimento alteram o objeto recebido
 * (documentado em cada uma); `editarPavimento` faz a cópia do projeto antes de chamar a edição.
 */
import type {Cm} from '../unidades';
import {moduleOf, snapMod, normWall, normRect, FLOOR_KEYS, type Bloco} from '../motor/paginacao';

export interface Ponto { x: Cm; y: Cm; }
export interface Seg { x1: Cm; y1: Cm; x2: Cm; y2: Cm; }

/** configuração mínima usada pelo lançamento (é a mesma `config` do projeto) */
export interface ConfigLancamento {
  t: Cm; joint: Cm; bh: Cm; grid: Cm; wallH: Cm; barra: string; blocks: Bloco[]; system?: string;
}

/* Os elementos guardam os mesmos campos do arquivo de projeto (esquema 2); campos extras são preservados. */
export interface ParedeL extends Seg { id: string; name: string; kind: 'estrutural' | 'vedacao' | string; t: Cm | null; h: Cm | null; nv?: string; [k: string]: unknown; }
export interface AberturaL { id: string; wallId: string; type: 'porta' | 'janela' | string; pos: Cm; w: Cm; sill: Cm; h: Cm; [k: string]: unknown; }
export interface GrauteL { id: string; wallId: string; type: 'ponto' | 'faixa' | string; pos: Cm; bar?: string; len?: Cm; y0?: Cm; y1?: Cm; [k: string]: unknown; }
export interface LajeL extends Seg { id: string; name: string; esp: Cm; level: Cm; nv?: string; [k: string]: unknown; }
export interface VigaL extends Seg { id: string; name: string; b: Cm; h: Cm; top: Cm | null; cargas: unknown[]; nv?: string; [k: string]: unknown; }
export interface EscadaL extends Seg { id: string; name: string; dir: string; base: Cm; top: Cm; esp: Cm; nv?: string; [k: string]: unknown; }
export interface PilarL { id: string; name: string; x: Cm; y: Cm; bx: Cm; by: Cm; mat: string; base: Cm; top: Cm | null; [k: string]: unknown; }
/**
 * Barra: limite de ambiente sem parede (pedido do dono, 12/11/2026), ex.: borda de laje em balanço ou divisão de um
 * ambiente em L. Só serve ao lançamento das lajes por ambiente; não entra na paginação nem no cálculo.
 */
export interface BarraL extends Seg { id: string; name: string; nv?: string; [k: string]: unknown; }
export interface NivelL { id: string; name: string; /** cm acima da base do pavimento (face inferior das lajes do nível) */ z: Cm; }
export interface PavimentoL {
  id: string; name: string; repeat: number;
  /** número do pavimento na nomenclatura (0 = térreo, 1 = superior…): dá a centena dos nomes (PAR001, PAR101) */
  num?: number;
  /** altura das paredes do pavimento (cm): vazia = a parede para na laje que apoia (pedido do dono, 28/11/2026) */
  h?: Cm | null;
  walls: ParedeL[]; openings: AberturaL[]; slabs: LajeL[]; beams: VigaL[]; stairs: EscadaL[]; grout: GrauteL[]; pillars: PilarL[];
  niveis: NivelL[];
  /** limites de ambiente sem parede (opcional: arquivos antigos não têm) */
  barras?: BarraL[];
}

export type TipoElemento = 'parede' | 'abertura' | 'laje' | 'viga' | 'escada' | 'graute' | 'pilar' | 'barra';
/** lista do pavimento onde fica cada tipo de elemento */
export const LISTA_DO_TIPO: Record<TipoElemento, keyof Omit<PavimentoL, 'id' | 'name' | 'repeat' | 'niveis'>> = {
  parede: 'walls', abertura: 'openings', laje: 'slabs', viga: 'beams', escada: 'stairs', graute: 'grout', pilar: 'pillars', barra: 'barras'
};

// ---------------------------------------------------------------------------------------------------------------
// geometria básica

export const horizontal = (w: Seg): boolean => w.y1 === w.y2;
export const comprimento = (w: Seg): Cm => Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1);
/** módulo da modulação: menor bloco ativo (sem compensadores) + junta (M = 15 cm na família 29) */
export const modulo = (C: ConfigLancamento): Cm => moduleOf(C);
/** altura de fiada: bloco + junta (20 cm no bloco de 19) */
export const alturaFiada = (C: ConfigLancamento): Cm => C.bh + C.joint;
/** sem bloco especial (T de 44 ou L), vãos com número ímpar de meios-blocos geram junta a prumo sobre o vão */
const vaoPar = (C: ConfigLancamento): boolean => !C.blocks.some(b => b.active && b.kind === 'especial');

/** próximo nome livre com o prefixo: P1, P2… (continua do maior número já usado) */
export function proximoNome(lista: {name?: string}[], prefixo: string): string {
  const re = new RegExp('^' + prefixo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\d+)$');
  let n = 0;
  for (const o of lista) { const m = re.exec(o.name ?? ''); if (m) n = Math.max(n, +m[1]!); }
  return prefixo + (n + 1);
}

/**
 * Nomenclatura por pavimento (padrão do escritório): prefixo + centena do pavimento + sequência de dois dígitos.
 * Térreo (num 0): PAR001, V001, L001; superior (num 1): PAR101, V101, L101; 2º superior: PAR201…
 */
export const PREFIXOS = {parede: 'PAR', viga: 'V', laje: 'L', escada: 'LE', pilar: 'P', barra: 'BR'} as const;
const LISTAS_NOMEADAS: [keyof PavimentoL, string][] = [['walls', PREFIXOS.parede], ['beams', PREFIXOS.viga], ['slabs', PREFIXOS.laje], ['stairs', PREFIXOS.escada], ['pillars', PREFIXOS.pilar]];
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** próximo nome do pavimento num com o prefixo (continua da maior sequência já usada naquela centena) */
export function nomePorPavimento(lista: {name?: string}[], prefixo: string, num = 0): string {
  const re = new RegExp('^' + escapar(prefixo) + '(\\d{3})$');
  let n = 0;
  for (const o of lista) { const m = re.exec(o.name ?? ''); if (m && Math.floor(+m[1]! / 100) === num) n = Math.max(n, +m[1]! % 100); }
  return prefixo + String(num * 100 + n + 1).padStart(3, '0');
}
/** troca a centena dos nomes no padrão (PAR003 → PAR103) ao copiar ou reordenar pavimentos; os outros nomes ficam */
export function trocarCentena(pav: PavimentoL, num: number): void {
  for (const [k, pre] of LISTAS_NOMEADAS) for (const o of pav[k] as {name: string}[]) {
    const m = new RegExp('^' + escapar(pre) + '\\d(\\d\\d)$').exec(o.name);
    if (m) o.name = pre + num + m[1];
  }
}
/** número de cada pavimento pela ordem da lista (0 = o de baixo) e centena dos nomes acertada */
export function numerarPavimentos(S: {floors: PavimentoL[]}): void {
  S.floors.forEach((f, i) => { f.num = i; trocarCentena(f, i); });
}
/**
 * Renomeia todos os elementos do pavimento no padrão, pela posição: horizontais de cima para baixo e da esquerda
 * para a direita, depois as verticais da esquerda para a direita e de cima para baixo.
 */
export function renomearPorPavimento(pav: PavimentoL, num = pav.num ?? 0): void {
  const chave = (o: {x1?: number; y1?: number; x2?: number; y2?: number; x?: number; y?: number}): [number, number, number] => {
    if (o.x1 == null) return [0, o.y!, o.x!];
    const hz = o.y1 === o.y2;
    return hz ? [0, Math.min(o.y1!, o.y2!), Math.min(o.x1!, o.x2!)] : [1, Math.min(o.x1!, o.x2!), Math.min(o.y1!, o.y2!)];
  };
  const cmp = (a: [number, number, number], b: [number, number, number]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  for (const [k, pre] of LISTAS_NOMEADAS) {
    const lista = [...(pav[k] as any[])].sort((a, b) => cmp(chave(a), chave(b)));
    lista.forEach((o, i) => { o.name = pre + String(num * 100 + i + 1).padStart(3, '0'); });
  }
}

/** posição de um ponto ao longo da parede, medida do nó inicial (esquerda ou topo) */
export const posicaoNaParede = (w: Seg, p: Ponto): Cm => horizontal(w) ? p.x - w.x1 : p.y - w.y1;
/** ponto da parede na posição `a` ao longo do eixo */
export const pontoDaParede = (w: Seg, a: Cm): Ponto => horizontal(w) ? {x: w.x1 + a, y: w.y1} : {x: w.x1, y: w.y1 + a};

/** distância do ponto ao eixo da parede (segmento) */
export function distanciaAoEixo(w: Seg, p: Ponto): Cm {
  const hz = horizontal(w), x0 = Math.min(w.x1, w.x2), x1 = Math.max(w.x1, w.x2), y0 = Math.min(w.y1, w.y2), y1 = Math.max(w.y1, w.y2);
  const u = hz ? Math.max(x0, Math.min(x1, p.x)) : w.x1, v = hz ? w.y1 : Math.max(y0, Math.min(y1, p.y));
  return Math.hypot(p.x - u, p.y - v);
}
/** parede cuja faixa de espessura (mais `folga`) contém o ponto; a mais próxima */
export function paredeEm(paredes: ParedeL[], C: ConfigLancamento, p: Ponto, folga: Cm): ParedeL | null {
  let melhor: ParedeL | null = null, md = Infinity;
  for (const w of paredes) {
    const d = distanciaAoEixo(w, p);
    if (d <= (w.t ?? C.t) / 2 + folga && d < md) { md = d; melhor = w; }
  }
  return melhor;
}

// ---------------------------------------------------------------------------------------------------------------
// encaixe do cursor

export interface ReferenciasEncaixe { pontos: Ponto[]; eixosX: Cm[]; eixosY: Cm[]; }
/** pontas das paredes (e vigas) e os alinhamentos dos eixos delas, para o cursor se prender */
export function referenciasDeEncaixe(segs: Seg[]): ReferenciasEncaixe {
  const pontos: Ponto[] = [], xs = new Set<Cm>(), ys = new Set<Cm>();
  for (const s of segs) for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]] as const) { pontos.push({x, y}); xs.add(x); ys.add(y); }
  return {pontos, eixosX: [...xs], eixosY: [...ys]};
}
export type TipoEncaixe = 'ponta' | 'alinhamento' | 'malha';
/**
 * Prende o cursor: primeiro numa ponta de parede a até `tol`; senão, cada coordenada no alinhamento de um eixo
 * a até `tol` ou na malha de `malha` cm (a malha da família: 15 cm na 29, 20 cm na 39). Com `malha` = 0 (encaixe na
 * malha desligado, pedido do dono de 28/11/2026), a coordenada livre fica a 0,1 cm.
 */
export function encaixar(p: Ponto, ref: ReferenciasEncaixe, tol: Cm, malha: Cm): Ponto & {tipo: TipoEncaixe} {
  let best: Ponto | null = null, bd = tol;
  for (const q of ref.pontos) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= bd) { bd = d; best = q; } }
  if (best) return {x: best.x, y: best.y, tipo: 'ponta'};
  const perto = (v: Cm, eixos: Cm[]): Cm | null => { let m: Cm | null = null, md = tol; for (const e of eixos) { const d = Math.abs(e - v); if (d <= md) { md = d; m = e; } } return m; };
  const ax = perto(p.x, ref.eixosX), ay = perto(p.y, ref.eixosY);
  const solto = (v: Cm) => malha > 0 ? Math.round(v / malha) * malha : Math.round(v * 10) / 10;
  return {x: ax ?? solto(p.x), y: ay ?? solto(p.y), tipo: ax != null || ay != null ? 'alinhamento' : 'malha'};
}
/**
 * Comprimento digitado no lançamento de paredes, barras, vigas e baldrames (pedido do dono, 28/11/2026): o fim do
 * trecho fica a `L` cm do início, na direção horizontal ou vertical em que está o cursor (a maior componente, como em
 * `ortogonal`) e no sentido dele. Cursor sobre o início: segue para +x. Ex.: início (100, 50), cursor (90, 300),
 * L = 250 → (100, 300).
 */
export function pontoPeloComprimento(a: Ponto, cursor: Ponto, L: Cm): Ponto {
  const dx = cursor.x - a.x, dy = cursor.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return {x: a.x + (dx < 0 ? -L : L), y: a.y};
  return {x: a.x, y: a.y + (dy < 0 ? -L : L)};
}
/**
 * Lançamento por quadrante (pedido do dono de 12/11/2026): o ponto
 * é a referência deslocada (dx, dy) para o lado do quadrante em que está o cursor. Com a referência no canto da face
 * de uma parede e dx = dy = t/2, o ponto cai no cruzamento dos eixos das duas paredes que se encontram ali.
 * O cursor exatamente sobre a linha da referência conta como lado positivo.
 */
export function pontoNoQuadrante(ref: Ponto, cursor: Ponto, dx: Cm, dy: Cm): Ponto & {sx: 1 | -1; sy: 1 | -1} {
  const sx = cursor.x < ref.x ? -1 : 1, sy = cursor.y < ref.y ? -1 : 1;
  const r = (v: number) => Math.round(v * 100) / 100;
  return {x: r(ref.x + sx * Math.abs(dx)), y: r(ref.y + sy * Math.abs(dy)), sx, sy};
}
/** paredes e vigas só horizontais ou verticais: mantém a maior componente a partir de `a` */
export const ortogonal = (a: Ponto, p: Ponto): Ponto => Math.abs(p.x - a.x) >= Math.abs(p.y - a.y) ? {x: p.x, y: a.y} : {x: a.x, y: p.y};

// ---------------------------------------------------------------------------------------------------------------
// criação (valores padrão modulados)

/**
 * Parede de `a` a `b` (já ortogonais); null se tiver comprimento zero ou for inclinada.
 * Lançada num nível intermediário, sobe só até ele (h = z do nível).
 */
export function novaParede(pav: PavimentoL, a: Ponto, b: Ponto, kind: 'estrutural' | 'vedacao', id: string, nivel?: NivelL | null): ParedeL | null {
  if ((a.x !== b.x && a.y !== b.y) || (a.x === b.x && a.y === b.y)) return null;
  const w: ParedeL = normWall({id, name: nomePorPavimento(pav.walls, PREFIXOS.parede, pav.num ?? 0), x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind, t: null, h: null});
  if (nivel) { w.h = nivel.z; w.nv = nivel.id; }
  return w;
}
/**
 * Viga aérea de `a` a `b`: b = espessura da parede, h ≈ 40 cm em fiadas inteiras (2 fiadas de 20 = 40).
 * Num nível intermediário, o topo fica no nível (viga a meia altura).
 */
export function novaViga(pav: PavimentoL, a: Ponto, b: Ponto, C: ConfigLancamento, id: string, nivel?: NivelL | null): VigaL | null {
  if ((a.x !== b.x && a.y !== b.y) || (a.x === b.x && a.y === b.y)) return null;
  const v: VigaL = normWall({id, name: nomePorPavimento(pav.beams, PREFIXOS.viga, pav.num ?? 0), x1: a.x, y1: a.y, x2: b.x, y2: b.y, b: C.t, h: snapMod(40, alturaFiada(C)), top: null, cargas: []});
  if (nivel) { v.top = nivel.z; v.nv = nivel.id; }
  return v;
}
/**
 * Laje pelos cantos opostos (eixos das paredes), 10 cm, face inferior no pé-direito da configuração.
 * Num nível intermediário: patamar (nome LP…), face inferior no nível e sobrecarga de corredor/escada (3 kN/m²).
 */
/** barra (limite de ambiente) entre dois pontos, só horizontal ou vertical */
export function novaBarra(pav: PavimentoL, a: Ponto, b: Ponto, id: string, nivel?: NivelL | null): BarraL | null {
  if ((a.x !== b.x && a.y !== b.y) || (a.x === b.x && a.y === b.y)) return null;
  const r = normWall({id, name: nomePorPavimento(pav.barras ?? [], PREFIXOS.barra, pav.num ?? 0), x1: a.x, y1: a.y, x2: b.x, y2: b.y}) as BarraL;
  return nivel ? {...r, nv: nivel.id} : r;
}

/** resultado da busca do ambiente sob o clique */
export interface RetLaje { x1: Cm; y1: Cm; x2: Cm; y2: Cm; }
/** ambiente retangular (ret), não retangular dividido em retângulos (partes) ou aberto */
export type AmbienteLaje = {ret: RetLaje} | {erro: 'nao-retangular'; partes: RetLaje[]} | {erro: 'aberto'};
/**
 * Ambiente que contém o ponto p, para lançar a laje com um clique (pedido do dono, 12/11/2026): região fechada pelos
 * eixos das paredes estruturais, das vigas e das barras do pavimento (no nível intermediário ativo, só os elementos
 * dele). Paredes de vedação não limitam: a laje passa sobre elas. As linhas são horizontais ou verticais, então a
 * planta se divide numa malha pelas coordenadas das pontas; a busca anda pelas células sem atravessar linhas. Se sair
 * da malha, o ambiente está aberto. Se as células não formarem um retângulo (ambiente em L, em T…), o ambiente é
 * dividido em retângulos (a laje do programa é retangular): faixas verticais ou horizontais, a que der menos lajes e,
 * empatando, a de menor perímetro total (menos borda sem apoio na ligação entre elas).
 */
export function ambienteEm(pav: PavimentoL, p: Ponto, nivel?: NivelL | null): AmbienteLaje {
  const doNivel = (o: {nv?: string}) => (nivel ? o.nv === nivel.id : !o.nv);
  const segs: Seg[] = [...pav.walls.filter(w => w.kind !== 'vedacao' && doNivel(w)), ...pav.beams.filter(doNivel), ...(pav.barras ?? []).filter(doNivel)]
    .map(o => ({x1: Math.min(o.x1, o.x2), y1: Math.min(o.y1, o.y2), x2: Math.max(o.x1, o.x2), y2: Math.max(o.y1, o.y2)}));
  const xs = [...new Set(segs.flatMap(g => [g.x1, g.x2]))].sort((a, b) => a - b), ys = [...new Set(segs.flatMap(g => [g.y1, g.y2]))].sort((a, b) => a - b);
  // clique exatamente sobre uma coordenada da malha: fica na célula seguinte
  const ci = xs.findIndex((x, i) => i < xs.length - 1 && p.x >= x && p.x < xs[i + 1]!), cj = ys.findIndex((y, j) => j < ys.length - 1 && p.y >= y && p.y < ys[j + 1]!);
  if (ci < 0 || cj < 0) return {erro: 'aberto'};
  const E = 1e-6;
  // linha vertical em x cobrindo [y0, y1] / horizontal em y cobrindo [x0, x1]
  const muroV = (x: number, y0: number, y1: number) => segs.some(g => g.x1 === g.x2 && Math.abs(g.x1 - x) < E && g.y1 <= y0 + E && g.y2 >= y1 - E);
  const muroH = (y: number, x0: number, x1: number) => segs.some(g => g.y1 === g.y2 && Math.abs(g.y1 - y) < E && g.x1 <= x0 + E && g.x2 >= x1 - E);
  const nx = xs.length - 1, ny = ys.length - 1, visto = new Set<number>(), fila: [number, number][] = [[ci, cj]];
  visto.add(ci * ny + cj);
  while (fila.length) {
    const [i, j] = fila.pop()!;
    const vizinhos: [number, number, boolean][] = [
      [i - 1, j, muroV(xs[i]!, ys[j]!, ys[j + 1]!)], [i + 1, j, muroV(xs[i + 1]!, ys[j]!, ys[j + 1]!)],
      [i, j - 1, muroH(ys[j]!, xs[i]!, xs[i + 1]!)], [i, j + 1, muroH(ys[j + 1]!, xs[i]!, xs[i + 1]!)]];
    for (const [a, b, fechado] of vizinhos) {
      if (fechado) continue;
      if (a < 0 || b < 0 || a >= nx || b >= ny) return {erro: 'aberto'};
      if (!visto.has(a * ny + b)) { visto.add(a * ny + b); fila.push([a, b]); }
    }
  }
  const cel = [...visto].map(k => [Math.floor(k / ny), k % ny] as const);
  const i0 = Math.min(...cel.map(c => c[0])), i1 = Math.max(...cel.map(c => c[0])), j0 = Math.min(...cel.map(c => c[1])), j1 = Math.max(...cel.map(c => c[1]));
  if (cel.length !== (i1 - i0 + 1) * (j1 - j0 + 1)) return {erro: 'nao-retangular', partes: dividirEmRetangulos(cel, xs, ys)};
  return {ret: {x1: xs[i0]!, y1: ys[j0]!, x2: xs[i1 + 1]!, y2: ys[j1 + 1]!}};
}

/**
 * Divide um conjunto de células da malha (i, j) em retângulos: por faixas (trechos contínuos de cada coluna, juntando
 * colunas vizinhas com o mesmo trecho) ou o mesmo por linhas; fica a divisão com menos retângulos e, empatando, a de
 * menor perímetro somado.
 */
function dividirEmRetangulos(cel: readonly (readonly [number, number])[], xs: number[], ys: number[]): RetLaje[] {
  const faixas = (porColuna: boolean): RetLaje[] => {
    const a = (c: readonly [number, number]) => (porColuna ? c[0] : c[1]), b = (c: readonly [number, number]) => (porColuna ? c[1] : c[0]);
    const us = [...new Set(cel.map(a))].sort((p, q) => p - q);
    const runs = new Map<number, [number, number][]>();
    for (const u of us) {
      const vs = cel.filter(c => a(c) === u).map(b).sort((p, q) => p - q), r: [number, number][] = [];
      for (const v of vs) { const last = r[r.length - 1]; if (last && v === last[1] + 1) last[1] = v; else r.push([v, v]); }
      runs.set(u, r);
    }
    const out: {u0: number; u1: number; v0: number; v1: number}[] = [];
    for (const u of us) for (const [v0, v1] of runs.get(u)!) {
      const prev = out.find(o => o.u1 === u - 1 && o.v0 === v0 && o.v1 === v1);
      if (prev) prev.u1 = u; else out.push({u0: u, u1: u, v0, v1});
    }
    return out.map(o => porColuna ? {x1: xs[o.u0]!, x2: xs[o.u1 + 1]!, y1: ys[o.v0]!, y2: ys[o.v1 + 1]!} : {x1: xs[o.v0]!, x2: xs[o.v1 + 1]!, y1: ys[o.u0]!, y2: ys[o.u1 + 1]!});
  };
  const per = (rs: RetLaje[]) => rs.reduce((t, r) => t + 2 * (r.x2 - r.x1 + r.y2 - r.y1), 0);
  const v = faixas(true), h = faixas(false);
  return h.length < v.length || (h.length === v.length && per(h) < per(v)) ? h : v;
}

export function novaLaje(pav: PavimentoL, a: Ponto, b: Ponto, C: ConfigLancamento, id: string, nivel?: NivelL | null): LajeL | null {
  if (a.x === b.x || a.y === b.y) return null;
  const base = {id, x1: a.x, y1: a.y, x2: b.x, y2: b.y, esp: 10, tipo: 'macica', g: null, q: null, dir: 'bi', pp: null};
  return normRect(nivel
    ? {...base, name: nomePorPavimento(pav.slabs, PREFIXOS.laje, pav.num ?? 0), level: nivel.z, nv: nivel.id, uso: 'corr'}
    : {...base, name: nomePorPavimento(pav.slabs, PREFIXOS.laje, pav.num ?? 0), level: C.wallH, uso: ''});
}
/**
 * Escada pelos cantos opostos: sobe no sentido do lado maior, do piso até o piso de cima (pé-direito + 10).
 * Num nível intermediário, chega ao piso do patamar (z + 10).
 */
export function novaEscada(pav: PavimentoL, a: Ponto, b: Ponto, C: ConfigLancamento, id: string, nivel?: NivelL | null): EscadaL | null {
  if (a.x === b.x || a.y === b.y) return null;
  const r = normRect({x1: a.x, y1: a.y, x2: b.x, y2: b.y});
  const e: EscadaL = {id, name: nomePorPavimento(pav.stairs, PREFIXOS.escada, pav.num ?? 0), ...r, dir: r.x2 - r.x1 >= r.y2 - r.y1 ? '+x' : '+y', base: 0, top: C.wallH + 10, esp: 12};
  if (nivel) { e.top = nivel.z + 10; e.nv = nivel.id; }
  return e;
}
/**
 * Abertura centrada em `at`, já modulada (protótipo, addOpening):
 * largura = 90 (porta) ou 120 (janela) arredondada ao módulo (ou a 2M sem bloco especial) + 1 junta;
 * início na malha de juntas (face do nó + k·M); porta com 0 de peitoril e topo em 220 (11 fiadas de 20);
 * janela com peitoril em 100 (5 fiadas) e o mesmo topo.
 */
export function novaAbertura(C: ConfigLancamento, w: ParedeL, tipo: 'porta' | 'janela', at: Cm | null, id: string): AberturaL {
  const M = modulo(C), ch = alturaFiada(C), L = comprimento(w);
  const largura = snapMod(tipo === 'porta' ? 90 : 120, vaoPar(C) ? 2 * M : M) + C.joint;
  const pos = inicioModulado(C, w, largura, at ?? L / 2);
  const topo = snapMod(212, ch), sill = tipo === 'porta' ? 0 : snapMod(100, ch);
  return {id, wallId: w.id, type: tipo, pos, w: largura, sill, h: topo - sill};
}
/** medidas escolhidas antes de lançar a abertura (vazio = padrão modulado de novaAbertura) */
export interface MedidasAbertura { w?: Cm | null; h?: Cm | null; sill?: Cm | null; }
/** largura, altura e peitoril padrão de cada tipo (os de novaAbertura), para mostrar como sugestão */
export function medidasPadrao(C: ConfigLancamento, tipo: 'porta' | 'janela'): {w: Cm; h: Cm; sill: Cm} {
  const o = novaAbertura(C, {id: '', name: '', kind: 'estrutural', t: null, h: null, x1: 0, y1: 0, x2: 10000, y2: 0} as ParedeL, tipo, null, '');
  return {w: o.w, h: o.h, sill: o.sill};
}
/**
 * Abertura lançada pela ponta (pedido do dono de 12/11/2026): o primeiro clique marca uma ponta do
 * vão (posição `ponta` ao longo do eixo) e o segundo, o sentido em que ele segue (+1 para o fim da parede, −1 para o
 * início). A ponta cai na malha de juntas (face do nó + k·M), como em inicioModulado, e o vão fica dentro da parede.
 * Largura, altura e peitoril vêm das medidas escolhidas antes; sem elas, os padrões de novaAbertura. Com peitoril e sem
 * altura, o topo padrão é mantido (altura = topo − peitoril).
 * Com `modular` = false (malha desligada, pedido do dono de 29/11/2026), a ponta fica onde foi clicada (a 0,1 cm),
 * só limitada para o vão caber na parede.
 */
export function aberturaPelaPonta(C: ConfigLancamento, w: ParedeL, tipo: 'porta' | 'janela', ponta: Cm, sentido: 1 | -1, m: MedidasAbertura, id: string, modular = true): AberturaL {
  const pad = medidasPadrao(C, tipo), M = modulo(C), t = w.t ?? C.t, L = comprimento(w);
  const largura = m.w != null && m.w > 0 ? m.w : pad.w;
  const sill = tipo === 'porta' ? 0 : m.sill != null && m.sill >= 0 ? m.sill : pad.sill;
  const h = m.h != null && m.h > 0 ? m.h : pad.h + pad.sill - sill;
  const ini = sentido > 0 ? ponta : ponta - largura;
  const base = modular ? snapMod(ini - t / 2, M) + t / 2 : Math.round(ini * 10) / 10;
  const pos = Math.max(t / 2, Math.min(base, L - largura - t / 2));
  return {id, wallId: w.id, type: tipo, pos, w: largura, sill, h};
}
/**
 * Início de um vão de largura `largura` com o centro perto de `centro`: na malha de juntas (face do nó + k·M)
 * e dentro da parede, a meia espessura das pontas (protótipo, addOpening).
 */
export function inicioModulado(C: ConfigLancamento, w: ParedeL, largura: Cm, centro: Cm): Cm {
  const M = modulo(C), t = w.t ?? C.t, L = comprimento(w);
  const pos = snapMod(centro - largura / 2 - t / 2, M) + t / 2;
  return Math.max(t / 2, Math.min(pos, L - largura - t / 2));
}
/** ponto de graute com a barra padrão, no múltiplo de M mais próximo de `at` (protótipo, addGrout) */
export function novoPontoGraute(C: ConfigLancamento, w: ParedeL, at: Cm | null, id: string): GrauteL {
  const L = comprimento(w);
  return {id, wallId: w.id, type: 'ponto', pos: Math.max(0, Math.min(L, snapMod(at ?? L / 2, modulo(C)))), bar: C.barra};
}
/**
 * Pilar no ponto `p` (só modulação; não é dimensionado). Num encontro ou ponta: t × t.
 * No meio de uma parede: t × (t + M), centrado na malha para as faces caírem nas juntas (protótipo, ferramenta P).
 */
export function novoPilar(pav: PavimentoL, C: ConfigLancamento, p: Ponto, w: ParedeL | null, id: string): PilarL {
  const t = w?.t ?? C.t, M = modulo(C);
  let c = p, bx = t, by = t;
  const naPonta = w && ((p.x === w.x1 && p.y === w.y1) || (p.x === w.x2 && p.y === w.y2));
  if (w && !naPonta) {
    const a = posicaoNaParede(w, p), meio = snapMod(a - M / 2, M) + M / 2;
    c = pontoDaParede(w, meio);
    if (horizontal(w)) bx = t + M; else by = t + M;
  }
  return {id, name: nomePorPavimento(pav.pillars, PREFIXOS.pilar, pav.num ?? 0), x: c.x, y: c.y, bx, by, mat: 'concreto', base: 0, top: null};
}

// ---------------------------------------------------------------------------------------------------------------
// ajustes à modulação

/**
 * "Ajustar à modulação" de um vão (protótipo): início na malha (t/2 + k·M), largura k·M + junta
 * (k par sem bloco especial), peitoril e topo em fiadas inteiras.
 */
export function ajustarAbertura(C: ConfigLancamento, t: Cm, o: {pos: Cm; w: Cm; sill: Cm; h: Cm}): {pos: Cm; w: Cm; sill: Cm; h: Cm} {
  const M = modulo(C), ch = alturaFiada(C);
  const pos = snapMod(o.pos - t / 2, M) + t / 2;
  const w = (vaoPar(C) ? Math.max(2 * M, Math.round((o.w - C.joint) / (2 * M)) * 2 * M) : Math.max(M, snapMod(o.w - C.joint, M))) + C.joint;
  const topo = Math.max(ch, snapMod(o.sill + o.h, ch)), sill = snapMod(o.sill, ch);
  return {pos, w, sill, h: Math.max(ch, topo - sill)};
}
/**
 * "Ajustar à modulação" de um pilar (protótipo): em cada direção onde ele interrompe uma parede, a dimensão
 * vira t + k·M e o centro vai para a malha da parede, para as faces caírem nas juntas.
 */
export function ajustarPilar(M: Cm, pl: {x: Cm; y: Cm; bx: Cm; by: Cm}, lh: {x1: Cm; t: Cm} | null, lv: {y1: Cm; t: Cm} | null): {x: Cm; y: Cm; bx: Cm; by: Cm} {
  const r = {x: pl.x, y: pl.y, bx: pl.bx, by: pl.by};
  if (lh) { r.bx = lh.t + Math.max(0, Math.round((r.bx - lh.t) / M)) * M; const off = (r.bx - lh.t) / 2; r.x = lh.x1 + snapMod(r.x - lh.x1 - off, M) + off; }
  if (lv) { r.by = lv.t + Math.max(0, Math.round((r.by - lv.t) / M)) * M; const off = (r.by - lv.t) / 2; r.y = lv.y1 + snapMod(r.y - lv.y1 - off, M) + off; }
  return r;
}

// ---------------------------------------------------------------------------------------------------------------
// edição (alteram o pavimento recebido)

const quase = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
const entre = (v: number, a: number, b: number): boolean => v >= Math.min(a, b) - 1e-6 && v <= Math.max(a, b) + 1e-6;

/**
 * Desloca a parede `id` na direção perpendicular ao eixo (`d` em cm: +y para a horizontal, +x para a vertical).
 * Acompanham o movimento: as pontas das paredes perpendiculares que encostam no eixo dela, as bordas de lajes e
 * escadas que estão sobre o eixo, as pontas de vigas sobre o eixo e os pilares centrados nele. Aberturas e graute
 * ficam na mesma posição ao longo da parede. Altera `pav`.
 */
export function moverParede(pav: PavimentoL, id: string, d: Cm): boolean {
  const w = pav.walls.find(x => x.id === id);
  if (!w || d === 0) return false;
  const hz = horizontal(w), eixo = hz ? w.y1 : w.x1, a0 = hz ? w.x1 : w.y1, a1 = hz ? w.x2 : w.y2;
  // ponto (x, y) sobre o eixo antigo e dentro do trecho
  const sobre = (x: number, y: number): boolean => hz ? quase(y, eixo) && entre(x, a0, a1) : quase(x, eixo) && entre(y, a0, a1);
  const desloca = (o: Seg, k: 1 | 2): void => { if (hz) o[k === 1 ? 'y1' : 'y2'] += d; else o[k === 1 ? 'x1' : 'x2'] += d; };
  for (const o of pav.walls) {
    if (o === w) continue;
    if (horizontal(o) === hz) continue; // colineares e paralelas ficam
    if (sobre(o.x1, o.y1)) desloca(o, 1);
    if (sobre(o.x2, o.y2)) desloca(o, 2);
    normWall(o);
  }
  for (const b of pav.beams) { if (sobre(b.x1, b.y1)) desloca(b, 1); if (sobre(b.x2, b.y2)) desloca(b, 2); normWall(b); }
  // bordas de retângulos (lajes e escadas) que estão sobre o eixo e se sobrepõem ao trecho
  for (const r of [...pav.slabs, ...pav.stairs] as Seg[]) {
    const lo = hz ? r.x1 : r.y1, hi = hz ? r.x2 : r.y2;
    if (Math.min(hi, Math.max(a0, a1)) - Math.max(lo, Math.min(a0, a1)) <= 1e-6) continue;
    if (hz) { if (quase(r.y1, eixo)) r.y1 += d; if (quase(r.y2, eixo)) r.y2 += d; }
    else { if (quase(r.x1, eixo)) r.x1 += d; if (quase(r.x2, eixo)) r.x2 += d; }
    normRect(r);
  }
  for (const p of pav.pillars) if (sobre(p.x, p.y)) { if (hz) p.y += d; else p.x += d; }
  if (hz) { w.y1 += d; w.y2 += d; } else { w.x1 += d; w.x2 += d; }
  removerDegenerados(pav);
  return true;
}

/**
 * Leva a ponta `k` (1 = inicial, 2 = final) da parede para a coordenada `v` ao longo do eixo (x na horizontal,
 * y na vertical). Aberturas e graute ficam no mesmo lugar da planta (ao mover a ponta inicial, as posições, que
 * são medidas a partir dela, são corrigidas). Recusa (false) se a parede ficar com menos de 1 cm. Altera `pav`.
 */
export function moverPonta(pav: PavimentoL, id: string, k: 1 | 2, v: Cm): boolean {
  const w = pav.walls.find(x => x.id === id);
  if (!w) return false;
  const hz = horizontal(w), outra = k === 1 ? (hz ? w.x2 : w.y2) : (hz ? w.x1 : w.y1);
  if (k === 1 ? v > outra - 1 : v < outra + 1) return false;
  if (k === 1) {
    const delta = v - (hz ? w.x1 : w.y1);
    for (const o of pav.openings) if (o.wallId === id) o.pos -= delta;
    for (const g of pav.grout) if (g.wallId === id) g.pos -= delta;
    if (hz) w.x1 = v; else w.y1 = v;
  } else if (hz) w.x2 = v; else w.y2 = v;
  return true;
}

/** move a ponta `k` de um segmento (viga, baldrame) para o ponto `p`, mantendo-o ortogonal. Altera `s`. */
export function moverPontaOrtogonal(s: Seg, k: 1 | 2, p: Ponto): boolean {
  const fixo = k === 1 ? {x: s.x2, y: s.y2} : {x: s.x1, y: s.y1}, q = ortogonal(fixo, p);
  if (q.x === fixo.x && q.y === fixo.y) return false;
  if (k === 1) { s.x1 = q.x; s.y1 = q.y; } else { s.x2 = q.x; s.y2 = q.y; }
  normWall(s);
  return true;
}
/** move a ponta `k` de uma viga para o ponto `p`, mantendo-a ortogonal. Altera `pav`. */
export function moverPontaViga(pav: PavimentoL, id: string, k: 1 | 2, p: Ponto): boolean {
  const b = pav.beams.find(x => x.id === id);
  return b ? moverPontaOrtogonal(b, k, p) : false;
}

/** canto de um retângulo (laje ou escada): 0 = (x1, y1), 1 = (x2, y1), 2 = (x2, y2), 3 = (x1, y2) */
export function moverCanto(r: Seg, canto: 0 | 1 | 2 | 3, p: Ponto): boolean {
  const n = {...r};
  if (canto === 0 || canto === 3) n.x1 = p.x; else n.x2 = p.x;
  if (canto === 0 || canto === 1) n.y1 = p.y; else n.y2 = p.y;
  if (n.x1 === n.x2 || n.y1 === n.y2) return false;
  Object.assign(r, normRect(n));
  return true;
}
/** translada um retângulo ou segmento */
export function transladar(s: Seg, dx: Cm, dy: Cm): void { s.x1 += dx; s.x2 += dx; s.y1 += dy; s.y2 += dy; }

/** exclui um elemento; a parede leva junto as aberturas e o graute dela. Altera `pav`. */
export function excluirElemento(pav: PavimentoL, tipo: TipoElemento, id: string): boolean {
  const k = LISTA_DO_TIPO[tipo], lista = (pav[k] ?? []) as {id: string}[], n = lista.length;
  (pav[k] as {id: string}[]) = lista.filter(o => o.id !== id);
  if (tipo === 'parede') limparOrfaos(pav);
  return (pav[k] as unknown[]).length < n;
}
/** aberturas e graute de paredes que não existem mais */
export function limparOrfaos(pav: PavimentoL): void {
  const ids = new Set(pav.walls.map(w => w.id));
  pav.openings = pav.openings.filter(o => ids.has(o.wallId));
  pav.grout = pav.grout.filter(g => ids.has(g.wallId));
}
/** paredes e vigas que ficaram com comprimento zero depois de uma edição */
function removerDegenerados(pav: PavimentoL): void {
  pav.walls = pav.walls.filter(w => comprimento(w) > 0);
  pav.beams = pav.beams.filter(b => comprimento(b) > 0);
  pav.slabs = pav.slabs.filter(s => s.x1 !== s.x2 && s.y1 !== s.y2);
  pav.stairs = pav.stairs.filter(s => s.x1 !== s.x2 && s.y1 !== s.y2);
  limparOrfaos(pav);
}

// ---------------------------------------------------------------------------------------------------------------
// níveis intermediários (patamares de escada, lajes rebaixadas, vigas a meia altura) — protótipo, ui.js

/** altura de um nível: em fiadas inteiras, no mínimo uma fiada (a cinta de apoio fica numa fiada de canaleta) */
export const alturaDeNivel = (C: ConfigLancamento, z: Cm): Cm => { const ch = alturaFiada(C); return Math.max(ch, Math.round(z / ch) * ch); };
/** nível novo à meia altura do pé-direito (140 com 280 e fiada de 20), descendo uma fiada se já houver nível ali */
export function novoNivel(pav: PavimentoL, C: ConfigLancamento, id: string): NivelL {
  const ch = alturaFiada(C), usados = new Set(pav.niveis.map(n => n.z));
  let z = Math.round(C.wallH / 2 / ch) * ch;
  while (usados.has(z) && z > ch) z -= ch;
  return {id, name: proximoNome(pav.niveis, 'Patamar '), z};
}
/** campo de altura ligado ao nível em cada tipo: laje.level, viga.top, parede.h */
const CAMPO_NIVEL = {laje: 'level', viga: 'top', parede: 'h'} as const;
/**
 * Liga (ou desliga, com `nivel` null) um elemento a um nível: a altura dele passa a ser a do nível.
 * Desligado, volta ao padrão do pavimento (laje no pé-direito, viga e parede automáticas). Altera `o`.
 */
export function vincularNivel(o: {nv?: string; [k: string]: unknown}, tipo: 'laje' | 'viga' | 'parede', nivel: NivelL | null, C: ConfigLancamento): void {
  const campo = CAMPO_NIVEL[tipo];
  if (nivel) { o.nv = nivel.id; o[campo] = nivel.z; }
  else { delete o.nv; o[campo] = tipo === 'laje' ? C.wallH : null; }
}
/**
 * Muda a altura de um nível (arredondada à fiada) e leva junto o que está ligado a ele: lajes, vigas, paredes
 * e a chegada das escadas (mesmo deslocamento). Altera `pav`.
 */
export function definirAlturaNivel(pav: PavimentoL, C: ConfigLancamento, id: string, z: Cm): void {
  const n = pav.niveis.find(x => x.id === id); if (!n) return;
  const novo = alturaDeNivel(C, z), d = novo - n.z;
  n.z = novo;
  for (const o of pav.slabs) if (o.nv === id) o.level = novo;
  for (const o of pav.beams) if (o.nv === id) o.top = novo;
  for (const o of pav.walls) if (o.nv === id) o.h = novo;
  for (const o of pav.stairs) if (o.nv === id) o.top += d;
}
/** exclui o nível; os elementos dele ficam na mesma altura, sem o vínculo. Altera `pav`. */
export function excluirNivel(pav: PavimentoL, id: string): void {
  pav.niveis = pav.niveis.filter(n => n.id !== id);
  for (const lista of [pav.slabs, pav.beams, pav.walls, pav.stairs] as {nv?: string}[][]) for (const o of lista) if (o.nv === id) delete o.nv;
}

// ---------------------------------------------------------------------------------------------------------------
// pavimentos e projeto

/** cópia de um pavimento com ids novos (aberturas, graute e níveis remapeados) — protótipo, cloneFloor */
export function copiarPavimento(f: PavimentoL, nome: string, novoId: () => string): PavimentoL {
  const idm = new Map<string, string>(), nm = new Map<string, string>();
  const walls = f.walls.map(w => { const id = novoId(); idm.set(w.id, id); return {...w, id}; });
  const niveis = (f.niveis ?? []).map(n => { const id = novoId(); nm.set(n.id, id); return {...n, id}; });
  const comNivel = <T extends object>(o: T): T => { const nv = (o as {nv?: unknown}).nv; return typeof nv === 'string' ? {...o, nv: nm.get(nv)} : o; };
  return {
    id: novoId(), name: nome, repeat: 1, niveis, ...(f.h != null ? {h: f.h} : {}),
    walls: walls.map(comNivel),
    openings: f.openings.map(o => ({...o, id: novoId(), wallId: idm.get(o.wallId) ?? o.wallId})),
    grout: f.grout.map(g => ({...g, id: novoId(), wallId: idm.get(g.wallId) ?? g.wallId})),
    slabs: f.slabs.map(o => comNivel({...o, id: novoId()})),
    ...(f.barras?.length ? {barras: f.barras.map(o => comNivel({...o, id: novoId()}))} : {}),
    beams: f.beams.map(o => comNivel({...o, id: novoId(), cargas: [...(o.cargas ?? [])]})),
    stairs: f.stairs.map(o => comNivel({...o, id: novoId()})),
    pillars: f.pillars.map(o => ({...o, id: novoId()}))
  };
}
export const pavimentoVazio = (id: string, nome: string): PavimentoL =>
  ({id, name: nome, repeat: 1, walls: [], openings: [], slabs: [], beams: [], stairs: [], grout: [], pillars: [], niveis: []});

/** projeto com a lista de pavimentos e o espelho do pavimento ativo no topo (formato do arquivo) */
export interface ProjetoL { floors: PavimentoL[]; active?: string; [k: string]: unknown; }

/**
 * Aplica uma edição a um pavimento sem tocar no projeto recebido: copia o projeto, chama `fn` com o pavimento
 * da cópia, normaliza (paredes da esquerda para a direita / de cima para baixo, retângulos com x1 < x2,
 * aberturas e graute órfãos removidos) e deixa esse pavimento como ativo, espelhado no topo do projeto
 * (o arquivo guarda o pavimento ativo em `walls`, `openings`… além de `floors`). Devolve a cópia.
 */
export function editarPavimento<P extends ProjetoL>(S: P, pavId: string, fn: (f: PavimentoL, S: P) => void): P {
  const N = JSON.parse(JSON.stringify(S)) as P; // o projeto é JSON puro (é o que vai para o arquivo)
  const f = N.floors.find(x => x.id === pavId) ?? N.floors[0]!;
  fn(f, N);
  f.walls.forEach(w => normWall(w)); f.beams.forEach(b => normWall(b)); f.slabs.forEach(s => normRect(s)); f.stairs.forEach(s => normRect(s));
  limparOrfaos(f);
  sincronizarAtivo(N, f.id);
  return N;
}
/** torna `pavId` o pavimento ativo e espelha as listas dele no topo do projeto (altera `S`) */
export function sincronizarAtivo(S: ProjetoL, pavId: string): void {
  const f = S.floors.find(x => x.id === pavId) ?? S.floors[0]!;
  S.active = f.id;
  for (const k of FLOOR_KEYS) (S as Record<string, unknown>)[k] = f[k];
}
