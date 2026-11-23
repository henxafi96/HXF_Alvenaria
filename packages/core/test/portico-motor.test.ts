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
      // faixa inteira (revisor, 22/11/2026): a verga segue com o M_d das cargas verticais e a barra cobre o tirante do vento
      const v0 = C0.vergas.find((x: any) => x.o.id === v.o.id && x.floor.id === v.floor.id), b = v.rec.r.ok ? v.rec.r : v.rec.alt;
      if (v0.rec.n === v.rec.n) expect(v.rec.Md).toBeCloseTo(v0.rec.Md, 9);
      expect(b.AsVento).toBeGreaterThan(0); expect(b.sol.A).toBeGreaterThanOrEqual(b.AsVento - 1e-9);
      // tirante: T = γq·M_k/z (combinação com o vento principal), z = 0,9·d (d = faixa − cobrimento) ou, na faixa que é
      // viga-parede (vão efetivo/altura < 3, item 15), z = 2/3·h ≤ 0,7 do vão livre
      const z = v.rec.vento.vigaParede ? Math.min(2 / 3 * v.rec.vento.faixa, 0.7 * v.o.w) : 0.9 * (v.rec.vento.faixa - C.P.cob);
      expect(!!v.rec.vento.vigaParede).toBe(v.rec.lef * 100 / v.rec.vento.faixa < 3);
      expect(v.rec.vento.T).toBeCloseTo(1.4 * v.rec.vento.M * 100 / z, 9);
      expect(['alvenaria', 'cinta', 'barra']).toContain(v.rec.vento.sup.modo);
    }
  });
});

describe('segunda rodada com a rigidez de cada trecho (revisor, 22/11/2026)', () => {
  it('sem graute: duas rodadas e o mesmo resultado; com trechos grauteados a rigidez deles muda o rateio', () => {
    expect(rodar('sobrado-blc39').rodadasPortico).toBe(2);
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 100, cat: 'I', classe: 'C', cp: 1.5, matLv: {[S.floors[0].id + '#0']: {fbk: 4}}};
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    const C: any = (N as any).calcStructure(S, RES);
    expect(C.rodadasPortico).toBeGreaterThanOrEqual(2);
    expect(C.levels[0].rows.some((r: any) => r.graute)).toBe(true);
    expect(C.P._Eporticos).toBeUndefined();
    // E relativo por trecho: o grauteado tem o prisma efetivo maior que o oco
    const ef = C.levels[0].rows.map((r: any) => r.fpkEf); expect(Math.max(...ef)).toBeGreaterThan(Math.min(...ef));
  });
});

describe('número máximo de rodadas (revisor, 23/11/2026)', () => {
  const alto = (calc: Record<string, unknown>, rep: number): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, vento: true, V0: 45, ...calc};
    S.floors[S.floors.length - 1].repeat = rep;
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    return (N as any).calcStructure(S, RES);
  };
  it('padrão 3; o usuário escolhe entre 2 e 10; aviso com o máximo escolhido quando o graute ainda muda', () => {
    // sem o peso do graute (com ele, o prédio de 11 pavimentos já converge na 3ª rodada)
    const r6 = alto({pesoGraute: false}, 10);   // 11 pavimentos: converge na 4ª rodada
    expect(r6.rodadasPortico).toBe(3);
    expect(r6.warnings.some((w: string) => /ainda mudou na rodada 3 \(máximo das premissas: 3\)/.test(w))).toBe(true);
    const r10 = alto({rodadasPorticoMax: 10, pesoGraute: false}, 10);
    expect(r10.rodadasPortico).toBe(4); expect(r10.warnings.some((w: string) => /Pórtico equivalente/.test(w))).toBe(false);
    expect(alto({rodadasPorticoMax: 1, pesoGraute: false}, 10).rodadasPortico).toBe(2);   // mínimo 2
  });
  it('última rodada sem tirar graute (revisor, 23/11/2026): o ciclo do prédio de 15 pavimentos converge', () => {
    // antes: o graute alternava entre duas soluções até a 10ª rodada; agora, detectado o ciclo, a rodada seguinte mantém
    // a união das duas soluções e a rigidez assumida bate com a calculada
    const r = alto({rodadasPorticoMax: 10}, 14);
    expect(r.rodadasPortico).toBeLessThan(10);
    expect(r.warnings.some((w: string) => /graute da rodada anterior foi mantido .* alternava entre duas soluções/.test(w))).toBe(true);
    expect(r.warnings.some((w: string) => /ainda mudou/.test(w))).toBe(false);
    const mant = r.levels.flatMap((lv: any) => lv.rows.filter((x: any) => x.grauteMantido));
    expect(mant.length).toBeGreaterThan(0); expect(mant.every((x: any) => x.graute > 0)).toBe(true);
  });
});
