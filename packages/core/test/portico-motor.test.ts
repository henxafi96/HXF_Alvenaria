/**
 * Item 13 do plano Bastos: pórtico equivalente no motor (Bastos 12.4.2). Conferências de equilíbrio e do efeito nas
 * paredes e nas vergas; os valores de referência do resolvedor estão em portico.test.ts.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as N from '../src/motor/index';

const rodar = (nome: string, calc: Record<string, unknown> = {}): any => {
  const S: any = N.migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${nome}.json`, import.meta.url), 'utf8')));
  S.calc = {...S.calc, vento: true, V0: 45, ...calc};
  const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
  return (N as any).calcStructure(S, RES);
};

describe('pórtico equivalente no motor', () => {
  it('equilíbrio: em cada nível e direção, a soma das cortantes dos trechos é a força horizontal acumulada de cima', () => {
    for (const nome of ['casa-29', 'sobrado-blc39']) {
      const C = rodar(nome), T = C.porticos.trechos, Ls = C.levelsMeta;
      for (const d of ['x', 'y']) Ls.forEach((_: any, k: number) => {
        const soma = Object.entries(T).filter(([c]) => c.startsWith(`${d}|${k}|`)).reduce((a, [, v]: any) => a + v.Vs, 0);
        const F = Ls.slice(k).reduce((a: number, L: any) => a + (d === 'x' ? L.Fx : L.Fy), 0);
        expect(Math.abs(soma), `${nome} ${d} nível ${k}`).toBeCloseTo(F, 6);
      });
    }
  });
  it('força normal só nos trechos de paredes com aberturas (efeito de pórtico); paredes cheias: N = 0', () => {
    const C = rodar('sobrado-blc39'), T = C.porticos.trechos;
    expect((T['x|0|' + C.levels[0].rows.find((r: any) => r.p.name === 'P1·1').p.key] as any).N).toBeGreaterThan(1);
    expect((T['y|0|' + C.levels[0].rows.find((r: any) => r.p.name === 'P2').p.key] as any).N).toBeCloseTo(0, 6);
  });
  it('paredes usam V, M e N do pórtico; vergas somam o vento (M_d nunca menor) e dizem como resistem ao momento negativo', () => {
    const C = rodar('sobrado-blc39'), C0 = rodar('sobrado-blc39', {porticos: false});
    expect(C0.porticos).toBeUndefined();
    const rows = C.levels.flatMap((L: any) => L.rows).filter((r: any) => r.plano);
    expect(rows.every((r: any) => r.plano.portico)).toBe(true);
    const vs = C.vergas.filter((v: any) => !v.concreto && v.rec.vento);
    expect(vs.length).toBeGreaterThan(0);
    for (const v of vs) {
      const v0 = C0.vergas.find((x: any) => x.o.id === v.o.id && x.floor.id === v.floor.id);
      if (v0.rec.n === v.rec.n) expect(v.rec.Md).toBeGreaterThanOrEqual(v0.rec.Md - 1e-9);
      expect(['alvenaria', 'cinta', 'barra']).toContain(v.rec.vento.sup.modo);
    }
  });
});
