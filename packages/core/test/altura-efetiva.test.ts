/**
 * Lote 4, item 11 do plano Bastos: altura efetiva com travamento lateral (NBR 16868-1, 9.4.1 b).
 * Valores de referência: contas à mão abaixo.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {alturaEfetiva, comprimentoMinimoTravamento} from '../src';
import * as N from '../src/motor/index';

describe('h_e = min(α_v·h; 0,7·√(α_v·h·α_h·ℓ))', () => {
  it('sem travamento lateral: h_e = α_v·h', () => { expect(alturaEfetiva(280, {alfaV: 1})).toBe(280); expect(alturaEfetiva(280, {alfaV: 2})).toBe(560); });
  it('travada nas duas pontas, ℓ = 469: 0,7·√(280·469) = 253,7 cm', () => {
    expect(alturaEfetiva(280, {alfaV: 1, alfaH: 1, l: 469})).toBeCloseTo(0.7 * Math.sqrt(280 * 469), 9);
    expect(alturaEfetiva(280, {alfaV: 1, alfaH: 1, l: 469})).toBeCloseTo(253.7, 1);
  });
  it('travada numa ponta, ℓ = 59: 0,7·√(280·2,5·59) = 142,3 cm', () => { expect(alturaEfetiva(280, {alfaV: 1, alfaH: 2.5, l: 59})).toBeCloseTo(142.26, 2); });
  it('painel longo: limitada a α_v·h (ℓ ≥ h/0,49 com α_h = 1)', () => { expect(alturaEfetiva(280, {alfaV: 1, alfaH: 1, l: 600})).toBe(280); });
  it('parede de travamento: h/5 e pelo menos t', () => { expect(comprimentoMinimoTravamento(280, 14)).toBe(56); expect(comprimentoMinimoTravamento(50, 14)).toBe(14); });
});

describe('no motor (sobrado-blc39, térreo)', () => {
  const rodar = (calc: Record<string, unknown> = {}): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, ...calc};
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return (N as any).calcStructure(S, RES);
  };
  it('P2 (4,69 m entre paredes de travamento): h_e = 253,7 cm, λ = 18,1; trechos entre aberturas sem travamento: h_e = h', () => {
    const L = rodar().levels[0], p2 = L.rows.find((r: any) => r.p.name === 'P2');
    expect(p2.travadas).toBe(2); expect(p2.he * 100).toBeCloseTo(0.7 * Math.sqrt(280 * 469), 0); expect(p2.lam).toBeCloseTo(18.1, 1);
    expect(p2.checks.find((c: any) => c.k === 'esbeltez').txt).toMatch(/h_e = 0,7·√/);
    const livre = L.rows.find((r: any) => r.p.name === 'P1·2'); expect(livre.he).toBeUndefined(); expect(livre.lam).toBeCloseTo(20, 9);
  });
  it('hipótese conservadora (revisor, 22/11/2026): trecho com uma ponta em abertura fica com h_e = h', () => {
    const L = rodar().levels[0];
    for (const r of L.rows) if (r.he != null) expect(r.travadas).toBe(2);
    const umaPonta = L.rows.find((r: any) => r.p.name === 'P1·1'); expect(umaPonta.he).toBeUndefined(); expect(umaPonta.lam).toBeCloseTo(20, 9);
  });
  it('f_pk necessário nunca aumenta; desligado volta a h_e = h', () => {
    const a = rodar({alturaEfetivaLateral: false}).levels, b = rodar().levels;
    a.forEach((L: any, i: number) => L.rows.forEach((r: any, j: number) => { expect(b[i].rows[j].fpkReq).toBeLessThanOrEqual(r.fpkReq + 1e-9); expect(r.he).toBeUndefined(); }));
  });
});

describe('travamento da parede de travamento (9.4.1, revisor 22/11/2026)', () => {
  it('escada-patamar: P2 sem laje nem viga de respaldo no topo não trava P1 e P3, com aviso', () => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/escada-patamar.json', import.meta.url), 'utf8')));
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    const C: any = (N as any).calcStructure(S, RES);
    const av = C.warnings.filter((w: string) => /não trava .* na altura efetiva/.test(w));
    expect(av).toHaveLength(2); expect(av[0]).toMatch(/^P2 não trava P1/);
    const p2 = RES[S.floors[0].id].lines.find((l: any) => l.label === 'P2');
    expect(p2.sup.some((x: any) => Math.abs(x.s.level - p2.top) <= 1)).toBe(false);
  });
});
