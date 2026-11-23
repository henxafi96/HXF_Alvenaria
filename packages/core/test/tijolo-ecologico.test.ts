/**
 * Tijolo ecológico: regras do manual de referência (Buson, Autoconstrução com tijolos prensados de solo
 * estabilizado, 6.6 e 6.8) aplicadas na paginação, e os avisos (dois pavimentos, sobrecarga elevada).
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {avisosEcologico, floorView, lineAt, migrate, moduleOf, paginate, vergaNPadrao, PIL_MAX_2PAV} from '../src/motor';

const eco = () => migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/eco-125.json', import.meta.url), 'utf8')));
const pagOf = (S: any) => Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));

describe('colunas nos cantos e encontros (Buson 6.6: no mínimo duas)', () => {
  it('todo encontro de paredes estruturais tem ao menos 2 pilaretes a até um módulo (12,5 cm)', () => {
    const S = eco(), R = paginate(floorView(S, S.floors[0])), M = moduleOf(S.config);
    expect(M).toBe(12.5);
    const est = R.lines.filter(l => l.kind !== 'vedacao');
    const pts = est.flatMap(l => l.pts.filter(p => !p.dup).map(p => lineAt(l, p.d, 0)));
    const encontros: [number, number][] = [];
    for (const l of est) { if (l.startO.length) encontros.push(lineAt(l, 0, 0)); if (l.endO.length) encontros.push(lineAt(l, l.L, 0)); }
    expect(encontros.length).toBeGreaterThan(0);
    for (const [x, y] of encontros) {
      const n = new Set(pts.filter(([a, b]) => Math.hypot(a - x, b - y) <= M + 0.5).map(([a, b]) => `${Math.round(a)},${Math.round(b)}`)).size;
      expect(n).toBeGreaterThanOrEqual(2);
    }
    expect(est.some(l => l.pts.some(p => p.enc))).toBe(true);
  });
  it('premissa em 0: só o pilarete do encontro (como antes)', () => {
    const S = eco(); S.config.pilEncontro = 0;
    const R = paginate(floorView(S, S.floors[0]));
    expect(R.lines.some(l => l.pts.some(p => p.enc))).toBe(false);
  });
});

describe('verga (Buson 6.8: 1 fiada até 1,0 m de vão, 2 acima)', () => {
  it('padrão quando o usuário não escolhe', () => {
    const C = eco().config;
    expect(C.vergaVao2).toBe(100);
    expect(vergaNPadrao({w: 100}, C)).toBe(1); expect(vergaNPadrao({w: 112.5}, C)).toBe(2);
    expect(vergaNPadrao({w: 150}, {vergaVao2: 0})).toBe(1);
  });
});

describe('avisos do tijolo ecológico', () => {
  it('dois pavimentos com colunas a cada 100 cm: aviso, sem mudar o espaçamento; com 80 cm, sem aviso', () => {
    const S = eco(); S.floors[0].repeat = 2;
    const a = avisosEcologico(S, pagOf(S));
    expect(a.some(x => x.id === 'eco-2pav')).toBe(true); expect(S.config.pilMax).toBe(100);
    S.config.pilMax = PIL_MAX_2PAV; expect(avisosEcologico(S, pagOf(S)).some(x => x.id === 'eco-2pav')).toBe(false);
    const T = eco(); expect(avisosEcologico(T, pagOf(T)).some(x => x.id === 'eco-2pav')).toBe(false);
  });
  it('sobrecarga elevada: f_pk pedido pela descida de cargas acima do f_pk do prisma', () => {
    const S = eco(), pag = pagOf(S);
    expect(avisosEcologico(S, pag).some(x => x.id.startsWith('eco-carga'))).toBe(false);   // casa térrea, f_pk 1,5 MPa
    S.calc = {...(S.calc || {}), fpkEco: 0.01};
    const a = avisosEcologico(S, pag).filter(x => x.id.startsWith('eco-carga'));
    expect(a.length).toBeGreaterThan(0); expect(a[0]!.detalhe).toMatch(/não verifica o tijolo ecológico/);
  });
});
