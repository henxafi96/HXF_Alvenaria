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
const REFS = new Set(['f', 'floor', 'br', 'v', 'l', 'cb', 'rec', 'st', 'sl', 'nb', 'spec', 'b', 'p', 'group', 'sb', 'bm', 'beam', 's', 'F', 'o']);
function plano(x: unknown): unknown {
  const vistos = new WeakSet<object>();
  const ir = (o: any, chave = ''): any => {
    if (typeof o === 'function') return '[função]';
    if (o === null || typeof o !== 'object') return typeof o === 'number' && !Number.isFinite(o) ? String(o) : o;
    if (o instanceof Map || o instanceof Set) return ir([...o.values()]);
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

describe('motor/alvenaria.ts ≡ calc.js 0.11.0', () => {
  const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8'));
  const rodar = (E: any, S0: any) => {
    const S = E.migrate(JSON.parse(JSON.stringify(S0))), RES: any = {};
    for (const f of S.floors) RES[f.id] = E.paginate(E.floorView(S, f));
    return E.calcStructure(S, RES);
  };
  const calc = (c: object) => (S: any) => { S.calc = {...(S.calc || {}), ...c}; };
  const variantes: [string, (S: any) => void][] = [
    ['padrão', () => {}],
    ['sem vento, sem desaprumo', calc({vento: false, desaprumo: false})],
    ['sem grupos', calc({grupos: false})],
    ['vento forte, categoria I, classe C, cp 1,5', calc({V0: 50, cat: 'I', classe: 'C', cp: 1.5, Ca: 1.4})],
    ['argamassa fixa faixa 0, lateral', calc({arg: 0, argLateral: true})],
    ['treliça, contraverga invertida, arco', calc({armPref: 'trelica', contraMode: 'invertida', arco: true})],
    ['sem graute para compressão, fbk mínimo 8', calc({grautComp: false, fbkMin: 8})],
    ['cargas altas', calc({qUso: 5, gRev: 3, pPar: 3.2, vergaMax: 3})],
    ['f_bk e prisma fixados no térreo', (S: any) => { const f = S.floors[0]; S.calc = {...(S.calc || {}), matLv: {[f.id + '#0']: {fbk: 6, fpk: 5, fgk: 25}}}; }],
    ['três pavimentos tipo', (S: any) => { S.floors[S.floors.length - 1].repeat = 3; }]
  ];
  for (const nome of ['casa-29', 'sobrado-blb39', 'escada-patamar', 'eco-125']) for (const [v, mod] of variantes) {
    it(`${nome} · ${v}`, () => {
      const S0 = fx(nome); mod(S0);
      const a = rodar(O, S0), b = rodar(N, S0);
      expect(diferenca(plano(b), plano(a))).toBeNull();
      for (let i = 1; i <= a.levels.length; i++) { expect(b.fbkAt(i)).toBe(a.fbkAt(i)); expect(b.fpkAt(i)).toBe(a.fpkAt(i)); }
    });
  }
});

describe('motor/fundacoes.ts ≡ fund.js 0.11.0', () => {
  const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8'));
  const base = (E: any, S0: any) => {
    const S = E.migrate(JSON.parse(JSON.stringify(S0))), RES: any = {};
    for (const f of S.floors) RES[f.id] = E.paginate(E.floorView(S, f));
    return {S, RES, C: E.calcStructure(S, RES)};
  };
  const semIds = (els: any) => JSON.parse(JSON.stringify(els, (k, v) => (k === 'id' ? undefined : v)));
  const casos: [string, string, string | undefined, (F: any, els: any) => void][] = [
    ['casa-29', 'estaca', undefined, () => {}],
    ['casa-29', 'estaca', undefined, (F, els) => { els.blocos.forEach((b: any, i: number) => { b.n = 1 + (i % 4); }); F.estacas[0].Padm = null; }],
    ['casa-29', 'estaca', undefined, (F, els) => { els.blocos.forEach((b: any, i: number) => { b.n = 3 + (i % 2); b.dir = i % 2 ? 'y' : 'x'; }); F.estacas.push({id: 'e2', nome: 'E2', tipo: 'helice', D: 40, L: 10, Padm: 600}); els.blocos.forEach((b: any, i: number) => { if (i % 3 === 0) b.est = 'e2'; }); }],
    ['sobrado-blb39', 'sapata', 'isolada', () => {}],
    ['sobrado-blb39', 'sapata', 'isolada', (F, els) => { F.Es = 12; F.nu = 0.35; F.wlim = 15; F.blim = 600; els.sapatas.forEach((s: any, i: number) => { if (i % 2) { s.B = 120; s.h = 40; } }); }],
    ['sobrado-blb39', 'sapata', 'corrida', () => {}],
    ['sobrado-blb39', 'sapata', 'corrida', (F, els) => { F.Es = 8; els.baldrames.forEach((b: any, i: number) => { if (i % 2) b.Bc = 70; }); }],
    ['escada-patamar', 'radier', undefined, () => {}],
    ['escada-patamar', 'radier', undefined, F => { F.Es = 15; }],
    ['escada-patamar', 'radier', undefined, F => { F.kv = 20000; F.radBb = 20; F.radHb = 40; }],
    ['casa-29', 'sapata', 'isolada', (F, els) => { els.baldrames.splice(0, 2); els.sapatas.splice(0, 1); }] // apoios faltando
  ];
  casos.forEach(([nome, tipo, modo, mod], k) => {
    it(`caso ${k + 1}: ${nome} · ${tipo}${modo ? ' ' + modo : ''}`, () => {
      const S0 = fx(nome), a = base(O, S0), b = base(N, S0);
      // lançamento automático: mesmos elementos (os ids são aleatórios)
      const elsO = O.fundAutoEls(a.S, a.RES, a.C, tipo, modo), elsN = (N as any).fundAutoEls(b.S, b.RES, b.C, tipo, modo);
      expect(semIds(elsN)).toEqual(semIds(elsO));
      for (const [S] of [[a.S], [b.S]] as any[]) { S.fund = O.normFund({...S.fund, tipo, sapModo: modo || S.fund.sapModo}); S.fund.els = JSON.parse(JSON.stringify(elsO)); mod(S.fund, S.fund.els); }
      const ra = O.fundAll(a.S, a.RES, a.C);
      expect(diferenca(plano((N as any).fundAll(b.S, b.RES, b.C)), plano(ra))).toBeNull();
      expect(ra.blocks.length + ra.sapatas.length + ra.beams.length + ra.radiers.length).toBeGreaterThan(0);
    });
  });
  it('rotinas isoladas: viga contínua, Décourt, recalque', () => {
    for (const L of [300, 600, 950]) for (const sups of [[0, L], [0, L / 2, L], [40, L / 3, 0.8 * L]]) {
      const segs = [{a: 0, b: L, w: 0.12}, {a: L / 4, b: L / 4 + 10, w: 3}];
      expect(diferenca(plano((N as any).contBeam(L, sups, segs)), plano(O.contBeam(L, sups, segs)))).toBeNull();
    }
    const N_ = [3, 5, 8, 12, 15, 20, 25, 30];
    for (const solo of ['argila', 'silte_arg', 'areia']) for (const t of ['escavada', 'helice', 'premoldada']) for (const L of [3, 5, 7, 9]) expect((N as any).decourt(N_, solo, t, 30, L)).toEqual(O.decourt(N_, solo, t, 30, L));
    for (const LB of [0.5, 1, 1.7, 4, 50, 200]) expect((N as any).iwRigid(LB)).toBe(O.iwRigid(LB));
  });
});
