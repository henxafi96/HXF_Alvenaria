/**
 * Lote 4, item 12 do plano Bastos: combinações últimas (NBR 16868-1, 8.9.8, Tabelas 6 e 7).
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {coeficientes, tipoDeEdificacao} from '../src';
import * as N from '../src/motor/index';

describe('Tabelas 6 e 7', () => {
  it('tipo 2: γ_g = γ_q = 1,4; tipo 1: 1,35 e 1,5; favorável 0,9', () => {
    expect(coeficientes(2)).toMatchObject({gG: 1.4, gQ: 1.4, gGfav: 0.9, psiQ: 0.5, psiW: 0.6});
    expect(coeficientes(1)).toMatchObject({gG: 1.35, gQ: 1.5, gGfav: 0.9});
  });
  it('ψ0 das cargas acidentais: residencial 0,5, comercial 0,7, garagens 0,8', () => {
    expect(coeficientes(2, 'com').psiQ).toBe(0.7); expect(coeficientes(2, 'gar').psiQ).toBe(0.8); expect(coeficientes(2, 'xx').psiQ).toBe(0.5);
  });
  it('tipo pela carga acidental: acima de 5 kN/m² é tipo 1; o informado prevalece', () => {
    expect(tipoDeEdificacao(5)).toBe(2); expect(tipoDeEdificacao(5.01)).toBe(1); expect(tipoDeEdificacao(1.5, 1)).toBe(1); expect(tipoDeEdificacao(6, 2)).toBe(2);
  });
});

describe('no motor (sobrado-blc39)', () => {
  const rodar = (calc: Record<string, unknown> = {}, conc: Record<string, unknown> = {}, slabQ?: number): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 45, ...calc}; S.conc = {...(S.conc || {}), ...conc};
    if (slabQ != null) S.floors[0].slabs[0].q = slabQ;
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return (N as any).calcStructure(S, RES);
  };
  it('residencial: tipo 2, mesmos coeficientes da 0.11.0 nas cargas verticais (σ_d igual)', () => {
    const a = rodar(), b = rodar({combinacoesNbr: false});
    expect(a.coef).toMatchObject({tipo: 2, gG: 1.4, gQ: 1.4, psiQ: 0.5});
    a.levels.forEach((L: any, i: number) => L.rows.forEach((r: any, j: number) => expect(r.sd).toBeCloseTo(b.levels[i].rows[j].sd, 12)));
  });
  it('laje com 6 kN/m²: tipo 1 automático; σ_d = (1,35·G + 1,5·Q)/t', () => {
    const C = rodar({}, {}, 6), r = C.levels[0].rows[0];
    expect(C.coef.tipo).toBe(1);
    expect(r.sd).toBeCloseTo((1.35 * r.nG + 1.5 * r.nQ) / r.p.t / 1000, 12);
  });
  it('tipo 1 informado na premissa (texto "1")', () => { expect(rodar({tipoEdificacao: '1'}).coef.tipo).toBe(1); });
  it('comercial: ψ0 = 0,7 aumenta a compressão com o vento principal; no plano entra também a acidental principal', () => {
    const res = rodar(), com = rodar({}, {grupo: 'com'});
    expect(com.coef.psiQ).toBe(0.7);
    let maior = 0;
    res.levels.forEach((L: any, i: number) => L.rows.forEach((r: any, j: number) => {
      const q = com.levels[i].rows[j]; if (!r.plano || !q.plano) return;
      expect(q.plano.sc).toBeGreaterThanOrEqual(r.plano.sc - 1e-12); if (q.plano.sc > r.plano.sc + 1e-9) maior++;
    }));
    expect(maior).toBeGreaterThan(0);
  });
});
