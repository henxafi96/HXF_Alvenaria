/**
 * Conferência dos grupos de paredes (23/11/2026): NBR 16868-1:2020, 9.6 e 6.2.2.6; Bastos 11.3 e 11.4.2.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {aberturaDesprezivel, encontroAmarrado, fracaoAmarrada, FVK_INTERFACE, interacaoEntreGrupos, verificarInterfaceGrupo} from '../src/alvenaria/grupos';
import {fracaoBordaInicial} from '../src/motor/alvenaria';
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
  it('amarração direta pela norma (3.1, nota 2): pelo menos 50 % das fiadas interpenetradas', () => {
    // 14 fiadas, prumo na fiada 3 no encontro: fiadas 2 e 3 sem interpenetração → 12/14 = 0,857 ≥ 0,5
    expect(fracaoAmarrada([{k: 3, x: 302, tipo: 'encontro'}], 300, 8, 14)).toBeCloseTo(12 / 14, 9);
    expect(encontroAmarrado([{k: 3, x: 302, tipo: 'encontro'}], 300, 8, 14)).toBe(true);
    // prumos nas fiadas 1, 3, 5 e 7: fiadas 0 a 7 sem interpenetração → 6/14 = 0,43 < 0,5
    const p4 = [1, 3, 5, 7].map(k => ({k, x: 300, tipo: 'encontro'}));
    expect(fracaoAmarrada(p4, 300, 8, 14)).toBeCloseTo(6 / 14, 9); expect(encontroAmarrado(p4, 300, 8, 14)).toBe(false);
    expect(encontroAmarrado([], 300, 8, 14)).toBe(true);
    expect(encontroAmarrado([{k: 3, x: 330, tipo: 'encontro'}], 300, 8, 14)).toBe(true);   // longe do encontro
  });
  it('abertura pequena desconsiderada na interação (9.6)', () => {
    const par = {L: 600, H: 280};   // 1/4 do menor = 70 cm
    expect(aberturaDesprezivel({pos: 200, w: 60, h: 60}, par, [])).toBe(true);
    expect(aberturaDesprezivel({pos: 200, w: 60, h: 100}, par, [])).toBe(false);   // maior dimensão > 61
    expect(aberturaDesprezivel({pos: 40, w: 60, h: 60}, par, [])).toBe(false);     // a menos de 60 cm da ponta
    expect(aberturaDesprezivel({pos: 200, w: 60, h: 60}, {L: 200 + 60 + 60, H: 220}, [])).toBe(false);   // 60 ≥ 220/4 = 55
    const o = {pos: 200, w: 60, h: 60};
    expect(aberturaDesprezivel(o, par, [o, {pos: 300, w: 80}])).toBe(false);       // trecho entre aberturas de 40 cm
    expect(aberturaDesprezivel(o, par, [o, {pos: 330, w: 80}])).toBe(true);        // 70 cm
  });
  it('interação entre grupos (Bastos 11.4.3): conserva a carga total', () => {
    // n = 10 e 20 kN/m, L = 2 e 1 m: média 40/3 = 13,333; taxa 0,5 → 11,667 e 16,667 (11,667·2 + 16,667·1 = 40)
    const r = interacaoEntreGrupos([{n: 10, L: 2}, {n: 20, L: 1}], 0.5);
    expect(r[0]).toBeCloseTo(35 / 3, 9); expect(r[1]).toBeCloseTo(50 / 3, 9);
    expect(interacaoEntreGrupos([{n: 10, L: 2}, {n: 20, L: 1}], 0)).toEqual([10, 20]);
    expect(interacaoEntreGrupos([{n: 10, L: 2}, {n: 20, L: 1}], 1).every(x => Math.abs(x - 40 / 3) < 1e-12)).toBe(true);
  });
  it('laje unidirecional com borda engastada (Bastos 11.1): 0,62 no engaste, 0,38 no apoio', () => {
    expect(fracaoBordaInicial()).toBe(0.5); expect(fracaoBordaInicial('ini')).toBe(0.62); expect(fracaoBordaInicial('fim')).toBe(0.38); expect(fracaoBordaInicial('ambos')).toBe(0.5);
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
  it('juntas a prumo em mais da metade das fiadas do encontro P1 × P5 (x = 300): sem grupo nem aba ali, com aviso', () => {
    const prumo = (k0: number) => (RES: any, S: any) => { const l = RES[S.floors[0].id].lines.find((x: any) => x.label === 'P1'); l.prumo = [...(l.prumo ?? []), ...Array.from({length: l.courses.length}, (_, k) => k).filter(k => k >= k0 && k % 2 === 1).map(k => ({k, x: 300, tipo: 'encontro'}))]; };
    const um = (RES: any, S: any) => { const l = RES[S.floors[0].id].lines.find((x: any) => x.label === 'P1'); l.prumo = [{k: 3, x: 300, tipo: 'encontro'}]; };
    const grupoDe = (C: any, nome: string) => C.levels[0].rows.find((r: any) => r.p.name === nome).p.group.panels.map((p: any) => p.name).sort();
    expect(grupoDe(rodar(), 'P1·2')).toContain('P5·1');
    expect(grupoDe(rodar(um), 'P1·2')).toContain('P5·1');          // uma junta a prumo: 2 fiadas de ~14, ainda amarrado
    const B = rodar(prumo(1));
    expect(grupoDe(B, 'P1·2')).not.toContain('P5·1');
    expect(B.warnings.some((w: string) => /junta a prumo .* P1 e P5/.test(w))).toBe(true);
    expect(grupoDe(rodar(prumo(1), {gruposNbr: false}), 'P1·2')).toContain('P5·1');   // 0.11.0
  });
  it('laje treliçada unidirecional em y com borda y = 0 engastada: P1 recebe 0,62 do primeiro tramo', () => {
    // em cada coluna de células de 10 cm, as que descarregam em P1 (borda engastada) passam de ℓ/2 para 0,62·ℓ do tramo
    // (tramos de 240 e 300 cm: 12 → 15 e 15 → 19 células); a carga total da laje não muda
    const laje = (eng?: string) => (RES: any, S: any) => { const sl = S.floors[0].slabs[0]; Object.assign(sl, {tipo: 'tre1', dir: 'y', ...(eng ? {engaste: eng} : {})}); RES[S.floors[0].id] = N.paginate(N.floorView(S, S.floors[0])); };
    const porColuna = (C: any) => { const inf: any = Object.values(C.infl)[0], pr: any = Object.values(C.prep)[0], iP1 = pr.lines.findIndex((l: any) => l.label === 'P1'), m = new Map<number, number>();
      for (const [x, , i] of inf.cells) if (i === iP1) m.set(x, (m.get(x) ?? 0) + 1); return {m, n: inf.cells.length}; };
    const A = porColuna(rodar(laje())), B = porColuna(rodar(laje('ini')));
    expect(B.n).toBe(A.n);
    for (const [x, n0] of A.m) { const r = B.m.get(x)! / n0; expect(r, `coluna ${x}`).toBeGreaterThan(1.19); expect(r).toBeLessThan(1.3); }
  });
  it('abertura pequena (40 × 45 cm) em P4 não separa grupos; com a premissa desligada, separa', () => {
    const pequena = (RES: any, S: any) => { S.floors[0].openings.push({id: 'oP', wallId: 'w3', type: 'janela', pos: 340, w: 40, sill: 150, h: 45}); RES[S.floors[0].id] = N.paginate(N.floorView(S, S.floors[0])); };
    const grupoDe = (C: any, nome: string) => C.levels[0].rows.find((r: any) => r.p.name === nome).p.group.panels.map((p: any) => p.name);
    const A = rodar(pequena), B = rodar(pequena, {aberturasPequenas: false});
    expect(grupoDe(A, 'P4·2')).toContain('P4·3');
    expect(grupoDe(B, 'P4·2')).not.toContain('P4·3');
    expect(A.info.some((t: string) => /abertura\(s\) pequena\(s\) .* P4/.test(t))).toBe(true);
    // os trechos continuam separados nas verificações (a abertura é descontada)
    expect(A.levels[0].rows.some((r: any) => r.p.name === 'P4·3')).toBe(true);
  });
  it('taxa de interação entre grupos: cargas por metro se aproximam, total do pavimento igual', () => {
    const C0 = rodar(), C1 = rodar(undefined, {taxaInteracao: 1});
    const tot = (C: any) => C.levels[0].rows.reduce((a: number, r: any) => a + (r.nG + r.nQ) * r.p.L, 0);
    expect(tot(C1)).toBeCloseTo(tot(C0), 6);
    const sp = (C: any) => { const n = C.levels[0].rows.map((r: any) => r.nG + r.nQ); return Math.max(...n) - Math.min(...n); };
    expect(sp(C1)).toBeLessThan(sp(C0));
  });
});
