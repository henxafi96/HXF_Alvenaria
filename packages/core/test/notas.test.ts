/* Notas de projeto e tabela de pinos de dobramento (NBR 6118, Tabelas 9.1 e 9.2). */
import {describe, expect, it} from 'vitest';
import {pinoDobramento, tabelaPinos, notasDeProjeto, DURABILIDADE} from '../src';

describe('pinos de dobramento', () => {
  it('estribos (Tabela 9.2): φ ≤ 10 → 3φ: Ø5 → 15, Ø6,3 → 19 (18,9), Ø8 → 24, Ø10 → 30', () => {
    expect([5, 6.3, 8, 10].map(d => pinoDobramento(d, d === 5 ? 'CA-60' : 'CA-50', 'estribo'))).toEqual([15, 19, 24, 30]);
  });
  it('estribos de 12,5 a 16 em CA-50 → 5φ; ≥ 20 → 8φ', () => {
    expect(pinoDobramento(12.5, 'CA-50', 'estribo')).toBe(63); expect(pinoDobramento(20, 'CA-50', 'estribo')).toBe(160);
  });
  it('ganchos CA-50 (Tabela 9.1): φ < 20 → 5φ (Ø10 → 50, Ø12,5 → 63, Ø16 → 80); φ ≥ 20 → 8φ (Ø20 → 160, Ø25 → 200); CA-60 → 6φ', () => {
    expect([10, 12.5, 16, 20, 25].map(d => pinoDobramento(d, 'CA-50', 'gancho'))).toEqual([50, 63, 80, 160, 200]);
    expect(pinoDobramento(5, 'CA-60', 'gancho')).toBe(30);
  });
  it('tabela: estribos de Ø5 a Ø10 e ganchos de Ø6,3 a Ø25', () => {
    const t = tabelaPinos();
    expect(t[0]).toEqual(['Tipo', 'Bitola', 'Ø do pino']);
    expect(t[1]).toEqual(['Estribos', '5 mm', '15 mm']);
    expect(t.filter(l => l[1] === '10 mm').map(l => l[2])).toEqual(['30 mm', '50 mm']);
  });
});

describe('notas de projeto', () => {
  const S = {config: {system: 'concreto'}, conc: {fck: 30, caa: 'I', cLaje: 2, cViga: 2.5}, fund: {cob: 3, tipo: 'radier', els: {radiers: [{}]}}};
  const alv = {levels: [{name: 'Térreo', spec: {fbk: 6, fa: 6, fgk: 15}}, {name: 'Superior', spec: {fbk: 6, fa: 6, fgk: 15}}]};
  it('concreto com a/c e consumo da classe de agressividade (CAA I: 0,65 e 260 kg/m³)', () => {
    expect(DURABILIDADE.I).toEqual({ac: 0.65, classe: 'C20', consumo: 260});
    expect(notasDeProjeto(S, alv)[0]).toContain('f_ck) mínima de 30 MPa (C30), relação água/cimento máxima de 0,65 e consumo mínimo de cimento de 260 kg/m³');
  });
  it('graute, blocos iguais nos pavimentos, cobrimentos em mm, radier e notas adicionais', () => {
    const n = notasDeProjeto(S, alv, 'Nota do escritório\n\n');
    expect(n[1]).toContain('(f_gk) mínima de 15 MPa');
    expect(n[2]).toContain('f_bk ≥ 6 MPa, argamassa f_a ≥ 6 MPa');
    expect(n.some(x => x.includes('30 mm na fundação, 25 mm em vigas e pilares e 20 mm em lajes'))).toBe(true);
    expect(n.some(x => x.startsWith('Base do radier'))).toBe(true);
    expect(n[n.length - 1]).toBe('Nota do escritório');
  });
  it('f_bk diferente por pavimento aparece pavimento a pavimento', () => {
    const n = notasDeProjeto(S, {levels: [{name: 'Térreo', spec: {fbk: 8, fa: 6, fgk: 20}}, {name: 'Superior', spec: {fbk: 4, fa: 4, fgk: 15}}]});
    expect(n[1]).toContain('20 MPa');
    expect(n[2]).toContain('por pavimento — Térreo: f_bk ≥ 8 MPa');
  });
});

describe('notas da NBR 6122:2022 (fundações)', () => {
  const base = {config: {system: 'bloco'}};
  it('sapatas: lastro de 5 cm e profundidade mínima de 1,5 m nas divisas (7.7.2); estacas: armadura de ligação', () => {
    const sap = notasDeProjeto({...base, fund: {tipo: 'sapata', els: {sapatas: [{}]}}}, null).join('\n');
    expect(sap).toMatch(/lastro de concreto magro com espessura mínima de 5 cm/); expect(sap).toMatch(/1,5 m.*7\.7\.2/); expect(sap).toMatch(/NBR 6122:2022/);
    const est = notasDeProjeto({...base, fund: {tipo: 'estaca', els: {blocos: [{}]}}}, null).join('\n');
    expect(est).toMatch(/armadura de ligação/); expect(est).not.toMatch(/7\.7\.2/);
  });
  it('chave nbr2026 = false: sem as notas novas e com a NBR 6122:2019', () => {
    const t = notasDeProjeto({...base, conc: {nbr2026: false}, fund: {tipo: 'sapata', els: {sapatas: [{}]}}}, null).join('\n');
    expect(t).not.toMatch(/lastro de concreto magro/); expect(t).toMatch(/NBR 6122:2019/);
  });
});
