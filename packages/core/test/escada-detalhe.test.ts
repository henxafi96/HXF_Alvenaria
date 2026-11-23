/* Detalhamento das escadas: planta do lance, corte longitudinal com as armaduras e arranque na fundação. */
import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {
  arranqueDaEscada, desenhoCorteEscada, desenhoPlantaEscada, escadasParaDetalhe, geometriaLance, barrasDoProjeto, desenhosDoProjeto, modeloPadrao,
  desenhoPatamar, patamaresParaDetalhe,
  type Primitiva
} from '../src';
import {migrate, paginate, floorView, calcStructure, concAll, fundAll, fundAutoEls, hook90} from '../src/motor';

/** protótipo "escada-patamar": E1 do piso (0) ao patamar LP1 (+150) em +y, E2 do patamar ao pavimento (+290) em −x */
function projeto(comFundacao: boolean) {
  const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/escada-patamar.json', import.meta.url), 'utf8')));
  const pag: Record<string, any> = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
  let alv = calcStructure(S, pag);
  if (comFundacao) { S.fund.els = fundAutoEls(S, pag, alv, 'radier'); alv = calcStructure(S, pag); }
  else S.fund.els = {blocos: [], sapatas: [], baldrames: [], radiers: []};
  const conc = concAll(S, pag, alv), fund = comFundacao ? fundAll(S, pag, alv) : null;
  return {S, pag, alv, conc, fund};
}
const textos = (ps: Primitiva[]) => ps.filter((p): p is Extract<Primitiva, {t: 'texto'}> => p.t === 'texto').map(p => p.s);

describe('geometria dos lances', () => {
  it('E1: 270 cm em +y, 150 cm de desnível → n = round(150/17,5) = 9 espelhos de 16,7 e pisos de 30; saída no piso, chegada na viga do patamar', () => {
    const {S, conc} = projeto(false), g = geometriaLance(conc.stairs!.find((r: any) => r.name === 'E1')!, '', S.config, 2.5);
    expect(g.Lh).toBe(270); expect(g.rise).toBe(150); expect(g.n).toBe(9); expect(g.piso).toBe(30); expect(g.espelho).toBeCloseTo(150 / 9, 9);
    expect(g.largura).toBe(120); expect(g.cosA).toBeCloseTo(270 / Math.hypot(270, 150), 9);
    expect(g.apoios.saida).toBe('piso do pavimento'); expect(g.apoios.chegada).toBe('viga VP1');
  });
});

describe('desenhos da escada', () => {
  it('corte: chamadas de N1, N2 e N3 iguais ao quadro; níveis +0,00 e +1,50; 9 pisos de 30', () => {
    const {S, conc} = projeto(false), r = conc.stairs!.find((x: any) => x.name === 'E1'), g = geometriaLance(r!, '', S.config, 2.5);
    const rows = conc.bars.filter((b: any) => b.el === 'E1'), d = desenhoCorteEscada(g, rows, 'Corte'), t = textos(d.prims);
    for (const pos of ['N1', 'N2', 'N3']) { const b = rows.find((x: any) => x.pos === pos)!; expect(t.some(s => s.startsWith(`${b.n} ${pos} Ø`) && s.includes(`C=${b.comp}`))).toBe(true); }
    expect(t).toContain('+0,00'); expect(t).toContain('+1,50');
    expect(t.some(s => s.startsWith('270 (9 pisos de 30'))).toBe(true);
    // N1 tem comprimento Linc − 2c + 2·max(10, h − 2c): o desenho segue a mesma conta
    const n1 = rows.find((x: any) => x.pos === 'N1')!, Lin = 270 / g.cosA;
    expect(n1.comp).toBe(Math.ceil(Lin - 5 + 2 * Math.max(10, 12 - 5)));
  });
  it('planta: degraus (n − 1 linhas), seta SOBE e as chamadas de N1 e N2', () => {
    const {S, conc} = projeto(false), g = geometriaLance(conc.stairs!.find((x: any) => x.name === 'E2')!, '', S.config, 2.5);
    const rows = conc.bars.filter((b: any) => b.el === 'E2'), d = desenhoPlantaEscada(g, rows, 'Planta'), t = textos(d.prims);
    expect(d.prims.filter(p => p.t === 'linha' && p.c === 'concreto')).toHaveLength(g.n - 1);
    expect(t).toContain('SOBE'); expect(t.some(s => / N1 Ø/.test(s))).toBe(true); expect(t.some(s => / N2 Ø/.test(s))).toBe(true);
  });
});

describe('arranque da escada', () => {
  it('só no lance do térreo que nasce no piso, com fundação: mesma bitola e quantidade de N1; C = ⌈55φ + (h − cob) + hook90⌉ (Ø6,3: 35 + 7,5 + 10 = 52,5 → 53)', () => {
    const {S, conc, pag, fund} = projeto(true), esc = escadasParaDetalhe({S, conc});
    const e1 = esc.find(x => x.g.nome === 'E1')!, e2 = esc.find(x => x.g.nome === 'E2')!;
    expect(e2.arr).toBeNull();
    const n1 = conc.bars.find((b: any) => b.el === 'E1' && b.pos === 'N1')!, emb = (S.fund.els.radiers[0].h ?? S.fund.radH) - S.fund.cob;
    expect(e1.arr).toMatchObject({pos: 'N4', phi: n1.phi, n: n1.n, espera: Math.ceil(55 * n1.phi / 10), gancho: hook90(n1.phi)});
    expect(e1.arr!.comp).toBe(Math.ceil(Math.ceil(55 * n1.phi / 10) + emb + hook90(n1.phi)));
    expect(barrasDoProjeto({S, pag, conc, fund}).some(b => b.el === 'E1' && b.pos === 'N4' && /arranque/.test(b.obs))).toBe(true);
    expect(textos(desenhoCorteEscada(e1.g, conc.bars, 'c', e1.arr).prims).some(s => /N4 .*\(arranque\)/.test(s))).toBe(true);
  });
  it('sem fundação lançada não há arranque', () => {
    const {S, conc} = projeto(false);
    expect(escadasParaDetalhe({S, conc}).every(x => x.arr === null)).toBe(true);
    expect(arranqueDaEscada(escadasParaDetalhe({S, conc})[0]!.g, [], 10)).toBeNull();
  });
  it('desenhos: família "Escadas" com a planta na escala das plantas e o corte a 1:25 por lance', () => {
    const {S, pag, alv, conc, fund} = projeto(true);
    const L = desenhosDoProjeto({S, pag, alv, conc, fund}, modeloPadrao()).filter(d => d.familia === 'Escadas' && /escada/.test(d.desenho.titulo));
    expect(L.map(d => d.desenho.titulo)).toEqual(['Planta da escada E1', 'Corte longitudinal da escada E1', 'Planta da escada E2', 'Corte longitudinal da escada E2']);
    expect(L.map(d => [d.tipo, d.escala])).toEqual([['planta', 50], ['corte', 25], ['planta', 50], ['corte', 25]]);
  });
});
describe('arranque, valor de referência', () => {
  it('Ø6,3 sobre radier h 12 com cobrimento 4,5: 55 × 0,63 = 34,65 → 35; 35 + 7,5 + hook90(6,3) = 10 → 53 cm', () => {
    const {S, conc} = projeto(true), e1 = escadasParaDetalhe({S, conc}).find(x => x.g.nome === 'E1')!;
    expect(hook90(6.3)).toBe(10); expect(e1.arr).toMatchObject({phi: 6.3, espera: 35, embut: 7.5, comp: 53});
  });
});

describe('patamar da escada com as armaduras em planta (1:25)', () => {
  const linhasArm = (ps: Primitiva[]) => ps.filter((p): p is Extract<Primitiva, {t: 'linha'}> => p.t === 'linha' && p.c === 'armadura');
  const txts = (ps: Primitiva[]) => ps.filter((p): p is Extract<Primitiva, {t: 'texto'}> => p.t === 'texto').map(p => p.s);
  it('LP1 é patamar: laje do nível intermediário que encosta em E1 e E2; apoios P2, P3, P5 e a viga VP1; nível 140 + 10 = 150', () => {
    const {S, pag, conc} = projeto(false), [P, ...resto] = patamaresParaDetalhe({S, pag, conc});
    expect(resto).toEqual([]);
    expect(P!).toMatchObject({nome: 'LP1', el: 'LP1', r: {x1: 360, y1: 330, x2: 600, y2: 450}, h: 10, nivel: 150, t: 14});
    expect(P!.lances.map(l => l.nome).sort()).toEqual(['E1', 'E2']);
    expect(P!.paredes.map(w => w.label).sort()).toEqual(['P2', 'P3', 'P5', 'VP1']);
  });
  it('inferior: 6 barras N1 em x e 12 N2 em y, como no quadro; comprimento 240 + 2·(14/2 − 2,5) = 249 em x', () => {
    const {S, pag, conc} = projeto(false), P = patamaresParaDetalhe({S, pag, conc})[0]!, rows = barrasDoProjeto({S, pag, conc});
    expect(rows.filter(r => r.el === 'LP1' && !r.obs.startsWith('negativa')).map(r => [r.pos, r.n, r.comp])).toEqual([['N1', 6, 249], ['N2', 12, 129]]);
    const d = desenhoPatamar(P, rows, 'Patamar LP1'), barras = linhasArm(d.prims);
    // vista inferior (as negativas de borda da vista superior são mais curtas)
    const emX = barras.filter(b => b.y1 === b.y2 && Math.abs(Math.abs(b.x2 - b.x1) - 249) < 1e-6), emY = barras.filter(b => b.x1 === b.x2 && Math.abs(Math.abs(b.y1 - b.y2) - 129) < 1e-6);
    expect([emX.length, emY.length]).toEqual([6, 12]);
    expect(emX[0]!.x2 - emX[0]!.x1).toBeCloseTo(249, 9); expect(emY[0]!.y1 - emY[0]!.y2).toBeCloseTo(129, 9);
    expect(txts(d.prims)).toEqual(expect.arrayContaining(['6 N1 Ø5 c/19 C=249', '12 N2 Ø5 c/19 C=129', 'Armadura inferior', 'Armadura superior', 'LP1 · h = 10 cm · nível +1,50']));
  });
  it('negativas de borda sem continuidade (NBR 6118:2026, 19.3.3.2): 0,67·ρ_mín, até 0,15 do vão menor', () => {
    // h = 10 cm, C25: 0,67·0,15 %·100·10 = 1,005 cm²/m → Ø5 c/19 (0,196/1,005 = 19,5 cm); vão menor 120 cm:
    // C = 0,15·120 + t (14) + 2·(10 − 2·2,5) = 18 + 14 + 10 = 42 cm; 7 barras em 120 cm e 13 em 240 cm
    const {S, pag, conc} = projeto(false), P = patamaresParaDetalhe({S, pag, conc})[0]!, rows = barrasDoProjeto({S, pag, conc});
    const negs = rows.filter(r => r.el === 'LP1' && r.obs.startsWith('negativa de borda'));
    expect(negs.length).toBeGreaterThan(0);
    expect(negs.every(r => r.phi === 5 && r.comp === 42 && /c\/19/.test(r.obs))).toBe(true);
    expect(negs.map(r => r.n).sort((a, b) => a - b)).toContain(7);
    const d = desenhoPatamar(P, rows, 'x');
    expect(txts(d.prims)).not.toContain('Sem armadura superior: bordas apoiadas');
    expect(txts(d.prims).some(t => /^7 N\d Ø5 c\/19 C=42$/.test(t))).toBe(true);
  });
  it('superior: bordas apoiadas → nota sem armadura; com negativa no quadro, as barras saem sobre a borda L', () => {
    const {S, pag, conc} = projeto(false), P = patamaresParaDetalhe({S, pag, conc})[0]!, rows = barrasDoProjeto({S, pag, conc}).filter(r => !r.obs.startsWith('negativa de borda'));
    expect(txts(desenhoPatamar(P, rows, 'x').prims)).toContain('Sem armadura superior: bordas apoiadas');
    const neg = [...rows, {el: 'LP1', pos: 'N3', phi: 6.3, n: 7, comp: 80, tot: 5.6, aco: 'CA-50' as const, obs: 'negativa x sobre a parede (Ø6,3 c/20)'}];
    const d = desenhoPatamar(P, neg, 'x'), sup = linhasArm(d.prims).filter(b => b.y1 === b.y2 && Math.abs(b.x2 - b.x1 - 80) < 1e-9);
    expect(sup).toHaveLength(7);
    expect(txts(d.prims)).toContain('7 N3 Ø6,3 c/20 C=80');
    expect(txts(d.prims)).not.toContain('Sem armadura superior: bordas apoiadas');
  });
  it('nos desenhos: o patamar entra na família das escadas, depois dos lances, a 1:25', () => {
    const {S, pag, conc} = projeto(false);
    const L = desenhosDoProjeto({S, pag, conc}, modeloPadrao()), i = L.findIndex(d => d.desenho.titulo === 'Patamar LP1');
    expect(i).toBeGreaterThan(L.findIndex(d => d.desenho.titulo === 'Corte longitudinal da escada E2'));
    expect(L[i]).toMatchObject({familia: 'Escadas', tipo: 'planta', escala: 25, elementos: ['patamar|LP1']});
  });
});
