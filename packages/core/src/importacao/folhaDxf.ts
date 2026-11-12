/**
 * Leitura da folha do escritório (moldura + carimbo) em DXF, portada do HXF_CAD (`src/sheets/TemplateDxfReader.js`).
 *
 * Lê o DXF que o escritório já usa (R12 a 2018): cabeçalho (unidades, página de código), camadas, estilos, blocos e
 * entidades; explode blocos (INSERT aninhado com escala e giro, cotas) e converte tudo em entidades da folha, em mm
 * de papel com y para cima. Depois detecta o formato pela moldura (folha inteira ou só a moldura interna, em mm,
 * cm, m ou desenhada em escala) e sugere os campos óbvios (atributos com nome conhecido, data, escala, "01/10" e os
 * textos logo abaixo de rótulos como "ENDEREÇO:"). Logotipos em vetor (SPLINE e hachuras sólidas, com furos) e
 * parágrafos de MTEXT (caixa, alinhamento, justificado, cor e negrito) são mantidos. Imagens (bitmap) não.
 */
import {caixaDoTexto, FORMATOS_FOLHA, larguraDe, limitesFolha, linhasDoTexto, TPL_CAP, type CampoFolha, type EntidadeFolha, type ModeloFolha, type P2, type TextoFolha} from '../exportacao/folhaModelo';

/** TextDecoder existe no navegador e no Node; o core não carrega os tipos do DOM */
declare const TextDecoder: {new (codificacao?: string): {decode(b: Uint8Array): string}};

const ACI: Record<number, string> = {1: '#c62828', 2: '#a07800', 3: '#2e7d32', 4: '#00838f', 5: '#1565c0', 6: '#ad1457', 7: '#1d2023', 8: '#6b6b6b', 9: '#a3a3a3', 250: '#333333', 251: '#505050', 252: '#696969', 253: '#828282', 254: '#bebebe'};
const UNIDADES: Record<number, number> = {1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 14: 100};
/** rótulo ou atributo → campo */
const ROTULOS: [RegExp, string][] = [
  [/CLIENTE|PROPRIET/i, 'CLIENTE'], [/OBRA|ENDERE|LOCAL/i, 'OBRA'], [/PROJETO|EMPREEND/i, 'PROJETO'], [/EMPRESA/i, 'EMPRESA'],
  [/RESP|ENGENHEIRO|AUTOR/i, 'RESPONSAVEL'], [/CREA|CAU|REGISTRO/i, 'CREA'], [/DESENH/i, 'DESENHO'], [/VERIFIC|APROV/i, 'VERIFICACAO'],
  [/^FOLHA$|^FL$|PRANCHA$|N[º°O]?\s*FOLHA/i, 'AUTO_FOLHA_TOTAL'], [/CONTE|T[IÍ]TULO|ASSUNTO/i, 'AUTO_TITULO'], [/ESCALA/i, 'AUTO_ESCALA'],
  [/^DATA$/i, 'AUTO_DATA'], [/REV/i, 'REVISAO'], [/C[OÓ]DIGO|COD/i, 'CODIGO'], [/FORMATO/i, 'AUTO_FORMATO']
];

type Par = [number, string];
interface Bruta { tipo: string; codigos: Par[]; filhos?: Bruta[]; }
interface Camada { cor: number; tc: string | null; ltype: string; off: boolean; congelada: boolean; naoPlota: boolean; }
interface Cor { cor: string; tc: boolean; }
type Mat = [number, number, number, number, number, number];

/** bytes do DXF → texto: UTF-8 a partir do AutoCAD 2007 (AC1021), antes a página de código declarada */
export function decodificarDxf(bytes: Uint8Array): {texto: string; versao: string} {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 20000)));
  const versao = head.match(/\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*(AC\d+)/)?.[1] ?? 'AC1009';
  const cp = head.match(/\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*(\S+)/)?.[1] ?? 'ANSI_1252';
  if (parseInt(versao.slice(2), 10) >= 1021) return {texto: new TextDecoder('utf-8').decode(bytes), versao};
  const enc = /1250/.test(cp) ? 'windows-1250' : /437/.test(cp) ? 'ibm437' : /850/.test(cp) ? 'ibm850' : 'windows-1252';
  try { return {texto: new TextDecoder(enc).decode(bytes), versao}; } catch { return {texto: new TextDecoder('windows-1252').decode(bytes), versao}; }
}

export function desfazerEscapes(s: string): string {
  return String(s || '')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\M\+\d([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%%/g, '%').replace(/%%[uUoO]/g, '');
}

/** conteúdo de MTEXT → parágrafos de texto puro e o que a formatação diz do texto todo (alinhamento, negrito, cor, altura) */
export function lerMtext(src: string): {paras: string[]; align: 'left' | 'center' | 'right' | 'justify' | null; bold: boolean | null; aci: number | null; rgb: string | null; hRel: {rel?: number; abs?: number} | null} {
  const s = String(src || ''), paras = [''];
  const out: ReturnType<typeof lerMtext> = {paras, align: null, bold: null, aci: null, rgb: null, hRel: null};
  let i = 0, viuTexto = false;
  const add = (t: string) => { paras[paras.length - 1] += t; if (t.trim()) viuTexto = true; };
  while (i < s.length) {
    const ch = s[i]!;
    if (ch === '{' || ch === '}') { i++; continue; }
    if (ch === '^' && i + 1 < s.length) { const n = s[i + 1]; add(n === 'I' ? '    ' : n === 'J' ? '\n' : n === ' ' ? '^' : ''); i += 2; continue; }
    if (ch !== '\\') { add(ch); i++; continue; }
    const c = s[i + 1] || '';
    const ate = () => { const j = s.indexOf(';', i + 2), arg = j < 0 ? s.slice(i + 2) : s.slice(i + 2, j); i = j < 0 ? s.length : j + 1; return arg; };
    if (c === 'P') { paras.push(''); i += 2; }
    else if (c === '~') { add(' '); i += 2; }
    else if (c === '\\' || c === '{' || c === '}') { add(c); i += 2; }
    else if ('LlOoKkNn'.includes(c)) i += 2;
    else if (c === 'S') add(ate().replace(/[\^#]/, '/').trim());
    else if (c === 'p') { const q = ate().match(/q([lcrjd])/); if (q && !out.align) out.align = ({l: 'left', c: 'center', r: 'right', j: 'justify', d: 'justify'} as const)[q[1] as 'l']; }
    else if (c === 'f' || c === 'F') {
      const arg = ate(), b = arg.match(/\|b(\d)/), fam = arg.split('|')[0]!;
      const negrito = (b && b[1] === '1') || /bold|black|heavy|semibold|demi|negrito/i.test(fam);
      if (!viuTexto && out.bold === null) out.bold = !!negrito; else if (negrito) out.bold = true;
    } else if (c === 'C') { const v = parseInt(ate(), 10); if (!viuTexto && out.aci === null && out.rgb === null && v > 0 && v < 256) out.aci = v; }
    else if (c === 'c') {
      const v = parseInt(ate(), 10);
      if (!viuTexto && out.rgb === null && Number.isFinite(v)) out.rgb = `#${[v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff].map(x => x.toString(16).padStart(2, '0')).join('')}`;
    } else if (c === 'H') { const arg = ate(), v = parseFloat(arg); if (!viuTexto && Number.isFinite(v)) out.hRel = /x$/i.test(arg) ? {rel: v} : {abs: v}; }
    else if ('AQTWahqtw'.includes(c)) ate();
    else { add(c); i += 2; }
  }
  for (let k = 0; k < paras.length; k++) if (paras[k]!.includes('\n')) { const partes = paras[k]!.split('\n'); paras.splice(k, 1, ...partes); k += partes.length - 1; }
  out.paras = paras.map(l => desfazerEscapes(l).replace(/\s+$/, ''));
  while (out.paras.length > 1 && !out.paras[out.paras.length - 1]!.trim()) out.paras.pop();
  return out;
}

/** pontos de uma curva NURBS (grau, nós, pontos de controle, pesos) */
export function nurbs(grau: number, nos: number[], cps: P2[], pesos: number[] | null): P2[] {
  const n = cps.length;
  if (n < 2) return cps.slice();
  const p = Math.max(1, Math.min(grau || 3, n - 1));
  let U = nos;
  if (!U || U.length !== n + p + 1) { U = []; for (let k = 0; k <= n + p; k++) U.push(k <= p ? 0 : k >= n ? n - p : k - p); }
  const W = pesos && pesos.length === n ? pesos : null;
  const ponto = (u: number): P2 => {
    let k = p;
    while (k < n - 1 && u >= U[k + 1]!) k++;
    const d: [number, number, number][] = [];
    for (let j = 0; j <= p; j++) { const q = cps[k - p + j]!, w = W ? W[k - p + j]! : 1; d.push([q[0] * w, q[1] * w, w]); }
    for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
      const i0 = k - p + j, den = U[i0 + p - r + 1]! - U[i0]!, a = den ? (u - U[i0]!) / den : 0;
      d[j] = [(1 - a) * d[j - 1]![0] + a * d[j]![0], (1 - a) * d[j - 1]![1] + a * d[j]![1], (1 - a) * d[j - 1]![2] + a * d[j]![2]];
    }
    return [d[p]![0] / d[p]![2], d[p]![1] / d[p]![2]];
  };
  const u0 = U[p]!, u1 = U[n]!, out: P2[] = [], vaos: [number, number][] = [];
  for (let k = p; k < n; k++) if (U[k + 1]! > U[k]!) vaos.push([U[k]!, U[k + 1]!]);
  const passos = p === 1 ? 1 : 8;
  out.push(ponto(u0));
  for (const [a, b] of vaos) for (let t = 1; t <= passos; t++) out.push(ponto(t === passos ? (b === u1 ? u1 - 1e-12 * (u1 - u0) : b) : a + (b - a) * t / passos));
  return out.filter((q, k) => !k || Math.hypot(q[0] - out[k - 1]![0], q[1] - out[k - 1]![1]) > 1e-9);
}

/** curva suave pelos pontos de ajuste (Catmull-Rom), para splines sem pontos de controle */
export function pelosPontos(fp: P2[], fechada = false): P2[] {
  if (fp.length < 3) return fp.slice();
  const P = fechada ? [fp[fp.length - 1]!, ...fp, fp[0]!, fp[1]!] : [fp[0]!, ...fp, fp[fp.length - 1]!];
  const out: P2[] = [fp[0]!];
  for (let i = 1; i + 2 < P.length; i++) for (let t = 1; t <= 8; t++) {
    const u = t / 8, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
    out.push([f(P[i - 1]![0], P[i]![0], P[i + 1]![0], P[i + 2]![0]), f(P[i - 1]![1], P[i]![1], P[i + 1]![1], P[i + 2]![1])]);
  }
  return out;
}

const arcoEm = (cx: number, cy: number, r: number, a0: number, a1: number, ccw: boolean, razao = 1, giro = 0): P2[] => {
  let s0 = a0 * Math.PI / 180, s1 = a1 * Math.PI / 180;
  if (!ccw) { s0 = -s0; s1 = -s1; }
  let sweep = ccw ? s1 - s0 : s0 - s1;
  while (sweep <= 0) sweep += Math.PI * 2;
  if (sweep > Math.PI * 2) sweep = Math.PI * 2;
  const n = Math.max(6, Math.ceil(sweep / (Math.PI / 24))), pts: P2[] = [];
  for (let k = 0; k <= n; k++) {
    const t = s0 + (ccw ? 1 : -1) * sweep * k / n, ex = r * Math.cos(t), ey = r * razao * Math.sin(t);
    pts.push([cx + ex * Math.cos(giro) - ey * Math.sin(giro), cy + ex * Math.sin(giro) + ey * Math.cos(giro)]);
  }
  return pts;
};

/** contornos da HATCH (polilinha e arestas: retas, arcos, elipses, splines), as linhas do padrão e se é sólida */
export function dadosDaHachura(cs: readonly Par[]): {aneis: P2[][]; padrao: {ang: number; base: P2; off: P2}[]; solida: boolean} {
  let i = 0;
  const cur = (): Par => cs[i] ?? [-1, ''];
  const pega = (code: number, d: string | null = '0'): string | null => { if (cur()[0] === code) { const v = cs[i]![1]; i++; return v; } return d; };
  const num = (code: number, d = 0) => { const v = pega(code, null); return v === null ? d : parseFloat(v); };
  const ate = (code: number) => { while (i < cs.length && cs[i]![0] !== code) i++; };
  let solida = false;
  while (i < cs.length && cs[i]![0] !== 91) { if (cs[i]![0] === 70) solida = parseInt(cs[i]![1], 10) === 1; i++; }
  const nCaminhos = parseInt(pega(91, '0')!, 10), aneis: P2[][] = [];
  for (let c = 0; c < nCaminhos && i < cs.length; c++) {
    ate(92);
    const flag = parseInt(pega(92, '0')!, 10), anel: P2[] = [];
    const push = (pts: P2[]) => { for (const q of pts) { const u = anel[anel.length - 1]; if (!u || Math.hypot(q[0] - u[0], q[1] - u[1]) > 1e-9) anel.push(q); } };
    if (flag & 2) {
      const bulge = parseInt(pega(72, '0')!, 10); pega(73);
      const n = parseInt(pega(93, '0')!, 10), vs: [number, number, number][] = [];
      for (let k = 0; k < n; k++) { const x = num(10), y = num(20), b = bulge ? num(42, 0) : 0; vs.push([x, y, b]); }
      vs.forEach((v, k) => {
        const nx = vs[(k + 1) % vs.length]!;
        push([[v[0], v[1]]]);
        if (v[2]) {
          const d = Math.hypot(nx[0] - v[0], nx[1] - v[1]);
          if (d > 1e-9) {
            const th = 4 * Math.atan(v[2]), h = d / 2 / Math.tan(th / 2);
            const cx = (v[0] + nx[0]) / 2 - (nx[1] - v[1]) / d * h, cy = (v[1] + nx[1]) / 2 + (nx[0] - v[0]) / d * h;
            const R = Math.hypot(v[0] - cx, v[1] - cy), a0 = Math.atan2(v[1] - cy, v[0] - cx), m = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 24))), pts: P2[] = [];
            for (let j = 1; j < m; j++) pts.push([cx + R * Math.cos(a0 + th * j / m), cy + R * Math.sin(a0 + th * j / m)]);
            push(pts);
          }
        }
      });
    } else {
      const nArestas = parseInt(pega(93, '0')!, 10);
      for (let k = 0; k < nArestas && i < cs.length; k++) {
        const tipo = parseInt(pega(72, '0')!, 10);
        if (tipo === 1) push([[num(10), num(20)], [num(11), num(21)]]);
        else if (tipo === 2) { const cx = num(10), cy = num(20), r = num(40), a0 = num(50), a1 = num(51), ccw = parseInt(pega(73, '1')!, 10) === 1; push(arcoEm(cx, cy, r, a0, a1, ccw)); }
        else if (tipo === 3) { const cx = num(10), cy = num(20), mx = num(11), my = num(21), ra = num(40, 1), a0 = num(50), a1 = num(51), ccw = parseInt(pega(73, '1')!, 10) === 1; push(arcoEm(cx, cy, Math.hypot(mx, my), a0, a1, ccw, ra, Math.atan2(my, mx))); }
        else if (tipo === 4) {
          const grau = parseInt(pega(94, '3')!, 10), racional = parseInt(pega(73, '0')!, 10) === 1; pega(74);
          const nk = parseInt(pega(95, '0')!, 10), nc = parseInt(pega(96, '0')!, 10), nos: number[] = [], cps: P2[] = [], ws: number[] = [];
          for (let j = 0; j < nk; j++) nos.push(num(40));
          for (let j = 0; j < nc; j++) { cps.push([num(10), num(20)]); if (racional || cur()[0] === 42) ws.push(num(42, 1)); }
          const nf = cur()[0] === 97 && cs[i + 1]?.[0] === 11 ? parseInt(pega(97, '0')!, 10) : 0, fits: P2[] = [];
          for (let j = 0; j < nf; j++) fits.push([num(11), num(21)]);
          pega(12); pega(22); pega(13); pega(23);
          push(cps.length >= 2 ? nurbs(grau, nos, cps, ws.length === cps.length ? ws : null) : pelosPontos(fits));
        } else break;
      }
    }
    if (cur()[0] === 97) { const n = parseInt(pega(97, '0')!, 10); for (let k = 0; k < n && cur()[0] === 330; k++) i++; }
    if (anel.length > 2) { const f = anel[0]!, l = anel[anel.length - 1]!; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-9) anel.pop(); aneis.push(anel); }
  }
  const padrao: {ang: number; base: P2; off: P2}[] = [];
  ate(78);
  const nl = parseInt(pega(78, '0')!, 10);
  for (let k = 0; k < nl && i < cs.length; k++) {
    const ang = num(53), bx = num(43), by = num(44), ox = num(45), oy = num(46), nd = parseInt(pega(79, '0')!, 10);
    for (let j = 0; j < nd; j++) num(49);
    padrao.push({ang: ang * Math.PI / 180, base: [bx, by], off: [ox, oy]});
  }
  return {aneis, padrao, solida};
}

/** linhas do padrão recortadas pelos anéis (par-ímpar); null se o padrão for denso demais */
export function linhasDoPadrao(aneis: P2[][], padrao: {ang: number; base: P2; off: P2}[]): P2[][] | null {
  const segs: P2[][] = [];
  for (const pl of padrao) {
    const d: P2 = [Math.cos(pl.ang), Math.sin(pl.ang)], nrm: P2 = [-d[1], d[0]], sp = Math.abs(pl.off[0] * nrm[0] + pl.off[1] * nrm[1]);
    if (sp < 1e-9) continue;
    const proj = aneis.flat().map(p => p[0] * nrm[0] + p[1] * nrm[1]), c0 = pl.base[0] * nrm[0] + pl.base[1] * nrm[1];
    const kMin = Math.ceil((Math.min(...proj) - c0) / sp), kMax = Math.floor((Math.max(...proj) - c0) / sp);
    if (kMax - kMin > 3000) return null;
    for (let k = kMin; k <= kMax; k++) {
      const c = c0 + k * sp, ts: number[] = [];
      for (const r of aneis) for (let j = 0; j < r.length; j++) {
        const a = r[j]!, b = r[(j + 1) % r.length]!, da = a[0] * nrm[0] + a[1] * nrm[1] - c, db = b[0] * nrm[0] + b[1] * nrm[1] - c;
        if ((da < 0) === (db < 0)) continue;
        const u = da / (da - db), q: P2 = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        ts.push(q[0] * d[0] + q[1] * d[1]);
      }
      ts.sort((p, q) => p - q);
      for (let j = 0; j + 1 < ts.length; j += 2) if (ts[j + 1]! - ts[j]! >= 1e-6) segs.push([[d[0] * ts[j]! + nrm[0] * c, d[1] * ts[j]! + nrm[1] * c], [d[0] * ts[j + 1]! + nrm[0] * c, d[1] * ts[j + 1]! + nrm[1] * c]]);
    }
  }
  return segs;
}

/** papel do modelo: a extensão bate com uma folha (inteira ou só a moldura), em outra unidade ou desenhada em escala */
export function detectarPapel(bb: {x0: number; y0: number; x1: number; y1: number}, unidade: number): {f: number; w: number; h: number; formato: string; ox: number; oy: number; como: string} {
  const W = bb.x1 - bb.x0, H = bb.y1 - bb.y0, fatores: number[] = [];
  for (const u of [unidade, 1, 10, 1000, 0.1, 25.4]) for (const k of [1, 20, 25, 50, 75, 100, 125, 200]) fatores.push(u / k);
  const perto = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, b * 0.015);
  for (const f of [...new Set(fatores.filter(v => v > 0))]) {
    const w = W * f, h = H * f;
    for (const [fmt, F] of Object.entries(FORMATOS_FOLHA)) for (const [pw, ph] of [[F.w, F.h], [F.h, F.w]] as const) {
      if (perto(w, pw) && perto(h, ph)) return {f, w: pw, h: ph, formato: fmt, ox: bb.x0 * f, oy: bb.y0 * f, como: `folha ${fmt}`};
      if (perto(w, pw - 25 - F.m) && perto(h, ph - 2 * F.m)) return {f, w: pw, h: ph, formato: fmt, ox: bb.x0 * f - 25, oy: bb.y0 * f - F.m, como: `moldura ${fmt}`};
    }
  }
  return {f: unidade, w: Math.ceil(W * unidade), h: Math.ceil(H * unidade), formato: 'personalizado', ox: bb.x0 * unidade, oy: bb.y0 * unidade, como: 'extensão do desenho'};
}

/** área para desenhos (dentro da moldura) e região do carimbo, estimadas; uma linha alta separa a coluna lateral */
export function estimarRegioes(m: ModeloFolha): void {
  const {w, h} = m;
  let fr: {x0: number; y0: number; x1: number; y1: number} | null = null;
  for (const e of m.entidades) {
    if (e.k !== 'pl' || e.pts.length < 4) continue;
    const b = limitesFolha([e]), bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    if (bw < w * 0.6 || bh < h * 0.6 || (bw > w - 2 && bh > h - 2)) continue;
    if (!fr || bw * bh > (fr.x1 - fr.x0) * (fr.y1 - fr.y0)) fr = b;
  }
  if (!fr) { const F = FORMATOS_FOLHA[m.formato] ?? {m: 10}; fr = {x0: 25, y0: F.m, x1: w - F.m, y1: h - F.m}; }
  const F0 = fr;
  const noCanto = (p: P2) => p[0] > F0.x0 + (F0.x1 - F0.x0) * 0.55 && p[1] < F0.y0 + (F0.y1 - F0.y0) * 0.4;
  const canto = m.entidades.filter(e => (e.k === 'text' && noCanto(e.p)) || ((e.k === 'pl') && e.pts.every(noCanto)) || (e.k === 'circle' && noCanto(e.c)));
  let selo = canto.length ? limitesFolha(canto) : {x0: fr.x1 - 175, y0: fr.y0, x1: fr.x1, y1: fr.y0 + 62};
  selo = {x0: Math.max(fr.x0, selo.x0 - 2), y0: fr.y0, x1: fr.x1, y1: Math.min(fr.y1, selo.y1 + 2)};
  m.selo = selo;
  m.area = {x0: fr.x0 + 6, y0: fr.y0 + 6, x1: fr.x1 - 6, y1: fr.y1 - 6};
  const fh = fr.y1 - fr.y0;
  let corte: number | null = null;
  for (const e of m.entidades) {
    if (e.k !== 'pl') continue;
    for (let k = 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1]!, b = e.pts[k]!;
      if (Math.abs(a[0] - b[0]) > 0.5 || Math.abs(a[1] - b[1]) < fh * 0.6 || Math.max(a[1], b[1]) < fr.y1 - 15) continue;
      const x = (a[0] + b[0]) / 2;
      if (x < fr.x0 + (fr.x1 - fr.x0) * 0.5 || x > fr.x1 - 20) continue;
      if (corte === null || x < corte) corte = x;
    }
  }
  if (corte !== null && selo.x0 > corte - 25) { m.area.x1 = corte - 6; m.selo = {...selo, x0: Math.min(selo.x0, corte)}; }
}

/** espaço que um texto tem na célula: até a próxima linha vertical (ou a borda do papel) */
function larguraDaCelula(m: ModeloFolha, e: TextoFolha): number | null {
  if (e.rot) return null;
  const x = e.p[0], y0 = e.p[1] - e.h * 0.3, y1 = e.p[1] + e.h * 0.8, paredes: number[] = [];
  for (const l of m.entidades) {
    if (l.k !== 'pl') continue;
    for (let k = 1; k < l.pts.length; k++) {
      const a = l.pts[k - 1]!, b = l.pts[k]!;
      if (Math.abs(a[0] - b[0]) > 0.3 || Math.min(a[1], b[1]) > y0 || Math.max(a[1], b[1]) < y1) continue;
      paredes.push((a[0] + b[0]) / 2);
    }
  }
  const dir = Math.min(m.w, ...paredes.filter(w => w > x + 1)), esq = Math.max(0, ...paredes.filter(w => w < x - 1));
  const sobra = e.align === 'center' ? 2 * Math.min(dir - x, x - esq) : e.align === 'right' ? x - esq : dir - x;
  return Math.max(10, Math.round(sobra - 2));
}

/**
 * Campos óbvios: atributos com nome conhecido, datas, escalas, números de folha e o valor escrito logo abaixo (ou ao
 * lado) de um rótulo do carimbo ("ENDEREÇO:", "PROPRIETÁRIOS:", "FOLHA", "NOTAS DE PROJETO"…).
 */
export function sugerirCampos(m: ModeloFolha): void {
  const textos = m.entidades.filter((e): e is TextoFolha => e.k === 'text');
  const marca = (e: TextoFolha, chave: string, extra: Partial<CampoFolha> = {}) => {
    if (e.campo) return;
    e.campo = {chave, ...extra};
    if (!e.para) { const mw = larguraDaCelula(m, e); if (mw) e.campo.larguraMax = mw; }
  };
  for (const e of textos) { const k = e.tag ? ROTULOS.find(([re]) => re.test(e.tag!))?.[1] : null; if (k) marca(e, k); }
  const ehRotulo = (e: TextoFolha) => !e.para && !e.rot && e.s.trim().length <= 26 && (/:\s*$/.test(e.s) || /^(FOLHA|DATA|ESCALA|REVIS[ÃA]O|REV\.?|FORMATO|PRANCHA)$/i.test(e.s.trim()));
  const rotulos = textos.filter(ehRotulo);
  const perto = (r: TextoFolha) => {
    const lx = r.p[0], ly = r.p[1];
    return textos.filter(t => t !== r && !ehRotulo(t) && !t.rot && t.p[1] < ly + 0.5 && t.p[1] > ly - Math.max(14, r.h * 6))
      .filter(t => { const x0 = Math.min(...caixaDoTexto(t).map(q => q[0])); return x0 > lx - 6 && x0 < lx + 40; })
      .sort((a, b) => ly - a.p[1] + Math.abs(a.p[0] - lx) * 0.2 - (ly - b.p[1] + Math.abs(b.p[0] - lx) * 0.2));
  };
  for (const r of rotulos) {
    const nome = r.s.replace(/:\s*$/, '').trim(), cand = perto(r);
    if (!cand.length) continue;
    if (/^FOLHA|^PRANCHA/i.test(nome)) {
      const ambos = cand.find(t => /^\d{1,3}\s*\/\s*\d{1,3}$/.test(t.s.trim()));
      if (ambos) { marca(ambos, 'AUTO_FOLHA_TOTAL', /^\d\s*\//.test(ambos.s.trim()) ? {semZeros: true} : {}); continue; }
      const nums = cand.filter(t => /^\d{1,3}$/.test(t.s.trim())).sort((a, b) => a.p[0] - b.p[0]);
      if (nums.length >= 2) { marca(nums[0]!, 'AUTO_FOLHA', nums[0]!.s.trim().length < 2 ? {semZeros: true} : {}); marca(nums[nums.length - 1]!, 'AUTO_TOTAL', nums[nums.length - 1]!.s.trim().length < 2 ? {semZeros: true} : {}); }
      else if (nums.length === 1) marca(nums[0]!, 'AUTO_FOLHA', nums[0]!.s.trim().length < 2 ? {semZeros: true} : {});
      continue;
    }
    const v = cand[0]!;
    if (/^DATA$/i.test(nome)) { marca(v, /^[A-Za-zÇç]{3}\s*\/\s*\d{2,4}$/.test(v.s.trim()) ? 'AUTO_MES_ANO' : 'AUTO_DATA'); continue; }
    const k = ROTULOS.find(([re]) => re.test(nome))?.[1];
    if (k) marca(v, k, k === 'PROJETO' ? {exemplo: true} : {});
  }
  for (const t of textos.filter(x => /^\s*NOTAS(\s+(DE|DO)\s+PROJETO)?\s*:?\s*$/i.test(x.s))) {
    const para = textos.filter(x => x.para && x.p[1] < t.p[1] && x.p[1] > t.p[1] - 25).sort((a, b) => b.p[1] - a.p[1])[0];
    if (para) marca(para, 'NOTAS', {exemplo: true});
  }
  for (const e of textos) {
    const s = e.s.trim();
    const k = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s) ? 'AUTO_DATA' : /^1\s*:\s*\d+$/.test(s) ? 'AUTO_ESCALA' : /^\d{1,3}\s*\/\s*\d{1,3}$/.test(s) ? 'AUTO_FOLHA_TOTAL' : /^REVIS[ÃA]O\s+\S+$/i.test(s) ? 'REVISAO' : null;
    if (k) marca(e, k, k === 'REVISAO' ? {} : {});
  }
  // "REVISÃO 0" num texto só: o campo vira o texto todo; o valor sai como "REVISÃO n"
  for (const e of textos) if (e.campo?.chave === 'REVISAO' && /^REVIS[ÃA]O\s+\S+$/i.test(e.s.trim())) e.campo = {...e.campo, chave: 'REVISAO_TEXTO'};
}

/**
 * Lê a folha do escritório. `bytes`: o arquivo; devolve o modelo com as entidades em mm de papel, a área para
 * desenhos, o carimbo e os campos sugeridos.
 */
export function lerFolhaDxf(bytes: Uint8Array | string, nomeArquivo = 'folha.dxf'): ModeloFolha {
  const {texto, versao} = typeof bytes === 'string' ? {texto: bytes, versao: ''} : decodificarDxf(bytes);
  const linhas = texto.replace(/\r\n?/g, '\n').split('\n'), pares: Par[] = [];
  for (let i = 0; i + 1 < linhas.length; i += 2) { const c = parseInt(linhas[i]!.trim(), 10); if (!Number.isNaN(c)) pares.push([c, linhas[i + 1]!.replace(/\s+$/, '')]); }
  const header = new Map<string, string>(), camadas = new Map<string, Camada>(), estilos = new Map<string, {bold: boolean; wf: number}>();
  const blocos = new Map<string, {nome: string; base: P2; ents: Bruta[]}>(), ents: Bruta[] = [];
  let secao: string | null = null, bloco: {nome: string; base: P2; ents: Bruta[]} | null = null, i = 0;
  const lerEnt = (): Bruta => { const tipo = pares[i]![1]; i++; const codigos: Par[] = []; while (i < pares.length && pares[i]![0] !== 0) codigos.push(pares[i++]!); return {tipo, codigos}; };
  while (i < pares.length) {
    const [c, v] = pares[i]!;
    if (c === 0 && v === 'SECTION') { secao = pares[i + 1]?.[1] ?? null; i += 2; continue; }
    if (c === 0 && v === 'ENDSEC') { secao = null; i++; continue; }
    if (secao === 'HEADER' && c === 9) { header.set(v, pares[i + 1]?.[1] ?? ''); i += 2; continue; }
    if (secao === 'TABLES' && c === 0 && v === 'LAYER') {
      const e = lerEnt(), m = new Map(e.codigos), nome = m.get(2) || '0', tcv = m.get(420);
      camadas.set(nome, {cor: Math.abs(parseInt(m.get(62) || '7', 10)), tc: tcv !== undefined ? `#${(parseInt(tcv, 10) & 0xffffff).toString(16).padStart(6, '0')}` : null,
        ltype: m.get(6) || 'CONTINUOUS', off: parseInt(m.get(62) || '7', 10) < 0, congelada: (parseInt(m.get(70) || '0', 10) & 1) === 1, naoPlota: (m.get(290) || '').trim() === '0' || /^defpoints$/i.test(nome)});
      continue;
    }
    if (secao === 'TABLES' && c === 0 && v === 'STYLE') {
      const e = lerEnt(), m = new Map(e.codigos), fam = e.codigos.find(([k]) => k === 1000)?.[1] || '', fl = parseInt(e.codigos.find(([k]) => k === 1071)?.[1] || '0', 10), fonte = `${fam} ${m.get(3) || ''}`;
      estilos.set((m.get(2) || '').toUpperCase(), {bold: (fl & 0x2000000) !== 0 || /bold|black|heavy|semibold|demi|negrito|bd\.ttf/i.test(fonte), wf: parseFloat(m.get(41) || '1') || 1});
      continue;
    }
    if (secao === 'BLOCKS' && c === 0) {
      if (v === 'BLOCK') { const e = lerEnt(), m = new Map(e.codigos); bloco = {nome: m.get(2) || '', base: [parseFloat(m.get(10) || '0'), parseFloat(m.get(20) || '0')], ents: []}; blocos.set(bloco.nome, bloco); continue; }
      if (v === 'ENDBLK') { bloco = null; lerEnt(); continue; }
      if (bloco) { bloco.ents.push(lerEnt()); continue; }
    }
    if (secao === 'ENTITIES' && c === 0) { ents.push(lerEnt()); continue; }
    i++;
  }
  // VERTEX e ATTRIB junto da POLYLINE e do INSERT
  const agrupar = (l: Bruta[]) => {
    const out: Bruta[] = [];
    for (let k = 0; k < l.length; k++) {
      const e = l[k]!;
      if (e.tipo === 'POLYLINE' || e.tipo === 'INSERT') {
        e.filhos = [];
        const f = e.tipo === 'POLYLINE' ? 'VERTEX' : 'ATTRIB';
        while (k + 1 < l.length && (l[k + 1]!.tipo === f || l[k + 1]!.tipo === 'SEQEND')) { k++; if (l[k]!.tipo === 'SEQEND') break; e.filhos.push(l[k]!); }
      }
      out.push(e);
    }
    return out;
  };
  for (const b of blocos.values()) b.ents = agrupar(b.ents);
  let topo = agrupar(ents);
  // folha desenhada no espaço do papel (layout) tem preferência sobre o modelo
  const noPapel = (e: Bruta) => e.codigos.some(([k, x]) => k === 67 && x.trim() === '1');
  const papel = topo.filter(noPapel);
  topo = papel.length >= 4 ? papel : topo.filter(e => !noPapel(e));

  const out: EntidadeFolha[] = [], avisos = new Set<string>();
  const mul = (A: Mat, B: Mat): Mat => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
  const ap = (M: Mat, x: number, y: number): P2 => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
  const escM = (M: Mat) => Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1, giroM = (M: Mat) => Math.atan2(M[1], M[0]);
  const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number): P2[] => {
    let sw = a1 - a0; while (sw <= 0) sw += Math.PI * 2;
    const n = Math.max(8, Math.ceil(sw / (Math.PI / 24)));
    return Array.from({length: n + 1}, (_, k): P2 => [cx + r * Math.cos(a0 + sw * k / n), cy + r * Math.sin(a0 + sw * k / n)]);
  };
  const bulgePts = (p: P2, q: P2, b: number): P2[] => {
    if (!b) return [q];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < 1e-9) return [q];
    const th = 4 * Math.atan(b), h = d / 2 / Math.tan(th / 2), nx = -(q[1] - p[1]) / d, ny = (q[0] - p[0]) / d;
    const cx = (p[0] + q[0]) / 2 + nx * h, cy = (p[1] + q[1]) / 2 + ny * h, R = Math.hypot(p[0] - cx, p[1] - cy), a0 = Math.atan2(p[1] - cy, p[0] - cx);
    const n = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 24))), res: P2[] = [];
    for (let k = 1; k < n; k++) res.push([cx + R * Math.cos(a0 + th * k / n), cy + R * Math.sin(a0 + th * k / n)]);
    res.push(q); return res;
  };
  const corDe = (cod: Map<number, string>, herdada: Cor | null): Cor => {
    const tc = cod.get(420);
    if (tc !== undefined) return {cor: `#${(parseInt(tc, 10) & 0xffffff).toString(16).padStart(6, '0')}`, tc: true};
    let aci = cod.has(62) ? parseInt(cod.get(62)!, 10) : 256;
    if (aci === 0) return herdada ?? {cor: '#1d2023', tc: false};
    if (aci === 256) { const ly = camadas.get(cod.get(8) || '0'); if (ly?.tc) return {cor: ly.tc, tc: true}; aci = ly?.cor ?? 7; }
    return {cor: ACI[Math.abs(aci)] || '#1d2023', tc: [8, 9, 250, 251, 252, 253, 254].includes(Math.abs(aci))};
  };
  const visivel = (cod: Map<number, string>) => { const ly = camadas.get(cod.get(8) || '0'); return !(ly && (ly.off || ly.congelada || ly.naoPlota)) && !(cod.has(60) && cod.get(60)!.trim() === '1'); };
  const pena = (cod: Map<number, string>) => { const lw = cod.has(370) ? parseInt(cod.get(370)!, 10) : -1; return lw > 0 ? lw / 100 : null; };
  const traco = (cod: Map<number, string>) => { const lt = cod.get(6) || camadas.get(cod.get(8) || '0')?.ltype || 'CONTINUOUS'; return /CONTINUOUS|BYLAYER|BYBLOCK/i.test(lt) ? null : /DOT/i.test(lt) ? [0.6, 1.2] : [3, 1.5]; };
  const largura = new WeakMap<EntidadeFolha, number>();
  const pushPl = (pts: P2[], cod: Map<number, string>, col: Cor, camada: string, M: Mat, fechada = false, larg = 0) => {
    const P = pts.map(([x, y]) => ap(M, x, y));
    if (fechada && P.length > 2) P.push(P[0]!);
    if (P.length < 2) return;
    const e: EntidadeFolha = {k: 'pl', pts: P, cor: col.cor, ...(col.tc ? {tc: true} : {}), pena: larg ? null : pena(cod), traco: traco(cod), camada};
    if (larg) largura.set(e, larg * escM(M));
    out.push(e);
  };
  const estiloDe = (cod: Map<number, string>) => estilos.get((cod.get(7) || 'STANDARD').toUpperCase()) ?? {bold: false, wf: 1};
  const pushTexto = (s: string, x: number, y: number, capH: number, rot: number, align: TextoFolha['align'], col: Cor, camada: string, M: Mat, extra: Partial<TextoFolha> = {}) => {
    if (!String(s).trim()) return;
    const t: TextoFolha = {k: 'text', p: ap(M, x, y), s, h: capH * escM(M) / TPL_CAP, rot: rot + giroM(M), align, bold: false, cor: col.cor, ...(col.tc ? {tc: true} : {}), camada, width: 0, ...extra};
    t.width = larguraDe(t); out.push(t);
  };
  let attribM: Mat | null = null;
  const emitir = (raw: Bruta, M: Mat, camadaHerdada: string | null, corHerdada: Cor | null, prof: number): void => {
    const cod = new Map<number, string>();
    for (const [k, v] of raw.codigos) if (!cod.has(k)) cod.set(k, v);
    if (!visivel(cod)) return;
    const multi = (k: number) => raw.codigos.filter(([c]) => c === k).map(([, v]) => parseFloat(v));
    const num = (k: number, d = 0) => (cod.has(k) ? parseFloat(cod.get(k)!) : d);
    const l0 = cod.get(8) || '0', camada = l0 === '0' && camadaHerdada ? camadaHerdada : l0, col = corDe(cod, corHerdada);
    switch (raw.tipo) {
      case 'LINE': pushPl([[num(10), num(20)], [num(11), num(21)]], cod, col, camada, M); break;
      case 'LWPOLYLINE': {
        const vs: {x: number; y: number; b: number}[] = [];
        let cur: {x: number; y: number; b: number} | null = null;
        for (const [k, v] of raw.codigos) { if (k === 10) { cur = {x: parseFloat(v), y: 0, b: 0}; vs.push(cur); } else if (k === 20 && cur) cur.y = parseFloat(v); else if (k === 42 && cur) cur.b = parseFloat(v); }
        const pts: P2[] = [];
        vs.forEach((v, k) => { if (!k) pts.push([v.x, v.y]); else pts.push(...bulgePts([vs[k - 1]!.x, vs[k - 1]!.y], [v.x, v.y], vs[k - 1]!.b)); });
        if ((num(70) & 1) === 1 && vs.length > 1) { const u = vs[vs.length - 1]!; pts.push(...bulgePts([u.x, u.y], [vs[0]!.x, vs[0]!.y], u.b)); }
        pushPl(pts, cod, col, camada, M, false, num(43, 0));
        break;
      }
      case 'POLYLINE': {
        const fl = num(70);
        if (fl & (16 | 64)) { avisos.add('Malhas 3D ignoradas'); break; }
        const vs = (raw.filhos ?? []).map(v => { const m = new Map(v.codigos); return {x: parseFloat(m.get(10) || '0'), y: parseFloat(m.get(20) || '0'), b: parseFloat(m.get(42) || '0')}; });
        const pts: P2[] = [];
        vs.forEach((v, k) => { if (!k) pts.push([v.x, v.y]); else pts.push(...bulgePts([vs[k - 1]!.x, vs[k - 1]!.y], [v.x, v.y], vs[k - 1]!.b)); });
        if (fl & 1 && vs.length > 1) { const u = vs[vs.length - 1]!; pts.push(...bulgePts([u.x, u.y], [vs[0]!.x, vs[0]!.y], u.b)); }
        pushPl(pts, cod, col, camada, M, false, num(40, 0));
        break;
      }
      case 'CIRCLE': out.push({k: 'circle', c: ap(M, num(10), num(20)), r: num(40, 1) * escM(M), cor: col.cor, ...(col.tc ? {tc: true} : {}), pena: pena(cod), traco: traco(cod), camada}); break;
      case 'ARC': pushPl(arcPts(num(10), num(20), num(40, 1), num(50) * Math.PI / 180, num(51, 360) * Math.PI / 180), cod, col, camada, M); break;
      case 'ELLIPSE': {
        const cx = num(10), cy = num(20), mx = num(11), my = num(21), ra = num(40, 1), t0 = num(41, 0);
        let t1 = num(42, Math.PI * 2); if (t1 <= t0) t1 += Math.PI * 2;
        const a = Math.hypot(mx, my), g = Math.atan2(my, mx);
        pushPl(Array.from({length: 49}, (_, k): P2 => { const t = t0 + (t1 - t0) * k / 48, ex = a * Math.cos(t), ey = a * ra * Math.sin(t); return [cx + ex * Math.cos(g) - ey * Math.sin(g), cy + ex * Math.sin(g) + ey * Math.cos(g)]; }), cod, col, camada, M);
        break;
      }
      case 'SPLINE': {
        const ys = multi(20), cps = multi(10).map((x, k): P2 => [x, ys[k]!]), fy = multi(21), fits = multi(11).map((x, k): P2 => [x, fy[k]!]);
        pushPl(cps.length >= 2 ? nurbs(num(71, 3), multi(40), cps, multi(41)) : pelosPontos(fits, (num(70) & 1) === 1), cod, col, camada, M);
        break;
      }
      case 'LEADER': { const ys = multi(20); pushPl(multi(10).map((x, k): P2 => [x, ys[k]!]), cod, col, camada, M); break; }
      case 'SOLID': case 'TRACE': {
        const q: P2[] = [[num(10), num(20)], [num(11), num(21)], [num(13, num(12)), num(23, num(22))], [num(12), num(22)]];
        out.push({k: 'fill', pts: q.map(([x, y]) => ap(M, x, y)), cor: col.cor, ...(col.tc ? {tc: true} : {}), camada});
        break;
      }
      case 'HATCH': {
        const {aneis, padrao, solida} = dadosDaHachura(raw.codigos), R = aneis.filter(r => r.length >= 3).map(r => r.map(([x, y]) => ap(M, x, y)));
        if (!R.length) break;
        if (solida) { out.push({k: 'fill', pts: R[0]!, ...(R.length > 1 ? {aneis: R} : {}), cor: col.cor, ...(col.tc ? {tc: true} : {}), camada}); break; }
        const segs = linhasDoPadrao(aneis, padrao);
        if (segs === null) avisos.add('Hachuras com padrão muito denso ignoradas');
        for (const sg of segs ?? []) out.push({k: 'pl', pts: sg.map(([x, y]) => ap(M, x, y)), cor: col.cor, ...(col.tc ? {tc: true} : {}), pena: 0.13, traco: null, camada});
        break;
      }
      case 'TEXT': case 'ATTRIB': case 'ATTDEF': {
        if (raw.tipo === 'ATTDEF' && prof > 0) break;
        if (raw.tipo === 'ATTRIB' && (num(70) & 1)) break;
        const s = desfazerEscapes((raw.tipo === 'ATTDEF' ? cod.get(1) || cod.get(2) : cod.get(1)) ?? '');
        const h = num(40, 2.5), rot = num(50) * Math.PI / 180, hj = num(72), vj = raw.tipo === 'TEXT' ? num(73) : num(74);
        let x = num(10), y = num(20);
        if ((hj || vj) && cod.has(11)) { x = num(11); y = num(21); }
        const align = hj === 1 || hj === 4 ? 'center' : hj === 2 ? 'right' : 'left';
        const dv = hj === 4 || vj === 2 ? -h / 2 : vj === 3 ? -h : vj === 1 ? h * 0.15 : 0;
        x += -Math.sin(rot) * dv; y += Math.cos(rot) * dv;
        const MM = raw.tipo === 'ATTRIB' ? attribM ?? [1, 0, 0, 1, 0, 0] as Mat : M, st = estiloDe(cod), wf = num(41, st.wf || 1);
        pushTexto(s, x, y, h, rot, align, col, camada, MM, {bold: st.bold, ...(Math.abs(wf - 1) > 0.01 ? {wf} : {}), ...(raw.tipo !== 'TEXT' ? {tag: cod.get(2)} : {})});
        break;
      }
      case 'MTEXT': {
        const conteudo = raw.codigos.filter(([k]) => k === 3).map(([, v]) => v).join('') + (cod.get(1) || ''), fm = lerMtext(conteudo);
        if (!fm.paras.some(l => l.trim())) break;
        let capH = num(40, 2.5);
        if (fm.hRel?.rel) capH *= fm.hRel.rel; else if (fm.hRel?.abs) capH = fm.hRel.abs;
        const att = num(71, 1);
        let rot = 0;
        if (cod.has(11)) rot = Math.atan2(num(21), num(11)); else if (cod.has(50)) rot = num(50) * Math.PI / 180;
        const st = estiloDe(cod), tcol: Cor = fm.rgb ? {cor: fm.rgb, tc: true} : fm.aci ? {cor: ACI[fm.aci] || col.cor, tc: false} : col;
        const bold = fm.bold ?? st.bold, caixaW = num(41, 0), colA = [2, 5, 8].includes(att) ? 'center' : [3, 6, 9].includes(att) ? 'right' : 'left';
        const align = fm.align || colA, lh = 1.75 * capH * (num(44, 1) || 1), hFonte = capH / TPL_CAP;
        const sonda: TextoFolha = {k: 'text', s: fm.paras.join('\n'), h: hFonte, bold, ...(st.wf !== 1 ? {wf: st.wf} : {}), p: [0, 0], rot: 0, align: 'left', cor: '#000000', camada, width: 0, para: {w: caixaW, lh, align}};
        const ls = linhasDoTexto(sonda), n = Math.max(1, ls.length), W = caixaW || Math.max(...ls.map(l => l.width), 0), H = capH + (n - 1) * lh;
        const esq = -(colA === 'center' ? W / 2 : colA === 'right' ? W : 0), alto = att <= 3 ? 0 : att <= 6 ? H / 2 : H, cs = Math.cos(rot), sn = Math.sin(rot);
        const x = num(10) + esq * cs - alto * sn, y = num(20) + esq * sn + alto * cs, sc = escM(M);
        const base = {k: 'text' as const, h: hFonte * sc, rot: rot + giroM(M), bold, cor: tcol.cor, ...(tcol.tc ? {tc: true} : {}), camada, ...(st.wf !== 1 ? {wf: st.wf} : {})};
        if (n === 1 && align !== 'justify') {
          const u = align === 'center' ? W / 2 : align === 'right' ? W : 0, v = -capH;
          const t: TextoFolha = {...base, s: ls[0]!.s, align, p: ap(M, x + u * cs - v * sn, y + u * sn + v * cs), width: 0};
          t.width = larguraDe(t); out.push(t);
        } else out.push({...base, s: fm.paras.join('\n'), align: 'left', p: ap(M, x, y), para: {w: W * sc, lh: lh * sc, align}, width: W * sc});
        break;
      }
      case 'INSERT': case 'DIMENSION': {
        const blk = blocos.get(cod.get(2) ?? '');
        if (raw.tipo === 'INSERT') { const a = attribM; attribM = M; for (const at of raw.filhos ?? []) emitir(at, M, camada, col, prof + 1); attribM = a; }
        if (!blk || prof > 12) break;
        let T = M;
        if (raw.tipo === 'INSERT') {
          const sx = num(41, 1), sy = num(42, sx === 1 ? 1 : sx), r = num(50) * Math.PI / 180;
          T = mul(M, mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), num(10), num(20)], [sx, 0, 0, sy, -blk.base[0] * sx, -blk.base[1] * sy]));
        }
        for (const be of blk.ents) emitir(be, T, camada, col, prof + 1);
        break;
      }
      case 'IMAGE': case 'OLE2FRAME': avisos.add('Imagens (logotipo em bitmap) não são importadas; desenhe o logotipo em vetor'); break;
      default: break;
    }
  };
  for (const raw of topo) emitir(raw, [1, 0, 0, 1, 0, 0], null, null, 0);

  // unidades e papel
  const insunits = parseInt(header.get('$INSUNITS') || '0', 10), unidade = UNIDADES[insunits] || 1;
  const det = detectarPapel(limitesFolha(out), unidade);
  const tx = ([x, y]: P2): P2 => [x * det.f - det.ox, y * det.f - det.oy];
  const conv = out.map((e): EntidadeFolha => {
    if (e.k === 'pl') { const lf = largura.get(e); return {...e, pts: e.pts.map(tx), pena: lf ? Math.max(0.13, lf * det.f) : e.pena}; }
    if (e.k === 'fill') return {...e, pts: e.pts.map(tx), ...(e.aneis ? {aneis: e.aneis.map(r => r.map(tx))} : {})};
    if (e.k === 'circle') return {...e, c: tx(e.c), r: e.r * det.f};
    return {...e, p: tx(e.p), h: e.h * det.f, width: e.width * det.f, ...(e.para ? {para: {...e.para, w: e.para.w * det.f, lh: e.para.lh * det.f}} : {})};
  });
  // textos-guia do modelo ("ÁREA DE DESENHO", "ÁREA DE TABELAS") sairiam por cima dos desenhos
  const guia = (e: EntidadeFolha) => e.k === 'text' && /^\s*[ÁA]REA\s+(DE|PARA)\s/i.test(e.s) && e.h > 8;
  if (conv.some(guia)) avisos.add('Textos-guia "ÁREA DE ..." do modelo foram retirados (iriam sair em todas as pranchas)');
  const m: ModeloFolha = {
    id: `f${Date.now().toString(36)}`, nome: nomeArquivo.replace(/\.dxf$/i, ''), formato: det.formato, w: det.w, h: det.h, mono: true,
    entidades: conv.filter(e => !guia(e)).map((e, k) => ({...e, id: `e${k}`})),
    area: {x0: 0, y0: 0, x1: det.w, y1: det.h}, selo: {x0: 0, y0: 0, x1: 0, y1: 0},
    info: {versao, unidadeMm: unidade, fator: det.f, detectado: det.como, avisos: [...avisos]}
  };
  estimarRegioes(m);
  sugerirCampos(m);
  return m;
}
