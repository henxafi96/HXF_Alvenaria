/**
 * Vistas 3D para a folha de perspectivas (padrão do escritório: a última folha do projeto de referência traz vistas
 * opacas e transparentes; claude/referencia-detalhamento.md).
 *
 * Só representação, sem cálculo: a geometria é a mesma da vista 3D da tela (blocos da paginação, lajes e os sólidos
 * de resultados/modelo3d). Projeção axonométrica (paralela), sem escala. A ocultação é pelo algoritmo do pintor:
 * cada corpo é uma caixa ou um sólido convexo; as faces voltadas para o observador são desenhadas com fundo, do
 * corpo mais distante para o mais próximo. A ordem entre dois corpos que se sobrepõem na tela vem do eixo que os
 * separa (caixas alinhadas aos eixos que não se interpenetram têm sempre um); quando se interpenetram ou há ciclo,
 * vale a profundidade do centro.
 *  - opaca: blocos com as cores da legenda, lajes só com o contorno (como a laje translúcida da tela), concreto
 *    e fundação;
 *  - transparente: paredes em arame (um retângulo por trecho contínuo de fiada, mostrando fiadas e vãos), graute
 *    dos furos em colunas, concreto das cintas, armaduras verticais, concreto e fundação.
 */
import {floorHeight, holeCenters, type Linha, type ResultadoPaginacao} from '../motor/paginacao';
import {FACES_SOLIDO, solidosFundacao, solidosPavimento, type Forma, type Solido} from '../resultados/modelo3d';
import {CORES, camadaPeca, corPeca, limitesDe, type CamadaId, type Cor, type Desenho, type Primitiva} from './desenho';

export interface PavimentoCena { id: string; nome: string; repete: number; R: ResultadoPaginacao; escadas: Parameters<typeof solidosPavimento>[1]; }
export interface Cena3D {
  pavs: PavimentoCena[];
  C: {bh: number; joint: number; wallH: number; espelho?: number};
  fund?: {els: Parameters<typeof solidosFundacao>[0]; K: Parameters<typeof solidosFundacao>[1]; Fp: Parameters<typeof solidosFundacao>[2]} | null;
}
export type ModoVista3D = 'opaca' | 'transparente';

type V3 = [number, number, number];
/** corpo convexo em coordenadas de mundo (x, −y da planta, z): faces com os vértices em ordem */
interface Corpo { min: V3; max: V3; faces: V3[][]; centro: V3; cor: Cor; camada: CamadaId; cheio: boolean; }

/** cores dos sólidos (as mesmas da vista 3D da tela) */
const hex = (n: number): Cor => [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
const COR_SOLIDO: Record<Solido['tipo'], Cor> = {viga: hex(0x9aa39c), pilar: hex(0x55635e), escada: hex(0xcdb89f), baldrame: hex(0x8f8574), sapataCorrida: hex(0xa89c86), bloco: hex(0x8f8574), estaca: hex(0x6e6455), sapata: hex(0x8f8574), radier: hex(0xa89c86), vigaBorda: hex(0x8f8574)};
const FUNDACAO = new Set<Solido['tipo']>(['baldrame', 'sapataCorrida', 'bloco', 'estaca', 'sapata', 'radier', 'vigaBorda']);
const COR_LAJE: Cor = [0.45, 0.5, 0.47], COR_ARAME: Cor = [0.62, 0.66, 0.63], COR_ACO = CORES.grf;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const media = (ps: V3[]): V3 => { const s: V3 = [0, 0, 0]; for (const p of ps) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return [s[0] / ps.length, s[1] / ps.length, s[2] / ps.length]; };

/** caixa da planta (y para baixo) em corpo de mundo */
function caixa(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, cor: Cor, camada: CamadaId, cheio = true): Corpo {
  const a: V3 = [Math.min(x1, x2), -Math.max(y1, y2), Math.min(z1, z2)], b: V3 = [Math.max(x1, x2), -Math.min(y1, y2), Math.max(z1, z2)];
  const v = (i: number, j: number, k: number): V3 => [i ? b[0] : a[0], j ? b[1] : a[1], k ? b[2] : a[2]];
  const faces = [
    [v(0, 0, 0), v(1, 0, 0), v(1, 1, 0), v(0, 1, 0)], [v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)],
    [v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)], [v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1)],
    [v(0, 0, 0), v(0, 1, 0), v(0, 1, 1), v(0, 0, 1)], [v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1)]
  ];
  return {min: a, max: b, faces, centro: media([a, b]), cor, camada, cheio};
}

/** forma de modelo3d (cm da planta, z a partir de zb) em corpo de mundo; cilindro como prisma de 12 lados */
function corpoDaForma(f: Forma, zb: number, cor: Cor, camada: CamadaId): Corpo {
  if (f.t === 'caixa') return caixa(f.x1, f.y1, f.z1 + zb, f.x2, f.y2, f.z2 + zb, cor, camada);
  let baixo: V3[], cima: V3[];
  if (f.t === 'cilindro') {
    const N = 12, ang = (i: number) => 2 * Math.PI * i / N;
    baixo = Array.from({length: N}, (_, i): V3 => [f.x + f.r * Math.cos(ang(i)), -(f.y + f.r * Math.sin(ang(i))), f.z1 + zb]);
    cima = baixo.map((p): V3 => [p[0], p[1], f.z2 + zb]);
  } else {
    const w = f.v.map((p): V3 => [p[0], -p[1], p[2] + zb]);
    baixo = w.slice(0, 4); cima = w.slice(4);
  }
  const faces: V3[][] = f.t === 'solido'
    ? FACES_SOLIDO.map(fc => fc.map(i => (i < 4 ? baixo[i]! : cima[i - 4]!)))
    : [baixo, cima, ...baixo.map((p, i) => [p, baixo[(i + 1) % baixo.length]!, cima[(i + 1) % cima.length]!, cima[i]!])];
  const todos = [...baixo, ...cima];
  const min: V3 = [0, 1, 2].map(i => Math.min(...todos.map(p => p[i]!))) as V3, max: V3 = [0, 1, 2].map(i => Math.max(...todos.map(p => p[i]!))) as V3;
  return {min, max, faces, centro: media(todos), cor, camada, cheio: true};
}

/** trechos contínuos de uma lista de intervalos [x0, x1] (junta de até `folga` une) */
function trechos(iv: [number, number][], folga: number): [number, number][] {
  const s = [...iv].sort((a, b) => a[0] - b[0]), out: [number, number][] = [];
  for (const [a, b] of s) { const u = out[out.length - 1]; if (u && a <= u[1] + folga) u[1] = Math.max(u[1], b); else out.push([a, b]); }
  return out;
}

/** caixa de um trecho [a, b] ao longo da linha, com largura w centrada no eixo, de z1 a z2 */
function caixaNaLinha(l: Linha, a: number, b: number, w: number, z1: number, z2: number, cor: Cor, camada: CamadaId, cheio = true): Corpo {
  return l.o === 'H' ? caixa(l.x1 + a, l.y1 - w / 2, z1, l.x1 + b, l.y1 + w / 2, z2, cor, camada, cheio) : caixa(l.x1 - w / 2, l.y1 + a, z1, l.x1 + w / 2, l.y1 + b, z2, cor, camada, cheio);
}

/** corpos e armaduras da cena no modo pedido */
export function corposDaCena(cena: Cena3D, modo: ModoVista3D): {corpos: Corpo[]; barras: [V3, V3][]} {
  const {C} = cena, ch = C.bh + C.joint, corpos: Corpo[] = [], barras: [V3, V3][] = [];
  let z0 = 0;
  for (const pav of cena.pavs) {
    const Hf = floorHeight(pav.R, C);
    for (let r = 0; r < Math.max(1, pav.repete); r++) {
      for (const l of pav.R.lines) {
        const fur = Math.min(9, l.t * 0.6), colunas = new Map<number, number[]>();
        l.courses.forEach((c, k) => {
          const z1 = z0 + k * ch, z2 = z1 + C.bh;
          if (modo === 'opaca') { for (const p of c.pieces) corpos.push(caixaNaLinha(l, p.x0, p.x1, l.t, z1, z2, corPeca(p), camadaPeca(p))); return; }
          for (const [a, b] of trechos(c.pieces.map(p => [p.x0, p.x1]), C.joint + 0.5)) corpos.push(caixaNaLinha(l, a, b, l.t, z1, z2, COR_ARAME, 'bloco', false));
          for (const [a, b] of trechos(c.pieces.filter(p => p.can || p.lb).map(p => [p.x0, p.x1]), C.joint + 0.5)) corpos.push(caixaNaLinha(l, a + 1, b - 1, l.t * 0.4, z1 + C.bh * 0.3, z2, CORES.graute, 'graute'));
          for (const p of c.pieces) {
            if (p.grf) { corpos.push(caixaNaLinha(l, p.x0, p.x1, l.t * 0.8, z1, z2, CORES.graute, 'graute')); continue; }
            for (const gi of p.gc) { const h = holeCenters(p.x0, p.L)[gi]; if (h != null) (colunas.get(Math.round(h * 10)) ?? colunas.set(Math.round(h * 10), []).get(Math.round(h * 10))!).push(k); }
          }
        });
        // graute dos furos: cursos consecutivos viram uma coluna. O centro do furo muda até 0,5 cm de uma fiada para a
        // outra (meia junta), então furos a até 1 cm um do outro formam a mesma coluna, na posição média
        const grupos: {h10: number; soma: number; n: number; ks: number[]}[] = [];
        for (const h10 of [...colunas.keys()].sort((a2, b2) => a2 - b2)) {
          const g = grupos[grupos.length - 1];
          if (g && h10 - g.h10 <= 10) { g.soma += h10; g.n++; g.ks.push(...colunas.get(h10)!); }
          else grupos.push({h10, soma: h10, n: 1, ks: [...colunas.get(h10)!]});
        }
        for (const [h10, ks] of grupos.map(g => [g.soma / g.n, g.ks] as const)) {
          const s = [...new Set(ks)].sort((a, b) => a - b);
          for (let i = 0; i < s.length;) {
            let j = i; while (j + 1 < s.length && s[j + 1] === s[j]! + 1) j++;
            corpos.push(caixaNaLinha(l, h10 / 10 - fur / 2, h10 / 10 + fur / 2, fur, z0 + s[i]! * ch, z0 + s[j]! * ch + ch, CORES.graute, 'graute'));
            i = j + 1;
          }
        }
        if (modo === 'transparente' && l.kind !== 'vedacao') for (const p of l.pts) {
          if (p.dup || p.d < 0 || p.d > l.L) continue;
          const x = l.o === 'H' ? l.x1 + p.d : l.x1, y = l.o === 'H' ? l.y1 : l.y1 + p.d;
          barras.push([[x, -y, z0], [x, -y, z0 + (p.ate ?? l.top + 30)]]);
        }
      }
      for (const s of pav.R.slabs) corpos.push(caixa(s.x1, s.y1, z0 + s.level, s.x2, s.y2, z0 + s.level + s.esp, COR_LAJE, 'concreto', false));
      for (const s of solidosPavimento(pav.R, pav.escadas, C)) corpos.push(corpoDaForma(s.forma, z0, COR_SOLIDO[s.tipo], 'concreto'));
      z0 += Hf;
    }
  }
  if (cena.fund) for (const s of solidosFundacao(cena.fund.els, cena.fund.K, cena.fund.Fp)) corpos.push(corpoDaForma(s.forma, 0, COR_SOLIDO[s.tipo], FUNDACAO.has(s.tipo) ? (s.tipo === 'estaca' ? 'estaca' : 'fundacao') : 'concreto'));
  return {corpos, barras};
}

/** fila de prioridade mínima (índices com chave) */
class Fila {
  private h: number[] = [];
  constructor(private k: Float64Array) {}
  get vazia() { return !this.h.length; }
  push(i: number) { const h = this.h, k = this.k; h.push(i); let c = h.length - 1; while (c) { const p = (c - 1) >> 1; if (k[h[p]!]! <= k[i]!) break; h[c] = h[p]!; c = p; } h[c] = i; }
  pop(): number {
    const h = this.h, k = this.k, top = h[0]!, last = h.pop()!;
    if (h.length) { let c = 0; for (;;) { let m = 2 * c + 1; if (m >= h.length) break; if (m + 1 < h.length && k[h[m + 1]!]! < k[h[m]!]!) m++; if (k[h[m]!]! >= k[last]!) break; h[c] = h[m]!; c = m; } h[c] = last; }
    return top;
  }
}

/**
 * Ordem de desenho (do fundo para a frente) pelo algoritmo do pintor. d: direção do observador (do alvo para o
 * olho); P: projeção na tela. Só pares que se sobrepõem na tela (retângulos envolventes) ganham restrição.
 */
export function ordemDoPintor(corpos: readonly {min: V3; max: V3; centro: V3; faces?: V3[][]}[], d: V3, P: (p: V3) => [number, number]): number[] {
  const n = corpos.length, prof = new Float64Array(n), bb = new Float64Array(4 * n);
  corpos.forEach((c, i) => {
    prof[i] = dot(c.centro, d);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let m = 0; m < 8; m++) { const [x, y] = P([m & 1 ? c.max[0] : c.min[0], m & 2 ? c.max[1] : c.min[1], m & 4 ? c.max[2] : c.min[2]]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    bb.set([x0, y0, x1, y1], 4 * i);
  });
  // grade na tela para achar os pares candidatos
  let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
  for (let i = 0; i < n; i++) { X0 = Math.min(X0, bb[4 * i]!); Y0 = Math.min(Y0, bb[4 * i + 1]!); X1 = Math.max(X1, bb[4 * i + 2]!); Y1 = Math.max(Y1, bb[4 * i + 3]!); }
  const cel = Math.max(20, Math.max(X1 - X0, Y1 - Y0) / 120), nx = Math.max(1, Math.ceil((X1 - X0) / cel) + 1), grade = new Map<number, number[]>();
  const celulas = (i: number, f: (c: number) => void) => {
    const a = Math.floor((bb[4 * i]! - X0) / cel), b = Math.floor((bb[4 * i + 2]! - X0) / cel), c = Math.floor((bb[4 * i + 1]! - Y0) / cel), e = Math.floor((bb[4 * i + 3]! - Y0) / cel);
    for (let y = c; y <= e; y++) for (let x = a; x <= b; x++) f(y * nx + x);
  };
  for (let i = 0; i < n; i++) celulas(i, c => { (grade.get(c) ?? grade.set(c, []).get(c)!).push(i); });
  const depois: number[][] = Array.from({length: n}, () => []), grau = new Int32Array(n), visto = new Int32Array(n).fill(-1), EPS = 1e-6;
  /** −1: a antes de b; 1: b antes de a */
  /** planos das faces (normal para fora), calculados uma vez por corpo */
  const planos = new Map<number, {n: V3; p: V3}[]>();
  const planosDe = (i: number) => {
    let r = planos.get(i);
    if (!r) {
      const C = corpos[i]!;
      r = (C.faces ?? []).map(f => { let n = unit(cross(sub(f[1]!, f[0]!), sub(f[2]!, f[0]!))); if (dot(n, sub(media(f), C.centro)) < 0) n = [-n[0], -n[1], -n[2]]; return {n, p: f[0]!}; });
      planos.set(i, r);
    }
    return r;
  };
  /** onde a reta q(t) = c + t·d entra no corpo vindo do observador (maior t dentro dele); null se não o cruza */
  const entrada = (i: number, c: V3): number | null => {
    const pl = planosDe(i);
    if (!pl.length) return null;
    let lo = -Infinity, hi = Infinity;
    for (const {n, p} of pl) {
      const nd = dot(n, d), v = dot(n, sub(p, c));
      if (Math.abs(nd) < 1e-12) { if (v < -1e-6) return null; continue; }
      if (nd > 0) hi = Math.min(hi, v / nd); else lo = Math.max(lo, v / nd);
    }
    return hi >= lo - 1e-6 ? hi : null;
  };
  const planoSeparador = (A: typeof corpos[number], B: typeof corpos[number], troca = false): number | null => {
    if (!A.faces || !B.faces) return null;
    const vb = B.faces.flat();
    for (const f of A.faces) {
      let n = cross(sub(f[1]!, f[0]!), sub(f[2]!, f[0]!));
      if (dot(n, sub(media(f), A.centro)) < 0) n = [-n[0], -n[1], -n[2]];
      n = unit(n);
      if (Math.abs(dot(n, d)) < 1e-9 || !vb.every(v => dot(n, sub(v, f[0]!)) >= -0.01)) continue;
      // B do lado de fora da face de A: B na frente se a face olha para o observador
      const r = dot(n, d) > 0 ? -1 : 1;
      return troca ? -r : r;
    }
    return null;
  };
  const ordem = (a: number, b: number): number => {
    const A = corpos[a]!, B = corpos[b]!;
    for (const i of [2, 0, 1]) {
      if (Math.abs(d[i]!) < 1e-12) continue;
      if (A.max[i]! <= B.min[i]! + EPS) return d[i]! > 0 ? -1 : 1;
      if (B.max[i]! <= A.min[i]! + EPS) return d[i]! > 0 ? 1 : -1;
    }
    // caixas envolventes se cruzam (sólido inclinado da escada, sapata chanfrada): plano de uma face de um dos
    // corpos convexos que deixa o outro inteiro do lado de fora
    const p = planoSeparador(A, B) ?? planoSeparador(B, A, true);
    if (p != null) return p;
    // corpos que se interpenetram (escada encostada no eixo da parede, viga no nicho): no centro da região comum,
    // vale o corpo cuja superfície o raio de visada encontra primeiro
    const c: V3 = [0, 1, 2].map(i => (Math.max(A.min[i]!, B.min[i]!) + Math.min(A.max[i]!, B.max[i]!)) / 2) as V3;
    const ea = entrada(a, c), eb = entrada(b, c);
    if (ea != null && eb != null && Math.abs(ea - eb) > 1e-6) return ea < eb ? -1 : 1;
    return prof[a]! <= prof[b]! ? -1 : 1;
  };
  for (let i = 0; i < n; i++) celulas(i, c => {
    for (const j of grade.get(c)!) {
      if (j <= i || visto[j] === i) continue;
      visto[j] = i;
      if (bb[4 * i]! >= bb[4 * j + 2]! - EPS || bb[4 * j]! >= bb[4 * i + 2]! - EPS || bb[4 * i + 1]! >= bb[4 * j + 3]! - EPS || bb[4 * j + 1]! >= bb[4 * i + 3]! - EPS) continue;
      const o = ordem(i, j), [a, b] = o < 0 ? [i, j] : [j, i];
      depois[a]!.push(b); grau[b]!++;
    }
  });
  // Kahn com prioridade pela profundidade (o mais distante primeiro); ciclo: sai o mais distante que falta
  const fila = new Fila(prof), feito = new Uint8Array(n), out: number[] = [], porProf = [...Array(n).keys()].sort((a, b) => prof[a]! - prof[b]!);
  for (let i = 0; i < n; i++) if (!grau[i]) fila.push(i);
  let p = 0;
  while (out.length < n) {
    if (fila.vazia) { while (feito[porProf[p]!]) p++; const i = porProf[p]!; grau[i] = 0; fila.push(i); }
    const i = fila.pop();
    if (feito[i]) continue;
    feito[i] = 1; out.push(i);
    for (const j of depois[i]!) if (!feito[j] && --grau[j]! === 0) fila.push(j);
  }
  return out;
}

/**
 * Projeção axonométrica (paralela) em coordenadas de mundo (x, −y da planta, z): d aponta do alvo para o observador;
 * dir e cima são os eixos da tela. az em graus, anti-horário a partir do leste; el é a elevação do olhar.
 */
export function projecao(az: number, el: number): {d: V3; dir: V3; cima: V3; P: (p: V3) => [number, number]} {
  const a = az * Math.PI / 180, e = el * Math.PI / 180;
  const d: V3 = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
  const dir = unit(cross([-d[0], -d[1], -d[2]], [0, 0, 1])), cima = cross(dir, [-d[0], -d[1], -d[2]]);
  return {d, dir, cima, P: (p: V3) => [dot(p, dir), dot(p, cima)]};
}

/**
 * Vista axonométrica da cena. az: azimute do observador em graus, no sentido anti-horário a partir do leste, com o
 * norte no alto da planta (−45 = sudeste, 135 = noroeste); el: elevação do olhar (30° padrão).
 */
export function desenhoVista3D(cena: Cena3D, modo: ModoVista3D, az: number, titulo: string, el = 30): Desenho | null {
  const {corpos, barras} = corposDaCena(cena, modo);
  if (!corpos.length) return null;
  const {d, dir, P} = projecao(az, el);
  // luz de cima, um pouco da esquerda e da frente do observador: topo mais claro, face da esquerda média, da direita escura
  const luz = unit([0.3 * d[0] - 0.4 * dir[0], 0.3 * d[1] - 0.4 * dir[1], 1 + 0.3 * d[2] - 0.4 * dir[2]]);
  const prims: Primitiva[] = [];
  for (const i of ordemDoPintor(corpos, d, P)) {
    const c = corpos[i]!;
    for (const f of c.faces) {
      let nrm = unit(cross(sub(f[1]!, f[0]!), sub(f[2]!, f[0]!)));
      if (dot(nrm, sub(media(f), c.centro)) < 0) nrm = [-nrm[0], -nrm[1], -nrm[2]];
      if (dot(nrm, d) <= 1e-9) continue;
      const pts = f.flatMap(P);
      if (c.cheio) {
        const k = 0.6 + 0.4 * Math.max(0, dot(nrm, luz));
        prims.push({t: 'poli', c: c.camada, pts, fechada: true, fundo: [c.cor[0] * k, c.cor[1] * k, c.cor[2] * k], solido: true});
      } else for (let m = 0; m < pts.length; m += 2) {
        const n2 = (m + 2) % pts.length;
        prims.push({t: 'linha', c: c.camada, x1: pts[m]!, y1: pts[m + 1]!, x2: pts[n2]!, y2: pts[n2 + 1]!, cor: c.cor, espessura: 0.2});
      }
    }
  }
  for (const [p, q] of barras) { const [x1, y1] = P(p), [x2, y2] = P(q); prims.push({t: 'linha', c: 'armadura', arm: 'long', x1, y1, x2, y2, cor: COR_ACO, espessura: 0.5}); }
  return {titulo, prims, limites: limitesDe(prims), semEscala: true};
}

/** as quatro vistas da folha: opaca e transparente, de sudeste e de noroeste */
export function vistas3D(cena: Cena3D): Desenho[] {
  const out: Desenho[] = [];
  for (const [modo, nome] of [['opaca', 'opaca'], ['transparente', 'transparente']] as const)
    for (const [az, lado] of [[-45, 'sudeste'], [135, 'noroeste']] as const) {
      const d = desenhoVista3D(cena, modo, az, `Vista 3D ${nome} - ${lado}`);
      if (d) out.push(d);
    }
  return out;
}
