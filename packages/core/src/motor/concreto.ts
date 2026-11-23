/**
 * Elementos de concreto armado do motor (NBR 6118:2026): lajes, vigas aéreas, vergas de concreto, escadas e
 * vigas de respaldo/intermediárias, com o quadro de ferros. Convertido de motor/concreto.js (protótipo 0.11.0)
 * para TypeScript estrito, com as mesmas contas na mesma ordem (resultado idêntico, conferido em teste).
 *
 * Unidades internas do motor herdado: cm, kN, kN/cm² (1 MPa = 0,1 kN/cm²), momentos em kN·cm.
 * O arquivo de projeto e os resultados da descida de cargas entram como `any` (tipagem fina numa etapa seguinte).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {fmt} from '../unidades';
import {BARR, dstr} from '../concreto/barras';
import {slabDir, slabLoads, slabPP, supOK, type ApoioLaje, type CargasLaje, type CargasVigaAerea, type EscadaCargas, type ResultadoAlvenaria, type TentativaVerga, type VergaAlvenaria, type LajeMotor, type ParamAlvenaria} from './alvenaria';
import {CAA, PSI_VENTO, barRow, combTxt, crackCheck, hook90, l0t, lbBasic, lbNec, psiOf, skin, steelSummary, stirrupLen, withSplices, type LinhaFerro, type MatMotor, type Psi} from './norma';
import type {Linha, ResultadoPaginacao, VigaParede} from './paginacao';
import type {Escada, Pavimento} from '../tipos';

export {BARR, dstr};

// ---------------------------------------------------------------------------------------------------------------
// tipos

export interface ParamConc { fck: number; fyk: number; caa: string; grupo: string; cLaje: number; cViga: number; alphaF: number; contMacica: boolean; [k: string]: unknown; }
export interface Verificacao { k: string; ok: boolean; txt: string; }
export interface ResFlexao { ok: boolean; x?: number; xd?: number; As?: number; why: string; mesa?: boolean; }
export interface Malha { txt: string; A: number; d: number; s: number; }
export interface Trelica { nome: string; h: number; d: number; A: number; }
type Fissuracao = ReturnType<typeof crackCheck>;
type PsiG = Psi & {g: string};

export const CONC_DEF: ParamConc = {fck: 25, fyk: 500, caa: 'II', grupo: 'res', cLaje: 2.5, cViga: 3.0, alphaF: 1.32, contMacica: true};
/** ρ_mín (Tabela 17.3) */
export const rhoMin = (fck: number): number => (fck <= 30 ? 0.0015 : fck <= 35 ? 0.00164 : fck <= 40 ? 0.00179 : fck <= 45 ? 0.00194 : 0.00208);
/** treliças eletrossoldadas (CA-60): nome, altura, Ø banzo inferior (2 fios) */
export const TRS: Trelica[] = ([
  ['TR 08644', 8, 4.2], ['TR 08645', 8, 5.0], ['TR 12645', 12, 5.0], ['TR 12646', 12, 6.0], ['TR 16745', 16, 5.0],
  ['TR 16746', 16, 6.0], ['TR 20745', 20, 5.0], ['TR 20756', 20, 6.0], ['TR 25856', 25, 6.0]
] as const).map(([nome, h, d]) => ({nome, h, d, A: 2 * Math.PI * d * d / 400}));

// ---------------------------------------------------------------------------------------------------------------
// materiais e seções

/** propriedades do concreto (8.2) e do aço em kN/cm² */
export function mat(P: {fck: number; fyk: number; nbr2026?: unknown}): MatMotor {
  const fck = P.fck, fcd = fck / 1.4 / 10, fyd = P.fyk / 1.15 / 10, fctm = 0.3 * Math.pow(fck, 2 / 3) / 10, fctd = 0.7 * fctm / 1.4;
  const Eci = 5600 * Math.sqrt(fck) / 10, ai = Math.min(1, 0.8 + 0.2 * fck / 80), Ecs = ai * Eci, Es = 21000;
  return {fck, fcd, fyd, fctm, fctd, Ecs, Es, ae: Es / Ecs, rmin: rhoMin(fck), ...(P.nbr2026 === false ? {} : {lb25: true})};
}
/** flexão simples, seção retangular (17.2): Md em kN·cm; b, d em cm */
export function flexRect(Md: number, b: number, d: number, M: MatMotor): ResFlexao {
  const arg = 1 - Md / (0.425 * b * d * d * M.fcd);
  if (arg < 0) return {ok: false, why: 'momento acima da capacidade da seção (aumentar altura)'};
  const x = 1.25 * d * (1 - Math.sqrt(arg)), xd = x / d, As = Md / (M.fyd * (d - 0.4 * x));
  return {ok: xd <= 0.45 + 1e-9, x, xd, As, why: xd > 0.45 ? `x/d = ${fmt(xd)} > 0,45 (aumentar altura)` : ''};
}
/** seção T: mesa bf × hf, alma bw */
export function flexT(Md: number, bf: number, bw: number, _h: number, hf: number, d: number, M: MatMotor): ResFlexao {
  const r = flexRect(Md, bf, d, M);
  if (r.ok && 0.8 * r.x! <= hf) return {...r, mesa: true};
  const Mf = 0.85 * M.fcd * (bf - bw) * hf * (d - hf / 2), As1 = Mf / (M.fyd * (d - hf / 2));
  const r2 = flexRect(Md - Mf, bw, d, M);
  return {...r2, As: As1 + (r2.As || 0), mesa: false};
}
/** inércia no estádio II puro */
export function crackedI(b: number, d: number, As: number, ae: number): {x: number; I: number} {
  const A = ae * As, x = (-A + Math.sqrt(A * A + 2 * b * A * d)) / b;
  return {x, I: b * x * x * x / 3 + A * (d - x) * (d - x)};
}
/** inércia equivalente de Branson (17.3.2.1.1) */
export function branson(Ma: number, Mr: number, Ic: number, III: number): number {
  if (Ma <= Mr) return Ic;
  const r = Math.pow(Mr / Ma, 3);
  return Math.min(Ic, r * Ic + (1 - r) * III);
}
/** barras por metro para uma área As (cm²/m), espaçamento ≤ mín(20; 2h) */
export function mesh(As: number, h: number): Malha {
  const smax = Math.min(20, 2 * h);
  for (const b of BARR.slice(0, 5)) {
    const s = Math.floor(b.A / As * 100);
    if (s >= 10) { const ss = Math.min(s, smax); return {txt: `Ø${dstr(b.d)} c/${ss}`, A: b.A * 100 / ss, d: b.d, s: ss}; }
  }
  const b = BARR[4]!, ss = Math.max(7, Math.floor(b.A / As * 100));
  return {txt: `Ø${dstr(b.d)} c/${ss}`, A: b.A * 100 / ss, d: b.d, s: ss};
}
/** viga biapoiada: forças pontuais + carga uniforme → diagramas. L em cm, F em kN, w em kN/cm */
export function ssBeam(L: number, pts: {a: number; F: number}[], w: number): {R0: number; R1: number; xs: number[]; M: number[]} {
  const R0 = pts.reduce((s, p) => s + p.F * (L - p.a) / L, 0) + w * L / 2, R1 = pts.reduce((s, p) => s + p.F * p.a / L, 0) + w * L / 2;
  const N = 120, xs: number[] = [], M: number[] = [];
  for (let i = 0; i <= N; i++) {
    const x = L * i / N; let m = R0 * x - w * x * x / 2;
    for (const p of pts) if (p.a < x) m -= p.F * (x - p.a);
    xs.push(x); M.push(m);
  }
  return {R0, R1, xs, M};
}
/** integra y'' = M/EI com y(0) = y(L) = 0 → deslocamento máximo (cm) */
export function deflect(xs: number[], M: number[], EI: number): number {
  const n = xs.length, th = new Float64Array(n), y = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const dx = xs[i]! - xs[i - 1]!;
    th[i] = th[i - 1]! + (M[i]! + M[i - 1]!) / 2 / EI * dx;
    y[i] = y[i - 1]! + (th[i]! + th[i - 1]!) / 2 * dx;
  }
  const L = xs[n - 1]!; let mx = 0;
  for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(y[i]! - y[n - 1]! * xs[i]! / L));
  return mx;
}

// ---------------------------------------------------------------------------------------------------------------
// painéis de laje: divide cada laje pelos apoios internos (paredes estruturais e vigas)

export type LadoPainel = 'L' | 'R' | 'B' | 'T';
export interface Borda {
  sup: number; nb: Painel | undefined; t: 'L' | 'E' | 'A';
  /** ligação sem apoio com outra laje do mesmo nível (laje em L, T… lançada em partes): a laje é contínua ali */ junta?: boolean;
}
export interface Painel {
  /** pavimento (no radier rígido, um pavimento fictício só com as lajes) */ f: Pavimento; sl: LajeMotor; slabName: string; name: string; x1: number; x2: number; y1: number; y2: number; Lx: number; Ly: number;
  level: number; irregular: boolean; edges?: Record<LadoPainel, Borda>;
}
interface ApoioSimples { o: 'H' | 'V'; x1: number; y1: number; x2: number; y2: number; name: string | undefined; }

export function panelize(f: any, F: {res: {slabs: LajeMotor[]}; sup: ApoioLaje[]}, _P?: unknown): Painel[] {
  const res = F.res, out: Painel[] = [];
  let sups: ApoioSimples[] = [];
  const supsFor = (sl: {level: number}): ApoioSimples[] => F.sup.filter(s => supOK(s, sl)).map(s => ({o: s.o, x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, name: s.type === 'beam' ? s.b!.bm.name : s.l!.label}));
  /** fração do segmento [a, b] na coordenada c coberta por apoios de orientação o */
  const cov = (o: 'H' | 'V', c: number, a: number, b: number): number => {
    const iv = sups.filter(s => s.o === o && Math.abs((o === 'V' ? s.x1 : s.y1) - c) <= 1)
      .map(s => (o === 'V' ? [s.y1, s.y2] : [s.x1, s.x2]) as [number, number])
      .map(([u, v]) => [Math.max(a, u), Math.min(b, v)] as [number, number]).filter(([u, v]) => v > u).sort((p, q) => p[0] - q[0]);
    let tot = 0, cur = a;
    for (const [u, v] of iv) { if (v <= cur) continue; tot += v - Math.max(u, cur); cur = Math.max(cur, v); }
    return tot / Math.max(1e-9, b - a);
  };
  for (const sl0 of res.slabs) {
    const sl = (f.slabs as LajeMotor[]).find(x => x.id === sl0.id) || sl0, r = sl0; sups = supsFor(sl0);
    const xs = [...new Set([r.x1, r.x2, ...sups.filter(s => s.o === 'V' && s.x1 > r.x1 + 1 && s.x1 < r.x2 - 1 && s.y2 > r.y1 + 1 && s.y1 < r.y2 - 1).map(s => s.x1)])].sort((a, b) => a - b);
    const ys = [...new Set([r.y1, r.y2, ...sups.filter(s => s.o === 'H' && s.y1 > r.y1 + 1 && s.y1 < r.y2 - 1 && s.x2 > r.x1 + 1 && s.x1 < r.x2 - 1).map(s => s.y1)])].sort((a, b) => a - b);
    const nx = xs.length - 1, ny = ys.length - 1, par = new Map<number, number>(), id = (i: number, j: number) => i * 1000 + j;
    const find = (k: number) => { while (par.get(k) !== k) k = par.get(k)!; return k; };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) par.set(id(i, j), id(i, j));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      if (i + 1 < nx && cov('V', xs[i + 1]!, ys[j]!, ys[j + 1]!) < 0.9) par.set(find(id(i, j)), find(id(i + 1, j)));
      if (j + 1 < ny && cov('H', ys[j + 1]!, xs[i]!, xs[i + 1]!) < 0.9) par.set(find(id(i, j)), find(id(i, j + 1)));
    }
    const reg = new Map<number, [number, number][]>();
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const k = find(id(i, j)); if (!reg.has(k)) reg.set(k, []); reg.get(k)!.push([i, j]); }
    let n = 0;
    for (const cells of reg.values()) {
      const x1 = Math.min(...cells.map(c => xs[c[0]]!)), x2 = Math.max(...cells.map(c => xs[c[0] + 1]!)), y1 = Math.min(...cells.map(c => ys[c[1]]!)), y2 = Math.max(...cells.map(c => ys[c[1] + 1]!));
      const area = cells.reduce((a, c) => a + (xs[c[0] + 1]! - xs[c[0]]!) * (ys[c[1] + 1]! - ys[c[1]]!), 0);
      n++;
      out.push({f, sl, slabName: sl.name, name: reg.size > 1 ? `${sl.name}${String.fromCharCode(96 + n)}` : sl.name, x1, x2, y1, y2, Lx: x2 - x1, Ly: y2 - y1, level: sl0.level, irregular: area < (x2 - x1) * (y2 - y1) - 1});
    }
  }
  // bordas: apoio e continuidade
  for (const p of out) {
    sups = supsFor({level: p.level});
    const side = (o: 'H' | 'V', c: number, a: number, b: number, dirOut: number): Borda => {
      const sup = cov(o, c, a, b);
      const nb = out.find(q => q !== p && Math.abs(q.level - p.level) <= 1 && (o === 'V'
        ? Math.abs((dirOut > 0 ? q.x1 : q.x2) - c) <= 1 && Math.min(b, q.y2) - Math.max(a, q.y1) > 0.5 * (b - a)
        : Math.abs((dirOut > 0 ? q.y1 : q.y2) - c) <= 1 && Math.min(b, q.x2) - Math.max(a, q.x1) > 0.5 * (b - a)));
      // laje em L, T… (pedido do dono, 12/11/2026: "não teria bordo livre, só um vão menor numa região"): a parte da
      // borda sem apoio coberta por outra laje do mesmo nível é ligação contínua, não borda livre
      if (sup < 0.5) {
        const ov = out.filter(q => q !== p && Math.abs(q.level - p.level) <= 1 && (o === 'V' ? Math.abs((dirOut > 0 ? q.x1 : q.x2) - c) <= 1 : Math.abs((dirOut > 0 ? q.y1 : q.y2) - c) <= 1))
          .reduce((t, q) => t + Math.max(0, o === 'V' ? Math.min(b, q.y2) - Math.max(a, q.y1) : Math.min(b, q.x2) - Math.max(a, q.x1)), 0) / Math.max(1e-9, b - a);
        if (ov > 0.05 && sup + ov >= 0.9) return {sup, nb, t: 'E', junta: true};
      }
      return {sup, nb, t: sup < 0.5 ? 'L' : nb ? 'E' : 'A'};
    };
    p.edges = {L: side('V', p.x1, p.y1, p.y2, -1), R: side('V', p.x2, p.y1, p.y2, 1), B: side('H', p.y1, p.x1, p.x2, -1), T: side('H', p.y2, p.x1, p.x2, 1)};
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// lajes

/** coeficientes por número de bordas engastadas na direção (0, 1, 2): flecha, momento positivo, momento negativo */
export const C_DEF = (n: number): number => [5 / 384, 2 / 384, 1 / 384][n]!;
export const M_POS = (n: number): number => [8, 14.22, 24][n]!;
export const M_NEG = (n: number): number => [Infinity, 8, 12][n]!;

export interface DirecaoLaje {
  dd: 'x' | 'y'; k?: number; Ls?: number;
  // treliçada
  qd?: number; Md?: number; Vd?: number; fl?: ResFlexao; tr?: Trelica; add?: {txt: string; A: number} | null; Atot?: number;
  a0?: number; ainf?: number; lim?: number; need?: number; fis?: Fissuracao;
  /** bordas engastadas na direção (0, 1, 2; Bastos 11.1 b) e a armadura negativa por nervura sobre o engaste */ nE?: number;
  neg?: {Md: number; fl: ResFlexao; As: number; barra: {txt: string; A: number; n: number; d: number} | null};
  /** armadura negativa de borda sem continuidade por nervura (NBR 6118, 19.3.3.2 e Tabela 19.1) e em quantas bordas */
  borda?: {As: number; barra: {txt: string; A: number; n: number; d: number}; n: number};
  // maciça / pré-laje
  nn?: number; d?: number; Mp?: number; Mn?: number; fp?: ResFlexao; fn?: ResFlexao | null; AsP?: number; AsN?: number;
  mp?: Malha; mn?: Malha | null; reac?: number; VRd1?: number; fisP?: Fissuracao; fisN?: Fissuracao | null;
  // distribuição (laje armada numa direção)
  dist?: boolean; As?: number;
}
export interface ResultadoLaje {
  p: Painel; tipo: string; ld: CargasLaje; pk: number; pd: number; pqp: number; pfr: number; ps: PsiG; h: number;
  checks: Verificacao[]; memo: string[]; bars: LinhaFerro[]; trel: unknown[];
  ok?: boolean; dir?: 'bi' | 'x' | 'y'; kx?: number; ky?: number; nx?: number; ny?: number; edgesTxt?: string;
  L?: number; sob?: number; reac?: number; pend?: boolean; dirs?: DirecaoLaje[]; distr?: boolean;
  flecha?: {a0: number; ainf: number; lim: number; Ma: number; Mr: number; Ieq: number};
  prelaje?: {tr: string; s: number; comp: number; cb: Malha | null};
  /** maciça e pré-laje: armadura negativa nas bordas apoiadas sem continuidade (NBR 6118, 19.3.3.2 e Tabela 19.1) */
  bordasNeg?: {lado: LadoPainel; dd: 'x' | 'y'; As: number; mn: Malha}[];
  /** laje painel: bordas engastadas pelo campo engaste da laje (recebem a negativa do dimensionamento) */ engLados?: LadoPainel[];
  /** treliçada unidirecional: nervuras transversais de travamento (vão > 4 m: 1; > 6 m: 2) */ travamento?: number;
  /**
   * nervuras transversais posicionadas e dimensionadas (revisor, 23/11/2026): direção perpendicular às nervuras (dd),
   * posições a partir da borda inicial do painel (cm), seção b × h e armadura inferior (barra) e superior (barra)
   */
  nervTrans?: {dd: 'x' | 'y'; pos: number[]; b: number; h: number; As: number; inf: {txt: string; A: number; n: number; d: number}; sup: {txt: string; A: number; n: number; d: number}};
}

/** barras por nervura (1 ou 2, da menor bitola que atende) para a área A (cm²) */
function barraNervura(A: number, bitolas: readonly {d: number; A: number}[] = BARR.slice(0, 5)): {txt: string; A: number; n: number; d: number} | null {
  for (const n of [1, 2]) for (const b of bitolas) if (n * b.A >= A - 1e-9) return {txt: `${n}Ø${dstr(b.d)}`, A: n * b.A, n, d: b.d};
  return null;
}
/** dimensiona um painel de laje: maciça e pré-laje por faixas (Grashof), treliçada por nervura T, alveolar pelo catálogo */
export function designSlab(p: Painel, P: ParamAlvenaria, Pc: ParamConc, M: MatMotor): ResultadoLaje {
  const sl = p.sl, tipo = sl.tipo || 'macica', ld = slabLoads(sl, P), h = sl.esp;
  const ps = psiOf(sl.uso, Pc), pk = ld.G + ld.Q, pd = 1.4 * pk, pqp = ld.G + ps.p2 * ld.Q, pfr = ld.G + ps.p1 * ld.Q;
  const r: ResultadoLaje = {p, tipo, ld, pk, pd, pqp, pfr, ps, h, checks: [], memo: [], bars: [], trel: []};
  const ok = (k: string, cond: boolean, txt: string) => { r.checks.push({k, ok: cond, txt}); };
  const cont = (tipo === 'macica' || tipo === 'prelaje') && Pc.contMacica;
  // ligação sem apoio entre partes da mesma laje em L/T: sempre contínua (não vira apoio simples sem continuidade)
  const e = p.edges!, edgeT = (k: LadoPainel) => (e[k].junta ? 'E' : e[k].t === 'E' && !cont ? 'A' : e[k].t);
  const nE = (a: LadoPainel, b: LadoPainel) => [a, b].filter(k => edgeT(k) === 'E').length;
  const free = (a: LadoPainel, b: LadoPainel) => [a, b].some(k => edgeT(k) === 'L');
  const Lx = p.Lx / 100, Ly = p.Ly / 100; // m
  // direção de cálculo: a mesma usada na distribuição de cargas às paredes
  let dir = slabDir(sl);
  if (dir === 'bi' && (tipo === 'macica' || tipo === 'tre2') && Math.max(Lx, Ly) / Math.min(Lx, Ly) > 2) dir = Lx <= Ly ? 'x' : 'y';
  if (free('L', 'R') && free('B', 'T')) { ok('apoios', false, 'painel sem apoio em nenhuma direção'); r.ok = false; return r; }
  if (dir === 'bi' && free('L', 'R')) dir = 'y';
  if (dir === 'bi' && free('B', 'T')) dir = 'x';
  // laje armada numa direção (treliçada, alveolar…): a nervura que cruza a ligação continua na outra parte, então a
  // ligação tem de ficar paralela às nervuras
  const junta = (a: LadoPainel, b: LadoPainel) => [a, b].some(k => e[k].junta);
  if ((dir === 'x' && junta('L', 'R')) || (dir === 'y' && junta('B', 'T'))) { ok('ligação', false, 'ligação com outra laje atravessa a direção das nervuras: lance a laje do ambiente dividida no sentido das nervuras (barra paralela a elas) ou apoie a ligação com viga ou parede'); r.ok = false; return r; }
  if (dir === 'x' && free('L', 'R')) { ok('apoios', false, 'borda livre na direção do vão (balanço não tratado)'); r.ok = false; return r; }
  if (dir === 'y' && free('B', 'T')) { ok('apoios', false, 'borda livre na direção do vão (balanço não tratado)'); r.ok = false; return r; }
  // laje painel (pré-laje) unidirecional com borda engastada (campo engaste, Bastos 11.1 b; revisor, 23/11/2026): conta
  // como engaste na direção do vão, só nas bordas da laje
  const engLados: LadoPainel[] = [];
  if (tipo === 'prelaje' && sl.engaste && (dir === 'x' || dir === 'y') && Pc.nbr2026 !== false) {
    const ini = dir === 'x' ? Math.abs(p.x1 - sl.x1) <= 1 : Math.abs(p.y1 - sl.y1) <= 1, fim = dir === 'x' ? Math.abs(p.x2 - sl.x2) <= 1 : Math.abs(p.y2 - sl.y2) <= 1;
    const [li, lf]: LadoPainel[] = dir === 'x' ? ['L', 'R'] : ['B', 'T'];
    if (ini && sl.engaste !== 'fim' && edgeT(li!) !== 'L') engLados.push(li!);
    if (fim && sl.engaste !== 'ini' && edgeT(lf!) !== 'L') engLados.push(lf!);
  }
  if (engLados.length) r.engLados = engLados;
  const nEng = (a: LadoPainel, b: LadoPainel) => [a, b].filter(k => edgeT(k) === 'E' || engLados.includes(k)).length;
  const nx = engLados.length ? nEng('L', 'R') : nE('L', 'R'), ny = engLados.length ? nEng('B', 'T') : nE('B', 'T');
  let kx = 1, ky = 0;
  if (dir === 'y') { kx = 0; ky = 1; }
  if (dir === 'bi') { const cx = C_DEF(nx), cy = C_DEF(ny); kx = cy * Ly ** 4 / (cx * Lx ** 4 + cy * Ly ** 4); ky = 1 - kx; }
  r.dir = dir; r.kx = kx; r.ky = ky; r.nx = nx; r.ny = ny;
  r.edgesTxt = `esq ${edgeT('L')} · dir ${edgeT('R')} · inf ${edgeT('B')} · sup ${edgeT('T')}`;
  const hmin = sl.uso === 'cob' ? 7 : 8;

  if (tipo === 'alveolar') {
    const L = dir === 'x' ? Lx : Ly, sob = ld.G - slabPP({...sl, capa: 0}, P) + ld.Q;
    r.L = L; r.sob = sob;
    ok('esbeltez L/h', L * 100 / h <= 40, `L/h = ${fmt(L * 100 / h)} ≤ 40 (indicativo para painel alveolar)`);
    if (sl.capAdm != null && sl.capAdm !== '') ok('capacidade do fabricante', sob <= +sl.capAdm + 1e-9, `carga sobreposta ${fmt(sob)} kN/m² ≤ ${fmt(+sl.capAdm)} kN/m² (catálogo, vão ${fmt(L)} m)`);
    else { ok('capacidade do fabricante', true, `informe a capacidade do catálogo para vão ${fmt(L)} m e carga sobreposta ${fmt(sob)} kN/m²`); r.pend = true; }
    r.reac = pk * L / 2;
    r.memo.push(`Painel alveolar h = ${fmt(h)} cm${sl.capa ? ' + capa ' + fmt(sl.capa) + ' cm' : ''}, vão ${fmt(L)} m (${dir.toUpperCase()}), peso próprio ${fmt(slabPP(sl, P))} kN/m² (típico — conferir catálogo). Carga sobreposta característica = ${fmt(sob)} kN/m². Reação nos apoios ≈ ${fmt(r.reac)} kN/m.`);
    r.ok = r.checks.every(c => c.ok); return r;
  }

  if (tipo === 'tre1' || tipo === 'tre2') {
    // nervura como seção T biapoiada (intereixo ≤ 65 cm: verificada como laje, sem estribos)
    const hf = sl.capa ?? 4, ie = sl.ie ?? 42, bw = sl.bw ?? 9, e_ = ie / 100, d = h - 2.0, n26 = Pc.nbr2026 !== false;
    ok('capa', hf >= 4, `capa ${fmt(hf)} cm ≥ 4 cm`);
    ok('intereixo', ie <= 65, `intereixo ${fmt(ie)} cm ≤ 65 cm (nervurada verificada como laje)`);
    if (n26) {
      // NBR 6118:2026, 13.2.4.2: mesa ≥ ℓ_o/15 (ℓ_o = distância entre as faces das nervuras) e ≥ 4 cm; nervura ≥ 5 cm
      ok('mesa ≥ ℓ_o/15', hf >= (ie - bw) / 15 - 1e-9, `h_f = ${fmt(hf)} cm ≥ ℓ_o/15 = (${fmt(ie)} − ${fmt(bw)})/15 = ${fmt((ie - bw) / 15)} cm (NBR 6118, 13.2.4.2)`);
      ok('nervura', bw >= 5 - 1e-9, `b_w = ${fmt(bw)} cm ≥ 5 cm (NBR 6118, 13.2.4.2)`);
    }
    // bordas engastadas na direção das nervuras (Bastos 11.1 b; campo engaste da laje, só nas bordas da laje)
    const engDe = (dd: 'x' | 'y'): number => {
      if (!sl.engaste || tipo !== 'tre1' || dir !== dd) return 0;
      const ini = dd === 'x' ? Math.abs(p.x1 - sl.x1) <= 1 : Math.abs(p.y1 - sl.y1) <= 1, fim = dd === 'x' ? Math.abs(p.x2 - sl.x2) <= 1 : Math.abs(p.y2 - sl.y2) <= 1;
      return (ini && sl.engaste !== 'fim' ? 1 : 0) + (fim && sl.engaste !== 'ini' ? 1 : 0);
    };
    const tr = TRS.filter(t => t.h <= h - hf + 0.1).pop() || TRS[0]!;
    const dirs: DirecaoLaje[] = r.dirs = [];
    const direcoes: ['x' | 'y', number, number][] = [['x', kx, Lx], ['y', ky, Ly]];
    for (const [dd, k, Ls] of direcoes) {
      if (k <= 1e-6) continue;
      const qk = k * pk * e_, qd = 1.4 * qk, qqp = k * pqp * e_; // kN/m por nervura
      // apoiada-apoiada: M+ = qℓ²/8; com engaste: M+ = qℓ²/14,22 e M− = qℓ²/8 (um) ou qℓ²/24 e qℓ²/12 (dois)
      const nE = engDe(dd), Md = qd * Ls * Ls / M_POS(nE) * 100, Vd = qd * Ls * (nE === 1 ? 0.625 : 0.5); // kN·cm, kN
      const fl = flexT(Md, ie, bw, h, hf, d, M);
      const Atr = tr.A * 600 / Pc.fyk, need = Math.max(fl.As || 0, M.rmin * bw * h);
      let add: {txt: string; A: number} | null = null; const falta = need - Atr;
      if (falta > 0) { outer: for (const n of [1, 2]) for (const b of BARR.slice(1, 5)) if (n * b.A >= falta) { add = {txt: `${n}Ø${dstr(b.d)}`, A: n * b.A}; break outer; } }
      const Atot = Atr + (add ? add.A : 0);
      const tRd = 0.25 * M.fctd, kk = Math.max(1, 1.6 - d / 100), rho = Math.min(Atot / (bw * d), 0.02), VRd1 = tRd * kk * (1.2 + 40 * rho) * bw * d;
      // flecha (seção T por nervura); α = 1,2 para seção T (17.3.1)
      const yc = (ie * hf * hf / 2 + bw * (h - hf) * (hf + (h - hf) / 2)) / (ie * hf + bw * (h - hf)), Ic = ie * hf ** 3 / 12 + ie * hf * (yc - hf / 2) ** 2 + bw * (h - hf) ** 3 / 12 + bw * (h - hf) * (hf + (h - hf) / 2 - yc) ** 2;
      const yt = h - yc, Mr = 1.2 * M.fctm * Ic / yt, Ma = qqp * Ls * Ls / M_POS(nE) * 100;
      const cr = crackedI(ie, d, Atot, M.ae), Ieq = branson(Ma, Mr, Ic, cr.I);
      const a0 = C_DEF(nE) * (qqp / 100) * (Ls * 100) ** 4 / (M.Ecs * Ieq), ainf = a0 * (1 + Pc.alphaF), lim = Ls * 100 / 250;
      const res: DirecaoLaje = {dd, k, Ls, qd, Md, Vd, fl, tr, add, Atot, VRd1, a0, ainf, lim, need, ...(nE ? {nE} : {})};
      if (nE) {
        // momento negativo sobre o engaste: seção retangular b_w × d (compressão na nervura), barras na capa sobre a vigota
        // (manual de lajes treliçadas, armadura complementar); mínima ρ_mín·b_w·h (Tabela 19.1)
        const Mn = qd * Ls * Ls / M_NEG(nE) * 100, dn = h - Pc.cLaje - 0.5, fn = flexRect(Mn, bw, dn, M), AsN = Math.max(fn.As || 0, M.rmin * bw * h), barra = fn.ok ? barraNervura(AsN, BARR.slice(1, 5)) : null;
        res.neg = {Md: Mn, fl: fn, As: AsN, barra};
        ok(`negativa ${dd}`, fn.ok && !!barra, fn.ok && barra ? `M−_d = q_d·ℓ²/${fmt(M_NEG(nE))} = ${fmt(Mn / 100)} kN·m/nervura (b_w = ${fmt(bw)} cm, d = ${fmt(dn)} cm) → A_s = ${fmt(AsN)} cm²: ${barra.txt} por nervura, na capa sobre a vigota` : `M−_d = ${fmt(Mn / 100)} kN·m/nervura: ${fn.why || 'armadura acima do que cabe'} — prever faixa maciça junto ao engaste`);
      }
      // armadura negativa de borda sem continuidade (NBR 6118:2026, 19.3.3.2 e Tabela 19.1): ρ_s ≥ 0,67·ρ_mín por nervura,
      // até 0,15 do vão menor a partir da face do apoio, nas bordas apoiadas da direção das nervuras
      if (n26 && tipo === 'tre1' && dir === dd) {
        const lados: LadoPainel[] = dd === 'x' ? ['L', 'R'] : ['B', 'T'], livres = Math.max(0, lados.filter(l => edgeT(l) !== 'L').length - nE);
        const AsB = 0.67 * M.rmin * bw * h, barra = barraNervura(AsB)!;
        if (livres > 0) res.borda = {As: AsB, barra, n: livres};
      }
      const Mfr = k * pfr * e_ * Ls * Ls / M_POS(nE) * 100, phiM = Math.max(tr.d, add ? +add.txt.split('Ø')[1]!.replace(',', '.') : 0);
      // fissuração da nervura só com a alma (critério conservador)
      const fis = res.fis = crackCheck(Mfr, {b: bw, h, d, As: Atot, phi: phiM, n: 2 + (add ? +add.txt.split('Ø')[0]! : 0)}, M, Pc);
      dirs.push(res);
      ok(`fissuração ${dd}`, fis.ok, fis.txt);
      ok(`flexão ${dd}`, fl.ok && !!(falta <= 0 || add), fl.ok ? `M_d = ${fmt(Md / 100)} kN·m/nervura → A_s = ${fmt(need)} cm²: ${tr.nome}${add ? ' + ' + add.txt : ''}` : fl.why);
      ok(`cisalhamento ${dd}`, Vd <= VRd1 + 1e-9, `V_d = ${fmt(Vd)} kN ≤ V_Rd1 = ${fmt(VRd1)} kN (nervura sem estribos)`);
      ok(`flecha ${dd}`, ainf <= lim + 1e-9, `a∞ = ${fmt(ainf * 10)} mm ≤ L/250 = ${fmt(lim * 10)} mm`);
      r.memo.push(`Direção ${dd.toUpperCase()}: vão ${fmt(Ls)} m, ${k < 1 ? `parcela k = ${fmt(k)} (Grashof), ` : ''}${nE ? `${nE === 1 ? 'uma borda engastada' : 'duas bordas engastadas'} (Bastos 11.1), ` : ''}q_d = ${fmt(qd)} kN/m por nervura (intereixo ${fmt(ie)} cm); M_d = q_d·L²/${fmt(M_POS(nE))} = ${fmt(Md / 100)} kN·m; seção T b_f = ${fmt(ie)}, b_w = ${fmt(bw)}, h = ${fmt(h)}, h_f = ${fmt(hf)}, d = ${fmt(d)} cm → A_s = ${fmt(fl.As || 0)} cm² (mín. ${fmt(M.rmin * bw * h)}); treliça ${tr.nome} (2Ø${dstr(tr.d)} CA-60 ≈ ${fmt(Atr)} cm² equivalentes em CA-50)${add ? ` + ${add.txt} CA-50` : ''}. V_Rd1 = ${fmt(VRd1)} kN. Flecha: M_a = ${fmt(Ma / 100)} kN·m, M_r = ${fmt(Mr / 100)} kN·m, I_eq = ${fmt(Ieq)} cm⁴, a₀ = ${fmt(a0 * 10)} mm, a∞ = a₀(1 + ${fmt(Pc.alphaF)}) = ${fmt(ainf * 10)} mm.`);
      if (res.borda) r.memo.push(`Borda sem continuidade na direção ${dd.toUpperCase()} (NBR 6118, 19.3.3.2 e Tabela 19.1): ρ_s ≥ 0,67·ρ_mín → A_s = ${fmt(res.borda.As)} cm² por nervura: ${res.borda.barra.txt} na capa sobre cada vigota, até 0,15 do vão menor a partir da face do apoio (${res.borda.n} borda(s)).`);
    }
    // nervuras transversais de travamento (manual de lajes treliçadas, execução c): vão > 4 m: uma; > 6 m: no mínimo duas
    if (Pc.nbr2026 !== false && tipo === 'tre1') {
      const vao = dir === 'y' ? Ly : Lx, nt = vao > 6 + 1e-9 ? 2 : vao > 4 + 1e-9 ? 1 : 0;
      if (nt) {
        r.travamento = nt;
        // posição: no meio do vão (uma) ou nos terços (duas); seção: largura de 10 cm entre os enchimentos e a altura da
        // laje; armadura inferior ρ_mín·b·h (Tabela 17.3), no mínimo 2Ø6,3, e superior 1Ø6,3 de montagem, corridas de
        // apoio a apoio na direção transversal (critério adotado; revisor, 23/11/2026)
        const L0 = dir === 'y' ? p.Ly : p.Lx, pos = nt === 1 ? [L0 / 2] : [L0 / 3, 2 * L0 / 3];
        const bT = 10, AsT = Math.max(M.rmin * bT * h, 2 * BARR[1]!.A), bb = BARR.slice(1, 5).find(x => 2 * x.A >= AsT - 1e-9) ?? BARR[4]!;
        const infOk = {txt: `2Ø${dstr(bb.d)}`, A: 2 * bb.A, n: 2, d: bb.d};
        r.nervTrans = {dd: dir === 'y' ? 'x' : 'y', pos: pos.map(x => Math.round(x)), b: bT, h, As: AsT, inf: infOk, sup: {txt: '1Ø6,3', A: BARR[1]!.A, n: 1, d: 6.3}};
        ok('nervuras de travamento', true, `vão ${fmt(vao)} m > ${nt === 2 ? 6 : 4} m: ${nt === 2 ? 'duas nervuras transversais, nos terços do vão' : 'uma nervura transversal, no meio do vão'} (manual de lajes treliçadas), ${fmt(bT)} × ${fmt(h)} cm com ${infOk.txt} embaixo e 1Ø6,3 em cima, de apoio a apoio`);
        r.memo.push(`Nervuras transversais de travamento (manual de lajes treliçadas: vão acima de 4 m, uma; acima de 6 m, no mínimo duas): ${nt} a ${pos.map(x => fmt(x / 100)).join(' e ')} m da borda, seção ${fmt(bT)} × ${fmt(h)} cm (enchimento recortado), armadura inferior máx(ρ_mín·b·h; 2Ø6,3) = ${fmt(AsT)} cm² → ${infOk.txt} e superior 1Ø6,3, ancoradas nos apoios.`);
      }
    }
    ok('espessura mínima', h >= hmin, `h = ${fmt(h)} ≥ ${hmin} cm`);
    r.ok = r.checks.every(c => c.ok); return r;
  }

  // maciça e pré-laje: faixas de Grashof (momentos por coeficientes de borda)
  const c = Pc.cLaje, phi = 0.8, dS = h - c - phi / 2, dL = dS - phi;
  const shortX = (dir === 'x') || (dir === 'bi' && Lx <= Ly);
  const dirs: DirecaoLaje[] = r.dirs = [];
  const direcoes: ['x' | 'y', number, number, number][] = [['x', kx, Lx, nx], ['y', ky, Ly, ny]];
  for (const [dd, k, Ls, nn] of direcoes) {
    if (k <= 1e-6) {
      if (dir !== 'bi') { r.distr = true; dirs.push({dd, dist: true, As: 0, nn: 0}); } // armadura de distribuição
      continue;
    }
    const d = (dd === 'x') === shortX ? dS : dL;
    const Mp = k * pd * Ls * Ls / M_POS(nn) * 100, Mn = nn ? k * pd * Ls * Ls / M_NEG(nn) * 100 : 0; // kN·cm/m
    const fp = flexRect(Mp, 100, d, M), fn = nn ? flexRect(Mn, 100, d, M) : null;
    const minP = (dir === 'bi' ? 0.67 : 1) * M.rmin * 100 * h, minN = M.rmin * 100 * h;
    const AsP = Math.max(fp.As || 0, minP), AsN = nn ? Math.max(fn!.As || 0, minN) : 0;
    const mp = mesh(AsP, h), mn = nn ? mesh(AsN, h) : null;
    const reac = k * pd * Ls * (nn ? 0.625 : 0.5);
    const tRd = 0.25 * M.fctd, kk = Math.max(1, 1.6 - d / 100), rho = Math.min(mp.A / (100 * d), 0.02), VRd1 = tRd * kk * (1.2 + 40 * rho) * 100 * d;
    const fisP = crackCheck(k * pfr * Ls * Ls / M_POS(nn) * 100, {b: 100, h, d, As: mp.A, phi: mp.d, s: mp.s}, M, Pc);
    const fisN = mn ? crackCheck(k * pfr * Ls * Ls / M_NEG(nn) * 100, {b: 100, h, d, As: mn.A, phi: mn.d, s: mn.s}, M, Pc) : null;
    dirs.push({dd, k, Ls, nn, d, Mp, Mn, fp, fn, AsP, AsN, mp, mn, reac, VRd1, fisP, fisN});
    ok(`fissuração ${dd}`, fisP.ok && (!fisN || fisN.ok), `vão: ${fisP.txt}${fisN ? ' · apoio: ' + fisN.txt : ''}`);
    ok(`flexão ${dd}`, fp.ok && (!fn || fn.ok), fp.ok ? `M+ = ${fmt(Mp / 100)} kN·m/m → ${mp.txt}${mn ? ` · M− = ${fmt(Mn / 100)} → ${mn.txt}` : ''}` : fp.why);
    ok(`cisalhamento ${dd}`, reac <= VRd1 + 1e-9, `V_d = ${fmt(reac)} kN/m ≤ V_Rd1 = ${fmt(VRd1)} kN/m (sem estribos)`);
  }
  // negativa de borda sem continuidade (NBR 6118:2026, 19.3.3.2 e Tabela 19.1): ρ_s ≥ 0,67·ρ_mín nas bordas apoiadas,
  // até 0,15 do vão menor a partir da face do apoio
  if (Pc.nbr2026 !== false) {
    const AsB = 0.67 * M.rmin * 100 * h, mn = mesh(AsB, h);
    r.bordasNeg = (['L', 'R', 'B', 'T'] as LadoPainel[]).filter(l => edgeT(l) === 'A' && !engLados.includes(l)).map(l => ({lado: l, dd: (l === 'L' || l === 'R' ? 'x' : 'y') as 'x' | 'y', As: AsB, mn}));
  }
  // distribuição (unidirecional): máx(0,2·A_s,princ; 0,9 cm²/m; 0,5·ρ_mín·b·h)
  for (const x of dirs) if (x.dist) {
    const main = dirs.find(q => !q.dist), As = Math.max(0.2 * (main ? main.mp!.A : 0), 0.9, 0.5 * M.rmin * 100 * h);
    x.AsP = As; x.mp = mesh(As, h);
  }
  // flecha na direção principal (menor vão ou a única), Branson com α = 1,5 (seção retangular)
  const md = dirs.filter(q => !q.dist).sort((a, b) => b.k! - a.k!)[0];
  if (md) {
    const nn = md.nn!, qqp = md.k! * pqp, Ic = 100 * h ** 3 / 12, Mr = 1.5 * M.fctm * Ic / (h / 2), Ma = qqp * md.Ls! ** 2 / M_POS(nn) * 100;
    const cr = crackedI(100, md.d!, md.mp!.A, M.ae), Ieq = branson(Ma, Mr, Ic, cr.I);
    const a0 = C_DEF(nn) * (qqp / 100) * (md.Ls! * 100) ** 4 / (M.Ecs * Ieq), ainf = a0 * (1 + Pc.alphaF), lim = Math.min(Lx, Ly) * 100 / 250;
    r.flecha = {a0, ainf, lim, Ma, Mr, Ieq};
    ok('flecha', ainf <= lim + 1e-9, `a∞ = ${fmt(ainf * 10)} mm ≤ ℓ/250 = ${fmt(lim * 10)} mm`);
  }
  ok('espessura mínima', h >= hmin, `h = ${fmt(h)} ≥ ${hmin} cm (NBR 6118, 13.2.4.1)`);
  r.memo.push(`Combinações (${ps.nome.split(' (')[0]}): ${combTxt(ps)}. p_d = 1,4·(${fmt(ld.G)} + ${fmt(ld.Q)}) = ${fmt(pd)} kN/m²; frequente ${fmt(pfr)} kN/m²; quase permanente ${fmt(pqp)} kN/m². Bordas: ${r.edgesTxt} (E = engastada/contínua, A = apoiada). ${dir === 'bi' ? `Armada em cruz: k_x = ${fmt(kx)}, k_y = ${fmt(ky)} (Grashof, flechas iguais nas faixas centrais).` : `Armada em uma direção (${dir.toUpperCase()}).`}`);
  for (const x of dirs) {
    if (x.dist) { r.memo.push(`Direção ${x.dd.toUpperCase()}: armadura de distribuição máx(0,2·A_s,princ; 0,9 cm²/m; 0,5·ρ_mín·b·h) = ${fmt(x.AsP!)} cm²/m → ${x.mp!.txt}.`); continue; }
    r.memo.push(`Direção ${x.dd.toUpperCase()}: ℓ = ${fmt(x.Ls!)} m, ${x.nn} engaste(s); M+ = k·p_d·ℓ²/${fmt(M_POS(x.nn!))} = ${fmt(x.Mp! / 100)} kN·m/m, d = ${fmt(x.d!)} cm → A_s = ${fmt(x.fp!.As || 0)} (mín. ${fmt((dir === 'bi' ? 0.67 : 1) * M.rmin * 100 * h)}) cm²/m → <b>${x.mp!.txt}</b>${x.nn ? `; M− = k·p_d·ℓ²/${fmt(M_NEG(x.nn))} = ${fmt(x.Mn! / 100)} kN·m/m → A_s = ${fmt(x.AsN!)} cm²/m → <b>${x.mn!.txt}</b> (sobre o apoio)` : ''}; reação ${fmt(x.reac!)} kN/m, V_Rd1 = ${fmt(x.VRd1!)} kN/m.`);
  }
  if (r.bordasNeg?.length) r.memo.push(`Bordas apoiadas sem continuidade (${r.bordasNeg.map(b => ({L: 'esq', R: 'dir', B: 'inf', T: 'sup'})[b.lado]).join(', ')}; NBR 6118, 19.3.3.2 e Tabela 19.1): ρ_s ≥ 0,67·ρ_mín → A_s = ${fmt(r.bordasNeg[0]!.As)} cm²/m → <b>${r.bordasNeg[0]!.mn.txt}</b>, até 0,15 do vão menor a partir da face do apoio.`);
  if (r.flecha) r.memo.push(`Flecha: M_a = ${fmt(r.flecha.Ma / 100)} kN·m/m, M_r = ${fmt(r.flecha.Mr / 100)} kN·m/m, I_eq (Branson) = ${fmt(r.flecha.Ieq)} cm⁴/m, a₀ = ${fmt(r.flecha.a0 * 10)} mm, a∞ = ${fmt(r.flecha.ainf * 10)} mm.`);
  if (tipo === 'prelaje') {
    const md2 = dirs.find(q => !q.dist);
    if (md2) {
      const t = TRS.filter(t => t.h <= h - 4 + 0.1).pop() || TRS[0]!, s = 40, Atr = t.A * 600 / Pc.fyk * 100 / s, comp = Math.max(0, md2.mp!.A - Atr), cb = comp > 0.05 ? mesh(comp, h) : null;
      r.prelaje = {tr: t.nome, s, comp, cb};
      r.memo.push(`Pré-laje (painéis de ~1,25 m): treliças ${t.nome} a cada ${s} cm na direção ${md2.dd.toUpperCase()} (≈ ${fmt(Atr)} cm²/m equivalentes)${cb ? ` + complemento ${fmt(comp)} cm²/m na placa → ${cb.txt}` : ' — atende sem complemento'}; capa concretada na obra. Escoramento conforme fabricante.`);
    }
  }
  if (p.irregular) r.memo.push('Painel não retangular: calculado pelo retângulo envolvente (a favor da segurança).');
  r.ok = r.checks.every(c => c.ok);
  return r;
}

// ---------------------------------------------------------------------------------------------------------------
// vigas biapoiadas de concreto (vigas aéreas e vergas de concreto)

export interface EspecViga {
  name: string; /** vão (cm) */ L: number; b: number; h: number; /** cargas uniformes (kN/cm) */ wg: number; wq: number; wSelf?: number;
  pts: {a: number; G: number; Q: number}[]; hasWalls: boolean; /** apoio disponível para ancoragem (cm) */ apoio?: number; ps?: PsiG;
  /**
   * verga de concreto em parede de contraventamento: esforços característicos do vento na faixa sobre a abertura, do
   * pórtico equivalente (M em kN·m nas pontas, antissimétrico; V em kN)
   */
  vento?: {M: number; V: number};
}
export interface BarrasViga { txt: string; A: number; n: number; d: number; camadas: number; }
export interface Estribo { txt: string; s: number; d: number; sv?: number; }
export interface ResultadoViga {
  spec: EspecViga; checks: Verificacao[]; memo: string[];
  Md: number; Vd: number; R: [number, number]; d: number; fl: ResFlexao; As: number; bars: BarrasViga | null;
  VRd2: number; Vc: number; asw: number; est: Estribo | null;
  fle: {a0: number; ainf: number; lim: number; Ma: number; Mr: number; Ieq: number; inc?: number; lw?: number};
  fis?: Fissuracao; pele: ReturnType<typeof skin>;
  anc?: {lb: number; lbn: number; lmin: number; al: number; Rst: number; AsA: number; avail: number; need: number};
  top: {n: number; d: number}; ok: boolean;
  /** vento do pórtico: armadura nas pontas (cm²), em cima e embaixo, e a cortante de cálculo somada */ vento?: {M: number; V: number; As: number; Vd: number};
}

export function designRCBeam(spec: EspecViga, Pc: ParamConc, M: MatMotor): ResultadoViga {
  const {L, b, h} = spec, c = Pc.cViga, d = h - c - 0.5 - 0.6;
  const checks: Verificacao[] = [], memo: string[] = [], ok = (k: string, cond: boolean, txt: string) => { checks.push({k, ok: cond, txt}); };
  const g = ssBeam(L, spec.pts.map(p => ({a: p.a, F: p.G})), spec.wg), q = ssBeam(L, spec.pts.map(p => ({a: p.a, F: p.Q})), spec.wq);
  const Md = Math.max(...g.M.map((m, i) => 1.4 * (m + q.M[i]!)));
  // vento (pórtico equivalente; NBR 6118, 11.7.1, γ_f = 1,4 e ψ0 da Tabela 11.2; revisor, 23/11/2026): o momento nas
  // pontas troca de sinal com o sentido do vento, então a mesma área vai em cima e embaixo nas pontas:
  // A_s,w = 1,4·M_w/(f_yd·0,9·d) (nas pontas o momento das cargas verticais é nulo). Cortante: a maior entre carga
  // variável principal com ψ0·W e vento principal com ψ0·Q
  const dW = h - c - 0.5 - 0.6, AsW = spec.vento ? 1.4 * spec.vento.M * 100 / (M.fyd * 0.9 * dW) : 0;
  const psV = spec.ps || psiOf('', Pc), Rg = Math.max(g.R0, g.R1), Rq = Math.max(q.R0, q.R1);
  const Vd = !spec.vento ? 1.4 * Math.max(g.R0 + q.R0, g.R1 + q.R1)
    : Math.max(1.4 * Math.max(g.R0 + q.R0, g.R1 + q.R1) + 1.4 * PSI_VENTO.p0 * spec.vento.V, 1.4 * (Rg + psV.p0 * Rq) + 1.4 * spec.vento.V);
  const R: [number, number] = [g.R0 + q.R0, g.R1 + q.R1];
  ok('largura mínima', b >= 12 - 1e-9, `b_w = ${fmt(b)} ≥ 12 cm`);
  const fl = flexRect(Md, b, d, M), Asmin = M.rmin * b * h, As = Math.max(fl.As || 0, Asmin, AsW);
  let bars: BarrasViga | null = null;
  for (const bb of BARR.slice(2)) {
    const n = Math.max(2, Math.ceil(As / bb.A - 1e-9)); if (n > 8) continue;
    const ah = Math.max(2, bb.d / 10, 1.2 * 1.9), per = Math.floor((b - 2 * (c + 0.5) + ah) / (bb.d / 10 + ah));
    if (per < 2) continue;
    bars = {txt: `${n}Ø${dstr(bb.d)}${n > per ? ` (${Math.ceil(n / per)} camadas)` : ''}`, A: n * bb.A, n, d: bb.d, camadas: Math.ceil(n / per)};
    if (n <= per) break;
  }
  ok('flexão', fl.ok && !!bars, fl.ok ? `M_d = ${fmt(Md / 100)} kN·m → A_s = ${fmt(As)} cm² (mín. ${fmt(Asmin)}) → ${bars ? bars.txt : '—'}` : fl.why);
  // cisalhamento (17.4.2.2, modelo I)
  const fcdk = M.fcd, VRd2 = 0.27 * (1 - M.fck / 250) * fcdk * b * d, Vc = 0.6 * M.fctd * b * d, fywd = 43.5;
  const aswMin = 0.2 * (M.fctm * 10) / 500 * b; // cm²/cm
  const asw = Math.max((Vd - Vc) / (0.9 * d * fywd), aswMin);
  const smax = Vd <= 0.67 * VRd2 ? Math.min(0.6 * d, 30) : Math.min(0.3 * d, 20);
  let est: Estribo | null = null;
  for (const bb of [BARR[0]!, BARR[1]!, BARR[2]!]) { const s = Math.floor(Math.min(smax, 2 * bb.A / asw)); if (s >= 7) { est = {txt: `Ø${dstr(bb.d)} c/${s}`, s, d: bb.d}; break; } }
  ok('bielas', Vd <= VRd2 + 1e-9, `V_Sd = ${fmt(Vd)} kN ≤ V_Rd2 = ${fmt(VRd2)} kN`);
  ok('estribos', !!est, est ? `A_sw/s = ${fmt(asw * 100)} cm²/m → estribos ${est.txt} (2 ramos)` : 'estribos muito próximos — aumentar a seção');
  // flecha (17.3.2, quase permanente)
  const ps = spec.ps || psiOf('', Pc);
  const qp = g.M.map((m, i) => m + ps.p2 * q.M[i]!), Ma = Math.max(...qp), Ic = b * h ** 3 / 12, Mr = 1.5 * M.fctm * Ic / (h / 2);
  const cr = crackedI(b, d, bars ? bars.A : As, M.ae), Ieq = branson(Ma, Mr, Ic, cr.I);
  const a0 = deflect(g.xs, qp, M.Ecs * Ieq), ainf = a0 * (1 + Pc.alphaF), lim = L / 250;
  const fle: ResultadoViga['fle'] = {a0, ainf, lim, Ma, Mr, Ieq};
  ok('flecha total', ainf <= lim + 1e-9, `a∞ = ${fmt(ainf * 10)} mm ≤ L/250 = ${fmt(lim * 10)} mm`);
  if (spec.hasWalls) {
    const self = ssBeam(L, [], spec.wSelf || 0), aS = deflect(self.xs, self.M, M.Ecs * Ieq), inc = ainf - aS, lw = Math.min(L / 500, 1.0);
    fle.inc = inc; fle.lw = lw;
    ok('flecha após a parede', inc <= lw + 1e-9, `a (após a alvenaria) = ${fmt(inc * 10)} mm ≤ mín(L/500; 10 mm) = ${fmt(lw * 10)} mm`);
  }
  // fissuração (combinação frequente), armadura de pele e ancoragem no apoio
  const Mfr = Math.max(...g.M.map((m, i) => m + ps.p1 * q.M[i]!));
  let fis: Fissuracao | undefined;
  if (bars) { fis = crackCheck(Mfr, {b, h, d, As: bars.A, phi: bars.d, n: Math.ceil(bars.n / (bars.camadas || 1))}, M, Pc); ok('fissuração', fis.ok, fis.txt); }
  const pele = skin(b, h);
  const al = Math.min(d, Math.max(0.5 * d, d * Vd / (2 * Math.max(1e-6, Vd - Vc)))), Rst = al / d * Vd, AsA = Math.max(Rst / M.fyd, (bars ? bars.A : As) / 3, AsW);
  let anc: ResultadoViga['anc'];
  if (bars) {
    const an = lbNec(bars.d, M, AsA, bars.A, true), avail = (spec.apoio || 14) - c, need = Math.max(an.lbn, 2.5 * bars.d / 10 + 5.5 * bars.d / 10, 6);
    anc = {...an, al, Rst, AsA, avail, need};
    ok('ancoragem no apoio', need <= avail + 1e-9, `a_l = ${fmt(al)} cm, R_st = ${fmt(Rst)} kN → A_s,apoio = ${fmt(AsA)} cm²; ℓ_b = ${fmt(an.lb)} cm, ℓ_b,nec (gancho 90°) = ${fmt(need)} cm ≤ ${fmt(avail)} cm disponíveis`);
  }
  // porta-estribos 2Ø6,3; com vento, a armadura de cima nas pontas cobre A_s,w
  let top = {n: 2, d: 6.3};
  if (AsW > 2 * BARR[1]!.A) { const bb = BARR.slice(1).find(x => 2 * x.A >= AsW - 1e-9) ?? BARR[BARR.length - 1]!; top = {n: Math.max(2, Math.ceil(AsW / bb.A - 1e-9)), d: bb.d}; }
  if (spec.vento) {
    ok('vento nas pontas', true, `M_w,k = ${fmt(spec.vento.M)} kN·m, V_w,k = ${fmt(spec.vento.V)} kN (pórtico equivalente) → A_s,w = 1,4·M_w/(f_yd·0,9·d) = ${fmt(AsW)} cm² em cima (${top.n}Ø${dstr(top.d)}) e embaixo, ancorada nos apoios`);
    memo.push(`Vento (pórtico equivalente, parede de contraventamento): M_w,k = ${fmt(spec.vento.M)} kN·m nas pontas, com os dois sentidos, e V_w,k = ${fmt(spec.vento.V)} kN. A_s,w = 1,4·M_w/(f_yd·0,9·d) = ${fmt(AsW)} cm² em cima e embaixo, inteira ancorada no apoio; V_d = máx(1,4·(G + Q) + 1,4·${fmt(PSI_VENTO.p0)}·V_w; 1,4·(G + ${fmt(psV.p0)}·Q) + 1,4·V_w) = ${fmt(Vd)} kN (Tabela 11.2).`);
  }
  memo.push(`Combinações: ${combTxt(ps)}.`);
  memo.push(`Seção ${fmt(b)}×${fmt(h)} cm, d = ${fmt(d)} cm, vão ${fmt(L / 100)} m (biapoiada). Reações características: ${fmt(R[0])} e ${fmt(R[1])} kN.`);
  if (fis) memo.push(`Fissuração (ELS-W, 17.3.3.2, combinação frequente): M_freq = ${fmt(Mfr / 100)} kN·m; ${fis.txt}.`);
  if (anc) memo.push(`Ancoragem no apoio (18.3.2.4): decalagem a_l = ${fmt(al)} cm; R_st = (a_l/d)·V_d = ${fmt(Rst)} kN; ℓ_b = φ/4·f_yd/f_bd = ${fmt(anc.lb)} cm (boa aderência); ℓ_b,nec com gancho = ${fmt(anc.need)} cm.`);
  if (pele) memo.push(`Armadura de pele (h > 60 cm): ${pele.txt}.`);
  memo.push(`Flexão: M_d = ${fmt(Md / 100)} kN·m; x = ${fmt(fl.x || 0)} cm (x/d = ${fmt(fl.xd || 0)} ≤ 0,45); A_s = M_d/(f_yd·(d − 0,4x)) = ${fmt(fl.As || 0)} cm²; A_s,mín = ${fmt(M.rmin * 100)}%·b·h = ${fmt(Asmin)} cm² → <b>${bars ? bars.txt : '—'}</b> + 2Ø6,3 porta-estribos.`);
  memo.push(`Cisalhamento (modelo I): V_Sd = ${fmt(Vd)} kN; V_Rd2 = 0,27·α_v2·f_cd·b·d = ${fmt(VRd2)} kN; V_c = 0,6·f_ctd·b·d = ${fmt(Vc)} kN; A_sw/s = ${fmt(asw * 100)} cm²/m (mín. ${fmt(aswMin * 100)}) → <b>${est ? est.txt : '—'}</b>.`);
  memo.push(`Flecha (quase permanente, ψ₂ = ${fmt(ps.p2)}): M_a = ${fmt(Ma / 100)} kN·m, M_r = ${fmt(Mr / 100)} kN·m, I_eq = ${fmt(Ieq)} cm⁴, a₀ = ${fmt(a0 * 10)} mm, a∞ = ${fmt(ainf * 10)} mm${spec.hasWalls ? `; após a alvenaria ${fmt(fle.inc! * 10)} mm` : ''}.`);
  const r: ResultadoViga = {spec, checks, memo, Md, Vd, R, d, fl, As, bars, VRd2, Vc, asw, est, fle, pele, top, ok: checks.every(c => c.ok), ...(spec.vento ? {vento: {...spec.vento, As: AsW, Vd}} : {})};
  if (fis) r.fis = fis;
  if (anc) r.anc = anc;
  return r;
}

// ---------------------------------------------------------------------------------------------------------------
// conjunto: lajes, vigas, vergas, escadas e cintas de um projeto

/** escapa texto para HTML */
export const esc0 = (t: unknown): string => String(t).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'} as Record<string, string>)[c]!);

export interface Cinta {
  floor: Pavimento; l: Linha; cb: VigaParede; name: string; tipo: string; b: number; h: number; len: number;
  inf: {n: number; d: number; A: number; txt: string}; sup: {n: number; d: number; txt: string}; est: {s: number; sv?: number; txt: string};
  vs: VergaConcreto[]; vol: number; kg: number; ok: boolean; checks: Verificacao[]; memo: string[];
}
export type VigaConcreto = ResultadoViga & {br: CargasVigaAerea; floor: Pavimento; name: string};
export type VergaConcreto = ResultadoViga & {v: VergaAlvenaria; floor: Pavimento; name: string; canaleta: boolean | undefined; viaViga: string | undefined;
  /** fiadas de concreto escolhidas na busca de uma em uma (só quando a verga foi a concreto pela regra de 11/11/2026) */ nFiadas?: number};
export interface ResultadoConcreto {
  Pc: ParamConc; M: MatMotor; slabs: ResultadoLaje[]; beams: VigaConcreto[]; vergas: VergaConcreto[]; warn: string[];
  bars: LinhaFerro[]; trel: {el: string; nome: string; n: number; comp: number; m: number}[];
  ps?: PsiG; stairs?: ResultadoEscada[]; cintas?: Cinta[];
  anc?: {d: number; lb: number; lbm: number; lbg: number; l50: number; l100: number}[];
  resumo?: ReturnType<typeof steelSummary>;
}

export function concAll(S: any, RESALL: Record<string, ResultadoPaginacao>, CALC: ResultadoAlvenaria): ResultadoConcreto {
  const Pc: ParamConc = {...CONC_DEF, ...(S.conc || {})}, P: ParamAlvenaria = CALC.P, M = mat(Pc);
  const out: ResultadoConcreto = {Pc, M, slabs: [], beams: [], vergas: [], warn: [], bars: [], trel: []};
  const C = S.config, ca = CAA[Pc.caa] || CAA.II!, multi = S.floors.length > 1;
  const ps = out.ps = psiOf('', Pc);
  if (!(Pc.fck >= 20 && Pc.fck <= 50)) out.warn.push(`f_ck = ${fmt(Pc.fck)} MPa fora da faixa do programa (C20 a C50, grupo I da NBR 6118): as fórmulas de flexão, f_ctm e ρ_mín usadas valem só nessa faixa.`);
  // classe mínima do concreto pela agressividade (NBR 6118:2026, Tabela 7.1)
  const clMin = ({I: 20, II: 25, III: 30, IV: 40} as Record<string, number>)[Pc.caa] ?? 25;
  if (Pc.nbr2026 !== false && Pc.fck < clMin - 1e-9) out.warn.push(`f_ck = ${fmt(Pc.fck)} MPa abaixo da classe mínima C${clMin} para a CAA ${Pc.caa} (NBR 6118, Tabela 7.1).`);
  if (Pc.cLaje < ca.cL - 1e-9) out.warn.push(`Cobrimento de lajes ${fmt(Pc.cLaje)} cm menor que o mínimo da CAA ${Pc.caa} (${fmt(ca.cL)} cm, Tabela 7.2).`);
  if (Pc.cViga < ca.cV - 1e-9) out.warn.push(`Cobrimento de vigas ${fmt(Pc.cViga)} cm menor que o mínimo da CAA ${Pc.caa} (${fmt(ca.cV)} cm, Tabela 7.2).`);
  const pre = (f: any): string => multi ? f.name + ' · ' : '';
  for (const f of S.floors) {
    const F = CALC.prep && CALC.prep[f.id]; if (!F) continue;
    for (const p of panelize(f, F, P)) { const r = designSlab(p, P, Pc, M); out.slabs.push(r); slabBars(r, pre(f) + p.name, C.t, Pc.cLaje, M, f.repeat || 1, out); }
  }
  for (const br of (CALC.beams || [])) {
    const bm = br.bm, BIN: number = br.BIN;
    const pts: {a: number; G: number; Q: number}[] = [];
    for (let i = 0; i < br.G.length; i++) if (br.G[i] || br.Q[i]) pts.push({a: Math.min(br.Lc, (i + 0.5) * BIN), G: br.G[i]!, Q: br.Q[i]!});
    for (const p of br.P) pts.push(p);
    const r = designRCBeam({name: bm.name, L: br.Lc, b: bm.b, h: bm.h, wg: br.self / 100, wq: 0, wSelf: br.self / 100, pts, hasWalls: br.hasWalls, apoio: C.t, ps}, Pc, M);
    out.beams.push({...r, br, floor: br.floor, name: bm.name});
    out.bars.push(...beamBars(pre(br.floor) + bm.name, r, br.Lc + C.t, bm.b, bm.h, Pc.cViga, M, br.floor.repeat || 1));
  }
  for (const v of (CALC.vergas || []).filter((v: any) => v.concreto)) {
    // vento do pórtico equivalente na faixa sobre a abertura (NBR 6118:2026; antes só aviso): o maior entre os níveis do
    // pavimento (chave "nível|abertura")
    let vento: {M: number; V: number} | undefined;
    if (Pc.nbr2026 !== false && CALC.porticos) (CALC.levelsMeta ?? []).forEach((L: any, li: number) => {
      const w = L.f?.id === v.floor.id ? CALC.porticos!.vergas[`${li}|${v.o.id}`] : undefined;
      if (w) vento = {M: Math.max(vento?.M ?? 0, w.M), V: Math.max(vento?.V ?? 0, w.V)};
    });
    const viga = (rec: TentativaVerga) => {
      // cargas características separadas (G e Q) quando a alvenaria as informa (NBR 6118:2026); senão, q_d/1,4 como na 0.11.0
      const sep = Pc.nbr2026 !== false && rec.qG != null && rec.qQ != null, L = rec.lef * 100, b = v.l.t, h = rec.hv, wk = sep ? rec.qG! / 100 : rec.qd / 1.4 / 100;
      return designRCBeam({name: v.name, L, b, h, wg: wk, wq: sep ? rec.qQ! / 100 : 0, wSelf: P.gConc * b * h / 1e4 / 100, pts: [], hasWalls: true, apoio: C.apoio, ps, ...(vento ? {vento} : {})}, Pc, M);
    };
    // altura da verga de concreto: de uma em uma fiada até atender (decisão do dono do produto, 11/11/2026); sem
    // trialConc (ecológico), a altura é a da verga lançada
    const tc = v.trialConc ?? [];
    let r = viga(tc[0] ?? v.rec), nFiadas = tc[0]?.n;
    for (let i = 1; !r.ok && i < tc.length; i++) { r = viga(tc[i]!); nFiadas = tc[i]!.n; }
    if (tc.length) {
      const nLanc = Math.max(1, v.o.vN ?? v.o.vergaN ?? 1);
      r.memo.push(`Altura pela menor quantidade de fiadas que atende, subindo de uma em uma: ${nFiadas} fiada(s), h = ${fmt(r.spec.h)} cm${r.ok ? '' : ' (nenhuma altura que cabe acima do vão atende)'}.`);
      if (v.o.verga === 'concreto' && nFiadas! > nLanc) out.warn.push(`${v.name}: a verga de concreto precisa de ${nFiadas} fiada(s) (h = ${fmt(r.spec.h)} cm), e estão lançadas ${nLanc}. Aumente as fiadas da verga.`);
    }
    const b = v.l.t, h = r.spec.h;
    out.vergas.push({...r, v, floor: v.floor, name: v.name, canaleta: v.canaleta, viaViga: v.viaViga, ...(nFiadas != null ? {nFiadas} : {})});
    if (!v.viaViga) out.bars.push(...beamBars(pre(v.floor) + 'Verga ' + v.name.split(' · ')[0] + ' ' + v.l.label, r, v.o.w + 2 * C.apoio, b, h, Pc.cViga, M, v.floor.repeat || 1));
  }
  // escadas: laje inclinada armada numa direção, biapoiada nas bordas de saída e chegada
  out.stairs = (CALC.stairs || []).map((rec: any) => { const r = designStair(rec, Pc, M, ps); out.bars.push(...stairBars(pre(rec.f) + rec.st.name, r, rec, Pc.cLaje, M, rec.f.repeat || 1)); return r; });
  // vigas de respaldo e intermediárias (apoiadas continuamente na alvenaria)
  const cintas: Cinta[] = out.cintas = [];
  for (const f of S.floors) {
    const res = RESALL[f.id]; if (!res) continue;
    for (const l of res.lines) for (const cb of (l.cbeams || [])) {
      if (!cb.segs.length) continue;
      const b: number = l.t, h: number = cb.y1 - cb.y0, c = Pc.cViga, d = h - c - 0.5 - 0.5, len: number = cb.segs.reduce((a: number, [x, y]: [number, number]) => a + y - x, 0);
      const vs = out.vergas.filter(v => v.viaViga === cb.name && v.floor.id === f.id);
      const AsMin = M.rmin * b * h, need = Math.max(AsMin, ...vs.map(v => v.bars ? v.bars.A : 0));
      let inf: Cinta['inf'] | null = null;
      for (const bb of BARR.slice(2)) { const n = Math.max(2, Math.ceil(need / bb.A - 1e-9)); if (n <= 3) { inf = {n, d: bb.d, A: n * bb.A, txt: `${n}Ø${dstr(bb.d)}`}; break; } }
      if (!inf) { const bb = BARR[5]!, n = Math.ceil(need / bb.A); inf = {n, d: bb.d, A: n * bb.A, txt: `${n}Ø${dstr(bb.d)}`}; }
      let sup = {n: 2, d: h >= 25 ? 8 : 6.3, txt: `2Ø${h >= 25 ? 8 : '6,3'}`};
      // vento do pórtico nas vergas que a viga faz: a armadura de cima também cobre A_s,w
      const AsWc = Math.max(0, ...vs.map(v => v.vento?.As ?? 0));
      if (AsWc > sup.n * Math.PI * sup.d * sup.d / 400) { const bb = BARR.slice(1).find(x => 2 * x.A >= AsWc - 1e-9) ?? BARR[BARR.length - 1]!, n = Math.max(2, Math.ceil(AsWc / bb.A - 1e-9)); sup = {n, d: bb.d, txt: `${n}Ø${dstr(bb.d)}`}; }
      const ev = vs.reduce<Estribo | null>((m, v) => (v.est && (!m || v.est.s < m.s) ? v.est : m), null);
      const est: Cinta['est'] = ev && ev.s < 15 ? {s: 15, sv: ev.s, txt: `${ev.txt} nos vãos · Ø5 c/15 no resto`} : {s: 15, txt: 'Ø5 c/15'};
      const checks: Verificacao[] = [], memo: string[] = [];
      checks.push({k: 'altura mínima', ok: h >= 10, txt: `h = ${fmt(h)} cm ${h >= 10 ? '≥' : '<'} 10 cm`});
      checks.push({k: 'armadura mínima', ok: true, txt: `A_s,mín = ${fmt(M.rmin * 100)}%·b·h = ${fmt(AsMin)} cm² → ${inf.txt} (${fmt(inf.A)} cm²)`});
      vs.forEach(v => checks.push({k: 'trecho sobre ' + v.v.o.type, ok: v.ok, txt: `${v.name.split(' · ')[0]}: M_d = ${fmt(v.Md / 100)} kN·m → ${v.bars ? v.bars.txt : '—'}, ${v.est ? v.est.txt : ''}, flecha ${fmt(v.fle.ainf * 10)} mm`}));
      memo.push(`${cb.tipo === 'resp' ? 'Viga de respaldo' : 'Viga intermediária'} ${esc0(cb.name)}: seção ${fmt(b)}×${fmt(h)} cm (fiadas ${cb.k0 + 1}${cb.k1 > cb.k0 ? '–' + (cb.k1 + 1) : ''}, ${fmt(cb.y0)} a ${fmt(cb.y1)} cm), comprimento ${fmt(len / 100)} m em ${cb.segs.length} trecho(s). Apoiada continuamente na alvenaria: fora dos vãos funciona como cinta (amarração, distribuição de cargas e travamento do topo), com armadura mínima.`);
      if (vs.length) memo.push(`Sobre ${vs.length} abertura(s) a viga funciona como verga (biapoiada, ℓ_ef = vão + apoios): a armadura inferior corrida é a maior entre a mínima e a exigida nesses trechos. Detalhes na tabela de vergas de concreto.`);
      memo.push(`Armadura: inferior ${inf.txt} corrida, superior ${sup.txt} (porta-estribos), estribos ${est.txt}. Concreto ${fmt(b * h * len / 1e6)} m³.`);
      const infD = inf.d;
      const steelKg = (inf.n * BARR.find(x => x.d === infD)!.A + 2 * Math.PI * sup.d * sup.d / 400) * len * 0.785 / 100 + Math.ceil(len / est.s) * 2 * (b + h - 4 * c) * (est.sv ? 1.3 : 1) * 0.196 * 0.785 / 100;
      cintas.push({floor: f, l, cb, name: cb.name, tipo: cb.tipo, b, h, len, inf, sup, est, vs, vol: b * h * len / 1e6, kg: steelKg, ok: checks.every(c => c.ok), checks, memo});
      const rep_ = f.repeat || 1, nm = pre(f) + cb.name, infF = inf;
      cb.segs.forEach(([a0, b0]: [number, number], si: number) => {
        const Ls = b0 - a0, s1 = withSplices(Ls - 2 * c, infF.d, M), s2 = withSplices(Ls - 2 * c, sup.d, M), tag = cb.segs.length > 1 ? ` (trecho ${si + 1})` : '';
        out.bars.push(barRow(nm, 'N1', infF.d, infF.n * rep_, s1.len, 'inferior' + tag + (s1.n ? `, ${s1.n} emenda(s) de ${s1.l0} cm` : '')));
        out.bars.push(barRow(nm, 'N2', sup.d, sup.n * rep_, s2.len, 'superior' + tag + (s2.n ? `, ${s2.n} emenda(s) de ${s2.l0} cm` : '')));
        out.bars.push(barRow(nm, 'N3', 5, (Math.ceil((Ls - 2 * c) / 15) + 1) * rep_, stirrupLen(b, h, c, 5), 'estribo' + tag));
      });
    }
  }
  // comprimentos de ancoragem e traspasse por bitola usada
  const ds = [...new Set(out.bars.map(r => r.phi))].filter(d => d >= 6.3).sort((a, b) => a - b);
  out.anc = ds.map(d => ({d, lb: lbBasic(d, M, true), lbm: lbBasic(d, M, false), lbg: lbNec(d, M, 1, 1, true).lbn, l50: l0t(d, M, 1, 1, 50), l100: l0t(d, M, 1, 1, 100)}));
  out.resumo = steelSummary(out.bars);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// escadas: laje inclinada armada numa direção, biapoiada; cargas por m² de projeção horizontal

export interface ResultadoEscada {
  rec: EscadaCargas; st: Escada; name: string; h: number; Lh: number; checks: Verificacao[]; memo: string[];
  pd: number; Md: number; Vd: number; fl: ResFlexao; As: number; mp: Malha; dist: Malha; VRd1: number;
  a0: number; ainf: number; lim: number; fis: Fissuracao; Linc: number; ok: boolean;
}
export function designStair(rec: any, Pc: ParamConc, M: MatMotor, ps: Psi): ResultadoEscada {
  const {st, si, Lh, cosA, G, Q} = rec as {st: any; si: any; Lh: number; cosA: number; G: number; Q: number};
  const h: number = st.esp, c = Pc.cLaje, phi = 0.8, d = h - c - phi / 2;
  const checks: Verificacao[] = [], memo: string[] = [], ok = (k: string, cond: boolean, txt: string) => { checks.push({k, ok: cond, txt}); };
  const pd = 1.4 * (G + Q), pfr = G + ps.p1 * Q, pqp = G + ps.p2 * Q, L = Lh;
  const Md = pd * L * L / 8 * 100, Vd = pd * L / 2; // por metro de largura
  const fl = flexRect(Md, 100, d, M), As = Math.max(fl.As || 0, M.rmin * 100 * h), mp = mesh(As, h);
  const dist = mesh(Math.max(0.2 * mp.A, 0.9, 0.5 * M.rmin * 100 * h), h);
  const tRd = 0.25 * M.fctd, kk = Math.max(1, 1.6 - d / 100), VRd1 = tRd * kk * (1.2 + 40 * Math.min(0.02, mp.A / (100 * d))) * 100 * d;
  const Ic = 100 * h ** 3 / 12, Mr = 1.5 * M.fctm * Ic / (h / 2), Ma = pqp * L * L / 8 * 100, cr = crackedI(100, d, mp.A, M.ae), Ieq = branson(Ma, Mr, Ic, cr.I);
  const Linc = L / cosA, a0 = 5 / 384 * (pqp * cosA / 100) * (Linc * 100) ** 4 / (M.Ecs * Ieq), ainf = a0 * (1 + Pc.alphaF), lim = Linc * 100 / 250;
  const fis = crackCheck(pfr * L * L / 8 * 100, {b: 100, h, d, As: mp.A, phi: mp.d, s: mp.s}, M, Pc);
  ok('flexão', fl.ok, fl.ok ? `M_d = ${fmt(Md / 100)} kN·m/m → A_s = ${fmt(As)} cm²/m → ${mp.txt}` : fl.why);
  ok('cisalhamento', Vd <= VRd1 + 1e-9, `V_d = ${fmt(Vd)} kN/m ≤ V_Rd1 = ${fmt(VRd1)} kN/m (sem estribos)`);
  ok('fissuração', fis.ok, fis.txt);
  ok('flecha', ainf <= lim + 1e-9, `a∞ = ${fmt(ainf * 10)} mm ≤ ℓ_inclinado/250 = ${fmt(lim * 10)} mm`);
  ok('espessura', h >= 10, `h = ${fmt(h)} cm ${h >= 10 ? '≥' : '<'} 10 cm (laje de escada)`);
  ok('degraus', si.espelho >= 16 && si.espelho <= 19, `espelho ${fmt(si.espelho)} cm (16 a 19), piso ${fmt(si.piso)} cm, 2e + p = ${fmt(2 * si.espelho + si.piso)} cm`);
  for (const e of rec.edges) ok(`apoio na ${e.nm}`, !!e.apoio, e.apoio ? `${e.apoio}: R_k = ${fmt(e.Gk + e.Qk)} kN (${fmt((e.Gk + e.Qk) / rec.width)} kN/m)` : 'sem apoio — lance parede, viga ou laje de patamar');
  memo.push(`Combinações: ${combTxt(ps)}. Laje inclinada h = ${fmt(h)} cm, ${si.n} degraus (e = ${fmt(si.espelho)} cm, p = ${fmt(si.piso)} cm), largura ${fmt(rec.width)} m, vão horizontal ${fmt(L)} m (inclinado ${fmt(Linc)} m, cos α = ${fmt(cosA)}).`);
  memo.push(`Cargas por m² de projeção horizontal: peso próprio g_c·h/cos α + g_c·e/2 = ${fmt(rec.pp)}; revestimento ${fmt(G - rec.pp)}; q = ${fmt(Q)} kN/m² (NBR 6120, escada). p_d = ${fmt(pd)} kN/m². Biapoiada: M_d = p_d·ℓ²/8 = ${fmt(Md / 100)} kN·m/m, d = ${fmt(d)} cm → <b>${mp.txt}</b> longitudinal, distribuição <b>${dist.txt}</b>; V_d = ${fmt(Vd)} kN/m.`);
  memo.push(`Flecha (Branson, ELS-QP): a₀ = ${fmt(a0 * 10)} mm, a∞ = ${fmt(ainf * 10)} mm. Nas bordas apoiadas em laje de patamar a reação entra como carga distribuída nesse patamar; borda no piso do pavimento descarrega na laje ou fundação de baixo (não somada nas paredes).`);
  return {rec, st, name: st.name, h, Lh, checks, memo, pd, Md, Vd, fl, As, mp, dist, VRd1, a0, ainf, lim, fis, Linc, ok: checks.every(x => x.ok)};
}

// ---------------------------------------------------------------------------------------------------------------
// quadro de ferros

export function stairBars(name: string, r: ResultadoEscada, rec: any, c: number, _M: MatMotor, rep: number): LinhaFerro[] {
  const w = rec.width * 100, Linc = r.Linc * 100, rows: LinhaFerro[] = [];
  rows.push(barRow(name, 'N1', r.mp.d, (Math.floor((w - 2 * c) / r.mp.s) + 1) * rep, Linc - 2 * c + 2 * Math.max(10, r.h - 2 * c), `longitudinal inferior (${r.mp.txt})`));
  rows.push(barRow(name, 'N2', r.dist.d, (Math.floor((Linc - 2 * c) / r.dist.s) + 1) * rep, w - 2 * c, `distribuição (${r.dist.txt})`));
  rows.push(barRow(name, 'N3', r.mp.d, 2 * (Math.floor((w - 2 * c) / r.mp.s) + 1) * rep, Math.ceil(0.25 * r.Lh * 100 + 2 * (r.h - 2 * c)), 'negativa construtiva nas bordas (¼ do vão)'));
  return rows;
}
/** quadro de ferros de uma viga biapoiada */
export function beamBars(name: string, r: Pick<ResultadoViga, 'bars' | 'top' | 'est' | 'pele'>, Ltot: number, b: number, h: number, c: number, M: MatMotor, rep: number): LinhaFerro[] {
  const rows: LinhaFerro[] = [];
  if (r.bars) { const sp = withSplices(Ltot - 2 * c + 2 * hook90(r.bars.d), r.bars.d, M); rows.push(barRow(name, 'N1', r.bars.d, r.bars.n * rep, sp.len, 'inferior, ganchos 90°' + (sp.n ? `, ${sp.n} emenda(s) de ${sp.l0} cm` : ''))); }
  const top = r.top || {n: 2, d: 6.3}, s2 = withSplices(Ltot - 2 * c + 2 * hook90(top.d), top.d, M, false);
  rows.push(barRow(name, 'N2', top.d, top.n * rep, s2.len, 'superior (porta-estribos)'));
  if (r.est) rows.push(barRow(name, 'N3', r.est.d, (Math.ceil((Ltot - 2 * c) / r.est.s) + 1) * rep, stirrupLen(b, h, c, r.est.d), `estribo c/${r.est.s}`));
  if (r.pele) rows.push(barRow(name, 'N4', r.pele.d, 2 * r.pele.n * rep, Ltot - 2 * c, 'pele (2 faces)'));
  return rows;
}
/** quadro de ferros de um painel de laje */
export function slabBars(r: ResultadoLaje, name: string, t: number, c: number, _M: MatMotor, rep: number, out: Pick<ResultadoConcreto, 'bars' | 'trel'>): void {
  const p = r.p, h = r.h; if (!r.dirs) return;
  const span = (dd: string) => dd === 'x' ? p.Lx : p.Ly, width = (dd: string) => dd === 'x' ? p.Ly : p.Lx;
  if (r.tipo === 'tre1' || r.tipo === 'tre2') {
    const ie = p.sl.ie ?? 42;
    for (const d of r.dirs) {
      const n = Math.max(1, Math.floor(width(d.dd) / ie)), L = span(d.dd) + 10;
      out.trel.push({el: name, nome: d.tr!.nome, n: n * rep, comp: L, m: n * rep * L / 100});
      if (d.add) { const nb = +d.add.txt.split('Ø')[0]!, phi = +d.add.txt.split('Ø')[1]!.replace(',', '.'); out.bars.push(barRow(name, 'N' + (d.dd === 'x' ? 1 : 2), phi, nb * n * rep, L - 2 * c, `adicional por nervura (${d.dd})`)); }
      // negativa sobre o engaste (Bastos 11.1 b): até 0,25 do vão a partir da face, entrando no apoio, com ganchos
      if (d.neg?.barra) out.bars.push(barRow(name, 'N5', d.neg.barra.d, d.neg.barra.n * n * d.nE! * rep, Math.ceil(0.25 * span(d.dd) + t + 2 * (h - 2 * c)), `negativa sobre o engaste ${d.dd}, por nervura (${d.neg.barra.txt})`));
      // negativa de borda sem continuidade (NBR 6118, 19.3.3.2): até 0,15 do vão menor a partir da face
      if (d.borda) out.bars.push(barRow(name, 'N6', d.borda.barra.d, d.borda.barra.n * n * d.borda.n * rep, Math.ceil(0.15 * Math.min(p.Lx, p.Ly) + t + 2 * (h - 2 * c)), `negativa de borda ${d.dd}, por nervura (${d.borda.barra.txt})`));
    }
    // nervuras transversais de travamento: de apoio a apoio, com ganchos
    if (r.nervTrans) {
      const T = r.nervTrans, Lt = span(T.dd) + t - 2 * c, nt = T.pos.length;
      out.bars.push(barRow(name, 'N7', T.inf.d, T.inf.n * nt * rep, Lt + 2 * hook90(T.inf.d), `nervura transversal ${T.dd}, inferior (${T.inf.txt})`));
      out.bars.push(barRow(name, 'N8', T.sup.d, T.sup.n * nt * rep, Lt + 2 * hook90(T.sup.d), `nervura transversal ${T.dd}, superior (${T.sup.txt})`));
    }
    out.bars.push(barRow(name, 'N3', 5, (Math.floor(p.Ly / 20) + 1) * rep, p.Lx + t - 2 * c, 'capa, distribuição x (Ø5 c/20)'));
    out.bars.push(barRow(name, 'N4', 5, (Math.floor(p.Lx / 20) + 1) * rep, p.Ly + t - 2 * c, 'capa, distribuição y (Ø5 c/20)'));
    return;
  }
  if (r.tipo === 'alveolar') return;
  let k = 1;
  for (const d of r.dirs) {
    if (!d.mp) continue;
    const L = span(d.dd) + t - 2 * c, n = Math.floor((width(d.dd) - t) / d.mp.s) + 1;
    if (r.tipo === 'prelaje' && !d.dist && r.prelaje) {
      const nt = Math.floor(width(d.dd) / r.prelaje.s);
      out.trel.push({el: name, nome: r.prelaje.tr, n: nt * rep, comp: span(d.dd) + 10, m: nt * rep * (span(d.dd) + 10) / 100});
      if (r.prelaje.cb) out.bars.push(barRow(name, 'N' + k++, r.prelaje.cb.d, (Math.floor((width(d.dd) - t) / r.prelaje.cb.s) + 1) * rep, L, `pré-laje, complemento ${d.dd}`));
    } else out.bars.push(barRow(name, 'N' + k++, d.mp.d, n * rep, L, `${d.dist ? 'distribuição' : 'positiva'} ${d.dd} (${d.mp.txt})`));
    if (d.mn) {
      const mn = d.mn, E: LadoPainel[] = d.dd === 'x' ? ['L'] : ['B']; // conta só uma vez cada borda contínua
      // bordas contínuas (só uma vez cada: L em x, B em y) e as engastadas pelo campo engaste da laje painel
      [...E.filter(e => p.edges![e].t === 'E'), ...(r.engLados ?? []).filter(l => (d.dd === 'x') === (l === 'L' || l === 'R'))].forEach(() => { const Ln = Math.ceil(0.5 * span(d.dd) / 2 + t + 2 * (h - 2 * c)); out.bars.push(barRow(name, 'N' + k++, mn.d, (Math.floor(width(d.dd) / mn.s) + 1) * rep, Ln, `negativa ${d.dd} sobre a parede (${mn.txt})`)); });
    }
  }
  // negativa de borda sem continuidade (NBR 6118:2026, 19.3.3.2): até 0,15 do vão menor a partir da face, entrando no apoio
  for (const b of r.bordasNeg ?? []) {
    const larg = b.dd === 'x' ? p.Ly : p.Lx, Lb = Math.ceil(0.15 * Math.min(p.Lx, p.Ly) + t + 2 * (h - 2 * c));
    out.bars.push(barRow(name, 'N' + k++, b.mn.d, (Math.floor(larg / b.mn.s) + 1) * rep, Lb, `negativa de borda ${({L: 'esq', R: 'dir', B: 'inf', T: 'sup'} as const)[b.lado]} sem continuidade (${b.mn.txt})`));
  }
}
