/**
 * Escritores dos entregáveis.
 *
 * DXF: formato AutoCAD R12 em texto (o mais aceito pelos programas de CAD), com as camadas e cores ACI do modelo de
 * exportação, em dois conteúdos: as folhas montadas em mm de papel (como o PDF) ou os desenhos em escala real lado
 * a lado, na unidade escolhida ($INSUNITS). Entidades: LINE, POLYLINE (VERTEX/SEQEND), SOLID, CIRCLE e TEXT. Referência: Autodesk, "DXF Reference".
 *
 * PDF: PDF 1.4 vetorial sem compressão, uma página por prancha, fontes padrão Helvetica e Helvetica-Bold com
 * WinAnsiEncoding (acentos do português, ×, Ø, ², ³, ·); símbolos fora dessa tabela viram texto equivalente.
 * Referência: ISO 32000-1 (estrutura de objetos, xref, operadores de caminho e de texto).
 */
import {FORMATOS, type ModeloExportacao, type Prancha} from './prancha';
import {documentoCad, type DocumentoCad, type EntidadeCad, type LayoutCad} from './cad';
import {CAMADAS_PADRAO, type CamadaId, type Desenho, type Primitiva} from './desenho';

// ---------------------------------------------------------------------------------------------------------------
// DXF

const FATOR_DXF = {mm: 10, cm: 1, m: 0.01} as const;
const INSUNITS = {mm: 4, cm: 5, m: 6} as const;
const n6 = (v: number): string => String(Math.round(v * 1e6) / 1e6);

/** gravador de pares código/valor do DXF */
type Grupo = (c: number, v: string | number) => void;

/**
 * Cabeçalho, tipos de linha e camadas; `entidades` escreve a seção ENTITIES. k: unidades do arquivo por cm de
 * desenho (só dimensiona o tracejado: 15 de traço e 5 de espaço, em cm de desenho ou em mm de papel).
 */
function arquivoDxf(M: Pick<ModeloExportacao, 'camadas'>, insunits: number, tracejado: [number, number], entidades: (g: Grupo, nomeCamada: (c: CamadaId) => string) => void): string {
  const L: string[] = [];
  const g: Grupo = (c, v) => { L.push(String(c), typeof v === 'number' ? n6(v) : v); };
  const nomeCamada = (c: CamadaId) => (M.camadas[c]?.nome || c).replace(/[<>/\\":;?*|=`]/g, '_');
  g(0, 'SECTION'); g(2, 'HEADER');
  g(9, '$ACADVER'); g(1, 'AC1009');
  g(9, '$DWGCODEPAGE'); g(3, 'ANSI_1252');
  g(9, '$INSUNITS'); g(70, insunits);
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 2);
  g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Contínua'); g(72, 65); g(73, 0); g(40, 0);
  g(0, 'LTYPE'); g(2, 'TRACEJADA'); g(70, 0); g(3, 'Tracejada'); g(72, 65); g(73, 2); g(40, tracejado[0] + tracejado[1]); g(49, tracejado[0]); g(49, -tracejado[1]);
  g(0, 'ENDTAB');
  const ids = Object.keys(M.camadas) as CamadaId[];
  g(0, 'TABLE'); g(2, 'LAYER'); g(70, ids.length + 1);
  g(0, 'LAYER'); g(2, '0'); g(70, 0); g(62, 7); g(6, 'CONTINUOUS');
  for (const c of ids) { g(0, 'LAYER'); g(2, nomeCamada(c)); g(70, 0); g(62, Math.max(1, Math.min(255, Math.round(M.camadas[c].cor)))); g(6, 'CONTINUOUS'); }
  g(0, 'ENDTAB'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  entidades(g, nomeCamada);
  g(0, 'ENDSEC'); g(0, 'EOF');
  return L.join('\r\n') + '\r\n';
}

/** uma primitiva como entidade DXF: X e Y levam as coordenadas para o arquivo, e multiplica raios e alturas de texto */
function entidadeDxf(g: Grupo, cam: string, p: Primitiva, X: (x: number) => number, Y: (y: number) => number, e: number): void {
  if (p.t === 'linha') { g(0, 'LINE'); g(8, cam); if (p.tracejado) g(6, 'TRACEJADA'); g(10, X(p.x1)); g(20, Y(p.y1)); g(30, 0); g(11, X(p.x2)); g(21, Y(p.y2)); g(31, 0); }
  else if (p.t === 'poli') {
    if (p.solido && p.fundo && (p.pts.length === 6 || p.pts.length === 8)) {
      // SOLID do R12: o 3º e o 4º vértices vêm trocados (ordem em Z); triângulo repete o 3º
      const v = p.pts.length === 8 ? [0, 1, 3, 2] : [0, 1, 2, 2];
      g(0, 'SOLID'); g(8, cam); g(62, aciMaisProximo(p.fundo));
      v.forEach((k, i) => { g(10 + i, X(p.pts[2 * k]!)); g(20 + i, Y(p.pts[2 * k + 1]!)); g(30 + i, 0); });
    }
    if (p.semContorno && p.solido && p.fundo) return;
    g(0, 'POLYLINE'); g(8, cam); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, p.fechada ? 1 : 0);
    for (let i = 0; i < p.pts.length; i += 2) { g(0, 'VERTEX'); g(8, cam); g(10, X(p.pts[i]!)); g(20, Y(p.pts[i + 1]!)); g(30, 0); }
    g(0, 'SEQEND'); g(8, cam);
  } else if (p.t === 'circulo') { g(0, 'CIRCLE'); g(8, cam); g(10, X(p.x)); g(20, Y(p.y)); g(30, 0); g(40, p.r * e); }
  else {
    const al = p.al === 'centro' ? 1 : p.al === 'dir' ? 2 : 0;
    g(0, 'TEXT'); g(8, cam); if (p.cor) g(62, aciMaisProximo(p.cor)); g(10, X(p.x)); g(20, Y(p.y)); g(30, 0); g(40, p.h * e); g(1, textoDxf(p.s)); if (p.rot) g(50, p.rot);
    if (al) { g(72, al); g(11, X(p.x)); g(21, Y(p.y)); g(31, 0); }
  }
}

/**
 * DXF com os desenhos em escala real, um ao lado do outro (60 cm de espaço), cada um com o título acima.
 * Coordenadas convertidas de cm para a unidade do modelo (mm ×10, m ÷100).
 */
export function escreverDxf(desenhos: Desenho[], M: Pick<ModeloExportacao, 'camadas' | 'unidadeDxf'>): string {
  const k = FATOR_DXF[M.unidadeDxf];
  return arquivoDxf(M, INSUNITS[M.unidadeDxf], [10 * k, 5 * k], (g, nomeCamada) => {
    let dx = 0;
    for (const d of desenhos) {
      const ox = dx - d.limites.x0, oy = -d.limites.y0;
      const X = (x: number) => (x + ox) * k, Y = (y: number) => (y + oy) * k;
      for (const p of d.prims) entidadeDxf(g, nomeCamada(p.c), p, X, Y, k);
      // título acima do desenho
      g(0, 'TEXT'); g(8, nomeCamada('texto')); g(10, X(d.limites.x0)); g(20, Y(d.limites.y1 + 25)); g(30, 0); g(40, 15 * k); g(1, textoDxf(d.titulo));
      dx += d.limites.x1 - d.limites.x0 + 60;
    }
  });
}

/**
 * Cor ACI (paleta padrão do AutoCAD) mais próxima de uma cor RGB 0–1: matizes de 15 em 15° (índices 10 a 249,
 * cinco níveis de valor, cheios e meio saturados) e cinzas 250 a 255. Aproximação da paleta, suficiente para o
 * preenchimento das faces das vistas 3D.
 */
export function aciMaisProximo(c: readonly number[]): number {
  const alvo = c.map(v => v * 255);
  let melhor = 7, dist = Infinity;
  const testa = (i: number, r: number, g: number, b: number) => { const e = (r - alvo[0]!) ** 2 + (g - alvo[1]!) ** 2 + (b - alvo[2]!) ** 2; if (e < dist) { dist = e; melhor = i; } };
  for (let i = 10; i <= 249; i++) {
    const h = Math.floor((i - 10) / 10) * 15, k = i % 10, V = [255, 255, 165, 165, 127, 127, 76, 76, 38, 38][k]!, S = k % 2 ? 0.5 : 1;
    const f = (n: number) => { const q = (n + h / 60) % 6; return V * (1 - S * Math.max(0, Math.min(1, Math.min(q, 4 - q)))); };
    testa(i, f(5), f(3), f(1));
  }
  [51, 91, 132, 173, 214, 255].forEach((v, j) => testa(250 + j, v, v, v));
  return melhor;
}

/** R12 lê ANSI: caracteres fora do latim-1 viram códigos %%c (Ø) ou texto equivalente */
export function textoDxf(s: string): string {
  return trocarSimbolos(s).replace(/Ø/g, '%%c').replace(/[\r\n]+/g, ' ');
}

// ---------------------------------------------------------------------------------------------------------------
// PDF

/** símbolos que não existem na WinAnsiEncoding */
const SUBST: Record<string, string> = {'λ': 'lambda', 'σ': 'sigma', 'γ': 'gama', 'τ': 'tau', 'ψ': 'psi', 'θ': 'teta', 'Δ': 'D', 'ρ': 'rho', 'ℓ': 'l', '≤': '<=', '≥': '>=', '→': '->', '←': '<-', '√': 'raiz', '∅': 'Ø', '₀': '0', '₁': '1', '₂': '2', '₃': '3', 'ₖ': 'k', 'ₐ': 'a', '⁺': '+', '⁻': '-', '−': '-', '…': '...', '✓': 'ok', '✗': 'x', '◐': '~'};
export const trocarSimbolos = (s: string): string => s.replace(/[^\u0000-ÿ€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g, ch => SUBST[ch] ?? '?');
/** WinAnsi: códigos 0x80–0x9F que diferem do latim-1 */
const WIN: Record<string, number> = {'€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f};
/** cadeia literal do PDF em ASCII puro: ( ) \ escapados e o resto da WinAnsi em octal */
export function textoPdf(s: string): string {
  let out = '';
  for (const ch of trocarSimbolos(s)) {
    const c = WIN[ch] ?? ch.charCodeAt(0);
    if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
    else if (c >= 32 && c < 127) out += ch;
    else out += '\\' + c.toString(8).padStart(3, '0');
  }
  return out;
}
/** larguras da Helvetica (AFM, por 1000 da altura) de 32 a 126; acentuadas usam a da letra base (~556) */
const LARG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
/** largura do texto em Helvetica (mesma unidade da altura h) */
export function larguraTexto(s: string, h: number, negrito = false): number {
  let w = 0;
  for (const ch of trocarSimbolos(s)) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? LARG[c - 32]! : 556; }
  return w / 1000 * h * (negrito ? 1.06 : 1);
}

const MM = 72 / 25.4; // pontos por mm
const n3 = (v: number): string => String(Math.round(v * 1000) / 1000);

/** operadores de desenho de uma entidade do documento CAD; T leva ao papel em pontos e e é pontos por unidade */
function opsEntidade(q: EntidadeCad, T: (x: number, y: number) => [number, number], e: number): string {
  const w = (mm: number) => n3(Math.max(0.1, mm * MM));
  const caminho = (pts: number[], fecha: boolean) => { let s = ''; for (let i = 0; i < pts.length; i += 2) { const [x, y] = T(pts[i]!, pts[i + 1]!); s += `${n3(x)} ${n3(y)} ${i ? 'l' : 'm'} `; } return s + (fecha ? 'h ' : ''); };
  if (q.t === 'linha') {
    const [a, b] = T(q.x1, q.y1), [c, d] = T(q.x2, q.y2), cor = q.cor ? `${q.cor.map(n3).join(' ')} RG ` : '';
    return `${cor}${q.tracejada ? '[3 2] 0 d ' : ''}${w(q.peso)} w ${n3(a)} ${n3(b)} m ${n3(c)} ${n3(d)} l S${q.tracejada ? ' [] 0 d' : ''}${q.cor ? ' 0 G' : ''}\n`;
  }
  if (q.t === 'hachura') return `${q.cor.map(n3).join(' ')} rg ${caminho(q.pts, true)}${(q.aneis ?? []).map(r => caminho(r, true)).join('')}${q.aneis?.length ? 'f*' : 'f'}\n`;
  if (q.t === 'poli') return `${w(q.peso)} w ${caminho(q.pts, q.fechada)}S\n`;
  if (q.t === 'circulo') {
    const [x, y] = T(q.x, q.y), r = q.r * e, c = r * 0.5523;
    return `${w(q.peso)} w ${n3(x + r)} ${n3(y)} m ${n3(x + r)} ${n3(y + c)} ${n3(x + c)} ${n3(y + r)} ${n3(x)} ${n3(y + r)} c ${n3(x - c)} ${n3(y + r)} ${n3(x - r)} ${n3(y + c)} ${n3(x - r)} ${n3(y)} c ${n3(x - r)} ${n3(y - c)} ${n3(x - c)} ${n3(y - r)} ${n3(x)} ${n3(y - r)} c ${n3(x + c)} ${n3(y - r)} ${n3(x + r)} ${n3(y - c)} ${n3(x + r)} ${n3(y)} c h S\n`;
  }
  const h = q.h * e, [x, y] = T(q.x, q.y), lw = larguraTexto(q.s, h, q.negrito), x0 = q.al === 'centro' ? x - lw / 2 : q.al === 'dir' ? x - lw : x;
  const cor = q.cor ? `${q.cor.map(n3).join(' ')} rg` : '0 g', fim = q.cor ? ' 0 g' : '', f = q.negrito ? 'F2' : 'F1';
  if (q.rot) {
    // texto girado: matriz de texto com o alinhamento aplicado ao longo da direção do giro
    const r = q.rot * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), d = x0 - x;
    return `${cor} BT /${f} ${n3(h)} Tf ${n3(cs)} ${n3(sn)} ${n3(-sn)} ${n3(cs)} ${n3(x + d * cs)} ${n3(y + d * sn)} Tm (${textoPdf(q.s)}) Tj ET${fim}\n`;
  }
  return `${cor} BT /${f} ${n3(h)} Tf ${n3(x0)} ${n3(y)} Td (${textoPdf(q.s)}) Tj ET${fim}\n`;
}

/**
 * Conteúdo de um layout: cada janela recortada no seu retângulo, com as entidades do modelo da vista dela
 * (papel = centro da janela + (modelo − alvo)·s), e depois o papel (moldura, carimbo, títulos, tabelas).
 */
function conteudoLayout(lay: LayoutCad, porGrupo: Map<number, EntidadeCad[]>): string {
  let s = '0 G 1 J 1 j\n';
  for (const j of lay.janelas) {
    const x0 = j.cx - j.w / 2, y0 = j.cy - j.h / 2, e = j.s * MM;
    const T = (x: number, y: number): [number, number] => [(j.cx + (x - j.alvo[0]) * j.s) * MM, (j.cy + (y - j.alvo[1]) * j.s) * MM];
    s += `q ${n3(x0 * MM)} ${n3(y0 * MM)} ${n3(j.w * MM)} ${n3(j.h * MM)} re W n\n`;
    for (const q of porGrupo.get(j.grupo) ?? []) s += opsEntidade(q, T, e);
    s += 'Q\n';
  }
  const Tp = (x: number, y: number): [number, number] => [x * MM, y * MM];
  for (const q of lay.papel) s += opsEntidade(q, Tp, MM);
  return s;
}

/** PDF com uma página por prancha, desenhado do mesmo documento CAD do DXF; devolve o arquivo como texto ASCII (cada caractere é um byte) */
export function escreverPdf(pranchas: Prancha[], titulo = 'HXF Alvenaria'): string {
  return escreverPdfCad(documentoCad(pranchas, {camadas: CAMADAS_PADRAO, unidadeDxf: 'cm'}), titulo);
}

/** PDF de um documento CAD: uma página por layout */
export function escreverPdfCad(doc: DocumentoCad, titulo = 'HXF Alvenaria'): string {
  const objs: string[] = [];
  const add = (corpo: string) => { objs.push(corpo); return objs.length; };
  const cat = add(''), pags = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  const porGrupo = new Map<number, EntidadeCad[]>();
  for (const {e, grupo} of doc.modelo) (porGrupo.get(grupo) ?? porGrupo.set(grupo, []).get(grupo)!).push(e);
  for (const lay of doc.layouts) {
    const W = lay.W, H = lay.H, c = conteudoLayout(lay, porGrupo);
    const cont = add(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
    kids.push(add(`<< /Type /Page /Parent ${pags} 0 R /MediaBox [0 0 ${n3(W * MM)} ${n3(H * MM)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cont} 0 R >>`));
  }
  objs[cat - 1] = `<< /Type /Catalog /Pages ${pags} 0 R >>`;
  objs[pags - 1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title (${textoPdf(titulo)}) /Producer (HXF Alvenaria) >>`);
  let out = '%PDF-1.4\n';
  const ofs: number[] = [];
  objs.forEach((o, i) => { ofs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${ofs.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

/** texto do arquivo em bytes Windows-1252 (o DXF R12 é ANSI; o PDF gerado já é ASCII) */
export function bytesCp1252(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) { const ch = s[i]!, c = s.charCodeAt(i); out[i] = WIN[ch] ?? (c < 256 ? c : 63); }
  return out;
}
