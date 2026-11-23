/**
 * Lote 4, item 10 do plano Bastos: forças concentradas (NBR 16868-1, 11.2.4 e Figura 6; Bastos 10.3).
 * Valores de referência: contas à mão abaixo.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {verificarCargaConcentrada} from '../src';
import * as N from '../src/motor/index';

describe('σ_d ≤ 1,2·k·f_pk/γm (11.2.4)', () => {
  const base = {Rd: 14, b: 14, t: 14, sigma0: 0, fpk: 6.4, gamaM: 2, grauteado: true, extensao: 15.5};
  it('viga 14 cm sobre parede de 14, coxim de 45 cm: A1 = 196, A2 = (14 + 2·15,5)·14 = 630, k = √3,214 = 1,793', () => {
    // σ_c = 14/196·10 = 0,714 MPa; limite = 1,2·1,793·6,4/2 = 6,885 MPa
    const r = verificarCargaConcentrada(base);
    expect(r.A1).toBe(196); expect(r.A2).toBe(630); expect(r.k).toBeCloseTo(Math.sqrt(630 / 196), 12); expect(r.k).toBeCloseTo(1.793, 3);
    expect(r.sc).toBeCloseTo(0.714, 3); expect(r.lim).toBeCloseTo(6.885, 3); expect(r.ok).toBe(true);
  });
  it('k limitado a 2,0', () => { expect(verificarCargaConcentrada({...base, extensao: 100}).k).toBe(2); });
  it('tensão prévia: σ_d = contato + prévia; contato < 80 % de σ_d → k = 1', () => {
    // contato 0,714, prévia 0,5: 0,714 < 0,8·1,214 = 0,971 → k = 1, limite 1,2·6,4/2 = 3,84
    const r = verificarCargaConcentrada({...base, sigma0: 0.5});
    expect(r.sd).toBeCloseTo(1.214, 3); expect(r.k).toBe(1); expect(r.lim).toBeCloseTo(3.84, 12);
    // prévia pequena (0,1): 0,714 ≥ 0,8·0,814 → k = 1,793
    expect(verificarCargaConcentrada({...base, sigma0: 0.1}).k).toBeCloseTo(1.793, 3);
  });
  it('alvenaria não grauteada: k = 1; contato menor que 50 mm: limite f_d', () => {
    expect(verificarCargaConcentrada({...base, grauteado: false}).k).toBe(1);
    expect(verificarCargaConcentrada({...base, b: 4, fd: 2.24}).lim).toBe(2.24);
  });
});

describe('no motor (escada-patamar, viga VP1 apoiada em P5 e P2)', () => {
  const rodar = (calc: Record<string, unknown> = {}): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/escada-patamar.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, ...calc};
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return (N as any).calcStructure(S, RES);
  };
  it('σ_d soma a tensão prévia da parede; k pela Figura 6; com a chave desligada volta a 1,2·f_pk*/γm', () => {
    const novo = rodar().coxins, velho = rodar({concentradaNbr: false}).coxins;
    expect(novo.length).toBe(2);
    for (const [i, c] of novo.entries()) {
      expect(c.sd).toBeCloseTo(c.sc + c.sigma0, 12); expect(c.sd).toBeGreaterThanOrEqual(velho[i].sd - 1e-12);
      expect(c.k).toBeGreaterThanOrEqual(1); expect(c.k).toBeLessThanOrEqual(2);
      expect(c.lim).toBeCloseTo(velho[i].lim * c.k, 9);
    }
    expect(novo.some((c: any) => c.sigma0 > 0)).toBe(true);
    // tensão prévia: média no comprimento do coxim (45 cm), sem a própria reação: VP1 em P5 ≈ 0,096 MPa
    expect(novo.find((c: any) => c.line === 'P5').sigma0).toBeCloseTo(0.096, 3);
  });
});
