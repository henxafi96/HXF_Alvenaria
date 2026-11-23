/**
 * Conferência do módulo de concreto (23/11/2026) contra a NBR 6118:2026 (com a Emenda 1:2026 da edição de 2023), o
 * Bastos (Fundamentos do concreto armado, 2023; Alvenaria estrutural, 11.1), o manual de lajes treliçadas e a
 * NBR 6120:2019. Valores de referência por conta à mão.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as N from '../src/motor/index';
import {designRCBeam, mat} from '../src/motor/concreto';
import {lbBasic} from '../src/motor/norma';

const projeto = (mexer?: (S: any) => void, conc: Record<string, unknown> = {}): any => {
  const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
  S.conc = {...(S.conc || {}), ...conc}; mexer?.(S);
  const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
  const C = (N as any).calcStructure(S, RES);
  return {S, RES, C, K: (N as any).concAll(S, RES, C)};
};

describe('ancoragem (9.4.2.4): ℓ_b ≥ 25φ', () => {
  it('C50, Ø10: φ/4·f_yd/f_bd = 23,7φ → 25φ = 25 cm; C25, Ø10: 38 cm (a conta já passa de 25φ)', () => {
    // C50: f_ctm = 0,3·50^(2/3) = 4,072; f_ctd = 0,7·4,072/1,4 = 2,036; f_bd = 2,25·2,036 = 4,581 MPa;
    // ℓ_b = 10/4·434,8/4,581 = 237 mm
    expect(lbBasic(10, mat({fck: 50, fyk: 500}))).toBe(25);
    expect(lbBasic(10, mat({fck: 50, fyk: 500, nbr2026: false}))).toBe(24);   // 0.11.0
    expect(lbBasic(10, mat({fck: 25, fyk: 500}))).toBe(38);
  });
});

describe('lajes', () => {
  it('maciça: negativa de borda sem continuidade (19.3.3.2, Tabela 19.1) = 0,67·ρ_mín·100·h nas bordas apoiadas', () => {
    const {K} = projeto(), r = K.slabs.find((x: any) => x.bordasNeg?.length);
    expect(r).toBeDefined();
    const As = 0.67 * 0.0015 * 100 * r.h;   // h = 10 cm: 1,005 cm²/m
    expect(r.bordasNeg[0].As).toBeCloseTo(As, 9);
    expect(r.bordasNeg[0].mn.A).toBeGreaterThanOrEqual(As - 1e-9);
    expect(K.bars.some((b: any) => b.obs.startsWith('negativa de borda'))).toBe(true);
    expect(projeto(undefined, {nbr2026: false}).K.slabs.every((x: any) => !x.bordasNeg)).toBe(true);
  });
  it('treliçada unidirecional com borda engastada (Bastos 11.1 b): M+ = qℓ²/14,22, M− = qℓ²/8, V = 0,625·qℓ', () => {
    const {K} = projeto(S => Object.assign(S.floors[0].slabs[0], {tipo: 'tre1', dir: 'y', esp: 16, engaste: 'ini'}));
    const d = K.slabs.flatMap((r: any) => r.dirs ?? []).find((x: any) => x.nE === 1);
    expect(d).toBeDefined();
    expect(d.Md).toBeCloseTo(d.qd * d.Ls ** 2 / 14.22 * 100, 9);
    expect(d.neg.Md).toBeCloseTo(d.qd * d.Ls ** 2 / 8 * 100, 9);
    expect(d.Vd).toBeCloseTo(0.625 * d.qd * d.Ls, 9);
    expect(K.bars.some((b: any) => b.obs.startsWith('negativa sobre o engaste'))).toBe(true);
  });
  it('laje painel (pré-laje maciça) com borda engastada: engaste no vão, M+ = p·ℓ²/14,22 e negativa no quadro', () => {
    const laje = (eng?: string) => projeto(S => Object.assign(S.floors[0].slabs[0], {tipo: 'prelaje', dir: 'y', esp: 12, ...(eng ? {engaste: eng} : {})})).K;
    const A = laje(), B = laje('ini');
    const pa = A.slabs.find((r: any) => Math.abs(r.p.y1) < 1), pb = B.slabs.find((r: any) => r.p.name === pa.p.name);
    const dy = (r: any) => r.dirs.find((d: any) => d.dd === 'y' && !d.dist);
    expect(dy(pb).nn).toBe(dy(pa).nn + 1);
    expect(dy(pb).Mp).toBeCloseTo(dy(pb).k * pb.pd * dy(pb).Ls ** 2 / [8, 14.22, 24][dy(pb).nn]! * 100, 9);
    expect(pb.engLados).toEqual(['B']);
    expect((pb.bordasNeg ?? []).some((x: any) => x.lado === 'B')).toBe(false);
    expect(B.bars.some((x: any) => x.el.endsWith(pb.p.name) && x.obs.startsWith('negativa y sobre a parede'))).toBe(true);
  });
  it('nervurada (13.2.4.2): mesa ≥ ℓ_o/15 e nervura ≥ 5 cm', () => {
    // intereixo 80, b_w 9: ℓ_o = 71 cm, ℓ_o/15 = 4,73 cm > capa de 4 cm → não atende
    const {K} = projeto(S => Object.assign(S.floors[0].slabs[0], {tipo: 'tre1', dir: 'y', esp: 16, ie: 80, capa: 4}));
    const ch = K.slabs.flatMap((r: any) => r.checks).find((c: any) => c.k === 'mesa ≥ ℓ_o/15');
    expect(ch.ok).toBe(false); expect(ch.txt).toMatch(/4,73/);
    const {K: K2} = projeto(S => Object.assign(S.floors[0].slabs[0], {tipo: 'tre1', dir: 'y', esp: 16, bw: 4}));
    expect(K2.slabs.flatMap((r: any) => r.checks).find((c: any) => c.k === 'nervura').ok).toBe(false);
  });
  it('treliçada com vão acima de 4 m: nervura transversal de travamento (manual de lajes treliçadas)', () => {
    // sem as paredes internas (P5, P6, P7), a laje vence 450 cm em y: uma nervura transversal
    const {K} = projeto(S => { const f = S.floors[0], fora = ['w4', 'w5', 'w6']; f.walls = f.walls.filter((w: any) => !fora.includes(w.id)); f.openings = f.openings.filter((o: any) => !fora.includes(o.wallId)); f.beams = []; Object.assign(f.slabs[0], {tipo: 'tre1', dir: 'y', esp: 16}); });
    const r = K.slabs.find((x: any) => x.travamento);
    expect(r).toBeDefined(); expect(r.p.Ly).toBe(450); expect(r.travamento).toBe(1);
    expect(r.checks.find((c: any) => c.k === 'nervuras de travamento').txt).toMatch(/uma nervura transversal, no meio do vão/);
    // posicionada e dimensionada (revisor, 23/11/2026): no meio de 450 cm; 10 × 16 cm, ρ_mín·b·h = 0,24 cm² < 2Ø6,3 = 0,62
    expect(r.nervTrans.pos).toEqual([225]); expect(r.nervTrans.dd).toBe('x');
    expect(r.nervTrans.As).toBeCloseTo(2 * Math.PI * 6.3 ** 2 / 400, 9); expect(r.nervTrans.inf.txt).toBe('2Ø6,3');
    expect(K.bars.filter((b: any) => b.obs.startsWith('nervura transversal')).map((b: any) => [b.phi, b.n])).toEqual([[6.3, 2], [6.3, 1]]);
  });
});

describe('verga de concreto com o vento do pórtico', () => {
  it('cortante com ψ0 (revisor, 23/11/2026): máx(1,4·(G + Q) + 1,4·0,6·V_w; 1,4·(G + 0,5·Q) + 1,4·V_w)', () => {
    // vão 150 cm, g = 0,08 e q = 0,04 kN/cm: R_g = 6, R_q = 3 kN; V_w = 4 kN
    // Q principal: 1,4·9 + 1,4·0,6·4 = 12,6 + 3,36 = 15,96; vento principal: 1,4·(6 + 0,5·3) + 1,4·4 = 10,5 + 5,6 = 16,10
    const Pc = {fck: 25, fyk: 500, caa: 'II', grupo: 'res', cLaje: 2.5, cViga: 3, alphaF: 1.32, contMacica: true}, M = mat(Pc);
    const base = {name: 'V', L: 150, b: 14, h: 40, wg: 0.08, wq: 0.04, wSelf: 0.014, pts: [], hasWalls: true, apoio: 20};
    expect(designRCBeam(base, Pc, M).Vd).toBeCloseTo(12.6, 9);
    expect(designRCBeam({...base, vento: {M: 5, V: 4}}, Pc, M).Vd).toBeCloseTo(16.1, 9);
    // vento pequeno: a combinação com Q principal governa (V_w = 1: 12,6 + 0,84 = 13,44 contra 10,5 + 1,4 = 11,9)
    expect(designRCBeam({...base, vento: {M: 1, V: 1}}, Pc, M).Vd).toBeCloseTo(13.44, 9);
  });
  it('A_s,w = 1,4·M_w/(f_yd·0,9·d) em cima e embaixo; V_d soma 1,4·V_w', () => {
    // b = 14, h = 40, c = 3: d = 40 − 3 − 0,5 − 0,6 = 35,9 cm; M_w = 5 kN·m: A_s,w = 700/(43,478·0,9·35,9) = 0,4983 cm²
    const Pc = {fck: 25, fyk: 500, caa: 'II', grupo: 'res', cLaje: 2.5, cViga: 3, alphaF: 1.32, contMacica: true}, M = mat(Pc);
    const base = {name: 'V', L: 150, b: 14, h: 40, wg: 0.08, wq: 0, wSelf: 0.014, pts: [], hasWalls: true, apoio: 20};
    const a = designRCBeam(base, Pc, M), b = designRCBeam({...base, vento: {M: 5, V: 4}}, Pc, M);
    expect(b.vento!.As).toBeCloseTo(0.4983, 4);
    expect(b.Vd).toBeCloseTo(a.Vd + 1.4 * 4, 9);
    expect(b.top.n * Math.PI * b.top.d ** 2 / 400).toBeGreaterThanOrEqual(0.4983);
    expect(b.bars!.A).toBeGreaterThanOrEqual(0.4983);
    // M_w = 20 kN·m: A_s,w = 1,993 cm² → em cima mais que 2Ø6,3 (0,62 cm²)
    const c = designRCBeam({...base, vento: {M: 20, V: 4}}, Pc, M);
    expect(c.top.n * Math.PI * c.top.d ** 2 / 400).toBeGreaterThanOrEqual(c.vento!.As - 1e-9);
    expect(c.top.d).toBeGreaterThan(6.3);
  });
});

describe('durabilidade (Tabela 7.1)', () => {
  it('C25 em CAA III (mínimo C30): aviso', () => {
    expect(projeto(undefined, {caa: 'III', cLaje: 3.5, cViga: 4}).K.warn.some((w: string) => /classe mínima C30/.test(w))).toBe(true);
    expect(projeto().K.warn.some((w: string) => /classe mínima/.test(w))).toBe(false);
  });
});
