/**
 * Fundações (NBR 6122:2022 e NBR 6118:2026): blocos sobre 1 a 4 estacas (Blévot), sapatas isoladas e corridas,
 * vigas baldrame contínuas, radier (método rígido ou grelha sobre base elástica de Winkler), recalques e
 * distorção angular, quadro de ferros. Inclui o gerador automático de lançamento (fundAuto/fundAutoEls).
 *
 * Convertido de motor/fundacoes.js (protótipo 0.11.0) para TypeScript estrito, com as mesmas contas na mesma ordem
 * (resultado idêntico, conferido em teste). Unidades: cm, kN, kN/cm² nos materiais; tensões no solo em kPa;
 * recalques em mm. A capacidade geotécnica das estacas é informada pelo usuário (cadastro de tipos de estaca).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {fmt} from '../unidades';
import {lineAt, onLine, type Linha, type ResultadoPaginacao} from './paginacao';
import {BARR, CONC_DEF, C_DEF, M_NEG, M_POS, dstr, esc0, flexRect, mat, panelize, type Painel, type ParamConc, type ResFlexao, type Verificacao} from './concreto';
import {barRow, crackCheck, hook90, l0t, lbBasic, lbNec, psiOf, skin, steelSummary, stirrupLen, withSplices, type LinhaFerro, type MatMotor} from './norma';
import type {ParamCalc, ResultadoAlvenaria} from './alvenaria';

type LinhaPag = Linha;

// ---------------------------------------------------------------------------------------------------------------
// parâmetros e cadastros

export interface TipoEstacaCadastro { id: string; nome: string; tipo: string; D: number; L: number; Padm: number | string | null; }
export interface ElBloco { id: string; name: string; x: number; y: number; n: number; dir: 'x' | 'y'; est: string; }
export interface ElSapata { id: string; name: string; x: number; y: number; B: number | null; h: number | null; }
export interface ElBaldrame { id: string; name: string; x1: number; y1: number; x2: number; y2: number; b: number | null; h: number | null; corrida: boolean; Bc: number | null; }
export interface ElRadier { id: string; name: string; x1: number; y1: number; x2: number; y2: number; /** null = espessura padrão (radH) */ h: number | null; }
export interface ElementosFundacao { blocos: ElBloco[]; sapatas: ElSapata[]; baldrames: ElBaldrame[]; radiers: ElRadier[]; }
export interface ParamFund {
  tipo: string; fck: number; cob: number; bB: number; hB: number; spt: string; solo: string;
  estTipo: string; estD: number; estL: number; estPadm: number | string | null; estSmax: number;
  sapModo: string; sigma: number; sapHmin: number; sapSmax: number; radH: number; radBb: number; radHb: number; radBal: number;
  els: ElementosFundacao | null; estacas: TipoEstacaCadastro[] | null; estDef: string | null;
  /** solo: módulo de deformabilidade (MPa), Poisson, coeficiente de reação vertical (kN/m³) */ Es: number | null; nu: number; kv: number | null;
  /** recalque total máximo (mm) e distorção angular limite (1/blim) */ wlim: number; blim: number;
  [k: string]: unknown;
}
export const FUND_DEF: ParamFund = {
  tipo: 'estaca', fck: 25, cob: 4.5, bB: 15, hB: 30, spt: '', solo: 'argila',
  estTipo: 'escavada', estD: 25, estL: 6, estPadm: null, estSmax: 300,
  sapModo: 'isolada', sigma: 150, sapHmin: 25, sapSmax: 300,
  radH: 12, radBb: 25, radHb: 30, radBal: 10,
  els: null, estacas: null, estDef: null,
  Es: null, nu: 0.3, kv: null, wlim: 25, blim: 500
};
/** fator de forma para recalque elástico de sapata rígida na superfície (Perloff/Schleicher), por L/B */
export function iwRigid(LB: number): number {
  const T = [[1, 0.82], [1.5, 1.06], [2, 1.20], [3, 1.42], [5, 1.70], [10, 2.10], [100, 3.40]] as const;
  if (LB <= 1) return 0.82;
  for (let i = 1; i < T.length; i++) if (LB <= T[i]![0]) { const [a, fa] = T[i - 1]!, [b, fb] = T[i]!; return fa + (fb - fa) * (LB - a) / (b - a); }
  return 3.4;
}
/** recalque elástico (mm): σ em kPa, B em m, E_s em MPa */
export const settle = (sig: number, B: number, LB: number, Fp: Pick<ParamFund, 'nu' | 'Es'>): number => sig * B * (1 - Fp.nu * Fp.nu) * iwRigid(LB) / (Fp.Es! * 1000) * 1000;
/** garante cadastro de estacas e tipo padrão (projetos antigos tinham um tipo único) */
export function normFund<T extends Partial<ParamFund>>(F: T): T {
  if (!Array.isArray(F.estacas) || !F.estacas.length) F.estacas = [{id: 'est1', nome: 'E1', tipo: F.estTipo || 'escavada', D: F.estD || 25, L: F.estL || 6, Padm: (F.estPadm != null && F.estPadm !== '') ? +F.estPadm : null}];
  if (!F.estacas.some(e => e.id === F.estDef)) F.estDef = F.estacas[0]!.id;
  return F;
}
export interface TipoEstaca {
  nome: string; sig: number | null; a: number[]; b: number[];
  /** NBR 6122:2022, Tabela 4 (moldadas in loco): tensão abaixo da qual não é preciso armar (MPa), classe mínima do
   * concreto para CAA I/II e III/IV (MPa) e comprimento mínimo da armadura (m, incluindo a ligação com o bloco) */
  t4?: {sig: number; fck: [number, number]; Larm: number};
}
/** tipos de estaca: tensão estrutural máxima (MPa, NBR 6122 Tabela 4) e coeficientes α, β de Décourt-Quaresma.
 * `sig` reproduz a 0.11.0; com a chave nbr2026 vale `t4` (Strauss passa de 4,0 para 5,0 MPa na edição de 2022). */
export const EST_TIPOS: Record<string, TipoEstaca> = {
  escavada: {nome: 'Escavada mecanicamente (trado)', sig: 5.0, a: [0.85, 0.60, 0.50], b: [0.80, 0.65, 0.50], t4: {sig: 5.0, fck: [25, 40], Larm: 2}},
  strauss: {nome: 'Strauss', sig: 4.0, a: [0.85, 0.60, 0.50], b: [0.80, 0.65, 0.50], t4: {sig: 5.0, fck: [20, 20], Larm: 2}},
  helice: {nome: 'Hélice contínua', sig: 6.0, a: [0.30, 0.30, 0.30], b: [1.0, 1.0, 1.0], t4: {sig: 6.0, fck: [30, 40], Larm: 4}},
  premoldada: {nome: 'Pré-moldada de concreto (cravada)', sig: null, a: [1, 1, 1], b: [1, 1, 1]}
};
/** tensão estrutural da estaca (MPa): Tabela 4 da NBR 6122:2022 com `n22`, senão o valor da 0.11.0 */
export const sigEstaca = (T: TipoEstaca, n22?: boolean): number | null => n22 && T.t4 ? T.t4.sig : T.sig;
export interface DadosEstaca { id: string; nome: string; e: TipoEstacaCadastro; T: TipoEstaca; D: number; L: number; Ae: number; Pstr: number | null; Pa: number | null; /** tensão estrutural usada (MPa) */ sig?: number | null; }
/** tipo de estaca do cadastro → dados de cálculo (capacidade geotécnica informada pelo usuário) */
export function estType(Fp: {estacas: TipoEstacaCadastro[] | null; estDef: string | null}, id: string | null | undefined, n22?: boolean): DadosEstaca {
  const L = Fp.estacas!, e = L.find(x => x.id === id) || L.find(x => x.id === Fp.estDef) || L[0]!;
  const T = EST_TIPOS[e.tipo] || EST_TIPOS.escavada!, D = +e.D || 25, Ae = Math.PI * D * D / 4, sg = sigEstaca(T, n22), Pstr = sg ? sg / 10 * Ae : null;
  const Pa = e.Padm != null && e.Padm !== '' && +e.Padm > 0 ? +e.Padm : null;
  return {id: e.id, nome: e.nome, e, T, D, L: +e.L || 0, Ae, Pstr, Pa, sig: sg};
}
export const SOLOS: Record<string, {nome: string; C: number; g: number}> = {argila: {nome: 'Argila', C: 120, g: 0}, silte_arg: {nome: 'Silte argiloso', C: 200, g: 1}, silte_are: {nome: 'Silte arenoso', C: 250, g: 1}, areia: {nome: 'Areia', C: 400, g: 2}};
export const ceil5 = (v: number): number => Math.ceil(v / 5 - 1e-9) * 5;

export function parseSPT(s: unknown): number[] { return String(s || '').split(/[^0-9.]+/).map(Number).filter(n => isFinite(n) && n >= 0 && String(n) !== ''); }
/** Décourt-Quaresma (1978/1996), usado só pelo gerador automático quando há SPT. D em cm, L em m. */
export function decourt(N: number[], solo: string, tipo: string, D: number, L: number) {
  if (!N.length || L < 2 || L > N.length) return null;
  const S = SOLOS[solo] || SOLOS.argila!, T = EST_TIPOS[tipo] || EST_TIPOS.escavada!, lim = (n: number) => Math.max(3, Math.min(50, n));
  const at = (z: number) => lim(N[Math.max(0, Math.min(N.length - 1, z - 1))]!);
  const Np = (at(L - 1) + at(L) + at(L + 1)) / 3;
  const sh: number[] = []; for (let z = 1; z <= L - 1; z++) sh.push(at(z));
  const Nl = sh.length ? sh.reduce((a, b) => a + b, 0) / sh.length : 3;
  const Dm = D / 100, Ap = Math.PI * Dm * Dm / 4, Al = Math.PI * Dm * L;
  const Qp = T.a[S.g]! * S.C * Np * Ap, Ql = T.b[S.g]! * 10 * (Nl / 3 + 1) * Al;
  return {Np, Nl, Qp, Ql, Pa: Math.min(Qp / 4 + Ql / 1.3, (Qp + Ql) / 2), noTip: L + 1 > N.length};
}

// ---------------------------------------------------------------------------------------------------------------
// viga contínua, barras e estribos

export interface CargaTrecho { a: number; b: number; w: number; }
export interface ResVigaContinua { xs: number[]; M: Float64Array; V: Float64Array; R: number[]; }
/** viga contínua sobre apoios rígidos (MEF, Euler-Bernoulli). Apoios em cm, carga w(x) em kN/cm por trechos. */
export function contBeam(L: number, sups: number[], segs: CargaTrecho[]): ResVigaContinua {
  const brk = new Set([0, L, ...sups]); segs.forEach(s => { brk.add(Math.max(0, Math.min(L, s.a))); brk.add(Math.max(0, Math.min(L, s.b))); });
  const key = [...brk].sort((a, b) => a - b), xs: number[] = [];
  for (let i = 0; i < key.length - 1; i++) { const n = Math.max(1, Math.ceil((key[i + 1]! - key[i]!) / 10)); for (let k = 0; k < n; k++) xs.push(key[i]! + (key[i + 1]! - key[i]!) * k / n); }
  xs.push(L);
  const wAt = (x: number) => segs.reduce((a, s) => a + (x >= s.a && x < s.b ? s.w : 0), 0);
  const n = xs.length, nd = 2 * n, K = Array.from({length: nd}, () => new Float64Array(nd)), F = new Float64Array(nd), EI = 1e6;
  for (let e = 0; e < n - 1; e++) {
    const l = xs[e + 1]! - xs[e]!; if (l <= 1e-9) continue;
    const w = wAt((xs[e]! + xs[e + 1]!) / 2), c = EI / l ** 3;
    const k = [[12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l], [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l]];
    const dof = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3], fe = [-w * l / 2, -w * l * l / 12, -w * l / 2, w * l * l / 12];
    for (let i = 0; i < 4; i++) { F[dof[i]!]! += fe[i]!; for (let j = 0; j < 4; j++) K[dof[i]!]![dof[j]!]! += c * k[i]![j]!; }
  }
  const sIdx = sups.map(x => { let bi = 0; xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(xs[bi]! - x)) bi = i; }); return bi; });
  let big = 0; for (let i = 0; i < nd; i++) big = Math.max(big, K[i]![i]!); big *= 1e8;
  sIdx.forEach(i => { K[2 * i]![2 * i]! += big; });
  // eliminação de Gauss (matriz em banda pequena, densa por simplicidade)
  const A = K.map(r => Float64Array.from(r)), b = Float64Array.from(F);
  for (let i = 0; i < nd; i++) {
    const p = A[i]![i]!; if (Math.abs(p) < 1e-30) continue;
    for (let r = i + 1; r < Math.min(nd, i + 5); r++) { const f = A[r]![i]! / p; if (!f) continue; for (let c = i; c < Math.min(nd, i + 5); c++) A[r]![c]! -= f * A[i]![c]!; b[r]! -= f * b[i]!; }
  }
  const u = new Float64Array(nd);
  for (let i = nd - 1; i >= 0; i--) { let s = b[i]!; for (let c = i + 1; c < Math.min(nd, i + 5); c++) s -= A[i]![c]! * u[c]!; u[i] = Math.abs(A[i]![i]!) < 1e-30 ? 0 : s / A[i]![i]!; }
  const R = sIdx.map(i => -big * u[2 * i]!);
  // esforços por equilíbrio (da esquerda para a direita)
  const M = new Float64Array(n), V = new Float64Array(n); let m = 0, v = 0;
  const Rat = new Map<number, number>(); sIdx.forEach((i, k) => Rat.set(i, (Rat.get(i) || 0) + R[k]!));
  for (let i = 0; i < n; i++) {
    if (i > 0) { const dx = xs[i]! - xs[i - 1]!, w = wAt((xs[i]! + xs[i - 1]!) / 2); m += v * dx - w * dx * dx / 2; v -= w * dx; }
    if (Rat.has(i)) v += Rat.get(i)!;
    M[i] = m; V[i] = v;
  }
  return {xs, M, V, R};
}

export interface BarrasFund { txt: string; A: number; n: number; d: number; }
/** barras longitudinais de Ø8 a Ø25 que cabem em até 2 camadas na largura b */
export function pickBars(As: number, b: number, c: number, minN = 2): BarrasFund {
  for (const bb of BARR.slice(2)) {
    const n = Math.max(minN, Math.ceil(As / bb.A - 1e-9)); if (n > 6) continue;
    const ah = Math.max(2, bb.d / 10, 2.3), per = Math.floor((b - 2 * (c + 0.5) + ah) / (bb.d / 10 + ah));
    if (per < 2 || n > 2 * per) continue;
    return {txt: `${n}Ø${dstr(bb.d)}`, A: n * bb.A, n, d: bb.d};
  }
  const bb = BARR[6]!, n = Math.ceil(As / bb.A); return {txt: `${n}Ø${dstr(bb.d)}`, A: n * bb.A, n, d: bb.d};
}
export interface MalhaFund { txt: string; A: number; d: number; s: number; }
/** malha para sapatas/radier: Ø8 a Ø16, espaçamento 10 a 20 cm (Ø6,3 a Ø12,5 para radier fino) */
export function pickMesh(AsM: number, small: boolean): MalhaFund {
  const list = small ? BARR.slice(1, 5) : BARR.slice(2, 6);
  for (const b of list) { const s = Math.min(20, Math.floor(b.A / AsM * 100)); if (s >= 10) return {txt: `Ø${dstr(b.d)} c/${s}`, A: b.A * 100 / s, d: b.d, s}; }
  const b = list[list.length - 1]!; return {txt: `Ø${dstr(b.d)} c/10`, A: b.A * 10, d: b.d, s: 10};
}
export interface EstriboFund { txt: string; s: number; d: number; }
/** estribos verticais, modelo I (17.4.2.2) */
export function stirrups(Vd: number, b: number, d: number, M: MatMotor): {VRd2: number; Vc: number; asw: number; est: EstriboFund | null; ok: boolean} {
  const VRd2 = 0.27 * (1 - M.fck / 250) * M.fcd * b * d, Vc = 0.6 * M.fctd * b * d, aswMin = 0.2 * (M.fctm * 10) / 500 * b;
  const asw = Math.max((Vd - Vc) / (0.9 * d * 43.5), aswMin), smax = Vd <= 0.67 * VRd2 ? Math.min(0.6 * d, 30) : Math.min(0.3 * d, 20);
  let est: EstriboFund | null = null;
  for (const bb of BARR.slice(0, 3)) { const s = Math.floor(Math.min(smax, 2 * bb.A / asw)); if (s >= 7) { est = {txt: `Ø${dstr(bb.d)} c/${s}`, s, d: bb.d}; break; } }
  return {VRd2, Vc, asw, est, ok: Vd <= VRd2 + 1e-9 && !!est};
}

// ---------------------------------------------------------------------------------------------------------------
// gerador automático (propõe o lançamento; o cálculo final é sempre o de fundAll)

interface TrechoCarga { a: number; b: number; G: number; Q: number; ved?: boolean; }
interface PontoApoio { k: string; x: number; y: number; on: {l: LinhaPag; d: number}[]; kind: string; R: number; RG: number; n?: number; name?: string; }

export function fundAuto(S: any, RESALL: Record<string, any>, CALC: any): any {
  const Fp: ParamFund = {...FUND_DEF, ...(S.fund || {})}, P: ParamCalc = CALC.P, Pc: ParamConc = {...CONC_DEF, ...(S.conc || {}), fck: Fp.fck}, M = mat(Pc);
  const out: any = {Fp, M, tipo: Fp.tipo, warn: [], lines: [], pts: [], beams: [], blocks: [], sapatas: [], corridas: [], radier: null, quant: []};
  const f0 = S.floors[0], res = RESALL[f0.id]; if (!res) return out;
  const N = parseSPT(Fp.spt); out.N = N;
  // --- cargas por linha (kN/m característicos)
  const L0: LinhaPag[] = res.lines;
  const segs = new Map<LinhaPag, TrechoCarga[]>(); L0.forEach(l => segs.set(l, []));
  for (const r of (CALC.found || [])) { const a = segs.get(r.l); if (a) a.push({a: Math.max(0, r.a), b: Math.min(r.l.L, r.b), G: r.nG, Q: r.nQ}); }
  L0.filter(l => l.kind === 'vedacao').forEach(l => segs.get(l)!.push({a: 0, b: l.L, G: P.pPar * l.top / 100, Q: 0, ved: true}));
  let Nwalls = 0, NG = 0;
  L0.forEach(l => segs.get(l)!.forEach(s => { Nwalls += (s.G + s.Q) * (s.b - s.a) / 100; NG += s.G * (s.b - s.a) / 100; }));
  out.Nwalls = Nwalls; out.NG = NG;
  // --- pontos de apoio (encontros e extremidades)
  const pkey = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`, pmap = new Map<string, Omit<PontoApoio, 'R' | 'RG'>>();
  const addP = (x: number, y: number, l: LinhaPag, d: number, kind: string) => { const k = pkey(x, y); if (!pmap.has(k)) pmap.set(k, {k, x, y, on: [], kind}); const p = pmap.get(k)!; if (!p.on.some(o => o.l === l)) p.on.push({l, d}); if (kind === 'no') p.kind = 'no'; return p; };
  for (const l of L0) {
    const ds: number[] = [0, l.L, ...l.nodes.map((n: any) => n.d)];
    ds.forEach(d => { const [x, y] = lineAt(l, d, 0); addP(x, y, l, d, d === 0 || d === l.L ? 'ext' : 'no'); });
  }
  // pontas de outras linhas que caem no meio desta (já cobertas por nodes); garante cruzamentos de ambos os lados
  for (const p of pmap.values()) for (const l of L0) {
    if (p.on.some(o => o.l === l)) continue;
    const d = onLine(l, p.x, p.y); if (d !== null) p.on.push({l, d});
  }
  const basePts = [...pmap.values()];
  const sSPT = N.length ? 20 * (N.slice(0, 3).reduce((a, b) => a + b, 0) / Math.min(3, N.length)) : null;
  if (Fp.tipo !== 'estaca' && sSPT && (+Fp.sigma || 150) > 1.2 * sSPT) out.warn.push(`σ_adm adotada (${fmt(+Fp.sigma || 150)} kPa) é bem maior que a estimativa pela SPT (${fmt(sSPT)} kPa).`);
  if (Fp.tipo !== 'estaca' && !N.length) out.warn.push('Sem sondagem: a tensão admissível informada precisa ser confirmada por investigação do solo.');
  if (Fp.tipo === 'radier') {
    const o = radier(out, Fp, P, Pc, M, f0, res, CALC, segs);
    if (!o.radier.ok) for (let hh = Math.ceil(o.radier.h) + 1; hh <= 40; hh++) { const t = radier({...out, quant: [], warn: []}, {...Fp, radH: hh}, P, Pc, M, f0, res, CALC, segs); if (t.radier.ok) { o.radier.hSug = hh; break; } }
    return o;
  }
  const bB = Math.max(Fp.bB, 10), hB = Math.max(Fp.hB, 20), selfB = P.gConc * bB * hB / 1e4; // kN/m
  const corr = Fp.tipo === 'sapata' && Fp.sapModo === 'corrida';
  type Linha = {l: LinhaPag; sp: {p: PontoApoio; d: number}[]; cb: ResVigaContinua};
  const designVB = (pl: Linha) => {
    const {l, cb} = pl, c = Fp.cob, d = hB - c - 0.5 - 0.6;
    const Mp = 1.4 * Math.max(0, ...cb.M), Mn = 1.4 * Math.max(0, ...Array.from(cb.M, m => -m)), Vd = 1.4 * Math.max(...Array.from(cb.V, Math.abs));
    const fp = flexRect(Mp, bB, d, M), fn = flexRect(Mn, bB, d, M), Amin = M.rmin * bB * hB;
    const inf = pickBars(Math.max(fp.As || 0, Amin), bB, c), sup = pickBars(Math.max(fn.As || 0, Amin), bB, c);
    const sv = stirrups(Vd, bB, d, M);
    const checks: Verificacao[] = [{k: 'largura', ok: bB >= l.t - 1e-6, txt: `b = ${fmt(bB)} ≥ espessura da parede ${fmt(l.t)} cm`}];
    if (!corr) {
      checks.push({k: 'flexão', ok: fp.ok && fn.ok && inf.d <= 16 && sup.d <= 16, txt: fp.ok && fn.ok ? `M+ = ${fmt(Mp / 100)} → ${inf.txt} · M− = ${fmt(Mn / 100)} kN·m → ${sup.txt}` : (fp.why || fn.why)});
      checks.push({k: 'cisalhamento', ok: sv.ok, txt: `V_d = ${fmt(Vd)} kN ≤ V_Rd2 = ${fmt(sv.VRd2)} kN → ${sv.est ? sv.est.txt : 'aumentar seção'}`});
    }
    const spans: number[] = []; for (let i = 0; i + 1 < pl.sp.length; i++) spans.push(pl.sp[i + 1]!.d - pl.sp[i]!.d);
    const est = corr ? {txt: 'Ø5 c/20'} : sv.est, bm = corr ? pickBars(Amin, bB, c) : null;
    return {l, name: 'VB ' + l.label, b: bB, h: hB, L: l.L, nApoios: pl.sp.length, vmax: Math.max(0, ...spans), Mp, Mn, Vd, inf: bm || inf, sup: bm || sup, est, corr,
      vol: bB * hB * (l.L + bB) / 1e6, ok: checks.every(x => x.ok), checks,
      memo: [corr ? `Viga baldrame/viga de rigidez sobre a sapata corrida: armadura mínima ${fmt(Amin)} cm² por face.` : `Viga contínua sobre ${pl.sp.length} apoios (vão máximo ${fmt(Math.max(0, ...spans) / 100)} m), carga da parede + peso próprio ${fmt(selfB)} kN/m; esforços por elementos finitos com apoios indeslocáveis. d = ${fmt(d)} cm. M+_d = ${fmt(Mp / 100)} kN·m → A_s = ${fmt(Math.max(fp.As || 0, Amin))} cm² → <b>${inf.txt}</b> (inferior); M−_d = ${fmt(Mn / 100)} kN·m → <b>${sup.txt}</b> (superior); V_d = ${fmt(Vd)} kN, V_c = ${fmt(sv.Vc)} kN → <b>${sv.est ? sv.est.txt : '—'}</b>.`]};
  };
  type Analise = {pts: PontoApoio[]; perLine: Linha[]; smax: number};
  const vbOk = (A: Analise) => A.perLine.every(pl => designVB(pl).ok);
  // --- análise para um espaçamento máximo entre apoios
  const analyse = (smax: number): Analise => {
    const pts: PontoApoio[] = basePts.map(p => ({...p, on: [...p.on], R: 0, RG: 0}));
    const extra: PontoApoio[] = [];
    const perLine = L0.map((l): Linha => {
      const own = pts.filter(p => p.on.some(o => o.l === l)).map(p => ({p, d: p.on.find(o => o.l === l)!.d})).sort((a, b) => a.d - b.d);
      const sp: {p: PontoApoio; d: number}[] = [];
      for (let i = 0; i < own.length; i++) {
        sp.push(own[i]!);
        if (i + 1 < own.length) {
          const g = own[i + 1]!.d - own[i]!.d, n = Math.ceil(g / smax - 1e-9);
          for (let k = 1; k < n; k++) { const d = own[i]!.d + g * k / n, [x, y] = lineAt(l, d, 0); const p: PontoApoio = {k: pkey(x, y) + '#' + l.key, x, y, on: [{l, d}], kind: 'int', R: 0, RG: 0}; extra.push(p); sp.push({p, d}); }
        }
      }
      sp.sort((a, b) => a.d - b.d);
      const sg = segs.get(l)!.map(s => ({a: s.a, b: s.b, w: (s.G + s.Q) / 100}));
      const sgG = segs.get(l)!.map(s => ({a: s.a, b: s.b, w: s.G / 100}));
      sg.push({a: 0, b: l.L, w: selfB / 100}); sgG.push({a: 0, b: l.L, w: selfB / 100});
      const cb = contBeam(l.L, sp.map(s => s.d), sg), cg = contBeam(l.L, sp.map(s => s.d), sgG);
      sp.forEach((s, i) => { s.p.R += cb.R[i]!; s.p.RG += cg.R[i]!; });
      return {l, sp, cb};
    });
    return {pts: [...pts, ...extra], perLine, smax};
  };
  if (Fp.tipo === 'estaca') {
    const T = EST_TIPOS[Fp.estTipo] || EST_TIPOS.escavada!, D = Fp.estD, Ae = Math.PI * D * D / 4;
    const dq = N.length ? decourt(N, Fp.solo, Fp.estTipo, D, Fp.estL) : null;
    const Pstr = T.sig ? T.sig / 10 * Ae : null; // kN (σ em MPa → kN/cm²)
    let Pgeo = Fp.estPadm != null && Fp.estPadm !== '' ? +Fp.estPadm : dq ? dq.Pa : null;
    out.est = {T, D, L: Fp.estL, dq, Pstr, Pgeo, src: Fp.estPadm != null && Fp.estPadm !== '' ? 'informada' : dq ? 'Décourt-Quaresma' : null};
    if (dq && dq.noTip) out.warn.push('A sondagem não passa da ponta da estaca: o N da ponta foi estimado com o último valor.');
    if (Pgeo == null) { out.warn.push('Informe a carga admissível da estaca ou o perfil SPT para calcular pela sondagem.'); Pgeo = Pstr || 150; out.est.src = 'adotada (sem dados)'; }
    const Pa = Math.min(Pgeo, Pstr || Infinity); out.est.Pa = Pa;
    if (Fp.estL < 3) out.warn.push('Comprimento de estaca menor que 3 m.');
    // tabela de capacidade por comprimento
    if (N.length) { out.est.tab = []; for (let Lz = 3; Lz <= N.length; Lz++) { const q = decourt(N, Fp.solo, Fp.estTipo, D, Lz); if (q) out.est.tab.push({L: Lz, Pa: Math.min(q.Pa, Pstr || Infinity), Qp: q.Qp, Ql: q.Ql}); } }
    const hBl1 = Math.max(40, ceil5(D + 15)), a1 = Math.max(ceil5(D + 30), ceil5(bB + 20));
    const wBl1 = P.gConc * (a1 / 100) ** 2 * hBl1 / 100;
    let best: (Analise & {score: number; tot: number; over: number}) | null = null;
    const cands: number[] = []; for (let s = Math.max(120, Fp.estSmax); s >= 120; s -= 20) cands.push(s);
    for (const s of cands) {
      const A = analyse(s); let tot = 0, over = 0;
      A.pts.forEach(p => { p.n = Math.max(1, Math.ceil((p.R + wBl1) / Pa - 1e-9)); if (p.n > 2) over++; tot += p.n; });
      const score = tot + over * 100 + (vbOk(A) ? 0 : 1000);
      if (!best || score < best.score - 1e-9) best = {...A, score, tot, over};
    }
    const A = best!; out.smax = A.smax;
    if (A.over) out.warn.push(`${A.over} apoio(s) precisariam de mais de 2 estacas: aumente o diâmetro ou o comprimento da estaca.`);
    let nb = 0;
    for (const p of A.pts) {
      nb++; p.name = 'E' + nb;
      const n = Math.min(2, p.n!), Nd = 1.4 * p.R;
      const bl: any = {p, name: 'B' + nb, n, Rk: p.R, Nd, checks: [], memo: []};
      if (n === 1) {
        bl.a = a1; bl.b = a1; bl.h = hBl1;
        const T1 = 0.25 * Nd * (1 - bB / a1), As = Math.max(T1 / M.fyd, 1.6);
        const st = pickMesh(As / (a1 / 100) * 1, false);
        bl.arm = `estribos horizontais ${st.txt.replace(/c\/\d+/, 'c/10')} nas 2 direções + 4Ø10 verticais (gaiola)`;
        bl.As = As; bl.memo.push(`Bloco de 1 estaca ${fmt(a1)}×${fmt(a1)}×${fmt(hBl1)} cm (estaca embutida 10 cm). Força de fendilhamento T = 0,25·N_d·(1 − b/a) = ${fmt(T1)} kN → A_s = ${fmt(As)} cm² por direção, em estribos horizontais.`);
        bl.checks.push({k: 'carga na estaca', ok: p.R + wBl1 <= Pa + 1e-9, txt: `N_k = ${fmt(p.R)} + bloco ${fmt(wBl1)} = ${fmt(p.R + wBl1)} kN ≤ P_adm = ${fmt(Pa)} kN`});
      } else {
        const e = Math.max(3 * D, D + 60), ap = bB;
        let d = ceil5(0.6 * (e - ap / 2)); d = Math.max(d, ceil5(0.5 * (e - ap / 2)));
        const h = ceil5(d + 10), Lb = ceil5(e + D + 30), Bb = Math.max(ceil5(D + 30), ceil5(bB + 20));
        const wBl = P.gConc * (Lb / 100) * (Bb / 100) * h / 100;
        const tg = d / (e / 2 - ap / 4), s2 = tg * tg / (1 + tg * tg);
        const Rs = Nd * (2 * e - ap) / (8 * d), As = Math.max(Rs / M.fyd, 1.6);
        const Ap = bB * Math.min(e, Lb), sP = Nd / (Ap * s2), sE = Nd / (2 * Ae * s2);
        Object.assign(bl, {a: Lb, b: Bb, h, e, d, As, Rs});
        const bars = pickBars(As, Bb, Fp.cob, 2);
        bl.arm = `${bars.txt} (tirante, sobre as estacas) + estribos Ø8 c/15 + armadura de pele`;
        bl.checks.push({k: 'carga nas estacas', ok: (p.R + wBl) / 2 <= Pa + 1e-9, txt: `(N_k + bloco)/2 = ${fmt((p.R + wBl) / 2)} kN ≤ P_adm = ${fmt(Pa)} kN`});
        bl.checks.push({k: 'ângulo das bielas', ok: Math.atan(tg) * 180 / Math.PI >= 45 - 1e-6 && Math.atan(tg) * 180 / Math.PI <= 55 + 1e-6, txt: `θ = ${fmt(Math.atan(tg) * 180 / Math.PI)}° (45° a 55°)`});
        bl.checks.push({k: 'biela junto à parede', ok: sP <= 1.4 * 0.9 * M.fcd + 1e-9, txt: `σ = ${fmt(sP * 10)} MPa ≤ 1,26·f_cd = ${fmt(1.26 * M.fcd * 10)} MPa`});
        bl.checks.push({k: 'biela junto à estaca', ok: sE <= 0.85 * 0.9 * M.fcd + 1e-9, txt: `σ = ${fmt(sE * 10)} MPa ≤ 0,77·f_cd = ${fmt(0.765 * M.fcd * 10)} MPa`});
        bl.memo.push(`Bloco de 2 estacas (Blévot): espaçamento e = ${fmt(e)} cm, ${fmt(Lb)}×${fmt(Bb)}×${fmt(h)} cm, d = ${fmt(d)} cm, tg θ = d/(e/2 − a/4) = ${fmt(tg)}. Tirante R_s = N_d·(2e − a)/(8d) = ${fmt(Rs)} kN → A_s = ${fmt(As)} cm² → ${bars.txt}.`);
      }
      if (Pstr && p.R / bl.n > Pstr) bl.checks.push({k: 'tensão na estaca', ok: false, txt: `N/A = ${fmt(p.R / bl.n / Ae * 10)} MPa > ${fmt(T.sig!)} MPa`});
      bl.ok = bl.checks.every((c: Verificacao) => c.ok) && p.n! <= 2;
      out.blocks.push(bl);
    }
    out.pts = A.pts; out.perLine = A.perLine;
    out.nEst = out.blocks.reduce((a: number, b: any) => a + b.n, 0);
  } else {
    // sapatas
    const sig = +Fp.sigma || 150;
    out.sigma = sig; out.sigmaSPT = N.length ? 20 * (N.slice(0, 3).reduce((a, b) => a + b, 0) / Math.min(3, N.length)) : null;
    if (Fp.sapModo === 'corrida') {
      for (const l of L0) {
        const sg = segs.get(l)!; const qk = Math.max(0, ...sg.map(s => s.G + s.Q)) + selfB; // kN/m
        const B = Math.max(40, ceil5(1.05 * qk / sig * 100 + bB * 0)), h = Math.max(Fp.sapHmin, ceil5((B - bB) / 3)), d = h - Fp.cob - 0.5;
        const qd = 1.4 * qk, T = qd * (B - bB) / (8 * d), As = Math.max(T / M.fyd, 0.67 * M.rmin * 100 * h);
        const mt = pickMesh(As, false), Ad = Math.max(0.2 * mt.A, 0.9 * 1.0) * (B / 100);
        const ml = pickBars(Ad, B, Fp.cob, 3);
        const sigE = (qk + P.gConc * B * h / 1e4) / (B / 100);
        const checks: Verificacao[] = [{k: 'tensão no solo', ok: sigE <= sig + 1e-6, txt: `σ = (q + pp)/B = ${fmt(sigE)} kPa ≤ σ_adm = ${fmt(sig)} kPa`}, {k: 'rigidez', ok: true, txt: `h = ${fmt(h)} ≥ (B − b)/3 = ${fmt((B - bB) / 3)} cm (sapata rígida)`}];
        out.corridas.push({l, name: 'SC ' + l.label, qk, B, h, d, T, As, mt, ml, sigE, L: l.L, vol: B * h * l.L / 1e6, ok: checks.every(c => c.ok), checks,
          memo: [`Sapata corrida sob ${l.label}: q_k máx = ${fmt(qk)} kN/m (parede + baldrame). B = 1,05·q/σ = ${fmt(B)} cm, h = ${fmt(h)} cm (rígida), d = ${fmt(d)} cm. Armadura transversal (bielas): T = q_d·(B − b)/(8d) = ${fmt(T)} kN/m → A_s = ${fmt(As)} cm²/m → <b>${mt.txt}</b>; longitudinal (distribuição) <b>${ml.txt}</b>.`]});
      }
      const A = analyse(1e9); out.perLine = A.perLine; out.pts = [];
    } else {
      let A: Analise | null = null; for (let s = Math.max(120, Fp.sapSmax); s >= 120; s -= 20) { A = analyse(s); if (vbOk(A)) break; }
      if (!vbOk(A!)) out.warn.push('Mesmo com apoios a cada 1,2 m a viga baldrame não passa: aumente a seção da baldrame.');
      out.pts = A!.pts; out.perLine = A!.perLine; out.smax = A!.smax;
      let i = 0;
      for (const p of A!.pts) {
        i++; const ap = bB;
        let B = 60, h = Fp.sapHmin;
        for (let it = 0; it < 20; it++) { const Ntot = p.R + P.gConc * (B / 100) ** 2 * h / 100; const Bn = Math.max(60, ceil5(Math.sqrt(Ntot / sig) * 100)); h = Math.max(Fp.sapHmin, ceil5((Bn - ap) / 3)); if (Bn === B) break; B = Bn; }
        const d = h - Fp.cob - 0.8, Nd = 1.4 * p.R, T = Nd * (B - ap) / (8 * d), As = Math.max(T / M.fyd, 0.67 * M.rmin * B * h);
        const mt = pickMesh(As / (B / 100), false);
        const sigE = (p.R + P.gConc * (B / 100) ** 2 * h / 100) / (B / 100) ** 2;
        const u0 = 4 * ap, tau = Nd / (u0 * d), tRd2 = 0.27 * (1 - M.fck / 250) * M.fcd;
        const checks: Verificacao[] = [{k: 'tensão no solo', ok: sigE <= sig + 1e-6, txt: `σ = ${fmt(sigE)} kPa ≤ σ_adm = ${fmt(sig)} kPa`}, {k: 'biela comprimida', ok: tau <= tRd2 + 1e-9, txt: `τ_Sd = N_d/(u₀·d) = ${fmt(tau * 10)} MPa ≤ τ_Rd2 = ${fmt(tRd2 * 10)} MPa`}];
        out.sapatas.push({p, name: 'S' + i, Rk: p.R, B, h, d, T, As, mt, sigE, vol: (B / 100) ** 2 * h / 100, ok: checks.every(c => c.ok), checks,
          memo: [`Sapata isolada S${i} sob o encontro/apoio da baldrame: N_k = ${fmt(p.R)} kN (reação das baldrames). B = √(N/σ) = ${fmt(B)} cm (quadrada), h = ${fmt(h)} cm ≥ (B − a)/3 (rígida), d = ${fmt(d)} cm. Bielas: T = N_d·(B − a)/(8d) = ${fmt(T)} kN por direção → A_s = ${fmt(As)} cm² → <b>${mt.txt}</b> nas duas direções.`]});
        p.name = 'S' + i;
      }
      for (let a = 0; a < out.sapatas.length; a++) for (let b = a + 1; b < out.sapatas.length; b++) {
        const A1 = out.sapatas[a], B1 = out.sapatas[b], dx = Math.abs(A1.p.x - B1.p.x), dy = Math.abs(A1.p.y - B1.p.y);
        if (dx < (A1.B + B1.B) / 2 && dy < (A1.B + B1.B) / 2) { out.warn.push(`Sapatas ${A1.name} e ${B1.name} se sobrepõem — considere sapata corrida ou reduza o espaçamento.`); }
      }
    }
  }
  // --- vigas baldrame (contínuas sobre os apoios)
  for (const pl of (out.perLine || [])) out.beams.push(designVB(pl));
  // --- quantitativo
  const q = out.quant, vB = out.beams.reduce((a: number, b: any) => a + b.vol, 0);
  if (out.blocks.length) { q.push(['Estacas', `${out.nEst} × Ø${fmt(Fp.estD)} cm × ${fmt(Fp.estL)} m`, fmt(out.nEst * Math.PI * Fp.estD ** 2 / 4 * Fp.estL * 100 / 1e6)]); q.push(['Blocos de coroamento', `${out.blocks.length} (${out.blocks.filter((b: any) => b.n === 2).length} de 2 estacas)`, fmt(out.blocks.reduce((a: number, b: any) => a + b.a * b.b * b.h / 1e6, 0))]); q.push(['Perfuração', `${fmt(out.nEst * Fp.estL)} m`, '—']); }
  if (out.sapatas.length) q.push(['Sapatas isoladas', `${out.sapatas.length} un.`, fmt(out.sapatas.reduce((a: number, s: any) => a + s.vol, 0))]);
  if (out.corridas.length) q.push(['Sapatas corridas', `${fmt(out.corridas.reduce((a: number, s: any) => a + s.L, 0) / 100)} m`, fmt(out.corridas.reduce((a: number, s: any) => a + s.vol, 0))]);
  q.push(['Vigas baldrame', `${fmt(out.beams.reduce((a: number, b: any) => a + b.L, 0) / 100)} m · ${fmt(bB)}×${fmt(hB)} cm`, fmt(vB)]);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// radier pelo método rígido (sem dados de deformabilidade do solo)

/**
 * Fração comprimida da base de uma fundação rasa rígida retangular B_x × B_y (NBR 6122:2022, 7.6.2: solo sem
 * resistência à tração). Toda comprimida se σ_mín ≥ 0 (distribuição linear); senão, em cada direção, o diagrama
 * triangular comprime 3·(B/2 − e) (equilíbrio do retângulo sem tração), e as duas frações se multiplicam.
 * @param exc excentricidades (cm); Bx, By em cm; smin: menor tensão da distribuição linear (kPa)
 */
export function areaComprimida(exc: {x: number; y: number}, Bx: number, By: number, smin: number): number {
  if (smin >= -1e-9) return 1;
  const f = (e: number, B: number) => Math.max(0, Math.min(1, 3 * (0.5 - Math.abs(e) / B)));
  return f(exc.x, Bx) * f(exc.y, By);
}

/** faixa de um painel do radier rígido numa direção (laje invertida, Grashof) */
export interface DirecaoRadier {
  d: string; k: number; Ls: number; nn: number; Mp: number; Mn: number; top: MalhaFund; bot: MalhaFund;
  reac: number; VRd1: number; okF: boolean; okV: boolean; ok: boolean;
}
export interface PainelRadier { p: Painel; name: string; Lx: number; Ly: number; dirs: DirecaoRadier[]; ok: boolean; }
interface RetCm { x1: number; x2: number; y1: number; y2: number; }
/** apoio local de uma parede no radier rígido (espraiamento a 45°) */
export interface ParedeRadier { l: LinhaPag; wq: number; borda: boolean; hl: number; bef: number; sl: number; ok: boolean; need: number; }
/** radier pelo método rígido (sem dados do solo): σ = N/A ± N·e/I e laje invertida */
export interface RadierRigido {
  molas?: undefined; h: number; A: number; per: number; Nw: number; Ntot: number; smed: number; smax: number; exc: {x: number; y: number};
  sig: number; qPiso: number; pp: number; ppB: number; rects: (RetCm & {id: string; name: string; level: number})[]; ex: RetCm[];
  X0: number; X1: number; Y0: number; Y1: number; checks: Verificacao[]; memo: string[]; panels: PainelRadier[]; walls: ParedeRadier[];
  /** fração comprimida da base (NBR 6122, 7.6.2; só com a chave nbr2026) */ compr?: number;
  ok: boolean; bars: LinhaFerro[]; /** só no radier em grelha */ mesh?: undefined;
  /** preenchidos por fundAll */ el?: ElRadier; name?: string; hSug?: number; quant?: string[][];
}
/** malha uniforme de uma face e direção do radier em grelha */
export interface MalhaRadier { Md: number; fl: ResFlexao; As: number; m: MalhaFund; fis: ReturnType<typeof crackCheck>; ok: boolean; }
/** radier em grelha sobre molas de Winkler */
export interface RadierGrelha {
  molas: true; el: ElRadier; name: string; h: number; kv: number; sumR: number; sumF: number; sz: [number, number]; nx: number; ny: number;
  A: number; Nw: number; /** recalques (mm) */ wmax: number; wmin: number; /** pressões (kPa) */ pmax: number; pmin: number; beta: number;
  mom: {x: {bot: number; top: number}; y: {bot: number; top: number}}; V: {x: number; y: number};
  checks: Verificacao[]; memo: string[]; bars: LinhaFerro[]; ex: RetCm[];
  /** chaves xbot, xtop, ybot, ytop */ mesh: Record<string, MalhaRadier>;
  borda: {Mb: number; Mt: number; V: number; inf: BarrasFund; sup: BarrasFund; est: EstriboFund | null};
  ok: boolean; quant: string[][]; hSug?: number; /** só no radier rígido */ panels?: undefined;
}
/** radier rígido depois que fundAll associa o elemento lançado */
export type RadierRigidoLancado = RadierRigido & {el: ElRadier; name: string; quant: string[][]};
export type ResultadoRadier = RadierRigidoLancado | RadierGrelha;
/** radier liso: tensões no solo (σ = N/A ± N·e/I), apoio local das paredes e flexão como laje invertida (Grashof) */
export function radier(out: {quant: string[][]; warn: string[]; radier?: RadierRigido | null}, Fp: ParamFund, P: ParamCalc, _Pc: ParamConc, M: MatMotor, f0: any, res: any, CALC: any, segs: Map<LinhaPag, TrechoCarga[]>, user?: {x1: number; x2: number; y1: number; y2: number; id: string; name: string}): any {
  const L0: LinhaPag[] = res.lines, h = Math.max(8, Fp.radH), bal = Fp.radBal, tMax = Math.max(...L0.map(l => l.t));
  let rects: {x1: number; x2: number; y1: number; y2: number; id: string; name: string; level: number}[], e: number, ex: {x1: number; x2: number; y1: number; y2: number}[];
  if (user) {
    // retângulo lançado pelo usuário = contorno real; painéis de cálculo recuados até o eixo das paredes mais próximas
    ex = [{x1: user.x1, x2: user.x2, y1: user.y1, y2: user.y2}]; e = tMax / 2 + bal;
    const snapIn = (v: number, dir: number, o: string) => { const c = L0.filter(l => l.kind !== 'vedacao' && l.o === o).map(l => o === 'V' ? l.x1 : l.y1).filter((a: number) => dir > 0 ? a >= v - 1 && a <= v + 80 : a <= v + 1 && a >= v - 80); return c.length ? (dir > 0 ? Math.min(...c) : Math.max(...c)) : v; };
    rects = [{x1: snapIn(user.x1, 1, 'V'), x2: snapIn(user.x2, -1, 'V'), y1: snapIn(user.y1, 1, 'H'), y2: snapIn(user.y2, -1, 'H'), id: user.id, name: user.name, level: 0}];
  } else {
    // contorno: lajes do 1º pavimento (ou envoltória das paredes), expandidas até a face externa + balanço
    rects = f0.slabs.map((s: any) => ({x1: Math.min(s.x1, s.x2), x2: Math.max(s.x1, s.x2), y1: Math.min(s.y1, s.y2), y2: Math.max(s.y1, s.y2), id: 'R' + s.id, name: 'R' + s.name.replace(/^L/, ''), level: 0}));
    if (!rects.length) { const xs = L0.flatMap(l => [l.x1, l.x2]), ys = L0.flatMap(l => [l.y1, l.y2]); rects = [{x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys), id: 'R1', name: 'R1', level: 0}]; }
    e = tMax / 2 + bal; ex = rects.map(r => ({x1: r.x1 - e, x2: r.x2 + e, y1: r.y1 - e, y2: r.y2 + e}));
  }
  const X0 = Math.min(...ex.map(r => r.x1)), X1 = Math.max(...ex.map(r => r.x2)), Y0 = Math.min(...ex.map(r => r.y1)), Y1 = Math.max(...ex.map(r => r.y2)), c = 5;
  const cells: [number, number][] = []; for (let x = X0 + c / 2; x < X1; x += c) for (let y = Y0 + c / 2; y < Y1; y += c) if (ex.some(r => x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2)) cells.push([x, y]);
  const A = cells.length * c * c / 1e4; // m²
  const xg = cells.reduce((a, p) => a + p[0], 0) / cells.length, yg = cells.reduce((a, p) => a + p[1], 0) / cells.length;
  const Iyy = cells.reduce((a, p) => a + ((p[0] - xg) / 100) ** 2, 0) * c * c / 1e4, Ixx = cells.reduce((a, p) => a + ((p[1] - yg) / 100) ** 2, 0) * c * c / 1e4;
  // perímetro (para a viga de borda): contorno externo da envoltória por varredura
  const inside = (x: number, y: number) => ex.some(r => x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2);
  let per = 0; for (const [x, y] of cells) for (const [dx, dy] of [[c, 0], [-c, 0], [0, c], [0, -c]] as const) if (!inside(x + dx, y + dy)) per += c;
  // cargas
  let Nw = 0, mx = 0, my = 0;
  for (const l of L0) for (const s of segs.get(l)!) { const n = (s.G + s.Q) * (s.b - s.a) / 100, [x, y] = lineAt(l, (s.a + s.b) / 2, 0); Nw += n; mx += n * x; my += n * y; }
  const qPiso = P.gRev + P.qUso, pp = P.gConc * h / 100, ppB = P.gConc * (Fp.radBb / 100) * Math.max(0, Fp.radHb - h) / 100 * per / 100;
  const Ntot = Nw + (qPiso + pp) * A + ppB, sig = +Fp.sigma || 150;
  const exc = {x: Nw ? mx / Nw - xg : 0, y: Nw ? my / Nw - yg : 0};
  const smed = Ntot / A;
  let smax = 0, smin = Infinity; for (const [x, y] of cells) { const sc = smed + Nw * exc.x / 100 * (x - xg) / 100 / Iyy + Nw * exc.y / 100 * (y - yg) / 100 / Ixx; smax = Math.max(smax, sc); smin = Math.min(smin, sc); }
  const R = {h, A, per, Nw, Ntot, smed, smax, exc, sig, qPiso, pp, ppB, rects, ex, X0, X1, Y0, Y1, checks: [] as Verificacao[], memo: [] as string[], panels: [] as PainelRadier[], walls: [] as ParedeRadier[]} as RadierRigido;
  R.checks.push({k: 'tensão média', ok: smed <= sig + 1e-6, txt: `σ_méd = ΣN/A = ${fmt(Ntot)}/${fmt(A)} = ${fmt(smed)} kPa ≤ σ_adm = ${fmt(sig)} kPa`});
  if (M.lb25) {
    // NBR 6122:2022, 6.3.2 e 7.6.2: sem vento como ação principal a tensão admissível não pode ser majorada, e a tensão
    // máxima de borda deve atender σ_adm; com carga excêntrica, área comprimida ≥ 2/3 da total (solicitações
    // características). Fração comprimida de um retângulo rígido sem tração no solo: 3·(1/2 − e/B) em cada direção,
    // produto das duas (aproximação a favor da segurança para a envoltória do radier)
    R.compr = areaComprimida(exc, X1 - X0, Y1 - Y0, smin);
    R.checks.push({k: 'tensão máxima', ok: smax <= sig + 1e-6, txt: `σ_máx (excentricidade ${fmt(exc.x)}; ${fmt(exc.y)} cm) = ${fmt(smax)} kPa ${smax <= sig + 1e-6 ? '≤' : '>'} σ_adm = ${fmt(sig)} kPa (NBR 6122, 6.3.2 e 7.6.2)`});
    R.checks.push({k: 'área comprimida', ok: R.compr >= 2 / 3 - 1e-9, txt: `${fmt(100 * R.compr)} % da área ${R.compr >= 2 / 3 - 1e-9 ? '≥' : '<'} 2/3 (NBR 6122, 7.6.2)`});
  } else R.checks.push({k: 'tensão máxima', ok: smax <= 1.3 * sig + 1e-6, txt: `σ_máx (excentricidade ${fmt(exc.x)}; ${fmt(exc.y)} cm) = ${fmt(smax)} kPa ≤ 1,3·σ_adm = ${fmt(1.3 * sig)} kPa`});
  R.checks.push({k: 'espessura', ok: h >= 10, txt: `h = ${fmt(h)} cm ${h >= 10 ? '≥' : '<'} 10 cm`});
  // apoio local sob as paredes (espraiamento a 45° na espessura)
  for (const l of L0) {
    const wq = Math.max(0, ...segs.get(l)!.map(s => s.G + s.Q)); if (wq <= 0) continue;
    const borda = ex.some(r => [r.x1, r.x2].some(v => l.o === 'V' && Math.abs(l.x1 - v) <= e + 1) || [r.y1, r.y2].some(v => l.o === 'H' && Math.abs(l.y1 - v) <= e + 1));
    const hl = borda ? Math.max(h, Fp.radHb) : h, bef = l.t + 2 * hl, sl = wq / (bef / 100) + qPiso + pp;
    const need = Math.max(0, ceil5(wq / Math.max(1, sig - qPiso - pp) * 100 - 2 * hl));
    R.walls.push({l, wq, borda, hl, bef, sl, ok: sl <= sig + 1e-6, need});
  }
  if (R.walls.some(w => !w.ok)) R.checks.push({k: 'apoio das paredes', ok: false, txt: `σ sob ${R.walls.filter(w => !w.ok).map(w => w.l.label).join(', ')} acima de σ_adm: prever nervura (espessamento) sob essas paredes`});
  else R.checks.push({k: 'apoio das paredes', ok: true, txt: `σ local (b_ef = t + 2h) ≤ σ_adm em todas as paredes`});
  // flexão: painéis invertidos entre paredes estruturais, carga ascendente = ΣN_paredes/A
  const F = CALC.prep[f0.id], fake = {slabs: rects};
  const pn = Nw / A, pd = 1.4 * pn, cR = Fp.cob, dd = h - cR - 0.5;
  let pans: any[] = []; try { pans = panelize(fake, {res: {slabs: rects as any}, sup: F.sup.filter((s: any) => s.type === 'line')}, P); } catch { pans = []; }
  const minF = 0.67 * M.rmin * 100 * h;
  for (const p of pans) {
    const Lx = p.Lx / 100, Ly = p.Ly / 100, nE = (a: string, b: string) => [a, b].filter(k => p.edges[k].t === 'E').length;
    const nx = nE('L', 'R'), ny = nE('B', 'T'), cx = C_DEF(nx), cy = C_DEF(ny);
    const bi = Math.max(Lx, Ly) / Math.min(Lx, Ly) <= 2;
    const kx = bi ? cy * Ly ** 4 / (cx * Lx ** 4 + cy * Ly ** 4) : (Lx <= Ly ? 1 : 0), ky = 1 - kx;
    const dirs: DirecaoRadier[] = [];
    const direcoes: [string, number, number, number][] = [['x', kx, Lx, nx], ['y', ky, Ly, ny]];
    for (const [d, k, Ls, nn] of direcoes) {
      const Mp = k * pd * Ls * Ls / M_POS(nn) * 100, Mn = nn ? k * pd * Ls * Ls / M_NEG(nn) * 100 : 0;
      const fp = flexRect(Mp, 100, dd, M), fn = flexRect(Mn, 100, dd, M);
      const top = pickMesh(Math.max(fp.As || 0, minF), true), bot = pickMesh(Math.max(fn.As || 0, minF), true);
      const reac = k * pd * Ls * (nn ? 0.625 : 0.5), rho = Math.min(top.A / (100 * dd), 0.02), VRd1 = 0.25 * M.fctd * Math.max(1, 1.6 - dd / 100) * (1.2 + 40 * rho) * 100 * dd;
      const okA = top.A >= Math.max(fp.As || 0, minF) - 1e-6 && bot.A >= Math.max(fn.As || 0, minF) - 1e-6;
      dirs.push({d, k, Ls, nn, Mp, Mn, top, bot, reac, VRd1, okF: fp.ok && fn.ok && okA, okV: reac <= VRd1 + 1e-9, ok: fp.ok && fn.ok && okA && reac <= VRd1 + 1e-9});
    }
    R.panels.push({p, name: p.name, Lx, Ly, dirs, ok: dirs.every(x => x.ok)});
  }
  {
    const bad: PainelRadier[] = R.panels.filter(p => !p.ok);
    const fl = bad.some(p => p.dirs.some(d => !d.okF)), ci = bad.some(p => p.dirs.some(d => !d.okV));
    R.checks.push(bad.length ? {k: 'flexão e cisalhamento', ok: false, txt: `${bad.map(p => p.name).join(', ')}: ${fl ? 'flexão' : ''}${fl && ci ? ' e ' : ''}${ci ? 'cisalhamento' : ''} — aumente a espessura do radier`} : {k: 'flexão e cisalhamento', ok: true, txt: `painéis entre paredes com p_d = ${fmt(1.4 * Nw / A)} kN/m²`});
  }
  R.memo.push(`Radier liso de concreto armado, h = ${fmt(h)} cm, com viga de borda ${fmt(Fp.radBb)}×${fmt(Fp.radHb)} cm no perímetro (${fmt(per / 100)} m) e balanço de ${fmt(bal)} cm além da face externa das paredes. Área ${fmt(A)} m².`);
  R.memo.push(`Cargas: paredes ${fmt(Nw)} kN; piso (revestimento + uso) ${fmt(qPiso)} kN/m²; peso próprio ${fmt(pp)} kN/m² + viga de borda ${fmt(ppB)} kN. Método rígido: σ = N/A ± N·e/I.`);
  R.memo.push(`Flexão: o radier funciona como laje invertida apoiada nas paredes estruturais, com carga ascendente p = ΣN_paredes/A = ${fmt(pn)} kN/m² (o peso próprio e o piso equilibram-se diretamente no solo). Momentos pelas faixas de Grashof; armadura do vão na face superior e sobre as paredes na face inferior; tela mínima 0,67·ρ_mín nas duas faces.`);
  R.ok = R.checks.every((x: Verificacao) => x.ok);
  // quadro de ferros (método rígido): em cada face e direção, a malha mais pesada entre os painéis, corrida no radier
  // inteiro — mesma montagem da grelha (comprimento com dobras de max(10, h − 2c) nas pontas e emendas por
  // traspasse acima de 12 m). Inclusão aprovada pelo revisor em 11/11/2026: antes o método rígido não lançava barras.
  {
    const xs = ex.flatMap(r => [r.x1, r.x2]), ys = ex.flatMap(r => [r.y1, r.y2]), W = Math.max(...xs) - Math.min(...xs), H = Math.max(...ys) - Math.min(...ys);
    const nome = user?.name ?? 'Radier';
    R.bars = [] as LinhaFerro[];
    for (const D of ['x', 'y']) for (const face of ['bot', 'top'] as const) {
      let m: MalhaFund | null = null;
      for (const pn of R.panels) for (const d of pn.dirs) if (d.d === D && d[face] && (!m || d[face].A > m.A)) m = d[face];
      if (!m) continue;
      const span = D === 'x' ? W : H, wid = D === 'x' ? H : W, sp = withSplices(span - 2 * cR + 2 * Math.max(10, h - 2 * cR), m.d, M, face === 'bot');
      R.bars.push(barRow(nome, 'N' + (R.bars.length + 1), m.d, Math.floor((wid - 2 * cR) / m.s) + 1, sp.len, `${face === 'bot' ? 'inferior' : 'superior'} ${D} (${m.txt})${sp.n ? `, ${sp.n} emenda(s) de ${sp.l0} cm` : ''}`));
    }
  }
  out.radier = R;
  const vol = A * h / 100 + (Fp.radBb / 100) * Math.max(0, Fp.radHb - h) / 100 * per / 100;
  out.quant.push(['Radier', `${fmt(A)} m² × ${fmt(h)} cm + viga de borda ${fmt(Fp.radBb)}×${fmt(Fp.radHb)} (${fmt(per / 100)} m)`, fmt(vol)]);
  out.quant.push(['Lona plástica / camada de brita', `${fmt(A)} m²`, '—']);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Fundação lançada pelo usuário (como no Eberick/TQS): blocos sobre estacas, sapatas, vigas baldrame
// (com ou sem sapata corrida) e radiers.

export function fundElsDefault(): ElementosFundacao { return {blocos: [], sapatas: [], baldrames: [], radiers: []}; }
/** próximo nome livre com o prefixo dado (B1, B2…) */
export const nameN = (arr: {name: string}[], p: string): string => { let n = 0; arr.forEach(o => { const m = new RegExp('^' + p + '(\\d+)$').exec(o.name); if (m) n = Math.max(n, +m[1]!); }); return p + (n + 1); };
export let FUID = 0;
export const fuid = (): string => 'f' + Date.now().toString(36) + (FUID++).toString(36);
/** converte o resultado do gerador automático em elementos editáveis */
export function fundAutoEls(S: any, RESALL: Record<string, any>, CALC: any, tipo: string, modo?: string): ElementosFundacao {
  const Ed = estType(normFund({...S.fund}), S.fund.estDef);
  const S2 = {...S, fund: {...S.fund, tipo, sapModo: modo || S.fund.sapModo, spt: '', estTipo: Ed.e.tipo, estD: Ed.D, estL: Ed.L, estPadm: Ed.Pa || Ed.Pstr || 150}};
  const K = fundAuto(S2, RESALL, CALC), els = fundElsDefault();
  if (K.radier) { const R = K.radier; R.ex.forEach((r: any, i: number) => els.radiers.push({id: fuid(), name: 'R' + (i + 1), x1: Math.round(r.x1), y1: Math.round(r.y1), x2: Math.round(r.x2), y2: Math.round(r.y2), h: R.h})); return els; }
  const res = RESALL[S.floors[0].id];
  for (const l of res.lines) els.baldrames.push({id: fuid(), name: 'VB' + (els.baldrames.length + 1), x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, b: null, h: null, corrida: K.corridas.length ? true : false, Bc: null});
  for (const b of K.blocks) { const o = (b.p.on[0] && b.p.on[0].l.o) || 'H'; els.blocos.push({id: fuid(), name: 'B' + (els.blocos.length + 1), x: Math.round(b.p.x), y: Math.round(b.p.y), n: b.n, dir: o === 'H' ? 'x' : 'y', est: Ed.id}); }
  for (const sp of K.sapatas) els.sapatas.push({id: fuid(), name: 'S' + (els.sapatas.length + 1), x: Math.round(sp.p.x), y: Math.round(sp.p.y), B: null, h: null});
  return els;
}

export interface ResultadoBloco {
  name: string; n: number; Rk: number; Nd: number; checks: Verificacao[]; memo: string[]; E: DadosEstaca;
  a?: number; b?: number; h?: number; e?: number; d?: number; w?: number; As?: number; Rs?: number; bars?: BarrasFund; arm?: string;
  nNeed?: number; ok?: boolean; el?: ElBloco; x?: number; y?: number; direct?: number;
  /** armadura de distribuição (NBR 6118:2026, 22.7.4.1.2): 20 % das trações de cada direção, em malha (cm²/m e malha) */
  dist?: {Fx: number; Fy: number; Ax: number; Ay: number; mx: MalhaFund; my: MalhaFund};
}
/** bloco sobre 1 estaca (fendilhamento) ou 2, 3 e 4 estacas (método das bielas, Blévot) */
export function blockDesign(name: string, R: number, n: number, Fp: Pick<ParamFund, 'cob'>, E: DadosEstaca, M: MatMotor, bB: number, gConc: number): ResultadoBloco {
  const D = E.D, Nd = 1.4 * R, bl: ResultadoBloco = {name, n, Rk: R, Nd, checks: [], memo: [], E};
  const Pa = E.Pa || Infinity, PaT = E.Pa ? fmt(E.Pa) + ' kN' : 'não informada';
  if (n <= 1) {
    // NBR 6122:2022, 7.7.1: blocos com dimensão em planta ≥ 60 cm (com a chave nbr2026)
    const h = Math.max(40, ceil5(D + 15)), a = Math.max(ceil5(D + 30), ceil5(bB + 20), M.lb25 ? 60 : 0), w = gConc * (a / 100) ** 2 * h / 100;
    const T1 = 0.25 * Nd * (1 - bB / a), As = Math.max(T1 / M.fyd, 1.6), st = pickMesh(As / (a / 100), false);
    Object.assign(bl, {a, b: a, h, w, As, arm: `estribos horizontais ${st.txt.replace(/c\/\d+/, 'c/10')} nas 2 direções + 4Ø10 verticais (gaiola)`});
    bl.checks.push({k: 'carga na estaca', ok: !!E.Pa && R + w <= Pa + 1e-9, txt: `N_k = ${fmt(R)} + bloco ${fmt(w)} = ${fmt(R + w)} kN ≤ P_adm (${esc0(E.nome)}) = ${PaT}`});
    bl.memo.push(`Bloco de 1 estaca ${fmt(a)}×${fmt(a)}×${fmt(h)} cm (estaca embutida 10 cm). Fendilhamento T = 0,25·N_d·(1 − b/a) = ${fmt(T1)} kN → A_s = ${fmt(As)} cm² por direção.`);
  } else if (n >= 3) {
    // Blévot: 3 estacas em triângulo equilátero ou 4 em quadrado, espaçamento e
    const e = Math.max(3 * D, D + 60), ap = bB, kR = 0.9;
    const dmin = (n === 3 ? 0.58 : 0.71) * (e - ap / 2), d = ceil5(Math.max(dmin, (n === 3 ? 0.65 : 0.8) * (e - ap / 2))), h = ceil5(d + 10);
    const a = ceil5(e + D + 30), b = n === 3 ? ceil5(e * Math.sqrt(3) / 2 + D + 30) : a;
    const w = gConc * (a / 100) * (b / 100) * h / 100 * (n === 3 ? 0.75 : 1);
    const lev = n === 3 ? e * Math.sqrt(3) / 3 - 0.3 * ap : e * Math.SQRT2 / 2 - ap * Math.SQRT2 / 4, tg = d / lev, s2 = tg * tg / (1 + tg * tg), th = Math.atan(tg) * 180 / Math.PI;
    const Rr = Nd / (n * tg), Rs = n === 3 ? Rr / Math.sqrt(3) : Rr / Math.SQRT2; // força radial e força nos lados
    const As = Math.max(Rs / M.fyd, 1.6), Ap = bB * bB * 2, sP = Nd / (Ap * s2), sE = Nd / (n * E.Ae * s2), limP = (n === 3 ? 1.75 : 2.1) * kR * M.fcd;
    const bars = pickBars(As, 40, Fp.cob, 2);
    Object.assign(bl, {a, b, h, e, d, w, As, Rs, bars, arm: `${bars.txt} em cada lado (${n} faixas sobre as estacas) + malha Ø8 c/15 + estribos horizontais Ø8 c/15`});
    bl.checks.push({k: 'carga nas estacas', ok: !!E.Pa && (R + w) / n <= (E.Pa || Infinity) + 1e-9, txt: `(N_k + bloco)/${n} = ${fmt((R + w) / n)} kN ≤ P_adm (${esc0(E.nome)}) = ${E.Pa ? fmt(E.Pa) + ' kN' : 'não informada'}`});
    bl.checks.push({k: 'ângulo das bielas', ok: th >= 45 - 1e-6 && th <= 55 + 1e-6, txt: `θ = ${fmt(th)}° (45° a 55°)`});
    bl.checks.push({k: 'biela junto à baldrame', ok: sP <= limP + 1e-9, txt: `σ = ${fmt(sP * 10)} MPa ≤ ${n === 3 ? '1,75' : '2,1'}·k_R·f_cd = ${fmt(limP * 10)} MPa`});
    bl.checks.push({k: 'biela junto à estaca', ok: sE <= 0.85 * kR * M.fcd + 1e-9, txt: `σ = ${fmt(sE * 10)} MPa ≤ 0,85·k_R·f_cd = ${fmt(0.85 * kR * M.fcd * 10)} MPa`});
    bl.memo.push(`Bloco de ${n} estacas (Blévot): e = ${fmt(e)} cm, ${fmt(a)}×${fmt(b)}×${fmt(h)} cm, d = ${fmt(d)} cm (mín. ${fmt(dmin)}), tg θ = ${fmt(tg)}. Força radial R'_s = N_d/(${n}·tg θ) = ${fmt(Rr)} kN → força em cada lado R_s = ${fmt(Rs)} kN → A_s = ${fmt(As)} cm² por lado → ${bars.txt}.`);
  } else {
    const e = Math.max(3 * D, D + 60), ap = bB;
    const d = Math.max(ceil5(0.6 * (e - ap / 2)), ceil5(0.5 * (e - ap / 2))), h = ceil5(d + 10), a = ceil5(e + D + 30), b = Math.max(ceil5(D + 30), ceil5(bB + 20), M.lb25 ? 60 : 0);
    const w = gConc * (a / 100) * (b / 100) * h / 100, tg = d / (e / 2 - ap / 4), s2 = tg * tg / (1 + tg * tg);
    // Bastos (Blocos de Fundação, 6.3): nos ensaios de Blévot a força na armadura foi 15 % maior que a teórica, por
    // isso R_s = 1,15·N_d·(2e − a_p)/(8d) (com a chave nbr2026; sem ela, o tirante teórico da 0.11.0)
    const kB = M.lb25 ? 1.15 : 1;
    const Rs = kB * Nd * (2 * e - ap) / (8 * d), As = Math.max(Rs / M.fyd, 1.6), Ap = bB * Math.min(e, a), sP = Nd / (Ap * s2), sE = Nd / (2 * E.Ae * s2), th = Math.atan(tg) * 180 / Math.PI;
    const bars = pickBars(As, b, Fp.cob, 2);
    Object.assign(bl, {a, b, h, e, d, w, As, Rs, bars, arm: `${bars.txt} (tirante sobre as estacas) + estribos Ø8 c/15 + armadura de pele`});
    bl.checks.push({k: 'carga nas estacas', ok: !!E.Pa && (R + w) / 2 <= Pa + 1e-9, txt: `(N_k + bloco)/2 = ${fmt((R + w) / 2)} kN ≤ P_adm (${esc0(E.nome)}) = ${PaT}`});
    bl.checks.push({k: 'ângulo das bielas', ok: th >= 45 - 1e-6 && th <= 55 + 1e-6, txt: `θ = ${fmt(th)}° (45° a 55°)`});
    bl.checks.push({k: 'biela junto à baldrame', ok: sP <= 1.26 * M.fcd + 1e-9, txt: `σ = ${fmt(sP * 10)} MPa ≤ 1,26·f_cd = ${fmt(1.26 * M.fcd * 10)} MPa`});
    bl.checks.push({k: 'biela junto à estaca', ok: sE <= 0.765 * M.fcd + 1e-9, txt: `σ = ${fmt(sE * 10)} MPa ≤ 0,77·f_cd = ${fmt(0.765 * M.fcd * 10)} MPa`});
    bl.memo.push(`Bloco de 2 estacas (Blévot): e = ${fmt(e)} cm, ${fmt(a)}×${fmt(b)}×${fmt(h)} cm, d = ${fmt(d)} cm, tg θ = ${fmt(tg)}. Tirante R_s = ${kB > 1 ? '1,15·' : ''}N_d·(2e − a)/(8d) = ${fmt(Rs)} kN → A_s = ${fmt(As)} cm² → ${bars.txt}.`);
  }
  // NBR 6118:2026, 22.7 (conferência de 23/11/2026; ausente com a chave nbr2026 = false, via M.lb25)
  if (M.lb25 && n >= 2 && bl.Rs != null) {
    const a = bl.a!, b = bl.b!, h = bl.h!, Rs = bl.Rs;
    // bloco rígido por critério análogo ao das sapatas (22.7.1 e 22.6.1): h ≥ (a − a_p)/3 nas duas direções
    const hR = Math.max(a - bB, b - bB) / 3;
    bl.checks.push({k: 'bloco rígido', ok: h >= hR - 1e-6, txt: `h = ${fmt(h)} cm ${h >= hR - 1e-6 ? '≥' : '<'} (a − a_p)/3 = ${fmt(hR)} cm (NBR 6118, 22.7.1)`});
    // armadura de distribuição (22.7.4.1.2): malha nas duas direções com 20 % das trações de cada uma. Trações por
    // direção: 2 estacas, R_s (e o mesmo na transversal, a favor da segurança); 3 estacas, 2R_s em x e √3·R_s em y;
    // 4 estacas, 2R_s em cada direção
    const Fx = n === 2 ? Rs : 2 * Rs, Fy = n === 2 ? Rs : n === 3 ? Math.sqrt(3) * Rs : 2 * Rs;
    const Ax = 0.2 * Fx / M.fyd, Ay = 0.2 * Fy / M.fyd;
    const mx = pickMesh(Math.max(Ax / (b / 100), 100 * BARR[2]!.A / 15), false), my = pickMesh(Math.max(Ay / (a / 100), 100 * BARR[2]!.A / 15), false);
    bl.dist = {Fx, Fy, Ax, Ay, mx, my};
    bl.checks.push({k: 'armadura de distribuição', ok: true, txt: `20 % das trações (NBR 6118, 22.7.4.1.2): ${fmt(Ax)} cm² em x → ${mx.txt}; ${fmt(Ay)} cm² em y → ${my.txt} (mínimo Ø8 c/15)`});
    // armadura de suspensão (22.7.4.1.3): se a distribuição passar de 25 % ou as estacas estiverem a mais de 3h
    const susp = n >= 2 && bl.e != null && bl.e > 3 * h;
    bl.checks.push({k: 'armadura de suspensão', ok: !susp, txt: susp ? `espaçamento entre estacas ${fmt(bl.e!)} cm > 3h = ${fmt(3 * h)} cm: prever armadura de suspensão (NBR 6118, 22.7.4.1.3)` : `distribuição com 20 % (≤ 25 %) e e = ${fmt(bl.e!)} cm ≤ 3h = ${fmt(3 * h)} cm: dispensada (NBR 6118, 22.7.4.1.3)`});
    bl.arm = (bl.arm ?? '').replace('malha Ø8 c/15', `malha ${mx.txt} (x) e ${my.txt} (y)`) + (n === 2 ? ` + malha inferior ${mx.txt} (x) e ${my.txt} (y)` : '');
  }
  if (E.Pstr) {
    const okE = (R + bl.w!) / n <= E.Pstr + 1e-9, sgE = E.sig ?? E.T.sig!;
    // NBR 6122:2022, 8.6.3: o valor da Tabela 4 é a tensão abaixo da qual a estaca dispensa armadura (salvo a de ligação);
    // acima dela a estaca deve ser armada e dimensionada pela NBR 6118, o que o programa não faz: fica como limite
    bl.checks.push({k: 'tensão na estaca (estrutural)', ok: okE, txt: `N/A = ${fmt((R + bl.w!) / n / E.Ae * 10)} MPa ${okE ? '≤' : '>'} ${fmt(sgE)} MPa (${esc0(E.T.nome)}, NBR 6122` + (M.lb25 ? `, Tabela 4: abaixo deste valor a estaca dispensa armadura, salvo a de ligação com o bloco${okE ? '' : '; acima, armar e dimensionar a estaca como pilar (NBR 6118), fora do escopo do programa'})` : ')')});
  }
  bl.nNeed = E.Pa ? Math.max(1, Math.ceil((R + (bl.w || 0)) / E.Pa - 1e-9)) : n;
  bl.ok = bl.checks.every(c => c.ok);
  return bl;
}

export interface ResultadoSapata {
  name: string; Rk: number; B: number; h: number; d: number; T: number; As: number; mt: MalhaFund; sigE: number; vol: number;
  ok: boolean; checks: Verificacao[]; auto: boolean; memo: string[]; el?: ElSapata; x?: number; y?: number; direct?: number; w?: number;
}
/** armadura mínima de uma estaca moldada in loco (só de ligação com o bloco, para compressão até a tensão da Tabela 4) */
export interface ArmaduraEstaca { As: number; d: number; n: number; L: number; txt: string; }
/**
 * NBR 6122:2022, 8.6.3 e Tabela 4: estaca moldada in loco comprimida abaixo da tensão da tabela dispensa armadura,
 * exceto a de ligação com o bloco: taxa mínima de 0,4 % da seção, no comprimento útil mínimo da tabela (2 m nas
 * escavadas sem fluido e Strauss, 4 m nas hélices, incluindo o trecho de ligação). Barras soltas, sem estribos
 * (Anexo G.5); adotadas no mínimo 4 barras (Anexo N), a menor bitola de Ø8 a Ø16 que resolve com até 8 barras.
 * Pré-moldadas (sem Tabela 4): null.
 */
export function armaduraEstaca(E: Pick<DadosEstaca, 'T' | 'Ae'>): ArmaduraEstaca | null {
  const t4 = E.T.t4; if (!t4) return null;
  const As = 0.004 * E.Ae;
  for (const b of BARR.filter(x => x.d >= 8 && x.d <= 16)) {
    const n = Math.max(4, Math.ceil(As / b.A - 1e-9));
    if (n <= 8 || b.d === 16) return {As, d: b.d, n, L: t4.Larm * 100, txt: `${n}Ø${fmt(b.d)} × ${fmt(t4.Larm)} m`};
  }
  return null;
}

/** sapata isolada quadrada rígida: dimensões pela tensão admissível, armadura pelo método das bielas (T = N_d·(B − a)/8d) */
export function sapataDesign(name: string, R: number, Bu: number | null, hu: number | null, Fp: Pick<ParamFund, 'sigma' | 'sapHmin' | 'cob'>, M: MatMotor, ap: number, gConc: number): ResultadoSapata {
  const sig = +Fp.sigma || 150;
  let B = Bu || 60, h = hu || Fp.sapHmin;
  if (!Bu) for (let it = 0; it < 20; it++) { const Nt = R + gConc * (B / 100) ** 2 * h / 100; const Bn = Math.max(60, ceil5(Math.sqrt(Nt / sig) * 100)); if (!hu) h = Math.max(Fp.sapHmin, ceil5((Bn - ap) / 3)); if (Bn === B) break; B = Bn; }
  else if (!hu) h = Math.max(Fp.sapHmin, ceil5((B - ap) / 3));
  const d = h - Fp.cob - 0.8, Nd = 1.4 * R, T = Nd * (B - ap) / (8 * d), As = Math.max(T / M.fyd, 0.67 * M.rmin * B * h);
  const mt = pickMesh(As / (B / 100), false), sigE = (R + gConc * (B / 100) ** 2 * h / 100) / (B / 100) ** 2;
  const tau = Nd / (4 * ap * d), tRd2 = 0.27 * (1 - M.fck / 250) * M.fcd;
  const checks: Verificacao[] = [{k: 'tensão no solo', ok: sigE <= sig + 1e-6, txt: `σ = ${fmt(sigE)} kPa ≤ σ_adm = ${fmt(sig)} kPa`},
    {k: 'rigidez', ok: h >= (B - ap) / 3 - 1e-6, txt: `h = ${fmt(h)} ${h >= (B - ap) / 3 - 1e-6 ? '≥' : '<'} (B − a)/3 = ${fmt((B - ap) / 3)} cm`},
    {k: 'biela comprimida', ok: tau <= tRd2 + 1e-9, txt: `τ_Sd = ${fmt(tau * 10)} MPa ≤ τ_Rd2 = ${fmt(tRd2 * 10)} MPa`}];
  // NBR 6122:2022, 7.7.1: sapatas isoladas com dimensão em planta ≥ 60 cm (o automático já parte de 60; vale para B informado)
  if (M.lb25) checks.splice(1, 0, {k: 'dimensão mínima', ok: B >= 60 - 1e-6, txt: `B = ${fmt(B)} cm ${B >= 60 - 1e-6 ? '≥' : '<'} 60 cm (NBR 6122, 7.7.1)`});
  return {name, Rk: R, B, h, d, T, As, mt, sigE, vol: (B / 100) ** 2 * h / 100, ok: checks.every(c => c.ok), checks, auto: !Bu,
    memo: [`Sapata ${name}: N_k = ${fmt(R)} kN. B = ${fmt(B)} cm${Bu ? ' (informado)' : ' = √(N/σ)'}, h = ${fmt(h)} cm, d = ${fmt(d)} cm. Bielas: T = N_d·(B − a)/(8d) = ${fmt(T)} kN por direção → A_s = ${fmt(As)} cm² → <b>${mt.txt}</b> nas duas direções.`]};
}

// ---------------------------------------------------------------------------------------------------------------
// cálculo da fundação lançada

/** elemento de fundação pontual (bloco ou sapata) com a carga recebida */
type Pontual = {x: number; y: number; sz: [number, number]; R: number; direct: number} & ({t: 'bloco'; el: ElBloco} | {t: 'sapata'; el: ElSapata});
/** baldrame em cálculo */
export interface Baldrame {
  vb: ElBaldrame; hz: boolean; x1: number; x2: number; y1: number; y2: number; L: number; b: number; h: number;
  loads: CargaTrecho[]; loadsG: CargaTrecho[]; pts: {s: number; P: number}[];
  sups: {s: number; f?: Pontual; beam?: Baldrame; sB?: number}[]; rests: Baldrame[]; R: number;
}
interface RadierEl { r: ElRadier; x1: number; x2: number; y1: number; y2: number; segs: Map<LinhaPag, TrechoCarga[]>; }

/** armadura da baldrame quando não há dimensionamento (menos de 2 apoios): só o texto "—" */
export interface SemArmadura { txt: string; A?: undefined; n?: undefined; d?: undefined; s?: undefined; }
/** viga baldrame (com ou sem sapata corrida) calculada por fundAll */
export interface ResultadoBaldrame {
  vb: ElBaldrame; B: Baldrame; name: string; b: number; h: number; L: number; checks: Verificacao[]; memo: string[];
  /** com sapata corrida */ corr: boolean;
  inf?: BarrasFund | SemArmadura; sup?: BarrasFund | SemArmadura; est?: EstriboFund | SemArmadura | null;
  nApoios?: number; vmax?: number; bal?: number; Mp?: number; Mn?: number; Vd?: number;
  cb?: ResVigaContinua; pele?: ReturnType<typeof skin>;
  // sapata corrida
  Bc?: number; hc?: number; qk?: number; mt?: MalhaFund; ml?: BarrasFund; volC?: number;
  /** volume de concreto da viga (m³) */ vol: number; /** carga total (kN) */ N: number; /** recalque (mm) */ w?: number; ok: boolean;
}
/** distorção angular entre dois apoios vizinhos */
export interface Recalque { a: string; b: string; /** recalque diferencial (mm) */ dw: number; /** distância (cm) */ L: number; beta: number; ok: boolean; }
/** bloco e sapata depois que fundAll associa o elemento lançado e a carga recebida */
export type BlocoLancado = ResultadoBloco & {el: ElBloco; x: number; y: number; direct: number};
export type SapataLancada = ResultadoSapata & {el: ElSapata; x: number; y: number; direct: number};
/** resultado de fundAll */
export interface ResultadoFundacao {
  Fp: ParamFund; M: MatMotor; els: ElementosFundacao; warn: string[];
  blocks: BlocoLancado[]; sapatas: SapataLancada[]; beams: ResultadoBaldrame[]; radiers: ResultadoRadier[];
  /** linhas [descrição, quantidade, volume de concreto (m³)] */ quant: string[][];
  /** paredes sem fundação embaixo */ free: {label: string; N: number}[];
  perEl: Map<unknown, unknown>; bars: LinhaFerro[]; settle: Recalque[];
  Nwalls?: number; estTypes?: DadosEstaca[]; info?: string; nEst?: number; /** área de lastro (m², NBR 6122, 7.7.3) */ lastro?: number; ok?: boolean; empty?: boolean;
  anc?: {d: number; lb: number; lbm: number; lbg: number; l50: number; l100: number}[]; resumo?: ReturnType<typeof steelSummary>;
}

export function fundAll(S: any, RESALL: Record<string, ResultadoPaginacao>, CALC: ResultadoAlvenaria): ResultadoFundacao {
  const Fp: ParamFund = {...FUND_DEF, ...(S.fund || {})}, P: ParamCalc = CALC.P, Pc: ParamConc = {...CONC_DEF, ...(S.conc || {}), fck: Fp.fck}, M = mat(Pc);
  const els: ElementosFundacao = {...fundElsDefault(), ...(Fp.els || {})};
  const out: ResultadoFundacao = {Fp, M, els, warn: [] as string[], blocks: [] as BlocoLancado[], sapatas: [] as SapataLancada[], beams: [] as ResultadoBaldrame[], radiers: [] as ResultadoRadier[], quant: [] as string[][], free: [] as {label: string; N: number}[], perEl: new Map(), bars: [] as LinhaFerro[], settle: [] as Recalque[]};
  const ps = psiOf('', Pc), hasSoil = Fp.Es! > 0;
  const f0 = S.floors[0], res = RESALL[f0.id]; if (!res) return out;
  normFund(Fp);
  const L0: LinhaPag[] = res.lines;
  const segs = new Map<LinhaPag, TrechoCarga[]>(); L0.forEach(l => segs.set(l, []));
  for (const r of (CALC.found || [])) { const a = segs.get(r.l); if (a) a.push({a: Math.max(0, r.a), b: Math.min(r.l.L, r.b), G: r.nG, Q: r.nQ}); }
  L0.filter(l => l.kind === 'vedacao').forEach(l => segs.get(l)!.push({a: 0, b: l.L, G: P.pPar * l.top / 100, Q: 0}));
  let Nwalls = 0; L0.forEach(l => segs.get(l)!.forEach(s => { Nwalls += (s.G + s.Q) * (s.b - s.a) / 100; })); out.Nwalls = Nwalls;
  const n22 = !!M.lb25, eT = (id: string | null | undefined) => estType(Fp, id, n22);
  const estTypes: DadosEstaca[] = out.estTypes = Fp.estacas!.map(e => eT(e.id));
  const usedT = new Set(els.blocos.map(b => eT(b.est).id));
  estTypes.filter(E => usedT.has(E.id)).forEach(E => {
    if (!E.Pa) out.warn.push(`Estaca ${E.nome}: informe a capacidade de carga (carga admissível) no cadastro de estacas.`);
    else if (E.Pstr && E.Pa > E.Pstr + 1e-6) out.warn.push(`Estaca ${E.nome}: capacidade informada (${fmt(E.Pa)} kN) acima do limite estrutural de ${fmt(E.Pstr)} kN (${fmt(E.sig ?? E.T.sig!)} MPa, NBR 6122).`);
    // NBR 6122:2022, Tabela 4: classe mínima do concreto da estaca moldada in loco conforme a CAA
    const t4 = n22 ? E.T.t4 : undefined, fMin = t4 ? t4.fck[Pc.caa === 'III' || Pc.caa === 'IV' ? 1 : 0] : 0;
    if (t4 && Fp.fck < fMin - 1e-9) out.warn.push(`Estaca ${E.nome} (${E.T.nome.split(' (')[0]!.toLowerCase()}): o concreto das fundações (f_ck = ${fmt(Fp.fck)} MPa) está abaixo do mínimo de ${fmt(fMin)} MPa para a CAA ${Pc.caa} (NBR 6122, Tabela 4): especifique ao menos C${fMin} para as estacas.`);
  });
  // geometria dos elementos
  const bOf = (vb: ElBaldrame) => Math.max(10, vb.b || Fp.bB), hOf = (vb: ElBaldrame) => Math.max(20, vb.h || Fp.hB);
  const VB: Baldrame[] = els.baldrames.map(vb => {
    const hz = vb.y1 === vb.y2, x1 = Math.min(vb.x1, vb.x2), x2 = Math.max(vb.x1, vb.x2), y1 = Math.min(vb.y1, vb.y2), y2 = Math.max(vb.y1, vb.y2);
    return {vb, hz, x1, x2, y1, y2, L: hz ? x2 - x1 : y2 - y1, b: bOf(vb), h: hOf(vb), loads: [], loadsG: [], pts: [], sups: [], rests: [], R: 0};
  });
  const along = (B: Baldrame, x: number, y: number): number | null => {
    const tol = Math.max(B.b / 2, 2);
    if (B.hz) { if (Math.abs(y - B.y1) > tol || x < B.x1 - 1 || x > B.x2 + 1) return null; return x - B.x1; }
    if (Math.abs(x - B.x1) > tol || y < B.y1 - 1 || y > B.y2 + 1) return null; return y - B.y1;
  };
  const blkSize = (bl: ElBloco): [number, number] => {
    const D = eT(bl.est).D, a1 = Math.max(ceil5(D + 30), ceil5(Fp.bB + 20), n22 ? 60 : 0), n = +bl.n || 1;
    if (n <= 1) return [a1, a1];
    const e = Math.max(3 * D, D + 60), a = ceil5(e + D + 30);
    if (n === 3) { const b = ceil5(e * Math.sqrt(3) / 2 + D + 30); return bl.dir === 'y' ? [b, a] : [a, b]; }
    if (n === 4) return [a, a];
    return bl.dir === 'y' ? [a1, a] : [a, a1];
  };
  const FO: Pontual[] = [...els.blocos.map((bl): Pontual => ({t: 'bloco', el: bl, x: bl.x, y: bl.y, sz: blkSize(bl), R: 0, direct: 0})), ...els.sapatas.map((sp): Pontual => ({t: 'sapata', el: sp, x: sp.x, y: sp.y, sz: [sp.B || 60, sp.B || 60], R: 0, direct: 0}))];
  const inFO = (f: Pontual, x: number, y: number) => Math.abs(x - f.x) <= f.sz[0] / 2 + 1 && Math.abs(y - f.y) <= f.sz[1] / 2 + 1;
  const RD: RadierEl[] = els.radiers.map(r => ({r, x1: Math.min(r.x1, r.x2), x2: Math.max(r.x1, r.x2), y1: Math.min(r.y1, r.y2), y2: Math.max(r.y1, r.y2), segs: new Map(L0.map(l => [l, [] as TrechoCarga[]]))}));
  // distribuição das cargas das paredes (trechos de 10 cm)
  const freeBy = new Map<string, number>();
  for (const l of L0) for (const sg of segs.get(l)!) {
    for (let a = sg.a; a < sg.b - 1e-6; a += 10) {
      const b = Math.min(sg.b, a + 10), m = (a + b) / 2, [x, y] = lineAt(l, m, 0), G = sg.G * (b - a) / 100, Q = sg.Q * (b - a) / 100;
      const rd = RD.find(r => x >= r.x1 - 1 && x <= r.x2 + 1 && y >= r.y1 - 1 && y <= r.y2 + 1);
      if (rd) { rd.segs.get(l)!.push({a, b, G: sg.G, Q: sg.Q}); continue; }
      const B = VB.find(B => along(B, x, y) !== null && (B.hz === (l.o === 'H')));
      if (B) { const s = along(B, x, y)!; B.loads.push({a: s - (b - a) / 2, b: s + (b - a) / 2, w: (G + Q) / (b - a)}); B.loadsG.push({a: s - (b - a) / 2, b: s + (b - a) / 2, w: G / (b - a)}); continue; }
      const B2 = VB.find(B => along(B, x, y) !== null);
      if (B2) { const s = along(B2, x, y)!; B2.loads.push({a: s - 5, b: s + 5, w: (G + Q) / 10}); B2.loadsG.push({a: s - 5, b: s + 5, w: G / 10}); continue; }
      const f = FO.find(f => inFO(f, x, y));
      if (f) { f.R += G + Q; f.direct += G + Q; continue; }
      freeBy.set(l.label, (freeBy.get(l.label) || 0) + G + Q);
    }
  }
  for (const [lab, v] of freeBy) { out.free.push({label: lab, N: v}); out.warn.push(`Parede ${lab}: ${fmt(v)} kN sem fundação embaixo — lance baldrame, sapata, bloco ou radier sob ela.`); }
  // apoios das baldrames
  for (const B of VB) {
    if (B.vb.corrida) continue;
    for (const f of FO) {
      const s = B.hz ? (Math.abs(f.y - B.y1) <= f.sz[1] / 2 + 1 && f.x >= B.x1 - f.sz[0] / 2 && f.x <= B.x2 + f.sz[0] / 2 ? Math.max(0, Math.min(B.L, f.x - B.x1)) : null)
        : (Math.abs(f.x - B.x1) <= f.sz[0] / 2 + 1 && f.y >= B.y1 - f.sz[1] / 2 && f.y <= B.y2 + f.sz[1] / 2 ? Math.max(0, Math.min(B.L, f.y - B.y1)) : null);
      if (s !== null && !B.sups.some(q => Math.abs(q.s - s) < 1)) B.sups.push({s, f});
    }
  }
  // baldrame apoiada em outra baldrame (pontas)
  for (const A of VB) for (const s of [0, A.L]) {
    if (A.vb.corrida || A.sups.some(q => Math.abs(q.s - s) < 1)) continue;
    const x = A.hz ? A.x1 + s : A.x1, y = A.hz ? A.y1 : A.y1 + s;
    const B = VB.find(B => B !== A && B.hz !== A.hz && along(B, x, y) !== null);
    if (B) { A.sups.push({s, beam: B, sB: along(B, x, y)!}); B.rests.push(A); }
  }
  // pontas que se apoiam mutuamente (canto sem bloco/sapata): não há apoio real
  for (const A of VB) for (const q of [...A.sups]) if (q.beam) {
    const B = q.beam, x = A.hz ? A.x1 + q.s : A.x1, y = A.hz ? A.y1 : A.y1 + q.s;
    const back = B.sups.find(r => r.beam === A && Math.abs((B.hz ? B.x1 + r.s : B.x1) - x) < 1 && Math.abs((B.hz ? B.y1 : B.y1 + r.s) - y) < 1);
    if (back) {
      A.sups = A.sups.filter(r => r !== q); B.sups = B.sups.filter(r => r !== back); A.rests = A.rests.filter(r => r !== B); B.rests = B.rests.filter(r => r !== A);
      out.warn.push(`Encontro de ${A.vb.name} e ${B.vb.name} em (${fmt(x)}; ${fmt(y)}) sem bloco ou sapata: as duas ficam em balanço nesse ponto.`);
    }
  }
  // ordem: primeiro as vigas que se apoiam nas outras
  const done = new Set<Baldrame>(), order: Baldrame[] = [];
  for (let it = 0; it < VB.length + 2 && order.length < VB.length; it++) for (const B of VB) if (!done.has(B) && B.rests.every(A => done.has(A) || A === B)) { done.add(B); order.push(B); }
  VB.forEach(B => { if (!done.has(B)) { order.push(B); out.warn.push(`${B.vb.name}: apoios circulares entre baldrames — confira os apoios.`); } });
  const c = Fp.cob;
  for (const B of order) {
    const vb = B.vb, bB = B.b, hB = B.h, self = P.gConc * bB * hB / 1e4 / 100; // kN/cm
    const loads: CargaTrecho[] = [...B.loads, {a: 0, b: B.L, w: self}, ...B.pts.map(p => ({a: p.s - 5, b: p.s + 5, w: p.P / 10}))];
    // vol, N e ok são preenchidos abaixo, antes de entrar em out.beams
    const r = {vb, B, name: vb.name, b: bB, h: hB, L: B.L, checks: [] as Verificacao[], memo: [] as string[], corr: !!vb.corrida} as ResultadoBaldrame;
    const totN = loads.reduce((a, q) => a + q.w * (Math.min(B.L, q.b) - Math.max(0, q.a)), 0);
    if (vb.corrida) {
      // sapata corrida sob a baldrame (apoio contínuo)
      const sig = +Fp.sigma || 150, bins = new Float64Array(Math.max(1, Math.ceil(B.L / 10)));
      loads.forEach(q => { for (let i = 0; i < bins.length; i++) { const a = i * 10, b = Math.min(B.L, a + 10), ov = Math.min(b, q.b) - Math.max(a, q.a); if (ov > 0) bins[i]! += q.w * ov; } });
      const qk = Math.max(...Array.from(bins).map((v, i) => v / Math.max(1e-6, Math.min(B.L, (i + 1) * 10) - i * 10) * 100)); // kN/m
      const Bc = vb.Bc || Math.max(40, ceil5(1.05 * qk / sig * 100)), h = Math.max(Fp.sapHmin, ceil5((Bc - bB) / 3)), d = h - c - 0.5;
      const qd = 1.4 * qk, T = qd * (Bc - bB) / (8 * d), As = Math.max(T / M.fyd, 0.67 * M.rmin * 100 * h), mt = pickMesh(As, false);
      const ml = pickBars(Math.max(0.2 * mt.A, 0.9) * (Bc / 100), Bc, c, 3), sigE = (qk + P.gConc * Bc * h / 1e4) / (Bc / 100);
      const Amin = M.rmin * bB * hB, bm = pickBars(Amin, bB, c);
      r.checks.push({k: 'tensão no solo', ok: sigE <= sig + 1e-6, txt: `σ = ${fmt(sigE)} kPa ≤ σ_adm = ${fmt(sig)} kPa (q_k máx = ${fmt(qk)} kN/m)`});
      r.checks.push({k: 'rigidez', ok: true, txt: `h = ${fmt(h)} ≥ (B − b)/3 = ${fmt((Bc - bB) / 3)} cm`});
      Object.assign(r, {Bc, hc: h, qk, mt, ml, inf: bm, sup: bm, est: {txt: 'Ø5 c/20'}, nApoios: 0, vmax: 0, Mp: 0, Mn: 0, Vd: 0, volC: Bc * h * B.L / 1e6});
      r.memo.push(`Sapata corrida sob ${vb.name}: q_k máx = ${fmt(qk)} kN/m. B = ${vb.Bc ? fmt(Bc) + ' cm (informado)' : '1,05·q/σ = ' + fmt(Bc) + ' cm'}, h = ${fmt(h)} cm (rígida). Transversal T = q_d·(B − b)/(8d) = ${fmt(T)} kN/m → A_s = ${fmt(As)} cm²/m → <b>${mt.txt}</b>; longitudinal <b>${ml.txt}</b>. Baldrame como viga de rigidez com armadura mínima (${bm.txt} por face).`);
    } else if (B.sups.length < 2) {
      r.checks.push({k: 'apoios', ok: false, txt: `${B.sups.length} apoio(s): a baldrame precisa de pelo menos 2 (blocos, sapatas ou outra baldrame)`});
      Object.assign(r, {inf: {txt: '—'}, sup: {txt: '—'}, est: null, nApoios: B.sups.length, vmax: 0, Mp: 0, Mn: 0, Vd: 0});
      // a carga vai para o único apoio, se houver, para não se perder
      if (B.sups[0]) { const q = B.sups[0]; if (q.f) q.f.R += totN; else q.beam!.pts.push({s: q.sB!, P: totN}); }
    } else {
      B.sups.sort((a, b) => a.s - b.s);
      const cb = contBeam(B.L, B.sups.map(q => q.s), loads);
      B.sups.forEach((q, i) => { if (q.f) q.f.R += cb.R[i]!; else q.beam!.pts.push({s: q.sB!, P: cb.R[i]!}); });
      const d = hB - c - 0.5 - 0.6, Mp = 1.4 * Math.max(0, ...cb.M), Mn = 1.4 * Math.max(0, ...Array.from(cb.M, m => -m)), Vd = 1.4 * Math.max(...Array.from(cb.V, Math.abs));
      const fp: ResFlexao = flexRect(Mp, bB, d, M), fn = flexRect(Mn, bB, d, M), Amin = M.rmin * bB * hB;
      const inf = pickBars(Math.max(fp.As || 0, Amin), bB, c), sup = pickBars(Math.max(fn.As || 0, Amin), bB, c), sv = stirrups(Vd, bB, d, M);
      const spans: number[] = []; for (let i = 0; i + 1 < B.sups.length; i++) spans.push(B.sups[i + 1]!.s - B.sups[i]!.s);
      const bal = Math.max(B.sups[0]!.s, B.L - B.sups[B.sups.length - 1]!.s);
      r.checks.push({k: 'flexão', ok: fp.ok && fn.ok && inf.d <= 20 && sup.d <= 20, txt: fp.ok && fn.ok ? `M+_d = ${fmt(Mp / 100)} → ${inf.txt} · M−_d = ${fmt(Mn / 100)} kN·m → ${sup.txt}` : (fp.why || fn.why)});
      r.checks.push({k: 'cisalhamento', ok: sv.ok, txt: `V_d = ${fmt(Vd)} kN ≤ V_Rd2 = ${fmt(sv.VRd2)} kN → ${sv.est ? sv.est.txt : 'aumentar seção'}`});
      Object.assign(r, {cb, inf, sup, est: sv.est, nApoios: B.sups.length, vmax: Math.max(0, ...spans), bal, Mp, Mn, Vd});
      // fissuração (combinação frequente, proporcional às parcelas G e Q das cargas) e armadura de pele
      const sumL = (arr: CargaTrecho[]) => arr.reduce((a, q) => a + q.w * (q.b - q.a), 0), Gs = sumL(B.loadsG) + self * B.L, Ts = sumL(B.loads) + self * B.L, rf = Ts > 0 ? (Gs + ps.p1 * (Ts - Gs)) / Ts : 1;
      const fP = crackCheck(rf * Mp / 1.4, {b: bB, h: hB, d, As: inf.A, phi: inf.d, n: inf.n}, M, Pc), fN = crackCheck(rf * Mn / 1.4, {b: bB, h: hB, d, As: sup.A, phi: sup.d, n: sup.n}, M, Pc);
      r.checks.push({k: 'fissuração', ok: fP.ok && fN.ok, txt: `inferior: ${fP.txt} · superior: ${fN.txt}`}); r.pele = skin(bB, hB);
      r.memo.push(`Fissuração na combinação frequente (G + ${fmt(ps.p1)}·Q; fator ${fmt(rf)} sobre os momentos característicos).${r.pele ? ' Armadura de pele: ' + r.pele.txt + '.' : ''}`);
      r.memo.push(`Viga contínua sobre ${B.sups.length} apoios (${B.sups.map(q => q.f ? q.f.el.name : q.beam!.vb.name).join(', ')}), vão máximo ${fmt(Math.max(0, ...spans) / 100)} m${bal > 1 ? `, balanço ${fmt(bal)} cm` : ''}. Carga total ${fmt(totN)} kN (paredes, peso próprio${B.pts.length ? ', baldrames apoiadas' : ''}). Esforços por elementos finitos, apoios indeslocáveis. M+_d = ${fmt(Mp / 100)} kN·m → <b>${inf.txt}</b> (inferior); M−_d = ${fmt(Mn / 100)} kN·m → <b>${sup.txt}</b> (superior); V_d = ${fmt(Vd)} kN → <b>${sv.est ? sv.est.txt : '—'}</b>.`);
    }
    const wmax = Math.max(0, ...L0.filter(l => B.loads.length && (l.o === 'H') === B.hz && (B.hz ? Math.abs(l.y1 - B.y1) <= bB / 2 : Math.abs(l.x1 - B.x1) <= bB / 2)).map(l => l.t));
    if (wmax) r.checks.unshift({k: 'largura', ok: bB >= wmax - 1e-6, txt: `b = ${fmt(bB)} ≥ espessura da parede ${fmt(wmax)} cm`});
    r.vol = bB * hB * B.L / 1e6; r.N = totN;
    // recalque da sapata corrida
    if (vb.corrida && r.Bc) {
      if (hasSoil) { r.w = settle(r.qk! / (r.Bc! / 100), r.Bc! / 100, B.L / r.Bc!, Fp); r.checks.push({k: 'recalque', ok: r.w <= Fp.wlim + 1e-9, txt: `w = σ·B·(1 − ν²)·I_w/E_s = ${fmt(r.w)} mm ≤ ${fmt(Fp.wlim)} mm`}); }
    }
    // quadro de ferros
    const nm = vb.name, Lb = B.L + bB - 2 * c;
    if (r.inf && r.inf.d) { const s1 = withSplices(Lb + 2 * hook90(r.inf.d), r.inf.d, M); out.bars.push(barRow(nm, 'N1', r.inf.d, r.inf.n, s1.len, 'inferior' + (s1.n ? `, ${s1.n} emenda(s) de ${s1.l0} cm` : ''))); }
    if (r.sup && r.sup.d) { const s2 = withSplices(Lb + 2 * hook90(r.sup.d), r.sup.d, M, hB < 60); out.bars.push(barRow(nm, 'N2', r.sup.d, r.sup.n, s2.len, 'superior' + (s2.n ? `, ${s2.n} emenda(s) de ${s2.l0} cm` : ''))); }
    if (r.est && r.est.s) out.bars.push(barRow(nm, 'N3', r.est.d, Math.ceil(Lb / r.est.s) + 1, stirrupLen(bB, hB, c, r.est.d), `estribo c/${r.est.s}`));
    else if (vb.corrida) out.bars.push(barRow(nm, 'N3', 5, Math.ceil(Lb / 20) + 1, stirrupLen(bB, hB, c, 5), 'estribo c/20'));
    if (r.pele) out.bars.push(barRow(nm, 'N4', r.pele.d, 2 * r.pele.n, Lb, 'pele (2 faces)'));
    if (vb.corrida && r.mt) {
      out.bars.push(barRow(nm + ' (sapata corrida)', 'N5', r.mt.d, Math.floor(B.L / r.mt.s) + 1, r.Bc! - 2 * c + 2 * hook90(r.mt.d), `transversal ${r.mt.txt}`));
      const s3 = withSplices(B.L - 2 * c, r.ml!.d, M); out.bars.push(barRow(nm + ' (sapata corrida)', 'N6', r.ml!.d, r.ml!.n, s3.len, 'longitudinal (distribuição)'));
    }
    r.ok = r.checks.every((x: Verificacao) => x.ok);
    out.beams.push(r);
  }
  out.beams.sort((a, b) => els.baldrames.indexOf(a.vb) - els.baldrames.indexOf(b.vb));
  // blocos e sapatas
  for (const f of FO) {
    const bB = Fp.bB;
    if (f.t === 'bloco') {
      const n = Math.max(1, Math.min(4, +f.el.n || 1)); const bl = blockDesign(f.el.name, f.R, n, Fp, eT(f.el.est), M, bB, P.gConc); bl.el = f.el; bl.x = f.x; bl.y = f.y; bl.direct = f.direct;
      if (bl.nNeed! > n) { bl.ok = false; bl.checks.push({k: 'número de estacas', ok: false, txt: `precisa de ${bl.nNeed} estaca(s)${bl.nNeed! > 4 ? ' — aumente diâmetro ou comprimento' : ''}`}); }
      if (f.R < 0.1) bl.checks.push({k: 'carga', ok: true, txt: 'bloco sem carga — confira se está sob uma baldrame'});
      const c = Fp.cob, nm = bl.name, a = bl.a!, b = bl.b!, h = bl.h!;
      if (n === 1) { out.bars.push(barRow(nm, 'N1', 8, Math.floor((h - 2 * c) / 10) + 1, stirrupLen(a, a, c, 8), 'estribo horizontal fechado c/10')); out.bars.push(barRow(nm, 'N2', 8, 2 * (Math.floor((a - 2 * c) / 15) + 1), stirrupLen(a, h, c, 8), 'estribo vertical c/15 (2 direções)')); }
      else {
        const nl = n === 2 ? 1 : n, bars = bl.bars!;
        out.bars.push(barRow(nm, 'N1', bars.d, bars.n * nl, (n === 2 ? a : bl.e! + 40) - 2 * c + 2 * (h - 2 * c), n === 2 ? 'tirante sobre as estacas, ganchos até o topo' : `faixas sobre as estacas (${n} lados), ganchos até o topo`));
        if (bl.dist && n > 2) {
          // malha de distribuição (NBR 6118, 22.7.4.1.2), de face a face com ganchos
          out.bars.push(barRow(nm, 'N2', bl.dist.mx.d, Math.floor((b - 2 * c) / bl.dist.mx.s) + 1, a - 2 * c + 2 * hook90(bl.dist.mx.d), `malha inferior x (${bl.dist.mx.txt})`));
          out.bars.push(barRow(nm, 'N4', bl.dist.my.d, Math.floor((a - 2 * c) / bl.dist.my.s) + 1, b - 2 * c + 2 * hook90(bl.dist.my.d), `malha inferior y (${bl.dist.my.txt})`));
        } else out.bars.push(barRow(nm, 'N2', 8, Math.floor((a - 2 * c) / 15) + 1 + (n > 2 ? Math.floor((b - 2 * c) / 15) + 1 : 0), n > 2 ? Math.max(a, b) - 2 * c + 2 * hook90(8) : stirrupLen(b, h, c, 8), n > 2 ? 'malha inferior c/15' : 'estribo vertical c/15'));
        if (bl.dist && n === 2) {
          out.bars.push(barRow(nm, 'N4', bl.dist.mx.d, Math.floor((b - 2 * c) / bl.dist.mx.s) + 1, a - 2 * c + 2 * hook90(bl.dist.mx.d), `malha inferior x (${bl.dist.mx.txt})`));
          out.bars.push(barRow(nm, 'N5', bl.dist.my.d, Math.floor((a - 2 * c) / bl.dist.my.s) + 1, b - 2 * c + 2 * hook90(bl.dist.my.d), `malha inferior y (${bl.dist.my.txt})`));
        }
        out.bars.push(barRow(nm, 'N3', 8, Math.floor((h - 2 * c) / 15) + 1, stirrupLen(a, b, c, 8), 'estribo horizontal (pele) c/15'));
      }
      out.blocks.push(bl as BlocoLancado);
    } else {
      const sp = sapataDesign(f.el.name, f.R, f.el.B, f.el.h, Fp, M, bB, P.gConc); sp.el = f.el; sp.x = f.x; sp.y = f.y; sp.direct = f.direct;
      if (hasSoil) { sp.w = settle(sp.sigE, sp.B / 100, 1, Fp); sp.checks.push({k: 'recalque', ok: sp.w <= Fp.wlim + 1e-9, txt: `w = σ·B·(1 − ν²)·I_w/E_s = ${fmt(sp.w)} mm ≤ ${fmt(Fp.wlim)} mm (I_w = 0,82, sapata rígida)`}); sp.ok = sp.checks.every(c => c.ok); }
      const c = Fp.cob, nb = Math.floor((sp.B - 2 * c) / sp.mt.s) + 1; out.bars.push(barRow(sp.name, 'N1', sp.mt.d, 2 * nb, sp.B - 2 * c + 2 * hook90(sp.mt.d), `malha ${sp.mt.txt} nas 2 direções`));
      out.sapatas.push(sp as SapataLancada);
    }
  }
  // distorção angular entre apoios vizinhos (sapatas ao longo das baldrames; sapatas corridas que se encontram)
  if (hasSoil) {
    const lim = 1 / Fp.blim;
    for (const B of VB) {
      if (!B.vb.corrida && B.sups.length > 1) for (let i = 0; i + 1 < B.sups.length; i++) {
        const a = B.sups[i]!, b = B.sups[i + 1]!; if (!a.f || !b.f || a.f.t !== 'sapata' || b.f.t !== 'sapata') continue;
        const fa = a.f, fb = b.f;
        const sa = out.sapatas.find((x: ResultadoSapata) => x.el === fa.el), sb = out.sapatas.find((x: ResultadoSapata) => x.el === fb.el); if (!sa || !sb || sa.w == null) continue;
        const beta = Math.abs(sa.w - sb.w!) / 10 / (b.s - a.s); out.settle.push({a: sa.name, b: sb.name, dw: Math.abs(sa.w - sb.w!), L: b.s - a.s, beta, ok: beta <= lim + 1e-12});
      }
    }
    const cor = out.beams.filter(r => r.corr && r.w != null);
    for (let i = 0; i < cor.length; i++) for (let j = i + 1; j < cor.length; j++) {
      const A = cor[i]!.B, B = cor[j]!.B; if (A.hz === B.hz) continue;
      const H = A.hz ? A : B, V = A.hz ? B : A; if (V.x1 < H.x1 - 1 || V.x1 > H.x2 + 1 || H.y1 < V.y1 - 1 || H.y1 > V.y2 + 1) continue;
      const L = Math.min(A.L, B.L) / 2, beta = Math.abs(cor[i]!.w! - cor[j]!.w!) / 10 / L; out.settle.push({a: cor[i]!.name, b: cor[j]!.name, dw: Math.abs(cor[i]!.w! - cor[j]!.w!), L, beta, ok: beta <= lim + 1e-12});
    }
    out.settle.filter(x => !x.ok).forEach(x => out.warn.push(`Distorção angular entre ${x.a} e ${x.b}: 1/${fmt(1 / Math.max(x.beta, 1e-9))} > 1/${Fp.blim} (recalque diferencial de ${fmt(x.dw)} mm em ${fmt(x.L / 100)} m).`));
  } else if (els.sapatas.length || els.radiers.length || els.baldrames.some(b => b.corrida)) out.warn.push('Informe o módulo de deformabilidade do solo (E_s) nos parâmetros para verificar recalques (NBR 6122) e analisar o radier sobre base elástica.');
  if (els.blocos.length) out.info = 'Recalque de estacas e efeito de grupo: avaliar no módulo geotécnico (dados de investigação do solo).';
  for (let a = 0; a < out.sapatas.length; a++) for (let b = a + 1; b < out.sapatas.length; b++) {
    const A1 = out.sapatas[a]!, B1 = out.sapatas[b]!;
    if (Math.abs(A1.x! - B1.x!) < (A1.B + B1.B) / 2 && Math.abs(A1.y! - B1.y!) < (A1.B + B1.B) / 2) out.warn.push(`Sapatas ${A1.name} e ${B1.name} se sobrepõem — junte-as ou use sapata corrida.`);
  }
  // radiers: grelha sobre molas quando há dados do solo; senão método rígido
  for (const rd of RD) {
    if (hasSoil || Fp.kv! > 0) {
      const R = radierGrid(rd, Fp, P, Pc, M, L0, rd.r.h || Fp.radH);
      if (!R.ok) for (let hh = Math.ceil(R.h) + 2; hh <= Math.ceil(R.h) + 30; hh += 2) { if (radierGrid(rd, Fp, P, Pc, M, L0, hh).ok) { R.hSug = hh; break; } }
      out.radiers.push(R); out.bars.push(...R.bars); continue;
    }
    const tmp = {quant: [] as string[][], warn: [] as string[]}, Fr = {...Fp, radH: rd.r.h || Fp.radH};
    const o = radier(tmp, Fr, P, Pc, M, f0, res, CALC, rd.segs, {x1: rd.x1, x2: rd.x2, y1: rd.y1, y2: rd.y2, id: rd.r.id, name: rd.r.name});
    const R = o.radier!; R.el = rd.r; R.name = rd.r.name;
    if (!R.ok) for (let hh = Math.ceil(R.h) + 1; hh <= 40; hh++) { const t = radier({quant: [], warn: []}, {...Fp, radH: hh}, P, Pc, M, f0, res, CALC, rd.segs, {x1: rd.x1, x2: rd.x2, y1: rd.y1, y2: rd.y2, id: rd.r.id, name: rd.r.name}); if (t.radier.ok) { R.hSug = hh; break; } }
    R.quant = tmp.quant; out.radiers.push(R as RadierRigidoLancado); out.bars.push(...(R.bars ?? []));
  }
  // quantitativo
  const q = out.quant, cor = out.beams.filter(b => b.corr);
  if (out.blocks.length) {
    const nE = out.blocks.reduce((a: number, b: ResultadoBloco) => a + b.n, 0); out.nEst = nE;
    const byT = new Map<string, {E: DadosEstaca; n: number}>(); out.blocks.forEach((b: ResultadoBloco) => { const k = b.E.id; if (!byT.has(k)) byT.set(k, {E: b.E, n: 0}); byT.get(k)!.n += b.n; });
    for (const {E, n} of byT.values()) q.push([`Estacas ${E.nome}`, `${n} × ${E.T.nome.split(' (')[0]!.toLowerCase()} Ø${fmt(E.D)} cm × ${fmt(E.L)} m (${fmt(n * E.L)} m)`, fmt(n * E.Ae * E.L * 100 / 1e6)]);
    q.push(['Blocos de coroamento', `${out.blocks.length} un. (${out.blocks.filter((b: ResultadoBloco) => b.n === 2).length} de 2 estacas)`, fmt(out.blocks.reduce((a: number, b: ResultadoBloco) => a + b.a! * b.b! * b.h! / 1e6, 0))]);    // NBR 6122:2022, Tabela 4: armadura de ligação das estacas com o bloco (0,4 %), no quadro de ferros
    if (n22) for (const {E, n} of byT.values()) { const ar = armaduraEstaca(E); if (ar) out.bars.push(barRow(`Estacas ${E.nome}`, 'N1', ar.d, ar.n * n, ar.L, `ligação com o bloco, ${ar.n} por estaca (${n} estacas), 0,4 % da seção (NBR 6122, Tabela 4)`)); }
  }
  if (out.sapatas.length) q.push(['Sapatas isoladas', `${out.sapatas.length} un.`, fmt(out.sapatas.reduce((a: number, s: ResultadoSapata) => a + s.vol, 0))]);
  if (cor.length) q.push(['Sapatas corridas', `${fmt(cor.reduce((a: number, b) => a + b.L, 0) / 100)} m`, fmt(cor.reduce((a: number, b) => a + b.volC!, 0))]);
  if (out.beams.length) q.push(['Vigas baldrame', `${fmt(out.beams.reduce((a: number, b) => a + b.L, 0) / 100)} m`, fmt(out.beams.reduce((a: number, b) => a + b.vol, 0))]);
  out.radiers.forEach(R => R.quant.forEach((x: string[]) => q.push([x[0] + ' ' + R.name, x[1]!, x[2]!])));
  // NBR 6122:2022, 7.7.3 e 8.5.5: lastro de concreto magro ≥ 5 cm sob sapatas e blocos (fora do volume estrutural)
  if (n22) {
    const Al = out.blocks.reduce((a: number, b: ResultadoBloco) => a + b.a! * b.b!, 0) / 1e4 + out.sapatas.reduce((a: number, x: ResultadoSapata) => a + x.B * x.B, 0) / 1e4 + cor.reduce((a: number, b) => a + b.Bc! * b.L, 0) / 1e4;
    out.lastro = Al;
    if (Al > 0) q.push(['Lastro de concreto magro (5 cm)', `${fmt(Al)} m² · ${fmt(Al * 0.05)} m³`, '—']);
  }
  out.ok = !out.free.length && [...out.blocks, ...out.sapatas, ...out.beams, ...out.radiers].every(x => x.ok);
  out.empty = !els.blocos.length && !els.sapatas.length && !els.baldrames.length && !els.radiers.length;
  const ds = [...new Set<number>(out.bars.map((r: LinhaFerro) => r.phi))].filter(d => d >= 6.3).sort((a, b) => a - b);
  out.anc = ds.map(d => ({d, lb: lbBasic(d, M, true), lbm: lbBasic(d, M, false), lbg: lbNec(d, M, 1, 1, true).lbn, l50: l0t(d, M, 1, 1, 50), l100: l0t(d, M, 1, 1, 100)}));
  out.resumo = steelSummary(out.bars);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// radier em grelha sobre base elástica (Winkler). Nós em malha regular; cada nó tem w (recalque, + para baixo),
// θx = ∂w/∂y e θy = ∂w/∂x. Barras na direção x: flexão (w, θy) e torção (θx); na direção y, o inverso.

interface ElemGrelha { n1: number; n2: number; a: number; wid: number; EI: number; fp: number; edge: boolean; dirX: boolean; rot: number; }
export function radierGrid(rd: RadierEl, Fp: ParamFund, P: ParamCalc, Pc: ParamConc, M: MatMotor, L0: LinhaPag[], h: number): RadierGrelha {
  h = Math.max(8, h);
  const W = rd.x2 - rd.x1, H = rd.y2 - rd.y1, sz = Math.max(15, ceil5(Math.max(W, H) / 40));
  const nx = Math.max(3, Math.round(W / sz) + 1), ny = Math.max(3, Math.round(H / sz) + 1), sx = W / (nx - 1), sy = H / (ny - 1);
  const Bm = Math.min(W, H) / 100, Lm = Math.max(W, H) / 100;
  const kv = Fp.kv! > 0 ? +Fp.kv! : Fp.Es! * 1000 / (Bm * (1 - Fp.nu * Fp.nu) * iwRigid(Lm / Bm)); // kN/m³
  const swap = ny > nx, id = (i: number, j: number) => swap ? (i * ny + j) : (j * nx + i), N = nx * ny, nd = 3 * N, bw = 3 * (swap ? ny : nx) + 6;
  const E = M.Ecs, G = E / 2.4, bb = Fp.radBb, hb = Math.max(h, Fp.radHb);
  // matriz em banda (armazenamento: K[r][c - r] para c ≥ r)
  const Kb = Array.from({length: nd}, () => new Float64Array(bw)), F = new Float64Array(nd);
  const add = (r: number, c: number, v: number) => { if (c < r) [r, c] = [c, r]; Kb[r]![c - r]! += v; };
  const trib = (i: number, n: number, s: number) => (i === 0 || i === n - 1) ? s / 2 : s;
  const elems: ElemGrelha[] = [];
  const beam = (n1: number, n2: number, a: number, wid: number, edge: boolean, dirX: boolean) => {
    const Ip = wid * h ** 3 / 12; let I = Ip, J = wid * h ** 3 / 6;
    if (edge) { I += bb * hb ** 3 / 12 - bb * h ** 3 / 12; J += bb * hb ** 3 / 6 - bb * h ** 3 / 6; }
    const c = E * I / a ** 3, kb = [[12, 6 * a, -12, 6 * a], [6 * a, 4 * a * a, -6 * a, 2 * a * a], [-12, -6 * a, 12, -6 * a], [6 * a, 2 * a * a, -6 * a, 4 * a * a]];
    const rot = dirX ? 2 : 1, tor = dirX ? 1 : 2, dof = [3 * n1, 3 * n1 + rot, 3 * n2, 3 * n2 + rot];
    for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) if (dof[q]! >= dof[p]!) add(dof[p]!, dof[q]!, c * kb[p]![q]!);
    const kt = G * J / a; add(3 * n1 + tor, 3 * n1 + tor, kt); add(3 * n2 + tor, 3 * n2 + tor, kt); add(3 * n1 + tor, 3 * n2 + tor, -kt);
    elems.push({n1, n2, a, wid, EI: E * I, fp: Ip / I, edge, dirX, rot});
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i + 1 < nx; i++) beam(id(i, j), id(i + 1, j), sx, trib(j, ny, sy), j === 0 || j === ny - 1, true);
  for (let i = 0; i < nx; i++) for (let j = 0; j + 1 < ny; j++) beam(id(i, j), id(i, j + 1), sy, trib(i, nx, sx), i === 0 || i === nx - 1, false);
  // molas e cargas distribuídas
  const qPiso = P.gRev + P.qUso, pp = P.gConc * h / 100, area = rd.r ? W * H / 1e4 : 0, per = 2 * (W + H);
  const ppB = P.gConc * (bb / 100) * Math.max(0, hb - h) / 100; // kN/m de viga de borda
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const A = trib(i, nx, sx) * trib(j, ny, sy), n = id(i, j); // cm²
    add(3 * n, 3 * n, kv / 1e6 * A);
    F[3 * n]! += (qPiso + pp) / 1e4 * A;
    if (i === 0 || i === nx - 1) F[3 * n]! += ppB / 100 * trib(j, ny, sy);
    if (j === 0 || j === ny - 1) F[3 * n]! += ppB / 100 * trib(i, nx, sx);
  }
  // cargas das paredes (trechos de 10 cm) no nó mais próximo
  let Nw = 0, NwG = 0; const wallPts: {l: LinhaPag; d: number; i: number; j: number}[] = [];
  for (const l of L0) for (const sg of rd.segs.get(l)!) {
    const [x, y] = lineAt(l, (sg.a + sg.b) / 2, 0), Fk = (sg.G + sg.Q) * (sg.b - sg.a) / 100;
    const i = Math.max(0, Math.min(nx - 1, Math.round((x - rd.x1) / sx))), j = Math.max(0, Math.min(ny - 1, Math.round((y - rd.y1) / sy)));
    F[3 * id(i, j)]! += Fk; Nw += Fk; NwG += sg.G * (sg.b - sg.a) / 100; wallPts.push({l, d: (sg.a + sg.b) / 2, i, j});
  }
  const Ftot = F.reduce((a, v, k) => a + (k % 3 === 0 ? v : 0), 0);
  // Cholesky em banda
  for (let r = 0; r < nd; r++) {
    for (let k = Math.max(0, r - bw + 1); k < r; k++) { const v = Kb[k]![r - k]!; if (!v) continue; const f = v / Kb[k]![0]!; for (let c = r; c < Math.min(nd, k + bw); c++) Kb[r]![c - r]! -= f * Kb[k]![c - k]!; F[r]! -= f * F[k]!; }
  }
  const u = new Float64Array(nd);
  for (let r = nd - 1; r >= 0; r--) { let v = F[r]!; for (let c = r + 1; c < Math.min(nd, r + bw); c++) v -= Kb[r]![c - r]! * u[c]!; u[r] = v / Kb[r]![0]!; }
  // resultados
  const w = (i: number, j: number) => u[3 * id(i, j)]!;
  let sumR = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) sumR += kv / 1e6 * trib(i, nx, sx) * trib(j, ny, sy) * w(i, j);
  let wmax = -Infinity, wmin = Infinity; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = w(i, j); wmax = Math.max(wmax, v); wmin = Math.min(wmin, v); }
  const pmax = kv * wmax / 100, pmin = kv * wmin / 100; // kPa
  const mom = {x: {bot: 0, top: 0}, y: {bot: 0, top: 0}}, V = {x: 0, y: 0}, MB = {bot: 0, top: 0, V: 0};
  for (const e of elems) {
    const w1 = u[3 * e.n1]!, t1 = u[3 * e.n1 + e.rot]!, w2 = u[3 * e.n2]!, t2 = u[3 * e.n2 + e.rot]!, a = e.a;
    const k0 = (-6 * w1 - 4 * a * t1 + 6 * w2 - 2 * a * t2) / (a * a), k1 = (6 * w1 + 2 * a * t1 - 6 * w2 + 4 * a * t2) / (a * a);
    const M0 = -e.EI * k0, M1 = -e.EI * k1, Vt = Math.abs(e.EI * (12 * (w1 - w2) / a ** 3 + 6 * (t1 + t2) / a ** 2));
    if (e.edge) { MB.bot = Math.max(MB.bot, (1 - e.fp) * M0, (1 - e.fp) * M1); MB.top = Math.max(MB.top, -(1 - e.fp) * M0, -(1 - e.fp) * M1); MB.V = Math.max(MB.V, (1 - e.fp) * Vt); }
    const m0 = M0 * e.fp / e.wid, m1 = M1 * e.fp / e.wid, v = Vt * e.fp / e.wid; // parcela da placa, kN·cm/cm e kN/cm
    const D = e.dirX ? 'x' : 'y';
    mom[D].bot = Math.max(mom[D].bot, m0, m1); mom[D].top = Math.max(mom[D].top, -m0, -m1); V[D] = Math.max(V[D], v);
  }
  // distorção angular ao longo das paredes (base ≥ 1 m)
  let beta = 0;
  for (const l of L0) {
    const pts = wallPts.filter(p => p.l === l).sort((a, b) => a.d - b.d);
    for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) { const L = pts[b]!.d - pts[a]!.d; if (L < 100) continue; beta = Math.max(beta, Math.abs(w(pts[a]!.i, pts[a]!.j) - w(pts[b]!.i, pts[b]!.j)) / L); break; }
  }
  // dimensionamento por metro (ELU 1,4; ELS-F proporcional)
  const ps = psiOf('', Pc), Ttot = Nw + (qPiso + pp) * area, rf = Ttot > 0 ? (Ttot - Nw + NwG + ps.p1 * (Nw - NwG)) / Ttot : 1;
  const c = Fp.cob, d = h - c - 0.6, minF = 0.67 * M.rmin * 100 * h, sig = +Fp.sigma || 150;
  // mesh, borda, ok e quant são preenchidos abaixo
  const R = {el: rd.r, name: rd.r.name, h, molas: true, kv, sumR, sumF: Ftot, sz: [sx, sy], nx, ny, A: area, Nw, wmax: wmax * 10, wmin: wmin * 10, pmax, pmin, beta, mom, V, checks: [] as Verificacao[], memo: [] as string[], bars: [] as LinhaFerro[], ex: [{x1: rd.x1, x2: rd.x2, y1: rd.y1, y2: rd.y2}]} as RadierGrelha;
  R.mesh = {};
  for (const D of ['x', 'y'] as const) for (const face of ['bot', 'top'] as const) {
    const Md = 1.4 * mom[D][face] * 100, fl = flexRect(Md, 100, d, M), As = Math.max(fl.As || 0, minF), m = pickMesh(As, true);
    const fis = crackCheck(rf * mom[D][face] * 100, {b: 100, h, d, As: m.A, phi: m.d, s: m.s}, M, Pc);
    R.mesh[D + face] = {Md, fl, As, m, fis, ok: fl.ok && m.A >= As - 1e-6 && fis.ok};
  }
  const tRd = 0.25 * M.fctd, kk = Math.max(1, 1.6 - d / 100), VRd1 = tRd * kk * (1.2 + 40 * Math.min(0.02, R.mesh.xbot!.m.A / (100 * d))) * 100 * d, Vd = 1.4 * Math.max(V.x, V.y) * 100;
  R.checks.push({k: 'pressão no solo', ok: pmax <= sig + 1e-6, txt: `p_máx = k_v·w_máx = ${fmt(pmax)} kPa ≤ σ_adm = ${fmt(sig)} kPa`});
  if (pmin < -1e-6) R.checks.push({k: 'descolamento', ok: false, txt: `recalque negativo (levantamento) de ${fmt(-wmin * 10)} mm em parte do radier — a mola não resiste à tração; aumente a rigidez ou revise as cargas`});
  R.checks.push({k: 'recalque', ok: wmax * 10 <= Fp.wlim + 1e-9, txt: `w_máx = ${fmt(wmax * 10)} mm ≤ ${fmt(Fp.wlim)} mm`});
  R.checks.push({k: 'distorção angular', ok: beta <= 1 / Fp.blim + 1e-12, txt: `β = ${beta > 0 ? '1/' + fmt(1 / beta) : '0'} ≤ 1/${Fp.blim} (ao longo das paredes)`});
  for (const D of ['x', 'y']) {
    const b = R.mesh[D + 'bot']!, t = R.mesh[D + 'top']!;
    R.checks.push({k: `flexão ${D}`, ok: b.fl.ok && t.fl.ok && b.m.A >= b.As - 1e-6 && t.m.A >= t.As - 1e-6, txt: `inferior M_d = ${fmt(b.Md / 100)} kN·m/m → ${b.m.txt} · superior M_d = ${fmt(t.Md / 100)} kN·m/m → ${t.m.txt}`});
    R.checks.push({k: `fissuração ${D}`, ok: b.fis.ok && t.fis.ok, txt: `inferior ${b.fis.txt} · superior ${t.fis.txt}`});
  }
  R.checks.push({k: 'cisalhamento', ok: Vd <= VRd1 + 1e-9, txt: `V_d = ${fmt(Vd)} kN/m ≤ V_Rd1 = ${fmt(VRd1)} kN/m (sem estribos)`});
  R.checks.push({k: 'espessura', ok: h >= 10, txt: `h = ${fmt(h)} cm ${h >= 10 ? '≥' : '<'} 10 cm`});
  R.ok = R.checks.every((x: Verificacao) => x.ok);
  R.memo.push(`Radier ${fmt(W / 100)} × ${fmt(H / 100)} m, h = ${fmt(h)} cm, com viga de borda ${fmt(bb)}×${fmt(hb)} cm. Modelo: grelha ${nx}×${ny} nós (malha ${fmt(sx)} × ${fmt(sy)} cm) sobre molas de Winkler; barras com I = b·h³/12 e J = b·h³/6 por faixa, E_cs = ${fmt(E * 10)} MPa.`);
  R.memo.push(`Coeficiente de reação vertical k_v = ${Fp.kv! > 0 ? fmt(kv) + ' kN/m³ (informado)' : `E_s/(B·(1 − ν²)·I_w) = ${fmt(Fp.Es!)} MPa/(${fmt(Bm)} m·${fmt(1 - Fp.nu * Fp.nu)}·${fmt(iwRigid(Lm / Bm))}) = ${fmt(kv)} kN/m³`}. Cargas: paredes ${fmt(Nw)} kN no nó mais próximo; piso ${fmt(qPiso)} kN/m², peso próprio ${fmt(pp)} kN/m² e viga de borda.`);
  R.memo.push(`Resultados: recalque ${fmt(wmin * 10)} a ${fmt(wmax * 10)} mm; pressão ${fmt(pmin)} a ${fmt(pmax)} kPa. Momentos característicos máximos por metro: x inferior ${fmt(mom.x.bot / 1)} / superior ${fmt(mom.x.top)} kN·cm/cm; y inferior ${fmt(mom.y.bot)} / superior ${fmt(mom.y.top)} kN·cm/cm (momentos volventes não somados). Malhas uniformes pelo maior momento de cada face e direção, mínimo 0,67·ρ_mín.`);
  // quadro de ferros
  for (const D of ['x', 'y']) for (const face of ['bot', 'top']) {
    const m = R.mesh[D + face]!.m, span = D === 'x' ? W : H, wid = D === 'x' ? H : W, sp = withSplices(span - 2 * c + 2 * Math.max(10, h - 2 * c), m.d, M, face === 'bot');
    R.bars.push(barRow(R.name, 'N' + (R.bars.length + 1), m.d, Math.floor((wid - 2 * c) / m.s) + 1, sp.len, `${face === 'bot' ? 'inferior' : 'superior'} ${D} (${m.txt})${sp.n ? `, ${sp.n} emenda(s) de ${sp.l0} cm` : ''}`));
  }
  const db = hb - c - 1, fbB = flexRect(1.4 * MB.bot, bb, db, M), fbT = flexRect(1.4 * MB.top, bb, db, M), AminB = M.rmin * bb * hb;
  const vbI = pickBars(Math.max(fbB.As || 0, AminB), bb, c, 2), vbS = pickBars(Math.max(fbT.As || 0, AminB), bb, c, 2), svB = stirrups(1.4 * MB.V, bb, db, M);
  R.borda = {Mb: MB.bot, Mt: MB.top, V: MB.V, inf: vbI, sup: vbS, est: svB.est};
  R.checks.push({k: 'viga de borda', ok: fbB.ok && fbT.ok && svB.ok, txt: `M_d = ${fmt(1.4 * MB.bot / 100)} / −${fmt(1.4 * MB.top / 100)} kN·m → inferior ${vbI.txt}, superior ${vbS.txt}; V_d = ${fmt(1.4 * MB.V)} kN → ${svB.est ? svB.est.txt : 'aumentar seção'}`});
  R.ok = R.checks.every((x: Verificacao) => x.ok);
  const sp = withSplices(per, Math.max(vbI.d, vbS.d), M);
  R.bars.push(barRow(R.name + ' (viga de borda)', 'N5', vbI.d, vbI.n, sp.len, 'inferior, perímetro'));
  R.bars.push(barRow(R.name + ' (viga de borda)', 'N6', vbS.d, vbS.n, sp.len, 'superior, perímetro'));
  if (svB.est) R.bars.push(barRow(R.name + ' (viga de borda)', 'N7', svB.est.d, Math.ceil(per / svB.est.s), stirrupLen(bb, hb, c, svB.est.d), `estribo c/${svB.est.s}`));
  R.quant = [['Radier', `${fmt(area)} m² × ${fmt(h)} cm + viga de borda ${fmt(bb)}×${fmt(hb)} (${fmt(per / 100)} m)`, fmt(area * h / 100 + bb * Math.max(0, hb - h) * per / 1e6)], ['Lona plástica / lastro de brita', `${fmt(area)} m²`, '—']];
  return R;
}
