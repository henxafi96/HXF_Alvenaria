/* Altura das paredes do pavimento (dono, 28/11/2026): a parede segue a altura do pavimento e a laje mais baixa fica na
 * cinta da fiada dela. Casa 600×450, família 29: fiada 20 cm, laje L1 a 280 cm, viga V1 sem topo definido. */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as N from '../src/motor/index';

const casa = (): any => N.migrate(JSON.parse(readFileSync(new URL('../../web/src/exemplos/casa-29.json', import.meta.url), 'utf8')));
const pag = (S: any) => N.paginate(N.floorView(S, S.floors[0]));

describe('altura das paredes do pavimento', () => {
  it('sem a altura do pavimento, como antes: as paredes param na laje (280 cm, 14 fiadas)', () => {
    const R = pag(casa());
    for (const l of R.lines.filter(x => x.kind !== 'vedacao')) { expect(l.top).toBe(280); expect(l.nC).toBe(14); }
  });
  it('pavimento com 380 cm: todas as estruturais vão a 380 (19 fiadas) e recebem a laje na cinta da fiada 14 (k = 280/20 − 1 = 13)', () => {
    const S = casa(); S.floors[0].h = 380;
    const R = pag(S);
    for (const l of R.lines.filter(x => x.kind !== 'vedacao')) {
      expect(l.top).toBe(380); expect(l.nC).toBe(19); expect(l.topSrc).toBe('pavimento'); expect(l.slabTop).toBe(280);
      expect(l.bands.some(b => b.k === 13 && b.lab === 'cinta de apoio L1')).toBe(true);
    }
  });
  it('o respaldo da parede continua valendo sobre a altura do pavimento (P5 com 280 fica na laje)', () => {
    const S = casa(); S.floors[0].h = 380;
    S.floors[0].walls.find((w: any) => w.name === 'P5').h = 280;
    const l = pag(S).lines.find(x => x.label === 'P5')!;
    expect(l.top).toBe(280); expect(l.topSrc).toBe('manual');
  });
  it('a viga sem topo definido fica no nível da laje do apoio (280), não no topo da parede (380)', () => {
    const S = casa(); S.floors[0].h = 380;
    const R = pag(S);
    expect(R.beams.map(b => b.top)).toEqual([280]);
  });
  it('no cálculo: a parte acima da laje é platibanda de 100 cm e a parede é verificada com a altura até a laje', () => {
    const S = casa(); S.floors[0].h = 380;
    const RES: any = {[S.floors[0].id]: pag(S)};
    const C: any = (N as any).calcStructure(S, RES);
    const rows = C.levels[0].rows.filter((r: any) => r.p.l.kind !== 'vedacao');
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) { expect(r.plat?.hp).toBe(100); expect(r.h).toBeCloseTo(2.8, 9); }
  });
});

describe('entrada', () => {
  it('altura do pavimento fora de 60 a 600 cm bloqueia; vazia não', async () => {
    const {conferirEntradas} = await import('../src');
    const S = casa(); S.floors[0].h = 900;
    expect(conferirEntradas(S).some(m => /altura das paredes/.test(m.msg))).toBe(true);
    S.floors[0].h = null;
    expect(conferirEntradas(S).some(m => /altura das paredes/.test(m.msg))).toBe(false);
  });
});
