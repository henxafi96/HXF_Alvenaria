/**
 * Conferência dos grupos de paredes (23/11/2026): NBR 16868-1:2020, 9.6 e 6.2.2.6; Bastos 11.3 e 11.4.2.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {encontroAmarrado, FVK_INTERFACE, verificarInterfaceGrupo} from '../src/alvenaria/grupos';
import * as N from '../src/motor/index';

describe('funções', () => {
  it('f_vk na interface amarrada = 0,60 MPa (6.2.2.6)', () => expect(FVK_INTERFACE).toBe(0.6));
  it('interface: T = Σ|ΔN|/2, τ = T/(t·h), f_vd = 0,60/γm', () => {
    // ΔN = +10, −4, −6 kN: T = 10 kN; t = 14 cm, h = 280 cm: τ = 10/(14·280) kN/cm² = 0,02551 MPa; f_vd = 0,30 MPa
    const r = verificarInterfaceGrupo({deltas: [10, -4, -6], t: 14, h: 280, gamaM: 2});
    expect(r.T).toBeCloseTo(10, 9); expect(r.tau).toBeCloseTo(0.025510, 6); expect(r.fvd).toBeCloseTo(0.3, 9); expect(r.ok).toBe(true);
    // 130 kN na mesma interface: τ = 0,3316 > 0,30
    expect(verificarInterfaceGrupo({deltas: [130, -130], t: 14, h: 280, gamaM: 2}).ok).toBe(false);
  });
  it('amarração direta: nenhuma junta a prumo na região do encontro', () => {
    expect(encontroAmarrado([], 300, 8)).toBe(true);
    expect(encontroAmarrado([{k: 3, x: 330, tipo: 'encontro'}], 300, 8)).toBe(true);    // longe do encontro
    expect(encontroAmarrado([{k: 3, x: 306, tipo: 'semT'}], 300, 8)).toBe(false);
  });
});

describe('no motor', () => {
  const rodar = (mexer?: (RES: any, S: any) => void, calc: Record<string, unknown> = {}): any => {
    const S: any = N.migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
    S.calc = {...S.calc, ...calc};
    const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
    mexer?.(RES, S);
    return (N as any).calcStructure(S, RES);
  };
  it('casa de exemplo: seis grupos, interfaces verificadas e folgadas', () => {
    const C = rodar(), I = C.levels[0].interfaces;
    expect(I).toHaveLength(6);
    expect(I.every((x: any) => x.ok && x.tau < 0.05)).toBe(true);
    // uniformização (Bastos 11.4.2): mesma carga por metro em todas as paredes do grupo
    const G4 = C.levels[0].rows.filter((r: any) => r.p.group?.name === 'G4');
    expect(new Set(G4.map((r: any) => r.nG.toFixed(9))).size).toBe(1);
  });
  it('junta a prumo no encontro P1 × P5 (x = 300): sem grupo nem aba ali, com aviso', () => {
    const prumo = (RES: any, S: any) => { const l = RES[S.floors[0].id].lines.find((x: any) => x.label === 'P1'); l.prumo = [...(l.prumo ?? []), {k: 2, x: 300, tipo: 'encontro'}]; };
    const A = rodar(), B = rodar(prumo);
    const grupoDe = (C: any, nome: string) => C.levels[0].rows.find((r: any) => r.p.name === nome).p.group.panels.map((p: any) => p.name).sort();
    expect(grupoDe(A, 'P1·2')).toContain('P5·1');
    expect(grupoDe(B, 'P1·2')).not.toContain('P5·1');
    expect(B.warnings.some((w: string) => /junta a prumo .* P1 e P5/.test(w))).toBe(true);
    // a chave gruposNbr = false volta ao critério da 0.11.0 (liga o encontro mesmo com prumo)
    expect(grupoDe(rodar(prumo, {gruposNbr: false}), 'P1·2')).toContain('P5·1');
  });
});
