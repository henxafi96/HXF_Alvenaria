// Propriedades que o cálculo tem de respeitar, independentemente dos valores exatos.
import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {E, rodar} from './resumo';
const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const cargaBase = (C: any) => C.levels[0].rows.reduce((a: number, r: any) => a + (r.nG + r.nQ) * r.p.L, 0);

describe('conservação de cargas', () => {
  it('escadas: carga a mais nas paredes = reações das bordas apoiadas em paredes', () => {
    // sem o peso do graute: o apoio da escada muda a modulação (canaletas), e o graute a mais não é reação da escada
    const comS = fx('escada-patamar'); comS.calc = {...(comS.calc || {}), pesoGraute: false};
    const com = rodar(comS).C, semS = fx('escada-patamar'); semS.floors[0].stairs = []; semS.stairs = []; semS.calc = {...(semS.calc || {}), pesoGraute: false};
    const sem = rodar(semS).C;
    const reacParedes = com.stairs.flatMap((s: any) => s.edges).filter((e: any) => e.apoio && !/piso|laje/.test(e.apoio)).reduce((a: number, e: any) => a + e.Gk + e.Qk, 0);
    const reacPatamar = com.stairs.flatMap((s: any) => s.edges).filter((e: any) => e.apoio && /^laje/.test(e.apoio)).reduce((a: number, e: any) => a + e.Gk + e.Qk, 0);
    expect(cargaBase(com) - cargaBase(sem)).toBeCloseTo(reacParedes + reacPatamar, 1);
  });
  it('fundação por estacas: soma das reações = paredes + peso das baldrames', () => {
    const {F} = rodar(fx('casa-29'), 'estaca');
    const pp = F.beams.filter((b: any) => !b.corr).reduce((a: number, b: any) => a + b.b * b.h * b.L / 1e4 * 25 / 100, 0);
    const R = F.blocks.reduce((a: number, b: any) => a + b.Rk, 0);
    expect(F.free.length).toBe(0);
    expect(R).toBeCloseTo(F.Nwalls + pp, 0);
  });
  it('radier sobre molas: soma das reações do solo = soma das cargas', () => {
    const S = fx('escada-patamar'); S.fund = {...(S.fund || {}), Es:15};
    const {F} = rodar(S, 'radier');
    const R = F.radiers[0];
    expect(R.molas).toBe(true);
    expect(R.sumR).toBeCloseTo(R.sumF, 3);
  });
});

describe('materiais — manual Parsekian & Medeiros, 2ª ed.', () => {
  // Tabela 20.1: carga máxima característica (kN/m), h_ef = 2,8 m, t = 14 cm, γf = 1,4, γm = 2,0
  const T201: [number, number, number, number, number][] = [ // fbk, oco, lateral, cheio, a cada dois furos
    [3, 74, 59, 147, 110], [8, 184, 147, 322, 254], [12, 257, 206, 412, 333], [16, 319, 255, 510, 413], [24, 404, 323, 647, 524]];
  const R = 1 - Math.pow(2.8 / 0.14 / 40, 3), k = 0.7 * R * 140 / (1.4 * 2.0);
  for (const [fbk, oco, lat, cheio, dois] of T201) it(`Tabela 20.1, f_bk ${fbk} MPa`, () => {
    const m = E.matSpec(fbk);
    expect(Math.abs(k * m.fpk - oco)).toBeLessThanOrEqual(2);
    expect(Math.abs(k * 0.8 * m.fpk - lat)).toBeLessThanOrEqual(2);
    expect(Math.abs(k * m.fpks - cheio)).toBeLessThanOrEqual(2);
    expect(Math.abs(k * (m.fpk + 0.5 * (m.fpks - m.fpk)) - dois)).toBeLessThanOrEqual(2);
  });
});

describe('paginação', () => {
  let n = 0;
  const W = (x1: number, y1: number, x2: number, y2: number) => ({id: 'w' + (n++), name: 'P' + n, x1, y1, x2, y2, kind: 'estrutural', t: null, h: null});
  const pag = (fam: string, walls: any[]) => E.paginate(E.migrate({config: E.defaultConfig(fam), walls, openings: [], slabs: [], beams: [], grout: [], stairs: []}));
  const prumos = (r: any) => r.lines.reduce((a: number, l: any) => a + l.prumo.filter((p: any) => p.tipo !== 'semT').length, 0);
  const fecha = (r: any) => r.lines.every((l: any) => l.courses.every((c: any) => c.segs.every(([a, b]: number[]) => {
    const ps = c.pieces.filter((p: any) => p.x0 >= a - 1e-6 && p.x1 <= b + 1e-6);
    return !ps.length || (Math.abs(ps[0].x0 - a) < 1e-6 && Math.abs(ps[ps.length - 1].x1 - b) < 1e-6);
  })));
  for (const [fam, M] of [['29', 15], ['39', 20]] as const) {
    it(`família ${fam}: sala, T e cruz modulares sem junta a prumo e sem graute de preenchimento`, () => {
      for (const walls of [
        [W(0, 0, 20 * M, 0), W(20 * M, 0, 20 * M, 15 * M), W(0, 15 * M, 20 * M, 15 * M), W(0, 0, 0, 15 * M)],
        [W(0, 0, 20 * M, 0), W(20 * M, 0, 20 * M, 15 * M), W(0, 15 * M, 20 * M, 15 * M), W(0, 0, 0, 15 * M), W(7 * M, 0, 7 * M, 15 * M)],
        [W(0, 0, 20 * M, 0), W(20 * M, 0, 20 * M, 16 * M), W(0, 16 * M, 20 * M, 16 * M), W(0, 0, 0, 16 * M), W(10 * M, 0, 10 * M, 16 * M), W(0, 8 * M, 20 * M, 8 * M)]]) {
        const r = pag(fam, walls);
        expect(prumos(r)).toBe(0);
        expect(fecha(r)).toBe(true);
        expect(r.lines.some((l: any) => l.courses.some((c: any) => c.pieces.some((p: any) => p.grf)))).toBe(false);
      }
    });
  }
  it('encontro em T usa o bloco de encontro (família 29: 14×44)', () => {
    const M = 15, r = pag('29', [W(0, 0, 20 * M, 0), W(20 * M, 0, 20 * M, 15 * M), W(0, 15 * M, 20 * M, 15 * M), W(0, 0, 0, 15 * M), W(7 * M, 0, 7 * M, 15 * M)]);
    expect(r.lines.some((l: any) => l.courses.some((c: any) => c.pieces.some((p: any) => p.uso === 'T')))).toBe(true);
  });
});

describe('validação de entradas', () => {
  it('rejeita coordenada inválida e espessura fora da faixa', () => {
    const e = E.validateProject({config: {t: 0}, floors: [{name: 'T', walls: [{name: 'P1', x1: 0, y1: 0, x2: NaN, y2: 0}]}]});
    expect(e.length).toBe(2);
  });
  it('paginação recusa altura de bloco 0 sem travar', () => {
    const S = fx('casa-29'); S.config.bh = 0;
    const t = Date.now(), r = E.paginate(E.floorView(E.migrate(S), E.migrate(fx('casa-29')).floors[0]));
    expect(Date.now() - t).toBeLessThan(200);
    expect(r.invalid).toBe(true);
  });
});
