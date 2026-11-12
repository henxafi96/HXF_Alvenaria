/**
 * Documento CAD das pranchas: a fonte única do DXF e do PDF (pedido do dono, 11/11/2026: o projeto sai primeiro em
 * DXF e o PDF é gerado do mesmo desenho).
 *
 * Organização, como se faz no CAD:
 *  - espaço do modelo com os desenhos em escala real (cm de obra × fator da unidade do arquivo), cada vista num
 *    lugar próprio, uma fileira por prancha;
 *  - uma aba de layout por prancha, em mm de papel, com moldura, carimbo, coluna, títulos e tabelas, e uma
 *    janela de visualização (viewport) por vista, na escala dela e travada.
 * O PDF desenha cada layout: o papel direto e o modelo através de cada janela, recortado nela.
 */
import {FORMATOS, limitesNaFolha, type ModeloExportacao, type Prancha} from './prancha';
import type {CamadaId, Cor, Desenho, Primitiva} from './desenho';

/** espessuras de linha válidas no DXF (mm) */
export const ESPESSURAS_DXF = [0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.53, 0.6, 0.7, 0.8, 0.9, 1, 1.06, 1.2, 1.4, 1.58, 2, 2.11];
/** espessura válida mais próxima (mm) */
export const espessuraValida = (mm: number): number => ESPESSURAS_DXF.reduce((a, b) => (Math.abs(b - mm) < Math.abs(a - mm) ? b : a));
const PT_MM = 25.4 / 72;

interface Base { camada: CamadaId; /** cor própria (no DXF, cor verdadeira; no PDF, a cor do traço ou do texto) */ cor?: Cor; }
export type EntidadeCad = Base & (
  | {t: 'linha'; x1: number; y1: number; x2: number; y2: number; tracejada?: boolean; peso: number}
  | {t: 'poli'; pts: number[]; fechada: boolean; peso: number}
  | {t: 'hachura'; pts: number[]; cor: Cor; /** furos (par-ímpar) */ aneis?: number[][]}
  | {t: 'circulo'; x: number; y: number; r: number; peso: number}
  | {t: 'texto'; x: number; y: number; h: number; s: string; al: 'esq' | 'centro' | 'dir'; rot: number; negrito: boolean; titulo: boolean}
);
/** janela de visualização: retângulo no papel (mm) e o ponto do modelo no centro dela, com a escala (mm de papel por unidade do modelo) */
export interface JanelaCad { cx: number; cy: number; w: number; h: number; alvo: [number, number]; s: number; /** escala da vista (1:n) */ escala: number; /** índice das entidades do modelo que ela mostra (só para o PDF) */ grupo: number; }
export interface LayoutCad { nome: string; formato: Prancha['formato']; W: number; H: number; papel: EntidadeCad[]; janelas: JanelaCad[]; }
export interface DocumentoCad {
  unidade: ModeloExportacao['unidadeDxf'];
  camadas: ModeloExportacao['camadas'];
  /** entidades do espaço do modelo, com o grupo (a vista) de cada uma */
  modelo: {e: EntidadeCad; grupo: number}[];
  layouts: LayoutCad[];
}

const FATOR = {mm: 10, cm: 1, m: 0.01} as const;
/** folga da janela em volta da vista (mm), a mesma do recorte do PDF antigo */
const FOLGA = 2;

/** primitivas de desenho em entidades CAD: X e Y levam as coordenadas, e multiplica raios e alturas */
export function entidadesDe(prims: readonly Primitiva[], X: (x: number) => number, Y: (y: number) => number, e: number, papel: boolean): EntidadeCad[] {
  const out: EntidadeCad[] = [];
  const peso = (q: Primitiva, padrao: number) => espessuraValida(q.t === 'linha' && q.espessura != null ? q.espessura * PT_MM : padrao);
  for (const q of prims) {
    const fina = q.c === 'cota' || q.c === 'referencia';
    if (q.t === 'linha') out.push({t: 'linha', camada: q.c, x1: X(q.x1), y1: Y(q.y1), x2: X(q.x2), y2: Y(q.y2), tracejada: q.tracejado, peso: peso(q, papel ? 0.13 : fina ? 0.09 : 0.13), cor: q.cor});
    else if (q.t === 'poli') {
      const pts = q.pts.map((v, i) => (i % 2 ? Y(v) : X(v)));
      if (q.fundo) out.push({t: 'hachura', camada: q.c, pts, cor: q.fundo, ...(q.aneis?.length ? {aneis: q.aneis.map(r => r.map((v, i) => (i % 2 ? Y(v) : X(v))))} : {})});
      if (!(q.fundo && q.semContorno)) out.push({t: 'poli', camada: q.c, pts, fechada: q.fechada, peso: q.espessura != null ? espessuraValida(q.espessura * PT_MM) : papel ? 0.2 : fina ? 0.09 : 0.13});
    } else if (q.t === 'circulo') {
      if (q.fundo) out.push({t: 'hachura', camada: q.c, cor: q.fundo, pts: Array.from({length: 32}, (_, i) => [X(q.x) + q.r * e * Math.cos(i * Math.PI / 16), Y(q.y) + q.r * e * Math.sin(i * Math.PI / 16)]).flat()});
      out.push({t: 'circulo', camada: q.c, x: X(q.x), y: Y(q.y), r: q.r * e, peso: papel ? 0.2 : 0.13});
    } else out.push({t: 'texto', camada: q.c, x: X(q.x), y: Y(q.y), h: q.h * e, s: q.s, al: q.al ?? 'esq', rot: q.rot ?? 0, negrito: !!q.negrito, titulo: q.fonte === 'titulo', cor: q.cor});
  }
  return out;
}

/** nome da aba do layout: número da folha e o conteúdo, sem os caracteres que o CAD não aceita */
export const nomeLayout = (p: Prancha): string => `${String(p.folha).padStart(2, '0')} ${p.titulo}`.replace(/[<>/\\":;?*|=,`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

/**
 * Documento das pranchas: cada vista vai para o modelo em escala real, uma prancha por fileira (as vistas lado a
 * lado, 100 cm entre elas e 300 cm entre fileiras), e ganha a sua janela no layout da prancha.
 */
export function documentoCad(pranchas: readonly Prancha[], M: Pick<ModeloExportacao, 'camadas' | 'unidadeDxf'>): DocumentoCad {
  const k = FATOR[M.unidadeDxf ?? 'cm'], doc: DocumentoCad = {unidade: M.unidadeDxf ?? 'cm', camadas: M.camadas, modelo: [], layouts: []};
  let base = 0, grupo = 0;
  for (const p of pranchas) {
    const [W, H] = FORMATOS[p.formato], lay: LayoutCad = {nome: nomeLayout(p), formato: p.formato, W, H, papel: entidadesDe(p.papel, x => x, y => y, 1, true), janelas: []};
    let x = 0, alt = 0;
    // uma janela por viewport da prancha; os desenhos dela vão para o modelo na mesma disposição relativa da folha
    const vps = p.viewports ?? p.vistas.map((_, i) => ({vistas: [i], escala: p.vistas[i]!.escala}));
    for (const vp of vps) {
      const F = vp.vistas.map(i => limitesNaFolha(p.vistas[i]!)).reduce((a, b) => ({x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1)}));
      const s = 10 / vp.escala / k, g = grupo++; // mm de papel por unidade do modelo
      // origem da viewport no modelo: o canto de cima à esquerda dos desenhos dela em (x, base)
      const M0 = (px: number, py: number): [number, number] => [x + (px - F.x0) / s, base + (py - F.y1) / s];
      for (const i of vp.vistas) {
        const v = p.vistas[i]!, d: Desenho = v.desenho, L = d.limites, e10 = 10 / v.escala;
        const X = (xx: number) => M0(v.x + (xx - L.x0) * e10, 0)[0], Y = (yy: number) => M0(0, v.y + (yy - L.y0) * e10)[1];
        for (const e of entidadesDe(d.prims, X, Y, k, false)) doc.modelo.push({e, grupo: g});
      }
      const cx = (F.x0 + F.x1) / 2, cy = (F.y0 + F.y1) / 2;
      lay.janelas.push({cx, cy, w: F.x1 - F.x0 + 2 * FOLGA, h: F.y1 - F.y0 + 2 * FOLGA, alvo: M0(cx, cy), s, escala: vp.escala, grupo: g});
      x += (F.x1 - F.x0) / s + 100 * k; alt = Math.max(alt, (F.y1 - F.y0) / s);
    }
    base -= alt + 300 * k;
    doc.layouts.push(lay);
  }
  return doc;
}
