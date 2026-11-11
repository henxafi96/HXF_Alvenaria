/**
 * Modelo de exportação e montagem das pranchas: formato da folha (série A, NBR 10068), margens (25 mm à esquerda
 * para encadernação, 10 mm nos outros lados), carimbo no canto inferior direito (NBR 10582: 178 mm de largura),
 * escalas das plantas e elevações, camadas do DXF e as pranchas incluídas.
 *
 * Unidades: folha em mm (origem no canto inferior esquerdo, y para cima); desenhos em cm. Na escala 1:n, 1 cm do
 * desenho ocupa 10/n mm na folha.
 */
import {fmt} from '../unidades';
import {CAMADAS_PADRAO, limitesDe, type CamadaId, type Desenho, type Primitiva, type Limites} from './desenho';

export type Formato = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
/** NBR 10068: dimensões da série A, na horizontal (mm) */
export const FORMATOS: Record<Formato, [number, number]> = {A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841]};
export const ESCALAS = [20, 25, 50, 75, 100, 125, 200, 250] as const;
const MARGEM = {esq: 25, outras: 10};
const CARIMBO = {w: 178, h: 52};

export interface ModeloExportacao {
  empresa: string; responsavel: string; registro: string;
  formato: Formato; escalaPlanta: number; escalaElevacao: number; escalaAuto: boolean;
  unidadeDxf: 'mm' | 'cm' | 'm'; medidas: boolean;
  camadas: Record<CamadaId, {nome: string; cor: number}>;
  pranchas: {fiada1: boolean; fiada2: boolean; elevacoes: boolean; fundacao: boolean; formas: boolean; armacao: boolean; ferros: boolean; quantitativo: boolean};
}
export interface DadosProjeto { obra: string; cliente: string; endereco: string; revisao: string; data: string; preliminar: boolean; }

export function modeloPadrao(): ModeloExportacao {
  return {
    empresa: '', responsavel: '', registro: '', formato: 'A3', escalaPlanta: 50, escalaElevacao: 50, escalaAuto: true, unidadeDxf: 'cm', medidas: false,
    camadas: Object.fromEntries(Object.entries(CAMADAS_PADRAO).map(([k, v]) => [k, {nome: v.nome, cor: v.cor}])) as ModeloExportacao['camadas'],
    pranchas: {fiada1: true, fiada2: true, elevacoes: true, fundacao: true, formas: true, armacao: true, ferros: true, quantitativo: true}
  };
}

/** vista: desenho (cm) posto na folha na escala 1:n, com o canto inferior esquerdo dos limites em (x, y) mm */
export interface Vista { desenho: Desenho; escala: number; x: number; y: number; }
export interface Prancha { titulo: string; formato: Formato; vistas: Vista[]; papel: Primitiva[]; folha: number; total: number; escalas: number[]; avisos: string[]; }

/** área útil para desenho: dentro das margens e acima do carimbo (mm) */
export function areaUtil(f: Formato): Limites {
  const [W, H] = FORMATOS[f];
  return {x0: MARGEM.esq + 5, y0: MARGEM.outras + CARIMBO.h + 8, x1: W - MARGEM.outras - 5, y1: H - MARGEM.outras - 5};
}
const tamanho = (L: Limites, escala: number): [number, number] => [(L.x1 - L.x0) * 10 / escala, (L.y1 - L.y0) * 10 / escala];
/**
 * Escala que cabe: a pedida, ou (com ajuste automático) a primeira maior da lista em que o desenho cabe na área útil.
 * Ex.: 30 m de planta a 1:50 dão 600 mm, mais que os 380 mm úteis da A3 → 1:100 (300 mm).
 */
export function escalaQueCabe(L: Limites, pedida: number, f: Formato, auto: boolean): {escala: number; cabe: boolean} {
  const A = areaUtil(f), w = A.x1 - A.x0, h = A.y1 - A.y0 - 10;
  const cabe = (e: number) => { const [a, b] = tamanho(L, e); return a <= w && b <= h; };
  if (cabe(pedida) || !auto) return {escala: pedida, cabe: cabe(pedida)};
  const e = ESCALAS.find(x => x > pedida && cabe(x));
  return e ? {escala: e, cabe: true} : {escala: ESCALAS[ESCALAS.length - 1]!, cabe: false};
}

/**
 * Distribui desenhos na folha em fileiras (de cima para baixo, da esquerda para a direita), com o título de cada um
 * acima dele; abre outra prancha quando não cabe mais. Cada desenho fica na escala pedida ou na que couber.
 */
export function distribuir(desenhos: Desenho[], escala: number, M: ModeloExportacao): {vistas: Vista[]; escalas: number[]; avisos: string[]}[] {
  const A = areaUtil(M.formato), folhas: {vistas: Vista[]; escalas: number[]; avisos: string[]}[] = [];
  let atual = {vistas: [] as Vista[], escalas: [] as number[], avisos: [] as string[]}, x = A.x0, topo = A.y1, alturaFila = 0;
  const TIT = 8, ESP = 10;
  for (const d of desenhos) {
    const {escala: e, cabe} = escalaQueCabe(d.limites, escala, M.formato, M.escalaAuto);
    const [w, h] = tamanho(d.limites, e);
    if (x + w > A.x1 && atual.vistas.length) { x = A.x0; topo -= alturaFila + ESP; alturaFila = 0; }
    if (topo - TIT - h < A.y0 && atual.vistas.length) { folhas.push(atual); atual = {vistas: [], escalas: [], avisos: []}; x = A.x0; topo = A.y1; alturaFila = 0; }
    atual.vistas.push({desenho: d, escala: e, x, y: topo - TIT - h});
    if (!atual.escalas.includes(e)) atual.escalas.push(e);
    if (!cabe) atual.avisos.push(`${d.titulo} não cabe na folha ${M.formato} nem em 1:${e}: use uma folha maior.`);
    x += w + ESP; alturaFila = Math.max(alturaFila, h + TIT);
  }
  if (atual.vistas.length) folhas.push(atual);
  return folhas;
}

/** texto do carimbo e da folha (mm) */
const T = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false): Primitiva => ({t: 'texto', c: 'texto', x, y, h, s, al, negrito});
const L = (x1: number, y1: number, x2: number, y2: number): Primitiva => ({t: 'linha', c: 'texto', x1, y1, x2, y2});

/** moldura, carimbo (NBR 10582) e marca de preliminar; folha "nn/NN" */
export function papelDaPrancha(p: {titulo: string; formato: Formato; folha: number; total: number; escalas: number[]}, M: ModeloExportacao, D: DadosProjeto): Primitiva[] {
  const [W, H] = FORMATOS[p.formato], out: Primitiva[] = [];
  const x0 = MARGEM.esq, y0 = MARGEM.outras, x1 = W - MARGEM.outras, y1 = H - MARGEM.outras;
  out.push({t: 'poli', c: 'texto', pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true});
  const cx = x1 - CARIMBO.w, cy = y0, ch = CARIMBO.h;
  out.push({t: 'poli', c: 'texto', pts: [cx, cy, x1, cy, x1, cy + ch, cx, cy + ch], fechada: true});
  // linhas internas: empresa | título | obra/cliente | responsável | escala, data, folha, revisão
  out.push(L(cx, cy + 40, x1, cy + 40), L(cx, cy + 28, x1, cy + 28), L(cx, cy + 18, x1, cy + 18), L(cx, cy + 9, x1, cy + 9));
  out.push(L(cx + 50, cy, cx + 50, cy + 9), L(cx + 90, cy, cx + 90, cy + 9), L(cx + 130, cy, cx + 130, cy + 9));
  out.push(T(cx + 3, cy + 44, 4.2, M.empresa || 'Empresa / escritório', 'esq', true));
  out.push(T(cx + 3, cy + 31.5, 5, p.titulo, 'esq', true));
  out.push(T(cx + 3, cy + 23, 3, `Obra: ${D.obra || '—'}`), T(cx + 3, cy + 19.5, 2.6, `Cliente: ${D.cliente || '—'}${D.endereco ? ` · ${D.endereco}` : ''}`));
  out.push(T(cx + 3, cy + 12, 3, `Resp. técnico: ${M.responsavel || '—'}${M.registro ? ` · ${M.registro}` : ''}`));
  const esc = p.escalas.length ? p.escalas.map(e => `1:${e}`).join(' e ') : 'indicada';
  out.push(T(cx + 2, cy + 6, 2.2, 'ESCALA'), T(cx + 2, cy + 2, 3, esc));
  out.push(T(cx + 52, cy + 6, 2.2, 'DATA'), T(cx + 52, cy + 2, 3, D.data));
  out.push(T(cx + 92, cy + 6, 2.2, 'FOLHA'), T(cx + 92, cy + 2, 3, `${String(p.folha).padStart(2, '0')}/${String(p.total).padStart(2, '0')}`));
  out.push(T(cx + 132, cy + 6, 2.2, 'REVISÃO'), T(cx + 132, cy + 2, 3, D.revisao || '0'));
  out.push(T(x0 + 2, y0 + 2, 2.2, 'Gerado pelo HXF Alvenaria · unidades em cm, exceto onde indicado'));
  // fora da área de desenho: entre a moldura e o carimbo, embaixo à esquerda
  if (D.preliminar) out.push(T(x0 + 3, y0 + 9, 4.5, 'PRELIMINAR · há pendências', 'esq', true));
  return out;
}

/** tabela na folha (mm): colunas com larguras dadas; a primeira linha é o cabeçalho */
export function tabelaPapel(linhas: string[][], larguras: number[], x: number, yTopo: number, h = 3): {prims: Primitiva[]; altura: number} {
  const out: Primitiva[] = [], alt = h * 2.2, W = larguras.reduce((a, b) => a + b, 0);
  linhas.forEach((ln, i) => {
    const y = yTopo - (i + 1) * alt;
    let cx = x;
    ln.forEach((s, j) => { const w = larguras[j] ?? 30, num = j > 0 && /^[\d.,\s/−-]+$/.test(s); out.push(T(num ? cx + w - 1.5 : cx + 1.5, y + alt * 0.3, h, s, num ? 'dir' : 'esq', i === 0)); cx += w; });
    out.push(L(x, y, x + W, y));
  });
  out.push(L(x, yTopo, x + W, yTopo));
  return {prims: out, altura: linhas.length * alt};
}

/**
 * Tabelas longas na folha: cada bloco (título, cabeçalho e linhas) corre em colunas da área útil, repetindo o
 * cabeçalho quando passa para a coluna ou folha seguinte. Devolve as primitivas de cada folha.
 */
export function tabelasEmFolhas(blocos: {titulo: string; linhas: string[][]; larguras: number[]}[], f: Formato, h = 2.5): Primitiva[][] {
  const A = areaUtil(f), alt = h * 2.2, larg = Math.max(...blocos.map(b => b.larguras.reduce((x, y) => x + y, 0))), ESP = 8;
  const nCol = Math.max(1, Math.floor((A.x1 - A.x0 + ESP) / (larg + ESP)));
  const folhas: Primitiva[][] = [[]];
  let col = 0, y = A.y1;
  const proxima = () => { col++; y = A.y1; if (col >= nCol) { col = 0; folhas.push([]); } };
  for (const b of blocos) {
    const [cab, ...corpo] = b.linhas;
    let i = 0, primeiro = true;
    while (i < corpo.length || primeiro) {
      const cabem = Math.floor((y - A.y0 - 6) / alt) - 1; // título e cabeçalho
      if (cabem < 2 && (y < A.y1)) { proxima(); continue; }
      const parte = corpo.slice(i, i + Math.max(1, cabem)), x = A.x0 + col * (larg + ESP);
      const t = tabelaPapel([cab!, ...parte], b.larguras, x, y - 5, h);
      folhas[folhas.length - 1]!.push(T(x, y - 3.5, 3.2, b.titulo + (primeiro ? '' : ' (continuação)'), 'esq', true), ...t.prims);
      y -= t.altura + 5 + ESP; i += parte.length; primeiro = false;
      if (i < corpo.length) proxima();
    }
  }
  return folhas.filter(fl => fl.length);
}

/** limites de uma vista na folha (mm) */
export function limitesNaFolha(v: Vista): Limites {
  const [w, h] = tamanho(v.desenho.limites, v.escala);
  return {x0: v.x, y0: v.y, x1: v.x + w, y1: v.y + h};
}
export {limitesDe};
export const formatoTexto = (f: Formato): string => `${f} (${FORMATOS[f][0]} × ${FORMATOS[f][1]} mm)`;
export const escalaTexto = (e: number): string => `1:${fmt(e)}`;
