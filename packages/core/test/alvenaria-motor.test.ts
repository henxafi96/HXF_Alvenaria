// Valores de referência (conta à mão) para as rotinas da descida de cargas e da alvenaria (motor/alvenaria.ts).
import {describe, expect, it} from 'vitest';
import {pressaoDinamica, designBeam, slabPP, slabLoads, slabDir, defaultCalc, matSpec, ARG, argOf, supOK} from '../src/motor/alvenaria';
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
  it('cisalhamento: τ_vd > f_vd reprova', () => {
    expect(designBeam(100, 5, 14, 19, fd, 'barras', 4, arg).why).toMatch(/τ_vd/);
  });
  it('treliça: A_s,mín 0,315 → 1 treliça Ø5,0 (0,392 cm²), f_vk = f_vk0 da argamassa', () => {
    const r = designBeam(100, 3, 14, 19, fd, 'trelica', 4, arg);
    expect(r.sol!.txt).toBe('1 treliça plana Ø5,0 (CA-60)'); expect(r.fvk).toBe(arg.fv0);
  });
});

describe('motor/alvenaria: verga com número de fiadas pedido pelo usuário (vergaN)', () => {
  // casa-29, porta P3 91×220 (sill 0): acima do vão H_f − (peitoril + h) = 290 − 220 = 70 cm → ⌊70/20⌋ = 3 fiadas.
  // Regra (dono do produto, 11/11/2026): alvenaria armada até vergaMax = 2 fiadas; acima disso, verga de concreto.
  function verga(vergaN: number, verga?: string) {
    const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
    const f = S.floors[0], o = f.openings.find((x: any) => x.id === 'o7');
    o.vergaN = vergaN; if (verga) o.verga = verga;
    const pag = {[f.id]: paginate(floorView(S, f))}, alv = calcStructure(S, pag);
    return {v: alv.vergas.find(x => x.o.id === 'o7')!, avisos: alv.warnings, vergaMax: alv.P.vergaMax, conc: concAll(S, pag, alv)};
  }
  it('vergaN = 1 e 2: alvenaria armada, busca automática como antes (1 fiada atende)', () => {
    for (const n of [1, 2]) {
      const {v} = verga(n);
      expect(v.rec.n).toBe(n); expect(v.trial.map(t => t.n)).toEqual([n]); expect(v.concreto).toBe(false); expect(v.sugereConcreto).toBe(false);
    }
  });
  it('vergaN = 3 acima de vergaMax = 2: verga de concreto com 3 fiadas (h = 3 × 20 − 1 = 59 cm), sugere a troca e avisa', () => {
    const {v, avisos, vergaMax, conc} = verga(3);
    expect(vergaMax).toBe(2);
    expect([v.rec.n, v.rec.hv, v.concreto, v.sugereConcreto, v.ok]).toEqual([3, 59, true, true, true]);
    expect(avisos).toContain('P3: a verga da porta em 97 cm pede 3 fiadas; acima de 2 a verga é de concreto armado, calculada com 3 fiada(s).');
    const vc = conc.vergas.find(x => x.v.o.id === 'o7')!;
    expect([vc.spec.b, vc.spec.h]).toEqual([14, 59]);
  });
  it('vergaN = 3 já marcada como concreto: não sugere de novo', () => {
    const {v} = verga(3, 'concreto');
    expect([v.concreto, v.sugereConcreto]).toEqual([true, false]);
  });
  it('vergaN = 40: concreto com as 3 fiadas que cabem acima do vão', () => {
    const {v, avisos} = verga(40);
    expect([v.rec.n, v.concreto]).toEqual([3, true]);
    expect(avisos).toContain('P3: a verga da porta em 97 cm pede 40 fiadas; acima de 2 a verga é de concreto armado, calculada com 3 fiada(s) (só 3 cabem acima do vão).');
  });
});
