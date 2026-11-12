/**
 * Planta base em DXF (arquivo ASCII de CAD): leitura das entidades de desenho para servir de fundo no lançamento.
 *
 * Lê LINE, LWPOLYLINE e POLYLINE (com arcos por "bulge"), ARC, CIRCLE, ELLIPSE, SPLINE (pelos pontos),
 * INSERT de blocos (com escala, rotação e a regra da camada "0" herdar a camada do bloco inserido), DIMENSION
 * (pelo bloco do desenho da cota), TEXT e MTEXT. Hachuras e entidades 3D são ignoradas. Referência do formato:
 * Autodesk, "DXF Reference" (códigos de grupo 0/2/8/10/20/40/41/42/50/70).
 *
 * A geometria fica nas unidades do arquivo; a planta usa cm (unidades.ts) pela transformação
 * x = (X − X₀)·k, y = −(Y − Y₀)·k, com k = cm por unidade do DXF e (X₀, Y₀) = ponto de origem escolhido.
 * O eixo y troca de sentido porque no DXF ele cresce para cima e na planta, para baixo.
 */
import type {Cm} from '../unidades';

export interface PontoDxf { x: number; y: number; }
export interface TextoDxf { x: number; y: number; h: number; rot: number; t: string; camada: string; }
export interface PlantaBase {
  nome: string;
  /** código $INSUNITS do arquivo (4 = mm, 5 = cm, 6 = m…), null se não informado */
  unidade: number | null;
  /** segmentos por camada, em unidades do DXF: x1, y1, x2, y2, x1, y1, … */
  camadas: Record<string, number[]>;
  textos: TextoDxf[];
  limites: {x0: number; y0: number; x1: number; y1: number} | null;
  /** cm por unidade do DXF */
  escala: number;
  /** ponto do DXF que vira a origem (0, 0) do projeto */
  origem: PontoDxf;
  ocultas: string[];
  visivel: boolean;
}

/** $INSUNITS → nome e cm por unidade */
export const UNIDADES_DXF: {codigo: number; nome: string; cm: number}[] = [
  {codigo: 4, nome: 'milímetro', cm: 0.1}, {codigo: 5, nome: 'centímetro', cm: 1}, {codigo: 6, nome: 'metro', cm: 100},
  {codigo: 1, nome: 'polegada', cm: 2.54}, {codigo: 2, nome: 'pé', cm: 30.48}
];

type Par = [number, string];
interface Entidade { tipo: string; pares: Par[]; filhos?: Entidade[]; }
/** transformação afim 2D: x' = a·x + c·y + e; y' = b·x + d·y + f */
type Afim = [number, number, number, number, number, number];
const ID: Afim = [1, 0, 0, 1, 0, 0];
const compor = (m: Afim, n: Afim): Afim => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
];
const aplicar = (m: Afim, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const PASSO_ARCO = Math.PI / 18; // 10° por segmento

/** pares (código, valor) do arquivo */
function pares(texto: string): Par[] {
  const l = texto.split(/\r?\n/), out: Par[] = [];
  for (let i = 0; i + 1 < l.length; i += 2) {
    const c = parseInt(l[i]!.trim(), 10);
    if (Number.isNaN(c)) { i -= 1; continue; } // linha vazia perdida: realinha
    out.push([c, l[i + 1]!.replace(/\s+$/, '').replace(/^\s+/, '')]);
  }
  return out;
}
const num = (e: Entidade, c: number, padrao = 0): number => { const p = e.pares.find(x => x[0] === c); const v = p ? parseFloat(p[1]) : NaN; return Number.isFinite(v) ? v : padrao; };
const txt = (e: Entidade, c: number): string | undefined => e.pares.find(x => x[0] === c)?.[1];
const todos = (e: Entidade, c: number): number[] => e.pares.filter(x => x[0] === c).map(x => parseFloat(x[1]));

/** entidades de uma sequência de pares, juntando POLYLINE com seus VERTEX */
function entidades(ps: Par[]): Entidade[] {
  const out: Entidade[] = [];
  let atual: Entidade | null = null, poli: Entidade | null = null;
  for (const [c, v] of ps) {
    if (c === 0) {
      if (atual) { if (poli && atual.tipo === 'VERTEX') poli.filhos!.push(atual); else if (atual.tipo !== 'SEQEND') out.push(atual); }
      if (v === 'SEQEND') { poli = null; atual = {tipo: v, pares: []}; continue; }
      atual = {tipo: v, pares: []};
      if (v === 'POLYLINE') { atual.filhos = []; poli = atual; }
      continue;
    }
    atual?.pares.push([c, v]);
  }
  if (atual && atual.tipo !== 'SEQEND') { if (poli && atual.tipo === 'VERTEX') poli.filhos!.push(atual); else out.push(atual); }
  return out;
}

/** seções HEADER, BLOCKS e ENTITIES */
function secoes(ps: Par[]): {header: Par[]; blocos: Map<string, {base: PontoDxf; ents: Entidade[]}>; ents: Entidade[]} {
  const header: Par[] = [], blocos = new Map<string, {base: PontoDxf; ents: Entidade[]}>(), ents: Par[] = [];
  let sec = '', i = 0;
  while (i < ps.length) {
    const [c, v] = ps[i]!;
    if (c === 0 && v === 'SECTION') { sec = ps[i + 1]?.[1] ?? ''; i += 2; continue; }
    if (c === 0 && v === 'ENDSEC') { sec = ''; i++; continue; }
    if (sec === 'HEADER') header.push(ps[i]!);
    else if (sec === 'ENTITIES') ents.push(ps[i]!);
    else if (sec === 'BLOCKS' && c === 0 && v === 'BLOCK') {
      // cabeçalho do bloco até a primeira entidade, depois as entidades até ENDBLK
      let j = i + 1, nome = '', bx = 0, by = 0;
      for (; j < ps.length && ps[j]![0] !== 0; j++) { const [cc, vv] = ps[j]!; if (cc === 2) nome = vv; else if (cc === 10) bx = parseFloat(vv); else if (cc === 20) by = parseFloat(vv); }
      const ini = j;
      while (j < ps.length && !(ps[j]![0] === 0 && ps[j]![1] === 'ENDBLK')) j++;
      blocos.set(nome, {base: {x: bx || 0, y: by || 0}, ents: entidades(ps.slice(ini, j))});
      i = j; continue;
    }
    i++;
  }
  return {header, blocos, ents: entidades(ents)};
}

/** pontos de um arco entre dois vértices com "bulge" b = tan(θ/4) (sentido anti-horário se b > 0) */
function arcoBulge(x1: number, y1: number, x2: number, y2: number, b: number): [number, number][] {
  const th = 4 * Math.atan(b), d = Math.hypot(x2 - x1, y2 - y1);
  if (Math.abs(b) < 1e-9 || d < 1e-12) return [[x2, y2]];
  // centro sobre a mediatriz da corda: c = meio + k·(−dy, dx), k = (1 − b²)/(4b)
  const k = (1 - b * b) / (4 * b), cx = (x1 + x2) / 2 - k * (y2 - y1), cy = (y1 + y2) / 2 + k * (x2 - x1), r = Math.hypot(x1 - cx, y1 - cy);
  const a0 = Math.atan2(y1 - cy, x1 - cx), n = Math.max(2, Math.ceil(Math.abs(th) / PASSO_ARCO)), out: [number, number][] = [];
  for (let k = 1; k <= n; k++) { const a = a0 + th * k / n; out.push(k === n ? [x2, y2] : [cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
}
function arco(cx: number, cy: number, r: number, a0: number, a1: number): [number, number][] {
  let sw = a1 - a0; while (sw <= 0) sw += 2 * Math.PI;
  const n = Math.max(2, Math.ceil(sw / PASSO_ARCO)), out: [number, number][] = [];
  for (let k = 0; k <= n; k++) { const a = a0 + sw * k / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
}
const limpaMtext = (s: string): string => s.replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/\\[A-Za-z]/g, '').replace(/[{}]/g, '').trim();

/**
 * Lê um DXF ASCII. A escala inicial vem de $INSUNITS; sem ela, é estimada pelo tamanho do desenho
 * (mais de 5 000 unidades de largura: mm; menos de 100: m; senão cm). A origem inicial é o canto superior
 * esquerdo do desenho, para a planta ficar com x e y positivos.
 */
export function lerDxf(texto: string, nome: string): PlantaBase {
  const {header, blocos, ents} = secoes(pares(texto));
  const iu = header.findIndex(p => p[0] === 9 && p[1] === '$INSUNITS');
  const unidade = iu >= 0 && header[iu + 1] ? parseInt(header[iu + 1]![1], 10) : null;
  const camadas: Record<string, number[]> = {}, textos: TextoDxf[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const seg = (cam: string, m: Afim, a: [number, number], b: [number, number]) => {
    const [ax, ay] = aplicar(m, a[0], a[1]), [bx, by] = aplicar(m, b[0], b[1]);
    if (![ax, ay, bx, by].every(Number.isFinite)) return;
    (camadas[cam] ??= []).push(r4(ax), r4(ay), r4(bx), r4(by));
    x0 = Math.min(x0, ax, bx); x1 = Math.max(x1, ax, bx); y0 = Math.min(y0, ay, by); y1 = Math.max(y1, ay, by);
  };
  const linha = (cam: string, m: Afim, pts: [number, number][], fechada = false) => {
    for (let k = 1; k < pts.length; k++) seg(cam, m, pts[k - 1]!, pts[k]!);
    if (fechada && pts.length > 2) seg(cam, m, pts[pts.length - 1]!, pts[0]!);
  };
  const desenhar = (lista: Entidade[], m: Afim, camPai: string | null, prof: number): void => {
    for (const e of lista) {
      const c0 = txt(e, 8) ?? '0', cam = c0 === '0' && camPai ? camPai : c0;
      switch (e.tipo) {
        case 'LINE': seg(cam, m, [num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)]); break;
        case 'LWPOLYLINE': {
          const vs: {x: number; y: number; b: number}[] = [];
          for (const [c, v] of e.pares) { if (c === 10) vs.push({x: parseFloat(v), y: 0, b: 0}); else if (c === 20 && vs.length) vs[vs.length - 1]!.y = parseFloat(v); else if (c === 42 && vs.length) vs[vs.length - 1]!.b = parseFloat(v); }
          const fechada = (num(e, 70) & 1) === 1, pts: [number, number][] = vs.length ? [[vs[0]!.x, vs[0]!.y]] : [];
          const n = fechada ? vs.length : vs.length - 1;
          for (let k = 0; k < n; k++) { const a = vs[k]!, b = vs[(k + 1) % vs.length]!; pts.push(...arcoBulge(a.x, a.y, b.x, b.y, a.b)); }
          linha(cam, m, pts); break;
        }
        case 'POLYLINE': {
          const vs = (e.filhos ?? []).map(v => ({x: num(v, 10), y: num(v, 20), b: num(v, 42)}));
          const fechada = (num(e, 70) & 1) === 1, pts: [number, number][] = vs.length ? [[vs[0]!.x, vs[0]!.y]] : [];
          const n = fechada ? vs.length : vs.length - 1;
          for (let k = 0; k < n; k++) { const a = vs[k]!, b = vs[(k + 1) % vs.length]!; pts.push(...arcoBulge(a.x, a.y, b.x, b.y, a.b)); }
          linha(cam, m, pts); break;
        }
        case 'ARC': linha(cam, m, arco(num(e, 10), num(e, 20), num(e, 40), num(e, 50) * Math.PI / 180, num(e, 51) * Math.PI / 180)); break;
        case 'CIRCLE': linha(cam, m, arco(num(e, 10), num(e, 20), num(e, 40), 0, 2 * Math.PI)); break;
        case 'ELLIPSE': {
          const cx = num(e, 10), cy = num(e, 20), mx = num(e, 11), my = num(e, 21), q = num(e, 40, 1), t0 = num(e, 41, 0), t1 = num(e, 42, 2 * Math.PI);
          let sw = t1 - t0; while (sw <= 0) sw += 2 * Math.PI;
          const n = Math.max(4, Math.ceil(sw / PASSO_ARCO)), pts: [number, number][] = [];
          for (let k = 0; k <= n; k++) { const t = t0 + sw * k / n; pts.push([cx + mx * Math.cos(t) - q * my * Math.sin(t), cy + my * Math.cos(t) + q * mx * Math.sin(t)]); }
          linha(cam, m, pts); break;
        }
        case 'SPLINE': {
          // aproximação pelos pontos de ajuste (11/21) ou, sem eles, pelos pontos de controle (10/20)
          const fx = todos(e, 11), fy = todos(e, 21), cx = todos(e, 10), cy = todos(e, 20);
          const [xs, ys] = fx.length >= 2 ? [fx, fy] : [cx, cy];
          linha(cam, m, xs.map((x, k) => [x, ys[k] ?? 0] as [number, number]), (num(e, 70) & 1) === 1); break;
        }
        case 'INSERT': case 'DIMENSION': {
          const b = blocos.get(txt(e, 2) ?? ''); if (!b || prof > 8) break;
          let t: Afim = ID;
          if (e.tipo === 'INSERT') {
            const sx = num(e, 41, 1), sy = num(e, 42, 1), rot = num(e, 50) * Math.PI / 180, cs = Math.cos(rot), sn = Math.sin(rot);
            t = compor([cs, sn, -sn, cs, num(e, 10), num(e, 20)], [sx, 0, 0, sy, -b.base.x * sx, -b.base.y * sy]);
          }
          desenhar(b.ents, compor(m, t), cam, prof + 1); break;
        }
        case 'TEXT': case 'MTEXT': {
          let t = e.tipo === 'MTEXT' ? limpaMtext([...e.pares.filter(p => p[0] === 3).map(p => p[1]), txt(e, 1) ?? ''].join('')) : (txt(e, 1) ?? '').trim();
          if (!t) break;
          t = t.slice(0, 120);
          const [x, y] = aplicar(m, num(e, 10), num(e, 20)), esc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
          const rot = (e.tipo === 'MTEXT' && e.pares.some(p => p[0] === 11) ? Math.atan2(num(e, 21), num(e, 11)) * 180 / Math.PI : num(e, 50)) + Math.atan2(m[1], m[0]) * 180 / Math.PI;
          textos.push({x: r4(x), y: r4(y), h: r4(num(e, 40, 1) * esc), rot: r4(rot), t, camada: cam});
          break;
        }
        default: break;
      }
    }
  };
  desenhar(ents, ID, null, 0);
  const limites = Number.isFinite(x0) ? {x0, y0, x1, y1} : null;
  const u = UNIDADES_DXF.find(x => x.codigo === unidade);
  const largura = limites ? Math.max(limites.x1 - limites.x0, limites.y1 - limites.y0) : 0;
  const escala = u ? u.cm : largura > 5000 ? 0.1 : largura > 0 && largura < 100 ? 100 : 1;
  return {nome, unidade, camadas, textos, limites, escala, origem: limites ? {x: limites.x0, y: limites.y1} : {x: 0, y: 0}, ocultas: [], visivel: true};
}

/** ponto do DXF na planta do projeto (cm) */
export const paraProjeto = (b: Pick<PlantaBase, 'escala' | 'origem'>, x: number, y: number): {x: Cm; y: Cm} => ({x: (x - b.origem.x) * b.escala, y: -(y - b.origem.y) * b.escala});
/** ponto da planta (cm) no DXF */
export const paraDxf = (b: Pick<PlantaBase, 'escala' | 'origem'>, x: Cm, y: Cm): PontoDxf => ({x: x / b.escala + b.origem.x, y: -y / b.escala + b.origem.y});
/** transformação SVG da planta base (matriz a b c d e f) */
export const matrizSvg = (b: Pick<PlantaBase, 'escala' | 'origem'>): [number, number, number, number, number, number] =>
  [b.escala, 0, 0, -b.escala, -b.origem.x * b.escala, b.origem.y * b.escala];
/**
 * Escala pela medida de um trecho conhecido: dois pontos do DXF e a distância real entre eles em cm.
 * Ex.: uma parede de 600 cm desenhada com 6 000 unidades → k = 0,1 cm por unidade (desenho em mm).
 */
export function calibrar(p1: PontoDxf, p2: PontoDxf, distanciaCm: Cm): number | null {
  const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  return d > 1e-9 && distanciaCm > 0 ? distanciaCm / d : null;
}
/** vértices das camadas visíveis já na planta (cm), sem repetição, para o encaixe do cursor; no máximo `limite` */
export function verticesDaBase(b: PlantaBase, limite = 20000): {x: Cm; y: Cm}[] {
  if (!b.visivel) return [];
  const vistos = new Set<string>(), out: {x: Cm; y: Cm}[] = [];
  for (const [cam, s] of Object.entries(b.camadas)) {
    if (b.ocultas.includes(cam)) continue;
    for (let k = 0; k < s.length && out.length < limite; k += 2) {
      const key = `${s[k]},${s[k + 1]}`; if (vistos.has(key)) continue; vistos.add(key);
      const p = paraProjeto(b, s[k]!, s[k + 1]!); out.push({x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100});
    }
  }
  return out;
}
/**
 * Pontos de encaixe da planta base: os vértices (verticesDaBase) e as interseções entre segmentos horizontais e
 * verticais das camadas visíveis, inclusive os toques em T. No canto de um encontro de paredes, a face de uma
 * parede costuma terminar no meio da linha da outra: o canto só existe como interseção, não como vértice.
 * Usado pela ferramenta de quadrante (lancamento-quadrante.md). No máximo `limite` pontos.
 */
export function pontosDaBase(b: PlantaBase, limite = 40000): {x: Cm; y: Cm}[] {
  const out = verticesDaBase(b, limite);
  if (!b.visivel || out.length >= limite) return out;
  const vistos = new Set(out.map(p => `${p.x},${p.y}`));
  const hs: [number, number, number][] = [], vs: [number, number, number][] = [];
  const eps = 1e-6;
  for (const [cam, s] of Object.entries(b.camadas)) {
    if (b.ocultas.includes(cam)) continue;
    for (let k = 0; k + 3 < s.length; k += 4) {
      const x1 = s[k]!, y1 = s[k + 1]!, x2 = s[k + 2]!, y2 = s[k + 3]!;
      if (Math.abs(y1 - y2) < eps && Math.abs(x1 - x2) > eps) hs.push([y1, Math.min(x1, x2), Math.max(x1, x2)]);
      else if (Math.abs(x1 - x2) < eps && Math.abs(y1 - y2) > eps) vs.push([x1, Math.min(y1, y2), Math.max(y1, y2)]);
    }
  }
  hs.sort((a, c) => a[0] - c[0]);
  const primeiro = (y: number) => { let lo = 0, hi = hs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (hs[m]![0] < y - eps) lo = m + 1; else hi = m; } return lo; };
  for (const [x, ya, yb] of vs) {
    for (let i = primeiro(ya); i < hs.length && hs[i]![0] <= yb + eps; i++) {
      const [y, xa, xb] = hs[i]!;
      if (x < xa - eps || x > xb + eps) continue;
      const p = paraProjeto(b, x, y), q = {x: Math.round(p.x * 100) / 100 || 0, y: Math.round(p.y * 100) / 100 || 0};
      const key = `${q.x},${q.y}`; if (vistos.has(key)) continue; vistos.add(key); out.push(q);
      if (out.length >= limite) return out;
    }
  }
  return out;
}
/** número de segmentos e de textos */
export const tamanhoDaBase = (b: PlantaBase): {segmentos: number; textos: number} =>
  ({segmentos: Object.values(b.camadas).reduce((a, s) => a + s.length / 4, 0), textos: b.textos.length});
