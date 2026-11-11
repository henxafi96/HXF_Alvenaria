/** Geometria em planta das paredes da paginação (cm, eixo y para baixo como no protótipo). */
import type {Linha, ResultadoPaginacao, Peca} from '@hxf/core/motor';

export interface Ret { x: number; y: number; w: number; h: number; }

/** retângulo de um trecho [a, b] ao longo da parede, na espessura dela */
export function trechoParede(l: Linha, a: number, b: number): Ret {
  const t = l.t;
  return l.o === 'H' ? {x: l.x1 + a, y: l.y1 - t / 2, w: b - a, h: t} : {x: l.x1 - t / 2, y: l.y1 + a, w: t, h: b - a};
}
/** parede inteira, de face a face nas pontas */
export const retParede = (l: Linha): Ret => trechoParede(l, -l.t / 2, l.L + l.t / 2);

/** limites do pavimento (paredes e lajes), com margem */
export function limites(R: ResultadoPaginacao, margem = 40): Ret {
  const xs: number[] = [], ys: number[] = [];
  for (const l of R.lines) { const r = retParede(l); xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); }
  for (const s of R.slabs) { xs.push(s.x1, s.x2); ys.push(s.y1, s.y2); }
  if (!xs.length) return {x: -margem, y: -margem, w: 600 + 2 * margem, h: 450 + 2 * margem};
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return {x: x0 - margem, y: y0 - margem, w: x1 - x0 + 2 * margem, h: y1 - y0 + 2 * margem};
}

/** cor de uma peça pela identidade visual */
export function corPeca(p: Peca): string {
  if (p.grf) return 'var(--vermelho)';
  if (p.lb) return 'var(--b-j)';
  if (p.can) return 'var(--b-canaleta)';
  return ({inteiro: 'var(--b-inteiro)', meio: 'var(--b-meio)', especial: 'var(--b-especial)', compensador: 'var(--b-comp)'} as Record<string, string>)[p.kind] ?? 'var(--b-inteiro)';
}

/** centros dos furos de um bloco (mesma regra do motor: 1 a 3 furos pelo comprimento) */
export function furos(x0: number, L: number): number[] {
  const n = L >= 40 ? 3 : L >= 24 ? 2 : L >= 8 ? 1 : 0;
  return Array.from({length: n}, (_, i) => x0 + L * (2 * i + 1) / (2 * n));
}
