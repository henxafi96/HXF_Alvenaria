/**
 * Folha própria do escritório (moldura + carimbo), portada do HXF_CAD (`src/sheets/SheetTemplates.js`).
 *
 * Modelo: { nome, formato, w, h (mm de papel), entidades, area (região para desenhos), selo (região do carimbo) }.
 * Cada texto pode ser um campo (entidade.campo = {chave, larguraMax?}); o valor sai do projeto:
 *  - automáticos: folha, total, conteúdo, escala, formato, data;
 *  - do projeto: obra, endereço, cliente, empresa, responsável, registro, contato, revisão, notas;
 *  - outros campos do carimbo (desenho, verificação, fase, código…) com o valor digitado no modelo de exportação.
 * Os campos de uma linha encolhem até caber na largura da célula; os parágrafos quebram na caixa.
 * Medidas em mm de papel, origem no canto inferior esquerdo, y para cima; altura dos textos = corpo da fonte
 * (a altura de maiúscula do CAD é 0,72 do corpo: TPL_CAP).
 */
import type {Cor, Limites, Primitiva} from './desenho';

export type P2 = [number, number];
interface BaseFolha { id?: string; /** cor (#rrggbb) */ cor: string; /** cor verdadeira do arquivo: fica mesmo na plotagem em preto */ tc?: boolean; camada: string; }
export type EntidadeFolha = BaseFolha & (
  | {k: 'pl'; pts: P2[]; /** espessura (mm) */ pena: number | null; traco: number[] | null}
  | {k: 'fill'; pts: P2[]; /** anéis (o 1º é o contorno; os outros, furos) */ aneis?: P2[][]}
  | {k: 'circle'; c: P2; r: number; pena: number | null; traco: number[] | null}
  | {k: 'text'; p: P2; s: string; h: number; /** giro em radianos */ rot: number; align: 'left' | 'center' | 'right'; bold: boolean; wf?: number; width: number;
      para?: {w: number; lh: number; align: 'left' | 'center' | 'right' | 'justify'}; tag?: string; campo?: CampoFolha; justW?: number}
);
export interface CampoFolha { chave: string; larguraMax?: number; /** sem valor no projeto, fica o texto do modelo */ exemplo?: boolean; /** folha sem zero à esquerda (1/9) */ semZeros?: boolean; }
export interface ModeloFolha {
  id: string; nome: string; formato: string; w: number; h: number; entidades: EntidadeFolha[];
  area: Limites; selo: Limites; /** plota em preto (como o escritório plota), menos as cores verdadeiras */ mono: boolean;
  info?: {versao?: string; unidadeMm?: number; fator?: number; detectado?: string; avisos: string[]};
  /** modelo derivado de outro formato: escala aplicada à coluna e ao carimbo */ derivado?: {de: string; escala: number};
}
export type TextoFolha = Extract<EntidadeFolha, {k: 'text'}>;

export const FORMATOS_FOLHA: Record<string, {w: number; h: number; m: number}> = {A0: {w: 1189, h: 841, m: 10}, A1: {w: 841, h: 594, m: 10}, A2: {w: 594, h: 420, m: 7}, A3: {w: 420, h: 297, m: 7}, A4: {w: 297, h: 210, m: 7}};

/** campos do carimbo (as chaves seguem o HXF_CAD) */
export const CAMPOS_FOLHA: {chave: string; rotulo: string; escopo: 'auto' | 'projeto'; padrao?: string}[] = [
  {chave: 'AUTO_FOLHA_TOTAL', rotulo: 'Folha / total (01/05)', escopo: 'auto'},
  {chave: 'AUTO_FOLHA', rotulo: 'Número da folha (01)', escopo: 'auto'},
  {chave: 'AUTO_TOTAL', rotulo: 'Total de folhas (05)', escopo: 'auto'},
  {chave: 'AUTO_TITULO', rotulo: 'Conteúdo da prancha', escopo: 'auto'},
  {chave: 'AUTO_ESCALA', rotulo: 'Escala', escopo: 'auto'},
  {chave: 'AUTO_FORMATO', rotulo: 'Formato (A1)', escopo: 'auto'},
  {chave: 'AUTO_DATA', rotulo: 'Data de emissão', escopo: 'auto'},
  {chave: 'AUTO_MES_ANO', rotulo: 'Mês/ano de emissão (NOV/26)', escopo: 'auto'},
  {chave: 'PROJETO', rotulo: 'Projeto / obra', escopo: 'projeto'},
  {chave: 'OBRA', rotulo: 'Endereço da obra', escopo: 'projeto'},
  {chave: 'CLIENTE', rotulo: 'Cliente / proprietário', escopo: 'projeto'},
  {chave: 'EMPRESA', rotulo: 'Empresa', escopo: 'projeto'},
  {chave: 'RESPONSAVEL', rotulo: 'Responsável técnico', escopo: 'projeto'},
  {chave: 'CREA', rotulo: 'Registro (CREA / CAU)', escopo: 'projeto'},
  {chave: 'CONTATO', rotulo: 'Contato (telefone, e-mail)', escopo: 'projeto'},
  {chave: 'REVISAO', rotulo: 'Revisão', escopo: 'projeto', padrao: '0'},
  {chave: 'REVISAO_TEXTO', rotulo: 'Revisão com rótulo (REVISÃO 0)', escopo: 'projeto'},
  {chave: 'NOTAS', rotulo: 'Notas de projeto', escopo: 'projeto'},
  {chave: 'DESENHO', rotulo: 'Desenho', escopo: 'projeto'},
  {chave: 'VERIFICACAO', rotulo: 'Verificação / aprovação', escopo: 'projeto'},
  {chave: 'DISCIPLINA', rotulo: 'Disciplina', escopo: 'projeto', padrao: 'ESTRUTURA'},
  {chave: 'FASE', rotulo: 'Fase do projeto', escopo: 'projeto', padrao: 'PROJETO EXECUTIVO'},
  {chave: 'CODIGO', rotulo: 'Código da prancha', escopo: 'projeto'},
  {chave: 'OBS', rotulo: 'Observações', escopo: 'projeto'}
];

// larguras da Helvetica e da Helvetica-Bold (1/1000 do corpo), ASCII 32..126: a mesma fonte do PDF
const HELV = '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584'.split(',').map(Number);
const HELVB = '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584'.split(',').map(Number);
/** altura de maiúscula da Helvetica em relação ao corpo: as alturas de texto do CAD são de maiúscula */
export const TPL_CAP = 0.72;

/** largura de um texto de uma linha (mm), corpo h; acentos contam como a letra-base */
export function larguraTextoFolha(s: string, h: number, negrito = false, wf = 1): number {
  const T = negrito ? HELVB : HELV;
  let w = 0;
  for (const ch of String(s).normalize('NFD')) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x300 && c <= 0x36f) continue;
    w += c >= 32 && c <= 126 ? T[c - 32]! : c === 0xd8 || c === 0xf8 ? 611 : 556;
  }
  return w / 1000 * h * (wf || 1);
}
export const larguraDe = (e: TextoFolha) => larguraTextoFolha(e.s, e.h, e.bold, e.wf);

/** parágrafo (e.para, e.p = canto de cima à esquerda da caixa) quebrado em textos de uma linha */
export function linhasDoTexto(e: TextoFolha): TextoFolha[] {
  if (!e.para) return [e];
  const {w = 0, lh = e.h * 1.2, align = 'left'} = e.para;
  const linhas: {s: string; ultima: boolean}[] = [];
  for (const par of String(e.s ?? '').split('\n')) {
    if (!w || !par.trim()) { linhas.push({s: par, ultima: true}); continue; }
    const lead = par.match(/^\s*/)![0], palavras = par.slice(lead.length).split(/ +/);
    let cur = lead;
    for (const p of palavras) {
      const t = cur.trim() ? `${cur} ${p}` : `${cur}${p}`;
      if (cur.trim() && larguraTextoFolha(t, e.h, e.bold, e.wf) > w) { linhas.push({s: cur.replace(/\s+$/, ''), ultima: false}); cur = p; } else cur = t;
    }
    linhas.push({s: cur.replace(/\s+$/, ''), ultima: true});
  }
  while (linhas.length > 1 && !linhas[linhas.length - 1]!.s.trim()) linhas.pop();
  const cs = Math.cos(e.rot || 0), sn = Math.sin(e.rot || 0), out: TextoFolha[] = [];
  linhas.forEach((ln, k) => {
    if (!ln.s.trim()) return;
    const u = align === 'center' ? w / 2 : align === 'right' ? w : 0, v = -(e.h * TPL_CAP) - k * lh;
    const {para: _p, ...resto} = e; void _p;
    const t: TextoFolha = {...resto, s: ln.s, p: [e.p[0] + u * cs - v * sn, e.p[1] + u * sn + v * cs], align: align === 'justify' ? 'left' : align, width: 0};
    t.width = larguraDe(t);
    if (align === 'justify' && !ln.ultima && / /.test(ln.s.trim()) && t.width < w) { t.justW = w; t.width = w; }
    out.push(t);
  });
  return out;
}

/** contorno (4 cantos, mm) de um texto ou da caixa de um parágrafo */
export function caixaDoTexto(e: TextoFolha): P2[] {
  const cs = Math.cos(e.rot || 0), sn = Math.sin(e.rot || 0);
  let box: P2[];
  if (e.para) {
    const ls = linhasDoTexto(e), n = Math.max(1, ls.length), w = e.para.w || Math.max(...ls.map(l => l.width), 5);
    const hh = e.h * TPL_CAP + (n - 1) * (e.para.lh || e.h * 1.2) + e.h * 0.3;
    box = [[0, -hh], [w, -hh], [w, 0], [0, 0]];
  } else {
    const w = e.width || larguraDe(e), off = e.align === 'center' ? -w / 2 : e.align === 'right' ? -w : 0;
    box = [[off, -0.3 * e.h], [off + w, -0.3 * e.h], [off + w, e.h * 0.85], [off, e.h * 0.85]];
  }
  return box.map(([u, v]): P2 => [e.p[0] + u * cs - v * sn, e.p[1] + u * sn + v * cs]);
}

/** retângulo envolvente de entidades (mm) */
export function limitesFolha(ents: readonly EntidadeFolha[]): Limites {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (p: P2) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
  for (const e of ents) {
    if (e.k === 'pl' || e.k === 'fill') e.pts.forEach(add);
    else if (e.k === 'circle') { add([e.c[0] - e.r, e.c[1] - e.r]); add([e.c[0] + e.r, e.c[1] + e.r]); }
    else add(e.p);
  }
  return Number.isFinite(x0) ? {x0, y0, x1, y1} : {x0: 0, y0: 0, x1: 841, y1: 594};
}

/** moldura interna: o maior retângulo bem menor que o papel (senão, a partir da área) */
export function molduraDoModelo(m: Pick<ModeloFolha, 'w' | 'h' | 'entidades' | 'area' | 'selo'>): Limites {
  let best: Limites | null = null;
  for (const e of m.entidades) {
    if (e.k !== 'pl' || e.pts.length < 4) continue;
    const b = limitesFolha([e]), bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    if (bw < m.w * 0.6 || bh < m.h * 0.6 || (bw > m.w - 2 && bh > m.h - 2)) continue;
    if (!best || bw * bh > (best.x1 - best.x0) * (best.y1 - best.y0)) best = b;
  }
  if (best) return best;
  const a = m.area;
  return {x0: a.x0 - 6, y0: a.y0 - 6, x1: Math.min(m.w, Math.max(a.x1, m.selo.x1) + 6), y1: a.y1 + 6};
}
/** coluna lateral do modelo (entre a área de desenho e a moldura, acima do carimbo), se tiver ao menos 60 mm */
export function colunaDoModelo(m: ModeloFolha): Limites | null {
  const fr = molduraDoModelo(m);
  if (fr.x1 - m.area.x1 < 66) return null;
  return {x0: m.area.x1 + 6, y0: m.selo.y1, x1: fr.x1, y1: fr.y1};
}

/** campos usados no modelo */
export const camposDoModelo = (m: ModeloFolha) => [...new Set(m.entidades.flatMap(e => (e.k === 'text' && e.campo ? [e.campo.chave] : [])))];

/** contexto dos valores dos campos de uma prancha */
export interface ContextoFolha {
  folha: number; total: number; titulo: string; escala: string; formato: string; data: string;
  obra: string; endereco: string; cliente: string; empresa: string; responsavel: string; registro: string; contato: string; revisao: string; notas: string;
  /** valores digitados dos outros campos */ campos?: Record<string, string>;
}
const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
/** valor de um campo numa prancha (vazio: sem valor) */
export function valorDoCampo(chave: string, c: ContextoFolha): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const dm = c.data.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const v: Record<string, string> = {
    AUTO_FOLHA: pad(c.folha), AUTO_TOTAL: pad(c.total), AUTO_FOLHA_TOTAL: `${pad(c.folha)}/${pad(c.total)}`, AUTO_TITULO: c.titulo, AUTO_ESCALA: c.escala,
    AUTO_FORMATO: c.formato, AUTO_DATA: c.data, AUTO_MES_ANO: dm ? `${MESES[+dm[2]! - 1]}/${dm[3]!.slice(2)}` : c.data,
    PROJETO: c.obra, OBRA: c.endereco, CLIENTE: c.cliente, EMPRESA: c.empresa, RESPONSAVEL: c.responsavel, CREA: c.registro, CONTATO: c.contato.replace(/\n/g, ' · '),
    REVISAO: c.revisao, REVISAO_TEXTO: `REVISÃO ${c.revisao || '0'}`, NOTAS: c.notas
  };
  const s = v[chave] || c.campos?.[chave] || '';
  return s || CAMPOS_FOLHA.find(f => f.chave === chave)?.padrao || '';
}

/** entidades do modelo com os campos preenchidos e os parágrafos quebrados em linhas, prontas para desenhar */
export function resolverModelo(m: ModeloFolha, c: ContextoFolha): EntidadeFolha[] {
  const out: EntidadeFolha[] = [];
  for (const e of m.entidades) {
    if (e.k !== 'text' || !e.campo) { out.push(...(e.k === 'text' ? linhasDoTexto(e) : [e])); continue; }
    let s = valorDoCampo(e.campo.chave, c);
    if (!s && e.campo.exemplo) s = e.s;
    if (e.campo.semZeros && /^AUTO_(FOLHA|TOTAL|FOLHA_TOTAL)$/.test(e.campo.chave)) s = s.replace(/\b0+(\d)/g, '$1');
    if (!s) continue;
    if (e.para) { out.push(...linhasDoTexto({...e, s})); continue; }
    s = s.replace(/\s*\n\s*/g, ' ');
    let h = e.h;
    const w = larguraTextoFolha(s, h, e.bold, e.wf);
    if (e.campo.larguraMax && w > e.campo.larguraMax) h = Math.max(e.h * 0.55, e.campo.larguraMax / w * e.h);
    out.push({...e, s, h, width: larguraTextoFolha(s, h, e.bold, e.wf)});
  }
  return out;
}

const hexCor = (h: string): Cor => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
/** cor de uma entidade na plotagem: preto no modelo monocromático, a não ser as cores verdadeiras */
const corPlot = (m: ModeloFolha, e: EntidadeFolha): Cor | undefined => (m.mono && !e.tc ? undefined : hexCor(e.cor));
const PT_MM = 72 / 25.4;

/** entidades resolvidas do modelo em primitivas da prancha (mm de papel) */
export function primitivasDoModelo(m: ModeloFolha, ents: readonly EntidadeFolha[]): Primitiva[] {
  const out: Primitiva[] = [];
  for (const e of ents) {
    const cor = corPlot(m, e);
    if (e.k === 'pl') {
      const esp = e.pena ? e.pena * PT_MM : undefined;
      if (cor || e.traco) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1]!, b = e.pts[i]!; out.push({t: 'linha', c: 'texto', x1: a[0], y1: a[1], x2: b[0], y2: b[1], cor, espessura: esp, tracejado: !!e.traco}); }
      else out.push({t: 'poli', c: 'texto', pts: e.pts.flat(), fechada: false, espessura: esp});
    } else if (e.k === 'fill') {
      const fundo = cor ?? [0, 0, 0];
      out.push({t: 'poli', c: 'texto', pts: e.pts.flat(), fechada: true, fundo, semContorno: true, solido: !e.aneis && e.pts.length <= 4, ...(e.aneis && e.aneis.length > 1 ? {aneis: e.aneis.slice(1).map(r => r.flat())} : {})});
    } else if (e.k === 'circle') out.push({t: 'circulo', c: 'texto', x: e.c[0], y: e.c[1], r: e.r});
    else {
      if (!e.s.trim()) continue;
      out.push({t: 'texto', c: 'texto', x: e.p[0], y: e.p[1], h: e.h, s: e.s, al: e.align === 'center' ? 'centro' : e.align === 'right' ? 'dir' : 'esq', negrito: e.bold, ...(e.rot ? {rot: e.rot * 180 / Math.PI} : {}), ...(cor ? {cor} : {})});
    }
  }
  return out;
}

/**
 * O mesmo modelo em outro formato (A0 a A4): as margens ficam (a da norma do formato novo, se o modelo usava a
 * da norma do seu), a área de desenho estica e o carimbo — ou a coluna lateral inteira — mantém o tamanho real
 * enquanto couber; se não couber, reduz só o necessário (altura da moldura, no máximo metade da largura).
 */
export function modeloNoFormato(src: ModeloFolha, formato: string): ModeloFolha {
  const F = FORMATOS_FOLHA[formato], S = FORMATOS_FOLHA[src.formato] ?? null;
  if (!F) throw new Error(`formato ${formato} desconhecido`);
  if (src.formato === formato) return src;
  const W = src.w, H = src.h, fr = molduraDoModelo(src), selo = src.selo, fh = fr.y1 - fr.y0;
  const coluna = src.area.x1 < fr.x1 - 30 && selo.x0 > src.area.x1 - 1;
  const bx0 = coluna ? Math.min(selo.x0, src.area.x1 + 6) : selo.x0;
  let topo = selo.y1;
  if (coluna) for (const e of src.entidades) {
    const pts = e.k === 'text' ? caixaDoTexto(e) : e.k === 'circle' ? [[e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]] as P2[] : e.pts;
    const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    if (Math.min(...xs) < bx0 - 0.5 || Math.max(...ys) - Math.min(...ys) > fh * 0.6 || Math.max(...ys) > fr.y1 - 1) continue;
    topo = Math.max(topo, Math.max(...ys));
  }
  const bw = fr.x1 - bx0, bh = topo - fr.y0;
  const manter = (m: number) => (S && Math.abs(m - S.m) < 0.6 ? F.m : m);
  const nfx0 = fr.x0, nfx1 = F.w - manter(W - fr.x1), nfy0 = manter(fr.y0), nfy1 = F.h - manter(H - fr.y1);
  const s = Math.min(1, (nfy1 - nfy0) / bh, 0.5 * (nfx1 - nfx0) / bw);
  const pw = (a: number[], b: number[]) => (v: number) => { let k = 0; while (k < a.length - 2 && v > a[k + 1]!) k++; const d = a[k + 1]! - a[k]!; return d ? b[k]! + (v - a[k]!) * (b[k + 1]! - b[k]!) / d : b[k]!; };
  const mx = pw([0, fr.x0, bx0, fr.x1, W], [0, nfx0, nfx1 - bw * s, nfx1, F.w]);
  const my = topo < fr.y1 - 1 ? pw([0, fr.y0, topo, fr.y1, H], [0, nfy0, nfy0 + bh * s, nfy1, F.h]) : pw([0, fr.y0, fr.y1, H], [0, nfy0, nfy1, F.h]);
  const M = (p: P2): P2 => [mx(p[0]), my(p[1])], k = (p: P2) => (p[0] >= bx0 - 0.5 && p[1] <= topo + 0.5 ? s : 1);
  const entidades = src.entidades.map((e): EntidadeFolha => {
    if (e.k === 'pl') return {...e, pts: e.pts.map(M)};
    if (e.k === 'fill') return {...e, pts: e.pts.map(M), ...(e.aneis ? {aneis: e.aneis.map(r => r.map(M))} : {})};
    if (e.k === 'circle') return {...e, r: e.r * k(e.c), c: M(e.c)};
    const f = k(e.p), o: TextoFolha = {...e, p: M(e.p), h: e.h * f, ...(e.para ? {para: {...e.para, w: e.para.w * f, lh: e.para.lh * f}} : {}), ...(e.campo ? {campo: {...e.campo, ...(e.campo.larguraMax ? {larguraMax: e.campo.larguraMax * f} : {})}} : {})};
    if (!e.campo && S && e.s.trim() === src.formato) o.s = e.s.replace(src.formato, formato); // o "A1" do canto
    o.width = o.para ? o.para.w : larguraDe(o);
    return o;
  });
  const a = src.area;
  return {
    ...src, id: `${src.id}-${formato}`, nome: `${src.nome.replace(new RegExp(`\\s*\\(?${src.formato}\\)?\\s*$`), '')} ${formato}`, formato, w: F.w, h: F.h, entidades,
    area: {x0: nfx0 + (a.x0 - fr.x0), y0: nfy0 + (a.y0 - fr.y0), x1: coluna ? mx(bx0) - (bx0 - a.x1) : nfx1 - (fr.x1 - a.x1), y1: nfy1 - (fr.y1 - a.y1)},
    selo: {x0: mx(selo.x0), y0: my(selo.y0), x1: mx(selo.x1), y1: my(selo.y1)}, derivado: {de: src.id, escala: +s.toFixed(3)}
  };
}
