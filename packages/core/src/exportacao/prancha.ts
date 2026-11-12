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
import {camposDoModelo, colunaDoModelo, FORMATOS_FOLHA, modeloNoFormato, primitivasDoModelo, resolverModelo, type ContextoFolha, type ModeloFolha} from './folhaModelo';

export type Formato = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
/** coluna lateral (padrão do escritório), carimbo NBR 10582 no canto, ou a folha própria do usuário (DXF) */
export type Leiaute = 'coluna' | 'nbr' | 'propria';
/** título da vista embaixo do desenho (coluna e folha própria) ou em cima (NBR) */
export const tituloEmbaixo = (l: Leiaute | undefined) => (l ?? 'nbr') !== 'nbr';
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
  /** contato do responsável no carimbo (telefone, e-mail), uma informação por linha */
  contato?: string;
  /** folha própria do escritório (leiaute 'propria') e os valores dos outros campos do carimbo dela */
  folhaPropria?: ModeloFolha | null; camposFolha?: Record<string, string>;
  unidadeDxf: 'mm' | 'cm' | 'm'; medidas: boolean;
  camadas: Record<CamadaId, {nome: string; cor: number}>;
  pranchas: {fiada1: boolean; fiada2: boolean; elevacoes: boolean; fundacao: boolean; formas: boolean; armacao: boolean; ferros: boolean; quantitativo: boolean; /** folha de perspectivas (vistas 3D opacas e transparentes) */ vistas3d: boolean};
}
export interface DadosProjeto { obra: string; cliente: string; endereco: string; revisao: string; data: string; preliminar: boolean; }

export function modeloPadrao(): ModeloExportacao {
  return {
    empresa: '', responsavel: '', registro: '', formato: 'A1', leiaute: 'coluna', notas: '', escalaPlanta: 50, escalaElevacao: 25, escalaAuto: true, unidadeDxf: 'cm', medidas: false,
    camadas: Object.fromEntries(Object.entries(CAMADAS_PADRAO).map(([k, v]) => [k, {nome: v.nome, cor: v.cor}])) as ModeloExportacao['camadas'],
    pranchas: {fiada1: true, fiada2: true, elevacoes: true, fundacao: true, formas: true, armacao: true, ferros: true, quantitativo: true, vistas3d: true}
  };
}

/** vista: desenho (cm) posto na folha na escala 1:n, com o canto inferior esquerdo dos limites em (x, y) mm */
export interface Vista { desenho: Desenho; escala: number; x: number; y: number; }
/** viewport da prancha: um título e uma escala para um ou mais desenhos (índices em vistas) */
export interface ViewportPrancha { id: string; nome: string; escala: number; vistas: number[]; /** com mais de um desenho: cada um leva o nome acima dele */ grupo: boolean; }
export interface Prancha {
  titulo: string; formato: Formato; vistas: Vista[]; papel: Primitiva[]; folha: number; total: number; escalas: number[]; avisos: string[];
  /** viewports (Prancha → Viewport → Desenho); sem elas, cada vista é uma viewport */ viewports?: ViewportPrancha[];
}

/** largura da coluna lateral (mm): 190 na A1 e A0, proporcional à largura nas menores (mínimo 95) */
export const larguraColuna = (f: Formato): number => Math.max(95, Math.min(190, Math.round(FORMATOS[f][0] * 0.226)));
/** área útil para desenho (mm): dentro das margens, fora do carimbo (nbr) ou à esquerda da coluna lateral */
export function areaUtil(f: Formato, leiaute: Leiaute = 'nbr', folha?: ModeloFolha | null): Limites {
  if (leiaute === 'propria' && folha) return folha.area;
  const [W, H] = FORMATOS[f];
  if (leiaute === 'coluna') return {x0: MARGEM.esq + 5, y0: MARGEM.outras + 5, x1: W - MARGEM.outras - larguraColuna(f) - 6, y1: H - MARGEM.outras - 5};
  return {x0: MARGEM.esq + 5, y0: MARGEM.outras + CARIMBO.h + 8, x1: W - MARGEM.outras - 5, y1: H - MARGEM.outras - 5};
}
const cacheFolha = new WeakMap<ModeloFolha, Map<string, ModeloFolha>>();
/** folha própria do modelo no formato escolhido (reescalada a partir do original, com cache), ou null */
export function folhaDoModelo(M: Pick<ModeloExportacao, 'leiaute' | 'folhaPropria' | 'formato'>): ModeloFolha | null {
  const f = M.leiaute === 'propria' ? M.folhaPropria : null;
  if (!f) return null;
  if (f.formato === M.formato || !FORMATOS_FOLHA[M.formato]) return f;
  let c = cacheFolha.get(f); if (!c) cacheFolha.set(f, (c = new Map()));
  let r = c.get(M.formato); if (!r) c.set(M.formato, (r = modeloNoFormato(f, M.formato)));
  return r;
}
/** área para desenhos do modelo de exportação (da folha própria, quando é ela) */
export const areaDoModelo = (M: Pick<ModeloExportacao, 'leiaute' | 'folhaPropria' | 'formato'>): Limites => areaUtil(M.formato, M.leiaute, folhaDoModelo(M));
export const tamanho = (L: Limites, escala: number): [number, number] => [(L.x1 - L.x0) * 10 / escala, (L.y1 - L.y0) * 10 / escala];
/**
 * Escala que cabe: a pedida, ou (com ajuste automático) a primeira maior da lista em que o desenho cabe na área útil.
 * Ex.: 30 m de planta a 1:50 dão 600 mm, mais que os 380 mm úteis da A3 → 1:100 (300 mm).
 */
export function escalaQueCabe(L: Limites, pedida: number, f: Formato, auto: boolean, leiaute: Leiaute = 'nbr', area?: Limites): {escala: number; cabe: boolean} {
  const A = area ?? areaUtil(f, leiaute), w = A.x1 - A.x0, h = A.y1 - A.y0 - (tituloEmbaixo(leiaute) ? 16 : 10);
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
  const lei = M.leiaute ?? 'nbr', A = areaDoModelo(M), folhas: {vistas: Vista[]; escalas: number[]; avisos: string[]}[] = [];
  let atual = {vistas: [] as Vista[], escalas: [] as number[], avisos: [] as string[]}, x = A.x0, topo = A.y1, alturaFila = 0;
  // coluna: título embaixo do desenho (16 mm); nbr: título acima (8 mm)
  const TIT = tituloEmbaixo(lei) ? 16 : 8, ESP = 10;
  for (const {desenho: d, escala} of itens) {
    const {escala: e, cabe} = escalaQueCabe(d.limites, escala, M.formato, M.escalaAuto, lei, A);
    const [w0, h] = tamanho(d.limites, e);
    // no leiaute em coluna o título fica embaixo e pode ser mais largo que o desenho (seção de viga a 1:25)
    const w = tituloEmbaixo(lei) ? Math.max(w0, d.titulo.length * 4.6 * 0.56 + 16) : w0;
    if (x + w > A.x1 && atual.vistas.length) { x = A.x0; topo -= alturaFila + ESP; alturaFila = 0; }
    if (topo - TIT - h < A.y0 && atual.vistas.length) { folhas.push(atual); atual = {vistas: [], escalas: [], avisos: []}; x = A.x0; topo = A.y1; alturaFila = 0; }
    atual.vistas.push({desenho: d, escala: e, x, y: tituloEmbaixo(lei) ? topo - h : topo - TIT - h});
    if (!d.semEscala && !atual.escalas.includes(e)) atual.escalas.push(e);
    if (!cabe) atual.avisos.push(`${d.titulo} não cabe na folha ${M.formato} nem em 1:${e}: use uma folha maior.`);
    x += w + ESP; alturaFila = Math.max(alturaFila, h + TIT);
  }
  if (atual.vistas.length) folhas.push(atual);
  return folhas;
}

/** texto do carimbo e da folha (mm) */
const T = (x: number, y: number, h: number, s: string, al: 'esq' | 'centro' | 'dir' = 'esq', negrito = false): Extract<Primitiva, {t: 'texto'}> => ({t: 'texto', c: 'texto', x, y, h, s, al, negrito});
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

const VINHO: Cor = [0x7c / 255, 0x16 / 255, 0x14 / 255];
/** polígono cheio sem contorno (no DXF, SOLID) */
const cheio = (pts: number[], cor: Cor): Primitiva => ({t: 'poli', c: 'texto', pts, fechada: true, fundo: cor, solido: true, semContorno: true});

/**
 * Faixa dupla do padrão do dono (arquivo TÍTULO DESENHO.dxf, ×10 para mm): laranja de 0,76 mm embaixo e vinho de
 * 0,51 mm em cima, de xa a xb, com as pontas da direita chanfradas a 45°. y é a base da faixa laranja.
 */
export function faixaDupla(xa: number, xb: number, y: number, k = 1): Primitiva[] {
  const a = 0.76 * k, b = 0.51 * k;
  return [cheio([xa, y, xb - a, y, xb, y + a, xa, y + a], LARANJA), cheio([xa, y + a, xb, y + a, xb + b, y + a + b, xa, y + a + b], VINHO)];
}
/** anel decagonal vinho (moldura do número da vista): raio externo r, espessura e; 10 trapézios cheios */
function anel(cx: number, cy: number, r: number, e: number): Primitiva[] {
  const out: Primitiva[] = [], p = (rr: number, i: number) => [cx + rr * Math.cos(Math.PI * i / 5), cy + rr * Math.sin(Math.PI * i / 5)];
  for (let i = 0; i < 10; i++) out.push(cheio([...p(r, i), ...p(r, i + 1), ...p(r - e, i + 1), ...p(r - e, i)], VINHO));
  return out;
}

/**
 * Coluna lateral no padrão do dono (arquivo PRANCHA TESTE.dxf, A1, medidas em mm a partir do canto inferior
 * esquerdo da moldura; nas folhas menores tudo escala com a largura da coluna, k = largura/190):
 *  - moldura 25/10/10/10 mm; coluna de 190 mm à direita; a borda direita e a de baixo terminam nas caixas do carimbo;
 *  - carimbo (de y0 a y0 + 56,4): faixa "REVISÃO n" vertical em laranja à esquerda (15,3 mm, cantos chanfrados);
 *    caixa PROJETO e ENDEREÇO; PROPRIETÁRIOS | DATA; CONTEÚDO | FOLHA "n / N" (canto chanfrado); formato da folha
 *    fora da moldura, embaixo à direita;
 *  - caixa do escritório (58,7 a 100,1, cantos de cima chanfrados): empresa à esquerda (lugar do logotipo),
 *    linha de assinatura com responsável, registro e contato centrados embaixo;
 *  - acima, a linha da "área de tabelas" (a 293,5 mm da base; sobe se faltar espaço): legenda dos blocos em cima;
 *    pinos de dobramento e notas de projeto embaixo, com os títulos sobre a faixa dupla.
 * Se não couber, sai a legenda e depois a tabela de pinos; as notas ficam sempre.
 */
function papelColuna(p: {titulo: string; formato: Formato; folha: number; total: number; escalas: number[]}, M: ModeloExportacao, D: DadosProjeto, C: ConteudoColuna | undefined): Primitiva[] {
  const [W, H] = FORMATOS[p.formato], out: Primitiva[] = [];
  const x0 = MARGEM.esq, y0 = MARGEM.outras, x1 = W - MARGEM.outras, y1 = H - MARGEM.outras, cw = larguraColuna(p.formato), cx = x1 - cw, k = cw / 190;
  const X = (d: number) => cx + d * k, Y = (d: number) => y0 + d * k, ln = (a: number, b: number, c: number, d: number) => out.push(L(X(a), Y(b), X(c), Y(d)));
  // moldura: de baixo da faixa de revisão até o topo e a borda direita até a caixa do escritório
  out.push({t: 'poli', c: 'texto', pts: [X(6.2), y0, x0, y0, x0, y1, x1, y1, x1, Y(93.2)], fechada: false});
  out.push(L(cx, Y(93.2), cx, y1));
  // caixa do escritório, com os cantos de cima chanfrados
  out.push({t: 'poli', c: 'texto', pts: [X(0), Y(58.7), X(0), Y(93.2), X(6.9), Y(100.1), X(183), Y(100.1), X(190), Y(93.2), X(190), Y(58.7)], fechada: true});
  // faixa da revisão (chanfros embaixo à esquerda e em cima à direita)
  out.push({t: 'poli', c: 'texto', pts: [X(0), Y(6.2), X(6.2), Y(0), X(15.3), Y(0), X(15.3), Y(50.1), X(9), Y(56.4), X(0), Y(56.4)], fechada: true});
  // caixas do carimbo
  const caixa = (a: number, b: number, c: number, d: number) => out.push({t: 'poli', c: 'texto', pts: [X(a), Y(b), X(c), Y(b), X(c), Y(d), X(a), Y(d)], fechada: true});
  caixa(18.4, 33.1, 190, 56.4); caixa(18.4, 16.4, 151.7, 30.3); caixa(154, 16.4, 190, 30.3); caixa(18.4, 0, 152, 13.5);
  out.push({t: 'poli', c: 'texto', pts: [X(154), Y(0), X(183), Y(0), X(190), Y(6.9), X(190), Y(13.5), X(154), Y(13.5)], fechada: true});
  const rot = (x: number, y: number, s: string) => out.push(T(X(x), Y(y), 1.74 * k, s));
  const cabe = (s: string, w: number, h: number) => Math.min(h, w / Math.max(1, s.length * 0.56));
  rot(21.1, 52.7, 'PROJETO:');
  const proj = D.obra ? `PROJETO ESTRUTURAL - ${D.obra.toUpperCase()}` : 'PROJETO ESTRUTURAL';
  out.push({...T(X(22.5), Y(47), cabe(proj, 162 * k, 4.63 * k), proj, 'esq', true), fonte: 'titulo'});
  rot(21.1, 40.2, 'ENDEREÇO:');
  const end = (D.endereco || '—').toUpperCase(); out.push(T(X(24), Y(35.7), cabe(end, 160 * k, 2.31 * k), end));
  rot(21.1, 26.9, 'PROPRIETÁRIOS:');
  const cli = (D.cliente || '—').toUpperCase(); out.push(T(X(24), Y(21.2), cabe(cli, 124 * k, 2.55 * k), cli));
  rot(157.5, 26.5, 'DATA:'); out.push(T(X(172), Y(19.7), cabe(D.data || '—', 32 * k, 3.47 * k), (D.data || '—').toUpperCase(), 'centro'));
  rot(20.1, 10.4, 'CONTEÚDO:');
  const cont = quebrarTexto(p.titulo.toUpperCase(), 124 * k, 2.55 * k).slice(0, 2);
  cont.forEach((l, i) => out.push(T(X(24), Y(cont.length > 1 ? 5.4 - i * 3.4 : 3.2), 2.55 * k, l)));
  rot(157.7, 9.9, 'FOLHA');
  out.push({...T(X(172), Y(1.6), 6.25 * k, `${p.folha} / ${p.total}`, 'centro', true), fonte: 'titulo'});
  out.push({t: 'texto', c: 'texto', x: X(9.7), y: Y(28.2), h: 5.7 * k, s: `REVISÃO ${D.revisao || '0'}`, al: 'centro', negrito: true, rot: 90, cor: LARANJA, fonte: 'titulo'});
  out.push(T(x1 + 1.2, 1.7, Math.min(3.8, MARGEM.outras * 0.38), p.formato));
  // escritório: empresa no lugar do logotipo; responsável, registro e contato sob a linha de assinatura
  out.push(T(X(6), Y(80), cabe(M.empresa || 'Empresa / escritório', 70 * k, 6 * k), M.empresa || 'Empresa / escritório', 'esq', true));
  out.push(T(X(6), Y(62.5), 1.8 * k, `HXF Alvenaria ${CALC_VERSION}`));
  ln(82, 76, 172.6, 76);
  const resp = [M.responsavel || 'Responsável técnico', M.registro || '', ...(M.contato ?? '').split(/\n/)].filter(x => x.trim());
  resp.slice(0, 4).forEach((l, i) => out.push(T(X(127.3), Y(76 - 3.4 - i * 3.3), 2.55 * k, l, 'centro')));
  // de cima para baixo: legenda (área de tabelas), pinos e notas
  out.push(...conteudoDaColuna(cx, x1, y1 - 4, Y(100.1) + 4, k, C, {divisa: Y(293.5)}));
  if (D.preliminar) out.push(T(x0 + 3, y0 + 3, 4.5, 'PRELIMINAR · há pendências', 'esq', true));
  return out;
}

/**
 * Conteúdo da coluna lateral entre `topo` e `base` (mm): legenda dos blocos em cima (área de tabelas, com a linha
 * divisória quando `divisa` é dado) e, embaixo, pinos de dobramento e notas de projeto, cada bloco com o título
 * sobre a faixa dupla. Se não couber, sai a legenda e depois a tabela de pinos; as notas ficam sempre.
 */
function conteudoDaColuna(cx: number, x1: number, topo: number, base: number, k: number, C: ConteudoColuna | undefined, o: {divisa?: number; semPinos?: boolean; semNotas?: boolean} = {}): Primitiva[] {
  const out: Primitiva[] = [], cw = x1 - cx, ht = 2.1 * k, alt = ht * 1.45, wTxt = cw - 8;
  const notas = o.semNotas ? [] : (C?.notas ?? []).map((n, i) => quebrarTexto(`${i + 1}. ${n}`, wTxt, ht));
  const titH = 11 * k, hNotas = notas.length ? titH + notas.reduce((a, l) => a + l.length * alt + 1.2 * k, 0) : 0;
  const hPinos = C?.pinos.length && !o.semPinos ? titH + C.pinos.length * 4.4 * k + 6 : 0, hLeg = C?.legenda.length ? titH + C.legenda.length * 5.2 * k + 4 : 0;
  const livre = topo - base;
  const comLeg = hLeg && hNotas + hPinos + hLeg <= livre, comPinos = hPinos && hNotas + hPinos + (comLeg ? hLeg : 0) <= livre;
  let yt = topo;
  const tituloBloco = (s: string, y: number) => {
    out.push({...T(cx + cw / 2, y - 6 * k, 4.24 * k, s, 'centro', true), fonte: 'titulo'}, ...faixaDupla(cx + cw / 2 - 35 * k, cx + cw / 2 + 35 * k, y - 9.2 * k, k));
  };
  if (comLeg && C) {
    tituloBloco('LEGENDA', yt); yt -= titH;
    for (const l of C.legenda) { out.push({t: 'poli', c: 'texto', pts: [cx + 6, yt - 3.6 * k, cx + 20 * k, yt - 3.6 * k, cx + 20 * k, yt, cx + 6, yt], fechada: true, fundo: l.cor}, T(cx + 24 * k, yt - 3 * k, 2.6 * k, l.nome)); yt -= 5.2 * k; }
  }
  if (o.divisa != null) {
    // linha da área de tabelas: na altura do padrão, ou acima se pinos e notas não couberem embaixo dela
    const inf = (comPinos ? hPinos : 0) + hNotas + 4, divisa = Math.min(topo - (comLeg ? hLeg : 0), Math.max(o.divisa, base + inf));
    out.push(L(cx, divisa, x1, divisa)); yt = divisa - 4;
  } else yt -= 4;
  if (comPinos && C) {
    tituloBloco('DIÂMETRO DOS PINOS DE DOBRAMENTO', yt); yt -= titH;
    const t = tabelaPapel(C.pinos, [cw * 0.38, cw * 0.27, cw * 0.27], cx + 4, yt, 2 * k);
    out.push(...t.prims); yt -= t.altura + 4;
    out.push(T(cx + 4, yt + 1, 1.8 * k, 'NBR 6118, Tabelas 9.1 (ganchos, CA-50) e 9.2 (estribos)'));
    yt -= 2;
  }
  if (notas.length) {
    tituloBloco('NOTAS DE PROJETO', yt); yt -= titH;
    for (const ls of notas) { for (const l of ls) { out.push(T(cx + 4, yt - ht, ht, l)); yt -= alt; } yt -= 1.2 * k; }
  }
  return out;
}

/**
 * Folha própria do escritório (DXF lido por lerFolhaDxf): o modelo com os campos preenchidos e, na coluna lateral
 * dele (se houver), a legenda dos blocos; os pinos de dobramento e as notas só entram se o modelo não os trouxer
 * (tabela de pinos desenhada ou campo NOTAS).
 */
function papelPropria(p: {titulo: string; formato: Formato; folha: number; total: number; escalas: number[]}, f: ModeloFolha, M: ModeloExportacao, D: DadosProjeto, C: ConteudoColuna | undefined): Primitiva[] {
  const ctx: ContextoFolha = {
    folha: p.folha, total: p.total, titulo: p.titulo, escala: p.escalas.length ? p.escalas.map(e => `1:${e}`).join(' e ') : 'INDICADA', formato: p.formato, data: D.data,
    obra: D.obra, endereco: D.endereco, cliente: D.cliente, empresa: M.empresa, responsavel: M.responsavel, registro: M.registro, contato: M.contato ?? '', revisao: D.revisao,
    notas: (C?.notas ?? []).map((n, i) => `${i + 1}. ${n}`).join('\n'), campos: M.camposFolha
  };
  const out = primitivasDoModelo(f, resolverModelo(f, ctx)), col = colunaDoModelo(f);
  if (col) {
    const temPinos = f.entidades.some(e => e.k === 'text' && /PINOS?\s+DE\s+DOBRA/i.test(e.s)), temNotas = camposDoModelo(f).includes('NOTAS');
    out.push(...conteudoDaColuna(col.x0, col.x1 - 4, col.y1 - 4, col.y0 + 4, Math.min(1, (col.x1 - col.x0) / 190), C, {semPinos: temPinos, semNotas: temNotas}));
  }
  if (D.preliminar) out.push(T(f.area.x0 + 2, f.area.y0 + 2, 4.5, 'PRELIMINAR · há pendências', 'esq', true));
  return out;
}

/**
 * Título de uma vista. Coluna: padrão do dono (arquivo TÍTULO DESENHO.dxf, ×10 para mm), com o número dentro do
 * anel decagonal vinho, o nome sobre a faixa dupla (laranja e vinho, ponta chanfrada) e a escala embaixo; a faixa
 * tem 72 mm ou o comprimento do nome. NBR: só o texto acima da vista.
 */
export function tituloDaVista(v: Vista, n: number, M: Pick<ModeloExportacao, 'leiaute'>): Primitiva[] {
  return tituloDaViewport(limitesNaFolha(v), v.desenho.titulo, v.escala, !!v.desenho.semEscala, n, M);
}
/** viewports na ordem de leitura: fileiras (alturas que se sobrepõem em pelo menos 1/3) de cima para baixo, cada uma da esquerda para a direita (HXF_CAD, vpOrder) */
export function ordemDeLeitura<T extends {L: Limites}>(xs: readonly T[]): T[] {
  const filas: T[][] = [];
  for (const x of [...xs].sort((a, b) => b.L.y1 - a.L.y1)) {
    const f = filas.find(r => { const p = r[0]!.L, ov = Math.min(p.y1, x.L.y1) - Math.max(p.y0, x.L.y0); return ov > Math.min(p.y1 - p.y0, x.L.y1 - x.L.y0) / 3; });
    if (f) f.push(x); else filas.push([x]);
  }
  return filas.flatMap(r => r.sort((a, b) => a.L.x0 - b.L.x0));
}
/** título de uma viewport cujos desenhos ocupam L0 na folha */
export function tituloDaViewport(L0: Limites, nome: string, escala: number, semEscala: boolean, n: number, M: Pick<ModeloExportacao, 'leiaute'>): Primitiva[] {
  const v = {desenho: {titulo: nome, semEscala}, escala};
  if (!tituloEmbaixo(M.leiaute)) return [T(L0.x0, L0.y1 + 2.5, 3.5, `${v.desenho.titulo} · ${v.desenho.semEscala ? 'sem escala' : `1:${v.escala}`}`, 'esq', true)];
  // origem do arquivo do título: o anel começa na borda esquerda da vista e o topo do nome fica 3 mm abaixo dela
  const titulo = v.desenho.titulo.toUpperCase(), ox = L0.x0 - 3.7, oy = L0.y0 - 3 - 10.3;
  const P = (x: number, y: number) => [ox + x * 10, oy + y * 10] as const;
  const [ax, ay] = P(0.8335, 0.587), [fx, fy] = P(1.292, 0.486), xb = Math.max(ox + 84.94, fx + titulo.length * 3 * 0.6 + 8);
  return [
    ...anel(ax, ay, 4.63, 0.5),
    {...T(ax, ay - 1.1, 3, String(n), 'centro', true), fonte: 'titulo'},
    ...faixaDupla(fx - 0.24, xb - 0.51, fy),
    {...T(P(1.383, 0)[0], P(0, 0.727)[1], 3, titulo, 'esq'), fonte: 'titulo'},
    T(P(1.381, 0)[0], P(0, 0.146)[1], 2, v.desenho.semEscala ? 'SEM ESCALA' : `ESCALA: 1/${v.escala}`, 'esq')
  ];
}

/** moldura, carimbo (NBR 10582) e marca de preliminar; folha "nn/NN" */
export function papelDaPrancha(p: {titulo: string; formato: Formato; folha: number; total: number; escalas: number[]}, M: ModeloExportacao, D: DadosProjeto, coluna?: ConteudoColuna): Primitiva[] {
  if ((M.leiaute ?? 'nbr') === 'coluna') return papelColuna(p, M, D, coluna);
  const folha = folhaDoModelo(M);
  if (M.leiaute === 'propria' && folha) return papelPropria(p, folha, M, D, coluna);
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
export function tabelasEmFolhas(blocos: {titulo: string; linhas: string[][]; larguras: number[]}[], f: Formato, h = 2.5, leiaute: Leiaute = 'nbr', area?: Limites): Primitiva[][] {
  const A = area ?? areaUtil(f, leiaute), alt = h * 2.2, larg = Math.max(...blocos.map(b => b.larguras.reduce((x, y) => x + y, 0))), ESP = 8;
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
