/**
 * Cisalhamento armado no motor (NBR 16868-1, 11.4.3; plano Bastos, lote 1). Os valores de referência das fórmulas
 * estão em bastos-exemplos.test.ts; aqui, o efeito nos projetos de exemplo.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as N from '../src/motor/index';
import {acoDasParedes} from '../src/exportacao/entregaveis';

const rodarTudo = (nome: string, calc: Record<string, unknown> = {}): any => {
  const S: any = N.migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${nome}.json`, import.meta.url), 'utf8')));
  S.calc = {...(S.calc || {}), ...calc};
  const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
  return {S, RES, C: (N as any).calcStructure(S, RES)};
};
const rodar = (nome: string, calc: Record<string, unknown> = {}): any => rodarTudo(nome, calc).C;
const vergas = (C: any) => C.vergas.filter((v: any) => !v.concreto && !v.viaViga);

describe('vergas de alvenaria armada', () => {
  it('2 fiadas sempre com estribo de um ramo, no passo dos furos ou na metade dele (s ≤ d/2)', () => {
    for (const [nome, s] of [['casa-29', 15], ['sobrado-blc39', 10]] as const) {
      const duas = vergas(rodar(nome)).filter((v: any) => v.rec.n >= 2);
      expect(duas.length, nome).toBeGreaterThan(0);
      for (const v of duas) {
        expect(v.rec.r.ok).toBe(true); expect(v.rec.r.est.s).toBe(s); expect(v.rec.r.est.s).toBeLessThanOrEqual(v.rec.r.cis.sMax);
        expect(v.rec.r.est.asw).toBeGreaterThanOrEqual(v.rec.r.est.aswNec - 1e-12); expect(v.rec.r.est.aco).toBe('CA-60');
      }
    }
  });
  it('1 fiada com τ_vd > f_vd na barra mínima: mais A_s no lugar de subir para 2 fiadas (Bastos 10.5.4, ex. 2)', () => {
    const novo = vergas(rodar('casa-29')), velho = vergas(rodar('casa-29', {cisalhamentoArmado: false}));
    const p6 = (L: any[]) => L.find((v: any) => v.name.startsWith('P 76×220'));
    expect(p6(velho).rec.n).toBe(2); expect(p6(novo).rec.n).toBe(1);
    expect(p6(novo).rec.r.sol.txt).toBe('2Ø8 CA-50'); expect(p6(novo).rec.r.tau).toBeLessThanOrEqual(p6(novo).rec.r.fvd + 1e-9);
    for (const v of novo.filter((x: any) => x.rec.n === 1)) { expect(v.rec.r.est).toBeUndefined(); for (const m of v.rec.r.sol.txt.matchAll(/Ø([\d,]+)/g)) expect(parseFloat(m[1]!.replace(',', '.'))).toBeLessThanOrEqual(12.5); }
  });
});

describe('paredes de contraventamento: armadura horizontal de cisalhamento', () => {
  const linhas = (C: any) => C.levels.flatMap((L: any) => L.rows).filter((r: any) => r.plano?.cis);
  it('vento baixo: nenhuma parede precisa', () => { expect(linhas(rodar('sobrado-blc39'))).toHaveLength(0); });
  it('vento de 120 m/s (caso de teste): canaleta armada a cada 3 fiadas (s = 60 cm), com aviso de detalhamento', () => {
    const C = rodar('sobrado-blc39', {vento: true, V0: 120, cat: 'I', classe: 'C', cp: 1.5}), L = linhas(C);
    expect(L.length).toBeGreaterThan(0);
    for (const r of L) {
      const c = r.checks.find((x: any) => x.k === 'cisalhamento');
      expect(c.ok).toBe(true); expect(c.arm).toBe(true);
      expect(r.plano.hor.s).toBeLessThanOrEqual(60); expect(r.plano.hor.asw).toBeGreaterThanOrEqual(r.plano.hor.aswNec - 1e-12);
      expect(r.plano.cis.Vs).toBeCloseTo(1.4 * r.plano.V - r.plano.cis.Va, 9);
    }
    expect(C.warnings.some((w: string) => w.includes('cisalhamento no plano pede armadura horizontal'))).toBe(true);
  });
  it('V_s acima de 0,4·b·d·√f_pk/γm reprova', () => {
    const L = linhas(rodar('sobrado-blc39', {vento: true, V0: 160, cat: 'I', classe: 'C', cp: 1.5}));
    expect(L.some((r: any) => !r.checks.find((x: any) => x.k === 'cisalhamento').ok && /0,4·b·d·√f_pk/.test(r.checks.find((x: any) => x.k === 'cisalhamento').txt))).toBe(true);
  });
});

describe('quadro de ferros e notas da modulação', () => {
  it('estribos das vergas de 2 fiadas entram no quadro (CA-60 no Ø5) e na nota da parede', () => {
    const {S, RES, C} = rodarTudo('casa-29'), aco = acoDasParedes({S, pag: RES, alv: C});
    const todas = [...aco.values()], linhas = todas.flatMap(a => a.linhas).filter(l => l.obs.startsWith('estribo'));
    const duas = vergas(C).filter((v: any) => v.rec.n >= 2);
    // um estribo a cada s no vão livre, mais um
    const esperado = duas.reduce((t: number, v: any) => t + (Math.floor(v.o.w / v.rec.r.est.s) + 1) * (v.floor.repeat ?? 1), 0);
    expect(linhas.reduce((t, l) => t + l.n, 0)).toBe(esperado);
    for (const l of linhas) { expect(l.phi).toBe(5); expect(l.aco).toBe('CA-60'); expect(l.comp).toBe(39 - 3 + 10); }
    expect(todas.flatMap(a => a.notas).filter(n => /estribo Ø5 c\/15 \(1 ramo\)/.test(n ?? ""))).toHaveLength(duas.length);
  });
});
