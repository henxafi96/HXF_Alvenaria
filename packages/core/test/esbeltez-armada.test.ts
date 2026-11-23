/**
 * Esbeltez máxima (NBR 16868-1:2020; Bastos, Tabela 20), decisão do revisor de 23/11/2026:
 * λ = h_ef/t ≤ 24 na alvenaria não armada e ≤ 30 no trecho com armadura vertical de cálculo. Trecho com 24 < λ ≤ 30 sem
 * armadura de cálculo passa a armado com a mínima do 12.2 (0,10 %·t por metro).
 * Valores de referência: 360/14 = 25,71 (entre 24 e 30).
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {armaduraMinimaParede, esbeltezMaxima} from '../src';
import * as N from '../src/motor/index';

describe('esbeltezMaxima', () => {
  it('não armada 24; armada 30; casa térrea de 9 cm 30', () => {
    expect(esbeltezMaxima({})).toBe(24);
    expect(esbeltezMaxima({armada: true})).toBe(30);
    expect(esbeltezMaxima({terrea9: true})).toBe(30);
  });
  it('mínima do 12.2: 0,10 %·t·100 → t = 14: 1,40 cm²/m; t = 19: 1,90 cm²/m', () => {
    expect(armaduraMinimaParede(14)).toBeCloseTo(1.4, 12); expect(armaduraMinimaParede(19)).toBeCloseTo(1.9, 12);
  });
});

describe('no motor: sobrado com pé-direito de 360 cm (λ = 360/14 = 25,7 nos trechos sem travamento lateral)', () => {
  const rodar = (calc: Record<string, unknown>): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, ...calc};
    for (const s of S.floors[0].slabs) s.level = 360;
    for (const w of S.floors[0].walls) w.h = 360;
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return (N as any).calcStructure(S, RES).levels[0].rows.filter((r: any) => r.lam > 24);
  };
  const esb = (r: any) => r.checks.find((c: any) => c.k === 'esbeltez');
  it('vento V0 = 45 m/s: os trechos pedem armadura vertical de flexão e passam com λ = 25,7 ≤ 30', () => {
    const rs = rodar({V0: 45});
    expect(rs.length).toBeGreaterThan(0);
    for (const r of rs) {
      expect(r.lam).toBeCloseTo(360 / 14, 9);
      expect(r.checks.some((c: any) => c.k === 'tração (vento fora do plano)' && c.arm)).toBe(true);
      expect(esb(r).ok).toBe(true); expect(esb(r).txt).toMatch(/≤ 30 \(alvenaria armada/);
    }
  });
  it('vento V0 = 35 m/s: sem armadura vertical de cálculo, o trecho passa a armado com a mínima do 12.2 (0,10 %·14·100 = 1,40 cm²/m → Ø10 a cada 55 cm)', () => {
    // Ø10: 0,785 cm² / 1,40 cm²/m = 56,1 cm → 55 cm (múltiplo de 5); Ø8 daria 35,9 cm, abaixo de 40 cm
    const rs = rodar({V0: 35}); expect(rs.length).toBeGreaterThan(0);
    for (const r of rs) {
      expect(r.checks.some((c: any) => c.k === 'tração (vento fora do plano)' && c.arm)).toBe(false);
      expect(esb(r).ok).toBe(true); expect(esb(r).arm).toBe(true);
      expect(r.armEsbeltez).toMatchObject({sp: 55, barra: 'Ø10 a cada 55 cm'}); expect(r.armEsbeltez.AsM).toBeCloseTo(1.4, 12);
      expect(r.foraBar).toBe('Ø10 a cada 55 cm'); expect(esb(r).txt).toMatch(/mínima do 12\.2/);
    }
  });
  it('chave desligada (0.11.0): 24 mesmo no trecho armado', () => {
    for (const r of rodar({V0: 45, esbeltezArmada: false})) expect(esb(r).ok).toBe(false);
  });
});
