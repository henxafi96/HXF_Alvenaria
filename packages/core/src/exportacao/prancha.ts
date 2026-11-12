/**
 * Modelo de exportação e montagem das pranchas: formato da folha (série A, NBR 10068), margens (25 mm à esquerda
 * para encadernação, 10 mm nos outros lados), escalas das plantas e elevações, camadas do DXF e as pranchas
 * incluídas. Dois leiautes:
 *  - "coluna" (padrão do escritório): coluna lateral à direita com legenda dos blocos, pinos de dobramento, notas
 *    de projeto, responsável técnico e carimbo vertical; títulos das vistas embaixo, com número em círculo;
 *  - "nbr": carimbo no canto inferior direito (NBR 10582: 178 mm de largura) e títulos acima das vistas.
 *
 * Unidades: folha em mm (origem no canto inferior esquerdo, y para cima); desenhos em cm. Na escala 1:n, 1 cm do
 * desenho ocupa 10/n mm na folha.
 */
import {fmt} from '../unidades';
import {CALC_VERSION} from '../versao';
import {CAMADAS_PADRAO, limitesDe, type CamadaId, type Cor, type Desenho, type Primitiva, type Limites} from './desenho';

export type Formato = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
export type Leiaute = 'coluna' | 'nbr';
/** NBR 10068: dimensões da série A, na horizontal (mm) */
export const FORMATOS: Record<Formato, [number, number]> = {A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841]};
export const ESCALAS = [20, 25, 50, 75, 100, 125, 200, 250] as const;
const MARGEM = {esq: 25, outras: 10};
const CARIMBO = {w: 178, h: 52};

export interface ModeloExportacao {
  empresa: string; responsavel: string; registro: string;
  formato: Formato; escalaPlanta: number; escalaElevacao: number; escalaAuto: boolean;
  /** coluna lateral (padrão do escritório) ou carimbo NBR 10582 no canto */
  leiaute: Leiaute;
  /** notas de projeto adicionais, uma por linha (somadas às geradas do projeto) */
  notas: string;
  unidadeDxf: 'mm' | 'cm' | 'm'; medidas: boolean;
  /** DXF com as folhas montadas (mm de papel, como o PDF) ou só os desenhos em escala real na unidadeDxf */
  dxfConteudo: 'folhas' | 'desenhos';
  camadas: Record<CamadaId, {nome: string; cor: number}>;
  pranchas: {fiada1: boolean; fiada2: boolean; elevacoes: boolean; fundacao: boolean; formas: boolean; armacao: boolean; ferros: boolean; quantitativo: boolean; /** folha de perspectivas (vistas 3D opacas e transparentes) */ vistas3d: boolean};
}
export interface DadosProjeto { obra: string; cliente: string; endereco: string; revisao: string; data: string; preliminar: boolean; }

export function modeloPadrao(): ModeloExportacao {
  return {
    empresa: '', responsavel: '', registro: '', formato: 'A1', leiaute: 'coluna', notas: '', escalaPlanta: 50, escalaElevacao: 25, escalaAuto: true, unidadeDxf: 'cm', dxfConteudo: 'folhas', medidas: false,
    camadas: Object.fromEntries(Object.entries(CAMADAS_PADRAO).map(([k, v]) => [k, {nome: v.nome, cor: v.cor}])) as ModeloExportacao['camadas'],
    pranchas: {fiada1: true, fiada2: true, elevacoes: true, fundacao: true, formas: true, armacao: true, ferros: true, quantitativo: true, vistas3d: true}
  };
}

/** vista: desenho (cm) posto na folha na escala 1:n, com o canto inferior esquerdo dos limites em (x, y) mm */
export interface Vista { desenho: Desenho; escala: number; x: number; y: number; }
export interface Prancha { titulo: string; formato: Formato; vistas: Vista[]; papel: Primitiva[]; folha: number; total: number; escalas: number[]; avisos: string[]; }

/** largura da coluna lateral (mm): 190 na A1 e A0, proporcional à largura nas menores (mínimo 95) */
export const larguraColuna = (f: Formato): number => Math.max(95, Math.min(190, Math.round(FORMATOS[f][0] * 0.226)));
/** área útil para desenho (mm): dentro das margens, fora do carimbo (nbr) ou à esquerda da coluna lateral */
export function areaUtil(f: Formato, leiaute: Leiaute = 'nbr'): Limites {
  const [W, H] = FORMATOS[f];
  if (leiaute === 'coluna') return {x0: MARGEM.esq + 5, y0: MARGEM.outras + 5, x1: W - MARGEM.outras - larguraColuna(f) - 6, y1: H - MARGEM.outras - 5};
  return {x0: MARGEM.esq + 5, y0: MARGEM.outras + CARIMBO.h + 8, x1: W - MARGEM.outras - 5, y1: H - MARGEM.outras - 5};
}
const tamanho = (L: Limites, escala: number): [number, number] => [(L.x1 - L.x0) * 10 / escala, (L.y1 - L.y0) * 10 / escala];
/**
 * Escala que cabe: a pedida, ou (com ajuste automático) a primeira maior da lista em que o desenho cabe na área útil.
 * Ex.: 30 m de planta a 1:50 dão 600 mm, mais que os 380 mm úteis da A3 → 1:100 (300 mm).
 */
export function escalaQueCabe(L: Limites, pedida: number, f: Formato, auto: boolean, leiaute: Leiaute = 'nbr'): {escala: number; cabe: boolean} {
  const A = areaUtil(f, leiaute), w = A.x1 - A.x0, h = A.y1 - A.y0 - (leiaute === 'coluna' ? 16 : 10);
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
  return distribuirItens(desenhos.map(desenho => ({desenho, escala})), M);
}
/** como distribuir, mas cada desenho com a escala pedida para ele (vários grupos na mesma folha) */
export function distribuirItens(itens: {desenho: Desenho; escala: number}[], M: ModeloExportacao): {vistas: Vista[]; escalas: number[]; avisos: string[]}[] {
  const lei = M.leiaute ?? 'nbr', A = areaUtil(M.formato, lei), folhas: {vistas: Vista[]; escalas: number[]; avisos: string[]}[] = [];
  let atual = {vistas: [] as Vista[], escalas: [] as number[], avisos: [] as string[]}, x = A.x0, topo = A.y1, alturaFila = 0;
  // coluna: título embaixo do desenho (16 mm); nbr: título acima (8 mm)
  const TIT = lei === 'coluna' ? 16 : 8, ESP = 10;
  for (const {desenho: d, escala} of itens) {
    const {escala: e, cabe} = escalaQueCabe(d.limites, escala, M.formato, M.escalaAuto, lei);
    const [w0, h] = tamanho(d.limites, e);
    // no leiaute em coluna o título fica embaixo e pode ser mais largo que o desenho (seção de viga a 1:25)
    const w = lei === 'coluna' ? Math.max(w0, d.titulo.length * 4.6 * 0.56 + 16) : w0;
    if (x + w > A.x1 && atual.vistas.length) { x = A.x0; topo -= alturaFila + ESP; alturaFila = 0; }
    if (topo - TIT - h < A.y0 && atual.vistas.length) { folhas.push(atual); atual = {vistas: [], escalas: [], avisos: []}; x = A.x0; topo = A.y1; alturaFila = 0; }
    atual.vistas.push({desenho: d, escala: e, x, y: lei === 'coluna' ? topo - h : topo - TIT - h});
    if (!d.semEscala && !atual.escalas.includes(e)) atual.escalas.push(e);
    if (!cabe) atual.avisos.push(`${d.titulo} não cabe na folha ${M.formato} nem em 1:${e}: use uma folha maior.`);
    x += w + ESP; alturaFila = Math.max(alturaFila, h + TIT);
  }
  if (atual.vistas.length) folhas.push(atual);
  return folhas;
}

/** texto do carimbo e da folha (mm) */
const T = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false): Primitiva => ({t: 'texto', c: 'texto', x, y, h, s, al, negrito});
const L = (x1: number, y1: number, x2: number, y2: number): Primitiva => ({t: 'linha', c: 'texto', x1, y1, x2, y2});
const LARANJA: Cor = [0xf1 / 255, 0x66 / 255, 0x2e / 255];

/** conteúdo da coluna lateral: gerado do projeto (notas, pinos de dobramento, legenda dos blocos) */
export interface ConteudoColuna { notas: string[]; pinos: string[][]; legenda: {nome: string; cor: Cor}[]; }

/** quebra o texto em linhas de até w mm na altura h (largura média da Helvetica ≈ 0,5·h por caractere) */
export function quebrarTexto(s: string, w: number, h: number): string[] {
  const max = Math.max(8, Math.floor(w / (0.5 * h))), out: string[] = [];
  let linha = '';
  for (const p of s.split(/\s+/)) {
    if (!linha) linha = p;
    else if ((linha + ' ' + p).length <= max) linha += ' ' + p;
    else { out.push(linha); linha = p; }
  }
  if (linha) out.push(linha);
  return out;
}

/**
 * Coluna lateral (padrão do escritório), de baixo para cima: carimbo (projeto, endereço, proprietário, conteúdo,
 * data, revisão, escala, folha) com o rótulo vertical, responsável técnico com a linha de assinatura; de cima para
 * baixo: legenda dos blocos, pinos de dobramento e notas de projeto. Se não couber, sai a legenda e depois a
 * tabela de pinos; as notas ficam sempre.
 */
function papelColuna(p: {titulo: string; formato: Formato; folha: number; total: number; escalas: number[]}, M: ModeloExportacao, D: DadosProjeto, C: ConteudoColuna | undefined): Primitiva[] {
  const [W, H] = FORMATOS[p.formato], out: Primitiva[] = [];
  const x0 = MARGEM.esq, y0 = MARGEM.outras, x1 = W - MARGEM.outras, y1 = H - MARGEM.outras, cw = larguraColuna(p.formato), cx = x1 - cw, k = cw / 190;
  out.push({t: 'poli', c: 'texto', pts: [x0, y0, x1, y0, x1, y1, x0, y1], fechada: true});
  out.push(L(cx, y0, cx, y1));
  // carimbo
  const hc = 82 * k, faixa = 9 * k, bx = cx + faixa;
  out.push(L(cx, y0 + hc, x1, y0 + hc), L(bx, y0, bx, y0 + hc));
  out.push({t: 'texto', c: 'texto', x: cx + faixa * 0.68, y: y0 + hc / 2, h: 4.2 * k, s: 'PROJETO ESTRUTURAL', al: 'centro', negrito: true, rot: 90});
  const linhas: [number, string, string, number, boolean][] = [
    [22, 'PROJETO', D.obra || '—', 4.4, true], [12, 'ENDEREÇO', D.endereco || '—', 2.8, false], [12, 'PROPRIETÁRIO', D.cliente || '—', 3, false], [18, 'CONTEÚDO', p.titulo, 3.4, true]
  ];
  let y = y0 + hc;
  for (const [alt, rot, txt, th, ng] of linhas) {
    const a = alt * k, ls = quebrarTexto(txt, x1 - bx - 4, th * k).slice(0, alt >= 18 ? 2 : 1);
    out.push(T(bx + 2, y - 3.2 * k, 2 * k, rot));
    ls.forEach((l, i) => out.push(T(bx + 2, y - 3.2 * k - (2.6 + th * (i + 1) * 1.15) * k, th * k, l, 'esq', ng)));
    y -= a; out.push(L(bx, y, x1, y));
  }
  // última faixa: data, revisão, escala e folha
  const w4 = (x1 - bx) / 4, esc = p.escalas.length ? p.escalas.map(e => `1:${e}`).join(' e ') : 'indicada';
  [['DATA', D.data, 3], ['REVISÃO', D.revisao || '0', 3], ['ESCALA', esc, 3], ['FOLHA', `${String(p.folha).padStart(2, '0')}/${String(p.total).padStart(2, '0')}`, 5.5]].forEach(([r, v, h], i) => {
    const xa = bx + i * w4;
    if (i) out.push(L(xa, y0, xa, y));
    out.push(T(xa + 2, y - 3.2 * k, 2 * k, String(r)), T(xa + 2, y0 + 3 * k, (h as number) * k, String(v), 'esq', i === 3));
  });
  // responsável técnico
  const hr = 34 * k, yr = y0 + hc;
  out.push(L(cx, yr + hr, x1, yr + hr));
  out.push(T(cx + 4, yr + hr - 9 * k, 6 * k, M.empresa || 'Empresa / escritório', 'esq', true));
  out.push(L(cx + cw * 0.45, yr + 11 * k, x1 - 4, yr + 11 * k));
  out.push(T(cx + cw * 0.45 + 1, yr + 7 * k, 2.6 * k, M.responsavel || 'Responsável técnico'));
  out.push(T(cx + cw * 0.45 + 1, yr + 3.5 * k, 2.4 * k, M.registro ? `Registro ${M.registro}` : 'Assinatura'));
  out.push(T(cx + 4, yr + 3.5 * k, 2 * k, `HXF Alvenaria ${CALC_VERSION}`));
  // de cima para baixo: legenda, pinos e notas
  const topoLivre = y1 - 4, baseLivre = yr + hr + 4, ht = 2.1 * k, alt = ht * 1.45, wTxt = cw - 8;
  const notas = (C?.notas ?? []).map((n, i) => quebrarTexto(`${i + 1}. ${n}`, wTxt, ht));
  const hNotas = 10 * k + notas.reduce((a, l) => a + l.length * alt + 1.2 * k, 0);
  const hPinos = C?.pinos.length ? 9 * k + C.pinos.length * 4.4 * k + 4 : 0, hLeg = C?.legenda.length ? 9 * k + C.legenda.length * 5.2 * k + 4 : 0;
  const livre = topoLivre - baseLivre;
  const comLeg = hLeg && hNotas + hPinos + hLeg <= livre, comPinos = hPinos && hNotas + hPinos + (comLeg ? hLeg : 0) <= livre;
  let yt = topoLivre;
  const tituloBloco = (s: string) => { out.push(T(cx + cw / 2, yt - 6 * k, 3.6 * k, s, 'centro', true), {t: 'linha', c: 'texto', x1: cx + 4, y1: yt - 7.6 * k, x2: x1 - 4, y2: yt - 7.6 * k, cor: LARANJA, espessura: 0.8}); yt -= 10 * k; };
  if (comLeg && C) {
    tituloBloco('LEGENDA');
    for (const l of C.legenda) { out.push({t: 'poli', c: 'texto', pts: [cx + 6, yt - 3.6 * k, cx + 20 * k, yt - 3.6 * k, cx + 20 * k, yt, cx + 6, yt], fechada: true, fundo: l.cor}, T(cx + 24 * k, yt - 3 * k, 2.6 * k, l.nome)); yt -= 5.2 * k; }
    yt -= 4;
  }
  if (comPinos && C) {
    tituloBloco('DIÂMETRO DOS PINOS DE DOBRAMENTO');
    const t = tabelaPapel(C.pinos, [cw * 0.38, cw * 0.27, cw * 0.27], cx + 4, yt, 2 * k);
    out.push(...t.prims); yt -= t.altura + 4;
    out.push(T(cx + 4, yt + 1, 1.8 * k, 'NBR 6118, Tabelas 9.1 (ganchos, CA-50) e 9.2 (estribos)'));
    yt -= 2;
  }
  if (notas.length) {
    tituloBloco('NOTAS DE PROJETO');
    for (const ls of notas) { for (const l of ls) { out.push(T(cx + 4, yt - ht, ht, l)); yt -= alt; } yt -= 1.2 * k; }
  }
  if (D.preliminar) out.push(T(x0 + 3, y0 + 3, 4.5, 'PRELIMINAR · há pendências', 'esq', true));
  return out;
}

/** título de uma vista: número no círculo, nome, sublinhado laranja e escala, embaixo (coluna) ou só o texto acima (nbr) */
export function tituloDaVista(v: Vista, n: number, M: Pick<ModeloExportacao, 'leiaute'>): Primitiva[] {
  const L0 = limitesNaFolha(v);
  if ((M.leiaute ?? 'nbr') !== 'coluna') return [T(L0.x0, L0.y1 + 2.5, 3.5, `${v.desenho.titulo} · ${v.desenho.semEscala ? 'sem escala' : `1:${v.escala}`}`, 'esq', true)];
  const y = L0.y0 - 7, x = L0.x0, w = Math.max(50, v.desenho.titulo.length * 4.6 * 0.55 + 6);
  return [
    {t: 'circulo', c: 'texto', x: x + 3.6, y, r: 3.6},
    T(x + 3.6, y - 1.3, 3.4, String(n), 'centro', true),
    T(x + 10, y + 0.6, 4.6, v.desenho.titulo.toUpperCase(), 'esq'),
    {t: 'linha', c: 'texto', x1: x + 8.5, y1: y - 1.2, x2: x + 10 + w, y2: y - 1.2, cor: LARANJA, espessura: 1.2},
    T(x + 10, y - 5.4, 2.6, v.desenho.semEscala ? 'SEM ESCALA' : `ESCALA: 1/${v.escala}`, 'esq', true)
  ];
}

/** moldura, carimbo (NBR 10582) e marca de preliminar; folha "nn/NN" */
export function papelDaPrancha(p: {titulo: string; formato: Formato; folha: number; total: number; escalas: number[]}, M: ModeloExportacao, D: DadosProjeto, coluna?: ConteudoColuna): Primitiva[] {
  if ((M.leiaute ?? 'nbr') === 'coluna') return papelColuna(p, M, D, coluna);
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
  out.push(T(x0 + 2, y0 + 2, 2.2, `Gerado pelo HXF Alvenaria ${CALC_VERSION} · unidades em cm, exceto onde indicado`));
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
export function tabelasEmFolhas(blocos: {titulo: string; linhas: string[][]; larguras: number[]}[], f: Formato, h = 2.5, leiaute: Leiaute = 'nbr'): Primitiva[][] {
  const A = areaUtil(f, leiaute), alt = h * 2.2, larg = Math.max(...blocos.map(b => b.larguras.reduce((x, y) => x + y, 0))), ESP = 8;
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
