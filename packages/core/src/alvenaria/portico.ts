/**
 * Pórtico plano para o contraventamento com paredes com aberturas (Bastos, Alvenaria Estrutural, UNESP, 2021, 12.4.2;
 * NBR 16868-1:2020, 9.1.4: análise elástica linear).
 *
 * Cada plano de paredes vira um pórtico: os trechos entre aberturas são os pilares e as faixas de alvenaria sobre as
 * aberturas são as vigas, com trechos rígidos nas regiões de encontro (pórtico equivalente). Os planos ficam ligados
 * pelas lajes (diafragma rígido): o deslocamento horizontal é o mesmo em todos os nós de um nível. A ação horizontal de
 * cada nível entra nesse grau de liberdade comum.
 *
 * Barras de Timoshenko (flexão, cisalhamento e axial), com trechos rígidos nas pontas ao longo do eixo. Solução por
 * condensação estática de cada plano nos graus de liberdade dos níveis e sistema global só com os níveis.
 *
 * Unidades livres e coerentes (o motor usa m e kN). Sinais no eixo local da barra (do nó i para o nó j): N > 0 é tração;
 * V e M são os esforços nas pontas do trecho flexível (convenção da matriz de rigidez).
 */

export interface NoPortico {
  x: number; z: number;
  /** nível (0, 1, …) cujo deslocamento horizontal é comum a todos os planos; null: nó sem diafragma */ nivel?: number | null;
  /** engastado (base) */ fixo?: boolean;
  /** apoio vertical e à rotação (por exemplo, pilar de cima sobre viga de concreto): o deslocamento horizontal fica livre */ apoio?: boolean;
}
export interface BarraPortico {
  i: number; j: number;
  E: number; G: number;
  /** área, inércia e área efetiva de cisalhamento do trecho flexível */ A: number; I: number; As: number;
  /** trechos rígidos ao longo do eixo junto aos nós i e j */ a?: number; b?: number;
}
export interface PlanoPortico { nos: NoPortico[]; barras: BarraPortico[]; }
/** esforços no trecho flexível, eixo local: N (tração > 0), V (cortante) e M nas duas pontas */
export interface EsforcosBarra { N: number; V: number; M1: number; M2: number; }
export interface ResultadoPorticos {
  /** deslocamento horizontal de cada nível */ desloc: number[];
  /** esforços de cada barra, por plano, na ordem de entrada */ esforcos: EsforcosBarra[][];
}

type Mat = Float64Array[];
const matriz = (n: number, m: number): Mat => Array.from({length: n}, () => new Float64Array(m));

/** resolve A·X = B (A n×n, B n×m) por eliminação de Gauss com pivotamento parcial; A e B são alterados */
export function resolverSistema(A: Mat, B: Mat): Mat {
  const n = A.length, m = B[0]?.length ?? 0;
  for (let k = 0; k < n; k++) {
    let p = k, mx = Math.abs(A[k]![k]!);
    for (let r = k + 1; r < n; r++) { const v = Math.abs(A[r]![k]!); if (v > mx) { mx = v; p = r; } }
    if (mx < 1e-14) throw new Error('pórtico instável (matriz singular)');
    if (p !== k) { [A[k], A[p]] = [A[p]!, A[k]!]; [B[k], B[p]] = [B[p]!, B[k]!]; }
    const Ak = A[k]!, Bk = B[k]!, piv = Ak[k]!;
    for (let r = k + 1; r < n; r++) {
      const Ar = A[r]!, f = Ar[k]! / piv; if (f === 0) continue;
      for (let c = k; c < n; c++) Ar[c]! -= f * Ak[c]!;
      const Br = B[r]!; for (let c = 0; c < m; c++) Br[c]! -= f * Bk[c]!;
    }
  }
  const X = matriz(n, m);
  for (let k = n - 1; k >= 0; k--) {
    const Ak = A[k]!;
    for (let c = 0; c < m; c++) { let s = B[k]![c]!; for (let j = k + 1; j < n; j++) s -= Ak[j]! * X[j]![c]!; X[k]![c] = s / Ak[k]!; }
  }
  return X;
}

/** matriz 6×6 da barra no trecho flexível (eixo local) e a matriz que leva os deslocamentos globais dos nós ao trecho flexível */
function barra(b: BarraPortico, ni: NoPortico, nj: NoPortico): {k: Mat; T: Mat} {
  const dx = nj.x - ni.x, dz = nj.z - ni.z, L = Math.hypot(dx, dz), c = dx / L, s = dz / L;
  const a = b.a ?? 0, bb = b.b ?? 0, Lf = L - a - bb;
  if (!(Lf > 1e-9)) throw new Error('trecho flexível da barra com comprimento nulo');
  const phi = 12 * b.E * b.I / (b.G * b.As * Lf * Lf), ea = b.E * b.A / Lf, f = b.E * b.I / ((1 + phi) * Lf ** 3);
  const k = matriz(6, 6);
  k[0]![0] = ea; k[0]![3] = -ea; k[3]![0] = -ea; k[3]![3] = ea;
  const kb = [[12, 6 * Lf, -12, 6 * Lf], [6 * Lf, (4 + phi) * Lf * Lf, -6 * Lf, (2 - phi) * Lf * Lf], [-12, -6 * Lf, 12, -6 * Lf], [6 * Lf, (2 - phi) * Lf * Lf, -6 * Lf, (4 + phi) * Lf * Lf]];
  const idx = [1, 2, 4, 5];
  for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) k[idx[r]!]![idx[q]!] = f * kb[r]![q]!;
  // T = B·R: R gira os deslocamentos globais (ux, uz, θ) para o eixo local (u, w, θ); B leva do nó à ponta do trecho flexível
  const T = matriz(6, 6);
  for (const [o, off] of [[0, a], [3, -bb]] as const) {
    T[o]![o] = c; T[o]![o + 1] = s;                       // u = c·ux + s·uz
    T[o + 1]![o] = -s; T[o + 1]![o + 1] = c; T[o + 1]![o + 2] = off; // w = −s·ux + c·uz + off·θ
    T[o + 2]![o + 2] = 1;
  }
  return {k, T};
}

/** plano condensado nos graus de liberdade horizontais dos níveis que ele toca */
interface Condensado { mestres: number[]; X: Mat; livres: number; mapa: number[][]; els: {k: Mat; T: Mat}[]; Kc: Mat; }
function condensar(pl: PlanoPortico): Condensado {
  // numeração: graus livres internos primeiro; os de nível depois (mestres); engastes fora (−1)
  const mestres: number[] = [], mapa: number[][] = [];
  let n = 0;
  const nivelLocal = new Map<number, number>();
  for (const no of pl.nos) {
    if (no.fixo) { mapa.push([-1, -1, -1]); continue; }
    const ux = no.nivel != null ? -2 - no.nivel : n++;
    mapa.push(no.apoio ? [ux, -1, -1] : [ux, n++, n++]);
    if (no.nivel != null && !nivelLocal.has(no.nivel)) { nivelLocal.set(no.nivel, mestres.length); mestres.push(no.nivel); }
  }
  const livres = n, nm = mestres.length, tot = livres + nm;
  const gl = (v: number) => (v >= 0 ? v : v === -1 ? -1 : livres + nivelLocal.get(-2 - v)!);
  const K = matriz(tot, tot), els: {k: Mat; T: Mat}[] = [];
  for (const b of pl.barras) {
    const e = barra(b, pl.nos[b.i]!, pl.nos[b.j]!); els.push(e);
    const Ke = matriz(6, 6);   // Tᵀ·k·T
    for (let r = 0; r < 6; r++) for (let q = 0; q < 6; q++) { let v = 0; for (let x = 0; x < 6; x++) { const kx = e.k[x]!; for (let y = 0; y < 6; y++) v += e.T[x]![r]! * kx[y]! * e.T[y]![q]!; } Ke[r]![q] = v; }
    const g = [...mapa[b.i]!.map(gl), ...mapa[b.j]!.map(gl)];
    for (let r = 0; r < 6; r++) { if (g[r]! < 0) continue; for (let q = 0; q < 6; q++) if (g[q]! >= 0) K[g[r]!]![g[q]!]! += Ke[r]![q]!; }
  }
  // condensação: K* = Kmm − Kms·Kss⁻¹·Ksm; X = Kss⁻¹·Ksm
  const Kss = matriz(livres, livres), Ksm = matriz(livres, nm);
  for (let r = 0; r < livres; r++) { for (let q = 0; q < livres; q++) Kss[r]![q] = K[r]![q]!; for (let q = 0; q < nm; q++) Ksm[r]![q] = K[r]![livres + q]!; }
  const X = livres ? resolverSistema(Kss, Ksm.map(r => Float64Array.from(r))) : [];
  const Kc = matriz(nm, nm);
  for (let r = 0; r < nm; r++) for (let q = 0; q < nm; q++) {
    let v = K[livres + r]![livres + q]!;
    for (let x = 0; x < livres; x++) v -= K[livres + r]![x]! * X[x]![q]!;
    Kc[r]![q] = v;
  }
  return {mestres, X, livres, mapa: mapa.map(m => m.map(gl)), els, Kc};
}
/** esforços das barras do plano para os deslocamentos horizontais dos níveis que ele toca (na ordem de mestres) */
function recuperar(pl: PlanoPortico, d: Condensado, um: number[]): {esforcos: EsforcosBarra[]; u: Float64Array} {
  const u = new Float64Array(d.livres + um.length);
  for (let r = 0; r < d.livres; r++) { let v = 0; for (let q = 0; q < um.length; q++) v -= d.X[r]![q]! * um[q]!; u[r] = v; }
  um.forEach((v, q) => { u[d.livres + q] = v; });
  const esforcos = pl.barras.map((b, ib) => {
    const e = d.els[ib]!, g = [...d.mapa[b.i]!, ...d.mapa[b.j]!], ue = g.map(x => (x >= 0 ? u[x]! : 0));
    const df = e.T.map(row => row.reduce((s, t, x) => s + t * ue[x]!, 0)), F = e.k.map(row => row.reduce((s, kk, x) => s + kk * df[x]!, 0));
    return {N: F[3]!, V: F[1]!, M1: F[2]!, M2: F[5]!};
  });
  return {esforcos, u};
}

/**
 * Resolve os planos ligados pelo diafragma, com as forças horizontais por nível (na ordem dos níveis), sem rotação do
 * diafragma (todos os planos na mesma direção). Cada plano precisa ser estável depois de travados os graus de liberdade dos
 * níveis (pilares engastados na base).
 */
export function resolverPorticos(planos: PlanoPortico[], forcas: number[]): ResultadoPorticos {
  const nL = forcas.length, KG = matriz(nL, nL), dados = planos.map(condensar);
  for (const d of dados) d.mestres.forEach((mr, r) => d.mestres.forEach((mq, q) => { KG[mr]![mq]! += d.Kc[r]![q]!; }));
  const U = resolverSistema(KG.map(r => Float64Array.from(r)), forcas.map(f => Float64Array.of(f))).map(r => r[0]!);
  return {desloc: U, esforcos: planos.map((pl, ip) => recuperar(pl, dados[ip]!, dados[ip]!.mestres.map(m => U[m]!)).esforcos)};
}

/** plano com a direção (x: paredes paralelas a x, ao longo de y = pos; y: paralelas a y, em x = pos) */
export interface PlanoOrientado { pl: PlanoPortico; dir: 'x' | 'y'; pos: number; }
/** caso de carga: forças por nível na direção dada, aplicadas com a excentricidade (perpendicular à força) por nível */
export interface CasoTorcao { dir: 'x' | 'y'; F: number[]; ecc: number[]; }
export interface ResultadoTorcao {
  /** por caso: deslocamentos dos níveis no centro de referência (ux, uy, θ) */ U: [number, number, number][][];
  /** por caso e plano: esforços das barras e o deslocamento horizontal do plano em cada nível (na direção dele) */
  planos: {esforcos: EsforcosBarra[]; desloc: number[]}[][];
}
/**
 * Pseudotridimensional (Bastos 12.5; contraventamento assimétrico): os planos das duas direções ligados pelo diafragma
 * rígido de cada nível, com três graus de liberdade por nível no centro de referência c (ux, uy, θ). Plano em x na
 * posição y: deslocamento = ux − θ·(y − c_y); plano em y na posição x: uy + θ·(x − c_x). A força do caso entra no
 * centro com o momento F·e (e perpendicular à força, sinal: e > 0 desloca a força para +y no caso x e para +x no caso y).
 */
export function resolverPorticosTorcao(planos: PlanoOrientado[], centros: {x: number; y: number}[], casos: CasoTorcao[]): ResultadoTorcao {
  const nL = centros.length, n3 = 3 * nL, KG = matriz(n3, n3), dados = planos.map(p => condensar(p.pl));
  const trans = (p: PlanoOrientado, k: number): [number, number, number] =>
    p.dir === 'x' ? [1, 0, -(p.pos - centros[k]!.y)] : [0, 1, p.pos - centros[k]!.x];
  planos.forEach((p, ip) => {
    const d = dados[ip]!;
    d.mestres.forEach((mr, r) => d.mestres.forEach((mq, q) => {
      const a = trans(p, mr), b = trans(p, mq), k = d.Kc[r]![q]!;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) KG[3 * mr + i]![3 * mq + j]! += a[i]! * k * b[j]!;
    }));
  });
  const B = matriz(n3, casos.length);
  casos.forEach((c, ic) => c.F.forEach((f, k) => {
    // força na direção do caso aplicada no ponto c + e (perpendicular): momento em torno de c
    if (c.dir === 'x') { B[3 * k]![ic] = f; B[3 * k + 2]![ic] = -f * c.ecc[k]!; }
    else { B[3 * k + 1]![ic] = f; B[3 * k + 2]![ic] = f * c.ecc[k]!; }
  }));
  const X = resolverSistema(KG.map(r => Float64Array.from(r)), B);
  const U = casos.map((_, ic) => Array.from({length: nL}, (_, k) => [X[3 * k]![ic]!, X[3 * k + 1]![ic]!, X[3 * k + 2]![ic]!] as [number, number, number]));
  const res = casos.map((_, ic) => planos.map((p, ip) => {
    const d = dados[ip]!, um = d.mestres.map(m => { const t = trans(p, m); return t[0] * U[ic]![m]![0] + t[1] * U[ic]![m]![1] + t[2] * U[ic]![m]![2]; });
    const desloc = new Array(nL).fill(0) as number[]; d.mestres.forEach((m, q) => { desloc[m] = um[q]!; });
    return {esforcos: recuperar(p.pl, d, um).esforcos, desloc};
  }));
  return {U, planos: res};
}

/** rodadas máximas do pórtico equivalente com a rigidez de cada trecho (decisão do revisor, 23/11/2026: padrão 3, o usuário pode mudar entre 2 e 10) */
export const RODADAS_PORTICO_PADRAO = 3;
