// Equivalência dos módulos do motor já convertidos para TypeScript com o motor original congelado (v0.11.0).
import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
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

/** projeção estável de um resultado: sem as referências de volta aos dados de entrada (pavimento, parede, laje…) */
const REFS = new Set(['f', 'floor', 'br', 'v', 'l', 'cb', 'rec', 'st', 'sl', 'nb', 'spec']);
function plano(x: unknown): unknown {
  const vistos = new WeakSet<object>();
  const ir = (o: any, chave = ''): any => {
    if (o === null || typeof o !== 'object') return typeof o === 'number' && !Number.isFinite(o) ? String(o) : o;
    if (REFS.has(chave) && chave !== '') return o.id ?? o.name ?? o.label ?? '[ref]';
    if (vistos.has(o)) return '[ciclo]';
    vistos.add(o);
    if (Array.isArray(o) || ArrayBuffer.isView(o)) return Array.from(o as any, (e: any) => ir(e));
    return Object.fromEntries(Object.keys(o).sort().map(k => [k, ir(o[k], k)]));
  };
  return ir(x);
}
/** primeira diferença entre duas projeções, com o caminho */
function diferenca(a: any, b: any, cam = '$'): string | null {
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) return `${cam}: ${JSON.stringify(a)?.slice(0, 80)} ≠ ${JSON.stringify(b)?.slice(0, 80)}`;
  if (a === null || typeof a !== 'object') return Object.is(a, b) ? null : `${cam}: ${a} ≠ ${b}`;
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of ks) { if (!(k in a) || !(k in b)) return `${cam}.${k}: presente só em ${k in a ? 'novo' : 'original'}`; const d = diferenca(a[k], b[k], `${cam}.${k}`); if (d) return d; }
  return null;
}

describe('motor/concreto.ts ≡ conc.js 0.11.0', () => {
  const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8'));
  const pipeline = (E: any, S0: any) => {
    const S = E.migrate(JSON.parse(JSON.stringify(S0))), RES: any = {};
    for (const f of S.floors) RES[f.id] = E.paginate(E.floorView(S, f));
    return {S, RES, C: E.calcStructure(S, RES)};
  };
  // variantes: cada tipo de laje, e concreto/agressividade diferentes
  const variantes: [string, (S: any) => void][] = [
    ['original', () => {}],
    ...['macica', 'tre1', 'tre2', 'prelaje', 'alveolar'].map(t => [`lajes ${t}`, (S: any) => { for (const f of S.floors) for (const s of f.slabs) { s.tipo = t; if (t === 'alveolar') { s.esp = 15; s.capAdm = 4; } if (t.startsWith('tre')) s.esp = 16; } }] as [string, (S: any) => void]),
    ['C40, CAA III, comercial, sem continuidade', (S: any) => { S.conc = {fck: 40, caa: 'III', grupo: 'com', contMacica: false, cLaje: 3.5, cViga: 4}; }],
    ['C20, cobrimento abaixo do mínimo', (S: any) => { S.conc = {fck: 20, caa: 'IV', cLaje: 2, cViga: 2.5}; }]
  ];
  for (const nome of ['casa-29', 'sobrado-blb39', 'escada-patamar']) for (const [v, mod] of variantes) {
    it(`${nome} · ${v}`, () => {
      const S0 = fx(nome); mod(S0);
      const a = pipeline(O, S0), b = pipeline(O, S0);
      expect(diferenca(plano((N as any).concAll(b.S, b.RES, b.C)), plano(O.concAll(a.S, a.RES, a.C)))).toBeNull();
    });
  }
  it('vigas biapoiadas com cargas pontuais, várias seções', () => {
    let n = 0;
    for (const fck of [20, 30, 50]) for (const [b, h] of [[12, 30], [14, 40], [19, 60], [20, 80]]) for (const L of [250, 400, 700]) for (const P of [0, 20, 60]) {
      const spec = {name: 'V', L, b, h, wg: 0.08, wq: 0.03, wSelf: 0.02, pts: P ? [{a: L / 3, G: P, Q: P / 3}, {a: 0.8 * L, G: P / 2, Q: 0}] : [], hasWalls: P > 20, apoio: 14};
      const Pc = {fck, fyk: 500, caa: 'II', grupo: 'res', cLaje: 2.5, cViga: 3, alphaF: 1.32, contMacica: true};
      expect(diferenca(plano((N as any).designRCBeam(JSON.parse(JSON.stringify(spec)), Pc, O.mat(Pc))), plano(O.designRCBeam(spec, Pc, O.mat(Pc))))).toBeNull(); n++;
    }
    expect(n).toBe(108);
  });
});
