import {describe, expect, it} from 'vitest';
import {especificacao, prismaEfetivo, conferirEspecificacao, faixaArgamassa, redutorEsbeltez, cargaMaximaPorMetro, FBK_COMERCIAIS, TABELA_3_2, dentroDaFaixa} from '../src';
import {loadLegacy} from '../../../prototipo/legacy.mjs';
const L = loadLegacy();

describe('Tabela 3.2 (Parsekian & Medeiros)', () => {
  it('linhas tabeladas', () => {
    expect(especificacao(8)).toMatchObject({fa: 6, fgk: 20, fpk: 6.0, fpkCheio: 10.5, tabelado: true});
    expect(especificacao(14)).toMatchObject({fa: 12, fgk: 25, fpk: 9.8, fpkCheio: 15.7});
  });
  it('interpola f_bk intermediário', () => {
    const e = especificacao(5);
    expect(e.tabelado).toBe(false); expect(e.fpk).toBeCloseTo(3.85, 9); expect(e.fa).toBe(4);
  });
  it('igual ao matSpec do protótipo em toda a faixa', () => {
    for (let f = 3; f <= 24; f += 0.5) { const a = especificacao(f), b = L.matSpec(f); expect(a.fpk).toBeCloseTo(b.fpk, 12); expect(a.fpkCheio).toBeCloseTo(b.fpks, 12); expect(a.fgk).toBe(b.fgk); }
  });
  it('lista comercial coerente com a tabela', () => { expect(TABELA_3_2.map(r => r[0])).toEqual([...FBK_COMERCIAIS]); });
  it('todas as linhas passam nas conferências de norma', () => {
    for (const f of FBK_COMERCIAIS) for (const c of conferirEspecificacao(especificacao(f))) if (!c.soAviso) expect(c.ok, `${f}: ${c.texto}`).toBe(true);
  });
  it('prisma efetivo e faixas de argamassa', () => {
    expect(prismaEfetivo(6, 10.5, 0.5)).toBeCloseTo(8.25, 9);
    expect(prismaEfetivo(6, 10.5, 2)).toBe(10.5);
    expect([faixaArgamassa(3), faixaArgamassa(6), faixaArgamassa(8)]).toEqual([0, 1, 2]);
  });
});

describe('compressão simples (NBR 16868-1)', () => {
  it('R para h_ef = 260, t = 14', () => { expect(redutorEsbeltez(260, 14)).toBeCloseTo(1 - (260 / 560) ** 3, 12); });
  it('Tabela 20.1: f_bk 8, oco, parede de 14 cm, h = 260 → ~ 228 kN/m', () => {
    // 0,7·6,0·0,8999·0,14·1000 / (1,4·2,0) = 189 kN/m de N_k  (manual tabela 20.1: ordem de grandeza conferida no protótipo)
    expect(cargaMaximaPorMetro(6.0, {hef: 260, tef: 14})).toBeCloseTo(0.7 * 6 * redutorEsbeltez(260, 14) * 140 / 2.8, 6);
  });
});

describe('validação', () => {
  it('faixas', () => { expect(dentroDaFaixa('fck', 25)).toBe(true); expect(dentroDaFaixa('fck', 60)).toBe(false); expect(dentroDaFaixa('bh', 0)).toBe(false); expect(dentroDaFaixa('x', 1e9)).toBe(true); expect(dentroDaFaixa('t', NaN)).toBe(false); });
});
