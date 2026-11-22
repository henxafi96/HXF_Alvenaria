/**
 * Documento CAD: entidades do espaço do modelo e abas de layout, a fonte do gravador DXF 2018 (dxf2018.ts). As
 * pranchas saíram do programa (decisão do dono de 22/11/2026); o documento leva só os desenhos no modelo.
 */
import type {ModeloExportacao} from './modelo';
import type {CamadaId, Cor, Primitiva} from './desenho';
import type {DesenhoDoProjeto} from './entregaveis';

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
export interface LayoutCad { nome: string; W: number; H: number; papel: EntidadeCad[]; janelas: JanelaCad[]; }
export interface DocumentoCad {
  unidade: ModeloExportacao['unidadeDxf'];
  camadas: ModeloExportacao['camadas'];
  /** entidades do espaço do modelo, com o grupo (a vista) de cada uma */
  modelo: {e: EntidadeCad; grupo: number}[];
  layouts: LayoutCad[];
}

const FATOR = {mm: 10, cm: 1, m: 0.01} as const;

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

/**
 * Documento CAD dos desenhos (sem pranchas, decisão do dono de 22/11/2026): os desenhos no espaço do modelo em escala
 * real, uma fileira por família (100 cm entre desenhos e 300 cm entre fileiras, na unidade do arquivo), cada um com o
 * título acima dele em letras de 3,5 mm na escala recomendada. As pranchas são montadas no HXF_OPD, a partir do
 * arquivo .hxfd. O DXF leva uma aba de layout vazia, que o CAD espera.
 */
export function documentoCadDosDesenhos(itens: readonly DesenhoDoProjeto[], M: Pick<ModeloExportacao, 'camadas' | 'unidadeDxf'>): DocumentoCad {
  const k = FATOR[M.unidadeDxf ?? 'cm'], doc: DocumentoCad = {unidade: M.unidadeDxf ?? 'cm', camadas: M.camadas, modelo: [], layouts: [{nome: 'Layout1', W: 841, H: 594, papel: [], janelas: []}]};
  const familias = [...new Set(itens.map(d => d.familia))];
  let base = 0, grupo = 0;
  for (const fam of familias) {
    let x = 0, alt = 0;
    for (const it of itens.filter(d => d.familia === fam)) {
      const L = it.desenho.limites, ht = 0.35 * it.escala, g = grupo++;
      // canto de cima à esquerda do desenho em (x, base − espaço do título)
      const X = (xx: number) => (x + (xx - L.x0)) * k, Y = (yy: number) => (base - 2.2 * ht - (L.y1 - yy)) * k;
      const titulo: Primitiva = {t: 'texto', c: 'texto', x: L.x0, y: L.y1 + 0.8 * ht, h: ht, s: it.tipo === 'perspectiva' ? `${it.desenho.titulo.toUpperCase()} - SEM ESCALA` : `${it.desenho.titulo.toUpperCase()} - ESC 1:${it.escala}`, al: 'esq', negrito: true, fonte: 'titulo'};
      for (const e of entidadesDe([...it.desenho.prims, titulo], X, Y, k, false)) doc.modelo.push({e, grupo: g});
      x += L.x1 - L.x0 + 100; alt = Math.max(alt, L.y1 - L.y0 + 2.2 * ht);
    }
    base -= alt + 300;
  }
  return doc;
}
