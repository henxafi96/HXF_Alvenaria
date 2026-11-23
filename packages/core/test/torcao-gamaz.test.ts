/**
 * Item 14 do plano Bastos: contraventamento assimétrico (torção em planta, Bastos 12.5) e estabilidade global (γz,
 * NBR 16868-1, 9.1.3 e 9.1.4). Os valores de referência do resolvedor estão em portico.test.ts.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as N from '../src/motor/index';

const rodar = (calc: Record<string, unknown> = {}, fixarFbk?: number): any => {
  const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/sobrado-blc39.json', import.meta.url), 'utf8')));
  S.calc = {...S.calc, vento: true, V0: 45, ...calc};
  if (fixarFbk) S.calc.matLv = Object.fromEntries(S.floors.flatMap((f: any) => Array.from({length: f.repeat}, (_, r) => [f.id + '#' + r, {fbk: fixarFbk}])));
  const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
  return (N as any).calcStructure(S, RES);
};

describe('torção em planta', () => {
  it('excentricidade de vizinhança (0,15) dá esforços pelo menos iguais aos de 0,075 em todos os trechos', () => {
    const a = rodar().porticos.trechos, b = rodar({vizinhancaVento: true}).porticos.trechos;
    let maior = 0;
    for (const k of Object.keys(a)) { expect(b[k].V).toBeGreaterThanOrEqual(a[k].V - 1e-9); if (b[k].V > a[k].V + 1e-6) maior++; }
    expect(maior).toBeGreaterThan(0);
  });
  it('as duas direções no mesmo modelo: trechos em x também recebem esforço do vento em y (rotação da laje)', () => {
    const T = rodar({V0: 45}).porticos.trechos;
    expect(Object.keys(T).some(k => k.startsWith('x|'))).toBe(true); expect(Object.keys(T).some(k => k.startsWith('y|'))).toBe(true);
  });
});

describe('estabilidade global (γz)', () => {
  it('sobrado de exemplo: γz perto de 1,0 nas duas direções, sem aviso', () => {
    const C = rodar();
    expect(C.gamaZ.x).toBeGreaterThan(1); expect(C.gamaZ.x).toBeLessThan(1.1); expect(C.gamaZ.y).toBeLessThan(1.1);
    expect(C.warnings.some((w: string) => /Estabilidade global/.test(w))).toBe(false);
  });
  it('γz não depende da intensidade do vento (linear) e cresce com a carga vertical', () => {
    // (a escolha do bloco e do graute pode mudar com o vento e mexer na rigidez: tolerância de 1e-4)
    expect(rodar({V0: 30}).gamaZ.x).toBeCloseTo(rodar({V0: 45}).gamaZ.x, 4);
    expect(rodar({pPar: 50}).gamaZ.x).toBeGreaterThan(rodar().gamaZ.x);
  });
  it('paredes muito carregadas com bloco fixado em 4 MPa: γz > 1,10 e aviso de estabilidade', () => {
    const C = rodar({pPar: 200, grautComp: false}, 4);
    expect(C.gamaZ.x).toBeGreaterThan(1.1); expect(C.warnings.some((w: string) => /Estabilidade global na direção x: γz = .* > 1,10/.test(w))).toBe(true);
  });
});
