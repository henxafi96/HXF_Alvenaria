// Valores de referência (conta à mão) para as rotinas da descida de cargas e da alvenaria (motor/alvenaria.ts).
import {describe, expect, it} from 'vitest';
import {pressaoDinamica, designBeam, BARS_ALVENARIA, slabPP, slabLoads, slabDir, defaultCalc, matSpec, ARG, argOf, supOK} from '../src/motor/alvenaria';
import {readFileSync} from 'node:fs';
import {calcStructure, concAll, floorView, migrate, paginate} from '../src/motor';

const P = defaultCalc('concreto');

describe('motor/alvenaria: lajes', () => {
  it('peso próprio: maciça 10 cm = 2,5 kN/m²', () => { expect(slabPP({tipo: 'macica', esp: 10}, P)).toBeCloseTo(2.5, 12); });
  it('peso próprio: treliçada unidirecional h = 12, capa 4, intereixo 42, nervura 9, EPS', () => {
    // fr = 9/42; concreto 25·(4 + 8·fr)/100 = 1,4286; enchimento 0,003·8·(1 − fr) = 0,0189 → 1,4474 kN/m²
    expect(slabPP({tipo: 'tre1', esp: 12}, P)).toBeCloseTo(1.4474, 4);
  });
  it('cargas: uso da NBR 6120 e padrão do projeto', () => {
    const sl = {id: 'L', name: 'L1', esp: 10, level: 280, x1: 0, y1: 0, x2: 300, y2: 400};
    expect(slabLoads({...sl, uso: 'serv'}, P)).toEqual({pp: 2.5, g: 1, G: 3.5, Q: 2});
    expect(slabLoads(sl, P).Q).toBe(1.5);
  });
  it('direção: unidirecional pelo menor vão', () => {
    expect(slabDir({id: 'L', name: 'L', esp: 12, level: 0, tipo: 'tre1', x1: 0, y1: 0, x2: 300, y2: 500})).toBe('x');
    expect(slabDir({id: 'L', name: 'L', esp: 10, level: 0, x1: 0, y1: 0, x2: 300, y2: 500})).toBe('bi');
  });
  it('apoio só na altura da laje', () => {
    expect(supOK({type: 'line', l: {top: 280} as any}, {level: 280})).toBe(true);
    expect(supOK({type: 'line', l: {top: 140} as any}, {level: 280})).toBe(false);
    expect(supOK({type: 'beam', b: {top: 281}}, {level: 280})).toBe(true);
  });
});

describe('motor/alvenaria: vento e materiais', () => {
  it('q(z) NBR 6123: V0 = 35 m/s, categoria IV, classe A, z = 10 m → 0,613·(35·0,86)² = 0,555 kN/m²', () => {
    const q = pressaoDinamica({cat: 'IV', classe: 'A', V0: 35, S1: 1, S3: 1});
    expect(q(10)).toBeCloseTo(0.613 * (35 * 0.86) ** 2 / 1000, 12);
    expect(q(0.5)).toBe(q(1)); // z mínimo de 1 m
  });
  it('Tabela 3.2 e faixa da argamassa', () => {
    expect(matSpec(8)).toEqual({fbk: 8, fa: 6, fgk: 20, fpk: 6, fpks: 10.5, tab: true});
    expect(ARG[argOf(6)]!.fv0).toBe(0.15);
    expect(defaultCalc('ecologico').pPar).toBe(2.1);
  });
});

describe('motor/alvenaria: verga armada (designBeam)', () => {
  // 1 fiada: b = 14, h = 19, d = 19 − 4 = 15 cm; f_bk 6 → f_pk = 4,5 → f_d = 0,7·4,5/2,0/10 = 0,1575 kN/cm²
  const fd = 0.7 * 4.5 / 2.0 / 10, arg = ARG[1]!;
  it('M_Rd,máx = 0,3·f_d·b·d² = 148,8 kN·cm', () => {
    const r = designBeam(300, 3, 14, 19, fd, 'barras', 4, arg);
    expect(r.ok).toBe(false); expect(r.Mmax).toBeCloseTo(0.3 * fd * 14 * 225, 9); expect(r.why).toMatch(/M_Rd,máx/);
  });
  it('M_d = 1 kN·m: A_s,mín = 0,15%·b·d = 0,315 cm² governa → 1Ø8', () => {
    // x = 1,25·15·(1 − √(1 − 100/(0,5·14·15²·0,1575))) = 4,26 cm; z = 15 − 0,4·4,26 = 13,29; A_s = 100/(43,48·13,29) = 0,173
    const r = designBeam(100, 3, 14, 19, fd, 'barras', 4, arg);
    expect(r.x!).toBeCloseTo(4.264, 2); expect(r.AsCalc!).toBeCloseTo(0.173, 3); expect(r.As).toBeCloseTo(0.315, 9);
    expect(r.sol!.txt).toBe('1Ø8 CA-50'); expect(r.ok).toBe(true);
    // f_vk = 0,35 + 17,5·ρ = 0,392 MPa; τ = 3/(14·15)·10 = 0,143 ≤ f_vd = 0,196
    expect(r.fvk!).toBeCloseTo(0.35 + 17.5 * 0.503 / 210, 9);
  });
  it('barra mínima Ø8 (revisor, 11/11/2026): A_s = 0,294 cm² caberia em 1Ø6,3 (0,312), mas sai 1Ø8', () => {
    // cob = 5 → d = 19 − 5 = 14 cm; A_s,mín = 0,15%·14·14 = 0,294 cm² ≥ A_s,calc = 50/(43,48·13,14) = 0,088 cm²
    const r = designBeam(50, 2, 14, 19, fd, 'barras', 5, arg);
    expect(r.AsCalc!).toBeCloseTo(0.0875, 3); expect(r.As).toBeCloseTo(0.294, 9);
    expect(r.sol!.txt).toBe('1Ø8 CA-50'); expect(r.sol!.A).toBe(0.503); expect(r.ok).toBe(true);
    expect(Math.min(...BARS_ALVENARIA.map(b => b.d))).toBe(8);
  });
  it('cisalhamento: τ_vd > f_vd reprova', () => {
    expect(designBeam(100, 5, 14, 19, fd, 'barras', 4, arg).why).toMatch(/τ_vd/);
  });
  it('treliça: A_s,mín 0,315 → 1 treliça Ø5,0 (0,392 cm²), f_vk = f_vk0 da argamassa', () => {
    const r = designBeam(100, 3, 14, 19, fd, 'trelica', 4, arg);
    expect(r.sol!.txt).toBe('1 treliça plana Ø5,0 (CA-60)'); expect(r.fvk).toBe(arg.fv0);
  });
});

describe('motor/alvenaria e concreto: verga acima de 2 fiadas vai a concreto, com altura de uma em uma fiada', () => {
  // casa-29, porta P3 (sill 0, h 220): acima do vão H_f − (peitoril + h) = 290 − 220 = 70 cm → ⌊70/20⌋ = 3 fiadas cabem.
  // Regra (dono do produto, 11/11/2026): alvenaria armada até vergaMax = 2 fiadas; acima disso a verga precisa ser de
  // concreto, e a altura sai da busca de 1 em 1 fiada (h = 20n − 1) até o dimensionamento de concreto atender.
  function verga(o7: {vergaN: number; verga?: string; w?: number; pos?: number}) {
    const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
    const f = S.floors[0];
    Object.assign(f.openings.find((x: any) => x.id === 'o7'), o7);
    const pag = {[f.id]: paginate(floorView(S, f))}, alv = calcStructure(S, pag), conc = concAll(S, pag, alv);
    return {v: alv.vergas.find(x => x.o.id === 'o7')!, vc: conc.vergas.find(x => x.v.o.id === 'o7'), avisos: alv.warnings, avisosConc: conc.warn, vergaMax: alv.P.vergaMax};
  }
  it('vergaN = 1 e 2: alvenaria armada, busca automática como antes (1 fiada atende), sem tentativa em concreto', () => {
    for (const n of [1, 2]) {
      const {v, vc} = verga({vergaN: n});
      expect([v.rec.n, v.concreto, v.sugereConcreto, v.trialConc]).toEqual([n, false, false, undefined]); expect(vc).toBeUndefined();
    }
  });
  it('vergaN = 3 acima de vergaMax = 2: avisa que precisa ser de concreto e sugere a troca', () => {
    const {v, avisos, vergaMax} = verga({vergaN: 3});
    expect(vergaMax).toBe(2);
    expect([v.concreto, v.sugereConcreto, v.trial.length]).toEqual([true, true, 0]);
    expect(avisos).toContain('P3: a verga da porta em 97 cm pede 3 fiadas; acima de 2 ela precisa ser de concreto armado. A altura necessária é recalculada na etapa Concreto.');
  });
  it('tentativas em concreto de 1 a 3 fiadas; a de 1 fiada: ℓ_ef = (91 + 2·9,5)/100 = 1,10 m, g_pp = 25·0,14·0,19 = 0,665, parede 2,4·0,50 = 1,2 kN/m', () => {
    const {v} = verga({vergaN: 3}), t = v.trialConc!;
    expect(t.map(x => [x.n, x.hv])).toEqual([[1, 19], [2, 39], [3, 59]]);
    expect(t[0]!.lef).toBeCloseTo(1.10, 9); expect(t[0]!.qSelf).toBeCloseTo(0.665, 9); expect(t[0]!.qWall).toBeCloseTo(1.2, 9);
    expect(t[0]!.qd).toBeCloseTo(1.4 * (0.665 + 1.2 + t[0]!.qSlab), 9);
  });
  it('vão de 91 cm: 1 fiada de concreto (14 × 19) atende', () => {
    const {vc} = verga({vergaN: 3});
    expect([vc!.nFiadas, vc!.spec.b, vc!.spec.h, vc!.ok]).toEqual([1, 14, 19, true]);
    expect(vc!.memo).toContain('Altura pela menor quantidade de fiadas que atende, subindo de uma em uma: 1 fiada(s), h = 19 cm.');
  });
  it('vão de 300 cm: com 1 fiada a flecha passa de L/250 = 319/250 = 12,76 mm; sobe para 2 fiadas (h = 39 cm), que atende', () => {
    const {v, vc} = verga({vergaN: 3, w: 300, pos: 100});
    expect([vc!.nFiadas, vc!.spec.h, vc!.ok]).toEqual([2, 39, true]);
    // a mesma conta só com a tentativa de 1 fiada reprova na flecha
    const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8'))), f = S.floors[0];
    Object.assign(f.openings.find((x: any) => x.id === 'o7'), {vergaN: 3, w: 300, pos: 100});
    const pag = {[f.id]: paginate(floorView(S, f))}, alv = calcStructure(S, pag);
    alv.vergas.find(x => x.o.id === 'o7')!.trialConc = [v.trialConc![0]!];
    const um = concAll(S, pag, alv).vergas.find(x => x.v.o.id === 'o7')!;
    expect(um.ok).toBe(false); expect(um.fle.lim).toBeCloseTo(319 / 250, 9); // cm
    expect(um.checks.filter(c => !c.ok).map(c => c.k)).toEqual(['flecha total', 'flecha após a parede']);
  });
  it('verga já marcada como concreto com 1 fiada lançada e vão de 300 cm: avisa que precisa de 2 fiadas', () => {
    const {v, vc, avisosConc} = verga({vergaN: 1, verga: 'concreto', w: 300, pos: 100});
    expect(v.trialConc![0]!.n).toBe(1); expect(vc!.nFiadas).toBe(2);
    expect(avisosConc).toContain('P 300×220 · P3 x=100: a verga de concreto precisa de 2 fiada(s) (h = 39 cm), e estão lançadas 1. Aumente as fiadas da verga.');
  });
  it('verga já marcada como concreto com 2 fiadas: a busca parte das 2 lançadas e não sugere de novo', () => {
    const {v, vc, avisosConc} = verga({vergaN: 2, verga: 'concreto'});
    expect(v.trialConc!.map(x => x.n)).toEqual([2, 3]); expect(vc!.nFiadas).toBe(2); expect(v.sugereConcreto).toBe(false);
    expect(avisosConc.filter(w => w.includes('verga de concreto precisa'))).toEqual([]);
  });
  it('vergaN = 40: avisa e calcula em concreto com 1 fiada (a que atende), sem erro', () => {
    const {vc, avisos} = verga({vergaN: 40});
    expect(vc!.nFiadas).toBe(1);
    expect(avisos.some(w => w.includes('pede 40 fiadas'))).toBe(true);
  });
});
