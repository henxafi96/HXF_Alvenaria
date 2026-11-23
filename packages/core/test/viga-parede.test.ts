/**
 * Item 15 do plano Bastos: vigas-parede (NBR 16868-1:2020, 11.3.6 e Figura 12; 12.2; Bastos 9.3 e 10.4.6).
 * Valores de referência por conta à mão.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {armaduraJuntasVigaParede, armaduraVigaParede, barrasDeJunta, bracoVigaParede, ehVigaParede} from '../src/alvenaria/vigaParede';
import {acoDasParedes} from '../src/exportacao/entregaveis';
import * as N from '../src/motor/index';
import {ARG, designBeam} from '../src/motor/alvenaria';

describe('funções da viga-parede', () => {
  it('vão/altura < 3', () => {
    expect(ehVigaParede(119, 40)).toBe(true);    // 2,975
    expect(ehVigaParede(120, 40)).toBe(false);   // 3,0: viga comum
  });
  it('braço: 2/3·h, sem passar de 0,7 do vão', () => {
    expect(bracoVigaParede(100, 120)).toBeCloseTo(66.667, 3);   // 2/3·100 = 66,67 < 0,7·120 = 84
    expect(bracoVigaParede(100, 80)).toBeCloseTo(56, 9);        // 0,7·80 = 56 < 66,67
  });
  it('faixa de 100 cm sobre janela de 120 cm, M_d = 10 kN·m, t = 14 cm, f_d = 1,4 MPa, CA-50', () => {
    // z = 66,67 cm; T = 1000/66,67 = 15,00 kN; A_s = 15/43,478 = 0,345 cm²; mínima 0,10 %·14·95 = 1,33 cm²
    // compressão: y = 15/(0,14·14) = 7,65 cm ≤ 2·(95 − 66,67) = 56,67 cm
    const r = armaduraVigaParede({Md: 10, b: 14, h: 100, d: 95, vao: 120, fd: 1.4, fyd: 500 / 1.15});
    expect(r.z).toBeCloseTo(66.667, 3); expect(r.T).toBeCloseTo(15.0, 6);
    expect(r.AsCalc).toBeCloseTo(0.345, 3); expect(r.AsMin).toBeCloseTo(1.33, 6); expect(r.As).toBeCloseTo(1.33, 6);
    expect(r.yNec).toBeCloseTo(7.653, 3); expect(r.yDisp).toBeCloseTo(56.667, 3); expect(r.ok).toBe(true);
  });
  it('compressão no topo que não passa', () => {
    // h = 40, d = 35, vão 100: z = 26,67; T = 2000/26,67 = 75 kN; y = 75/(0,14·14) = 38,3 cm > 2·(35 − 26,67) = 16,67 cm
    const r = armaduraVigaParede({Md: 20, b: 14, h: 40, d: 35, vao: 100, fd: 1.4, fyd: 500 / 1.15});
    expect(r.T).toBeCloseTo(75, 6); expect(r.ok).toBe(false); expect(r.why).toMatch(/região superior/);
  });
  it('barras de junta: duas, Φ ≤ 6,3 mm (12.4)', () => {
    expect(barrasDeJunta(0.278)!.phi).toBe(4.2);   // 2·0,139
    expect(barrasDeJunta(0.3)!.txt).toBe('2Ø5 CA-60');
    expect(barrasDeJunta(0.5)!.txt).toBe('2Ø6,3 CA-50');
    expect(barrasDeJunta(0.7)).toBeNull();
  });
  it('juntas da zona inferior: até min(0,5·d; 0,5·L_ef), 0,04 % de t × fiada', () => {
    // d = 95, L_ef = 150: zona 47,5 cm; fiadas de 20 cm: juntas a 20 e 40 cm; 0,0004·14·20 = 0,112 cm² por junta
    expect(armaduraJuntasVigaParede(14, 95, 150, 20)).toEqual({zona: 47.5, juntas: 2, AsJunta: expect.closeTo(0.112, 9), barras: {n: 2, phi: 4.2, A: 0.278, txt: '2Ø4,2 CA-60'}});
    // L_ef curto governa: min(47,5; 30) = 30 → 1 junta
    expect(armaduraJuntasVigaParede(14, 95, 60, 20).juntas).toBe(1);
  });
});

describe('verga de 2 fiadas sobre abertura curta (designBeam)', () => {
  // b = 14, h = 39, d = 34, f_d = 0,24 kN/cm² (f_pk 4,8 MPa, γm 2), M_d = 150 kN·cm; abertura de 60 cm, L_ef = 99 cm
  const M = 150, arg = ARG[0]!;
  it('viga comum: z = min(d − 0,4x; 0,95d) = 32,3 cm; viga-parede: z = 2/3·39 = 26 cm, A_s maior', () => {
    const a = designBeam(M, 0, 14, 39, 0.24, 'barras', 5, arg);
    const b = designBeam(M, 0, 14, 39, 0.24, 'barras', 5, arg, undefined, {lef: 99, vao: 60, fiada: 20});
    expect(a.z).toBeCloseTo(32.3, 6); expect(a.vigaParede).toBeUndefined();
    expect(b.z).toBeCloseTo(26, 9); expect(b.AsCalc).toBeCloseTo(150 / (50 / 1.15 * 26), 9);   // 0,1327 cm²
    expect(b.AsCalc!).toBeGreaterThan(a.AsCalc!);
    // mínima de viga alta (12.2; revisor, 23/11/2026): 0,10 %·b·d = 0,476 cm², contra 0,15 %·b·d = 0,714 da viga comum
    expect(b.AsMin).toBeCloseTo(0.476, 6); expect(a.AsMin).toBeCloseTo(0.714, 6); expect(b.As).toBeCloseTo(0.476, 6);
    // compressão no topo: T = 150/26 = 5,77 kN, y = 5,77/(0,24·14) = 1,72 cm ≤ 2·(34 − 26) = 16 cm
    expect(b.vigaParede!.yNec).toBeCloseTo(1.717, 3); expect(b.vigaParede!.yDisp).toBeCloseTo(16, 9); expect(b.ok).toBe(true);
  });
  it('vão efetivo/altura ≥ 3: sem efeito', () => {
    const a = designBeam(M, 0, 14, 39, 0.24, 'barras', 5, arg), b = designBeam(M, 0, 14, 39, 0.24, 'barras', 5, arg, undefined, {lef: 117, vao: 80, fiada: 20});
    expect(b.vigaParede).toBeUndefined(); expect(b.As).toBe(a.As);
  });
});

describe('no motor', () => {
  const rodar = (calc: Record<string, unknown> = {}, larg?: number): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 45, ...calc};
    if (larg) for (const f of S.floors) for (const o of f.openings ?? []) if (o.type === 'janela') { o.w = larg; o.vergaN = 2; }
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return (N as any).calcStructure(S, RES);
  };
  it('janela estreita com verga de 2 fiadas: viga-parede, com a recomendação das juntas', () => {
    const C = rodar({}, 61), vs = C.vergas.filter((v: any) => v.o.type === 'janela' && !v.concreto);
    expect(vs.length).toBeGreaterThan(0);
    for (const v of vs) {
      const r = v.rec.r.ok ? v.rec.r : v.rec.alt;
      expect(v.rec.n).toBe(2); expect(r.vigaParede).toBeDefined();
      expect(r.vigaParede.z).toBeCloseTo(Math.min(2 / 3 * v.rec.hv, 0.7 * v.o.w), 9);
      expect(r.vigaParede.juntas.juntas).toBeGreaterThanOrEqual(0);
    }
    const C0 = rodar({vigasParede: false}, 61);
    expect(C0.vergas.every((v: any) => !(v.rec.r as any).vigaParede)).toBe(true);
  });
});

describe('juntas da viga-parede na modulação e na relação do aço (revisor, 23/11/2026)', () => {
  it('sobrado: as faixas do vento são vigas-parede e as juntas aparecem com as barras', () => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 45};
    const pag: any = {}; for (const f of S.floors) pag[f.id] = N.paginate(N.floorView(S, f));
    const alv = (N as any).calcStructure(S, pag);
    const comJunta = alv.vergas.filter((v: any) => !v.concreto && v.rec.vento?.vigaParede?.juntas?.juntas > 0);
    expect(comJunta.length).toBeGreaterThan(0);
    const aco = acoDasParedes({S, pag, alv});
    const juntas = [...aco.values()].flatMap(a => (a.horizontais ?? []).filter(h => h.tipo === 'junta'));
    expect(juntas.length).toBeGreaterThan(0);
    for (const h of juntas) expect(h.phi).toBeLessThanOrEqual(6.3);
    const linhas = [...aco.values()].flatMap(a => a.linhas.filter(r => /viga-parede/.test(r.obs)));
    expect(linhas.length).toBeGreaterThan(0);
    expect([...aco.values()].some(a => (a.notas ?? []).some(n => /viga-parede/.test(n)))).toBe(true);
  });
});

describe('juntas da contraverga que é viga-parede (viga invertida)', () => {
  it('as juntas vão da canaleta para baixo (face tracionada em cima)', async () => {
    const {barrasHorizontais} = await import('../src/exportacao/modulacao');
    const curso = (can: boolean) => ({pieces: [{x0: 0, x1: 200, can, kind: 'inteiro'}]});
    const l: any = {key: 'L1', t: 14, L: 200, o: 'H', startO: [], endO: [], nodes: [], cbeams: [], courses: [curso(false), curso(false), curso(false), curso(true), curso(false)],
      ops: [{id: 'j1', type: 'janela', pos: 80, w: 40, h: 100, sill: 80, kContra: 3}]};
    const juntas = {juntas: 2, zona: 40, AsJunta: 0.112, barras: {n: 2, phi: 4.2, A: 0.278, txt: '2Ø4,2 CA-60'}};
    const contra: any = {o: {id: 'j1'}, rec: {mode: 'invertida', r: {ok: true, sol: {txt: '1Ø10 CA-50'}, vigaParede: {juntas}}}};
    const H = barrasHorizontais(l, 'L1', {inicio: 1, apoio: 20, vergas: [], contras: [contra]});
    const js = H.barras.filter(b => b.tipo === 'junta');
    expect(js.map(b => b.k).sort()).toEqual([1, 2]);   // juntas sobre as fiadas 2 e 3 (k = 1 e 2), abaixo da canaleta (k = 3)
    expect(js.every(b => b.comp === 80 && b.phi === 4.2 && b.n === 2)).toBe(true);
    expect(H.notas.some(n => /abaixo da face superior/.test(n))).toBe(true);
    expect(H.linhas.some(r => /viga-parede/.test(r.obs))).toBe(true);
  });
});
