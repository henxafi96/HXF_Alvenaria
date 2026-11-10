// Equivalência dos módulos do motor já convertidos para TypeScript com o motor original congelado (v0.11.0).
import {it, expect} from 'vitest';
import {legado} from './legado/carregar';
// @ts-ignore — motor em JS
import * as N from '../src/motor/index.js';
const O = legado();
it('motor/norma.ts ≡ norma.js 0.11.0', () => {
  let n = 0;
  for (const fck of [20, 25, 30, 40, 50]) { const M = O.mat({fck, fyk: 500});
    for (const phi of [5, 6.3, 8, 10, 12.5, 16, 20, 25]) {
      for (const [a, b] of [[1, 1], [2, 3], [0.2, 5], [3, 2]]) { expect((N as any).lbNec(phi, M, a, b, true)).toEqual(O.lbNec(phi, M, a, b, true)); expect((N as any).lbNec(phi, M, a, b, false, false)).toEqual(O.lbNec(phi, M, a, b, false, false)); for (const p of [10, 25, 33, 50, 100]) expect((N as any).l0t(phi, M, a, b, p)).toBe(O.l0t(phi, M, a, b, p)); n++; }
      for (const len of [500, 1300, 2500, 4000]) expect((N as any).withSplices(len, phi, M)).toEqual(O.withSplices(len, phi, M));
      for (const Ms of [0, 500, 2500, 9000]) for (const sec of [{b: 20, h: 45, d: 41, As: 3, phi, n: 3}, {b: 100, h: 10, d: 7.5, As: 2.5, phi, s: 15}, {b: 9, h: 16, d: 14, As: 0.8, phi, n: 2, bc: 42}]) {
        for (const caa of ['I', 'II', 'IV', undefined]) expect((N as any).crackCheck(Ms, sec, M, {caa})).toEqual(O.crackCheck(Ms, sec, M, {caa}));
      }
    }
  }
  for (const [b, h] of [[14, 40], [20, 70], [20, 120], [30, 200]]) expect((N as any).skin(b, h)).toEqual(O.skin(b, h));
  const rows = [O.barRow('V1', 1, 10, 3, 455), O.barRow('V1', 2, 5, 20, 100), O.barRow('L1', 'N1', 6.3, 12.4, 300, 'x')];
  expect((N as any).steelSummary(rows.map((r: any) => ({...r})), 0.1)).toEqual(O.steelSummary(rows, 0.1));
  for (const u of ['gar', 'res', '', undefined]) for (const g of ['res', 'com', 'gar', 'xx']) expect((N as any).psiOf(u, {grupo: g})).toEqual(O.psiOf(u, {grupo: g}));
  expect((N as any).combTxt(O.psiOf('', {grupo: 'com'}))).toBe(O.combTxt(O.psiOf('', {grupo: 'com'})));
  expect(n).toBeGreaterThan(100);
});
