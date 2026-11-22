/* Detalhamento da fundação: planta de armaduras do radier, seção típica e arranques das paredes do térreo. */
import {describe, expect, it} from 'vitest';
import {
  arranquesDasParedes, avisosPlacasRadier, embutimentoArranque, malhasDoRadier, desenhoArmaduraRadier, desenhoSecaoRadier, desenhosDoProjeto, modeloPadrao, barrasDoProjeto,
  novaParede, novaLaje, pavimentoVazio, type Primitiva
} from '../src';
import {defaultConfig, migrate, paginate, floorView, calcStructure, fundAll, fundAutoEls, hook90} from '../src/motor';

const C = defaultConfig('29');
function projeto(tipo: 'radier' | 'estaca') {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450); p('e', 300, 0, 300, 450);
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l')!);
  const S = migrate({config: C, floors: [f]}), pag = {F1: paginate(floorView(S, S.floors[0]))};
  let alv = calcStructure(S, pag); S.fund.els = fundAutoEls(S, pag, alv, tipo); alv = calcStructure(S, pag);
  return {S, pag, alv, fund: fundAll(S, pag, alv)};
}
const textos = (ps: Primitiva[]) => ps.filter((p): p is Extract<Primitiva, {t: 'texto'}> => p.t === 'texto').map(p => p.s);

describe('arranques das paredes do térreo', () => {
  it('radier: C = espera 55φ (55) + embutimento (h − cob) + gancho hook90(Ø10) = 10 → arredondado para cima; um por ponto físico', () => {
    const {S, pag} = projeto('radier'), R0 = pag.F1, Fp = S.fund, h = Fp.els.radiers[0].h ?? Fp.radH;
    const emb = h - Fp.cob;
    expect(embutimentoArranque(Fp)).toBe(emb);
    const a = arranquesDasParedes(R0, Fp), pts = new Set<string>();
    for (const l of R0.lines) for (const p of l.pts) if (!p.dup) pts.add(`${l.x1},${l.y1},${p.d}`);
    expect(a.linhas).toHaveLength(1);
    expect(a.linhas[0]).toMatchObject({el: 'Arranques das paredes (fundação)', pos: 'N1', phi: 10, n: pts.size, comp: Math.ceil(55 + emb + hook90(10))});
    expect(hook90(10)).toBe(10);
  });
  it('só baldrame (h = 30, cob 4,5): 55 + 25,5 + 10 = 90,5 → 91 cm', () => {
    expect(embutimentoArranque({els: {radiers: []}, hB: 30, cob: 4.5})).toBe(25.5);
    const {pag} = projeto('estaca');
    expect(arranquesDasParedes(pag.F1, {els: {radiers: []}, hB: 30, cob: 4.5}).linhas[0]!.comp).toBe(91);
  });
  it('entram no quadro de ferros quando há fundação lançada', () => {
    const {S, pag, fund} = projeto('radier');
    expect(barrasDoProjeto({S, pag, conc: null, fund}).some(r => r.el === 'Arranques das paredes (fundação)')).toBe(true);
  });
});

describe('radier', () => {
  it('malhas do cálculo (método rígido: a mais pesada entre os painéis) na planta de armaduras', () => {
    const {S, pag, fund} = projeto('radier'), el = S.fund.els.radiers[0], R = fund.radiers.find((r: any) => r.el?.id === el.id);
    const M = malhasDoRadier(R);
    expect(M.xbot ?? M.xtop).toBeTruthy();
    const t = textos(desenhoArmaduraRadier(el, R, pag.F1, S.fund, 'Radier').prims);
    expect(t.some(s => /^(inferior|superior) [xy]/.test(s) || /- (inferior|superior) [xy]/.test(s))).toBe(true);
    expect(t).toContain(`${el.name} · h = ${R!.h} cm`);
  });
  it('seção típica: arranque com espera, embutimento e gancho cotados e a chamada', () => {
    const s = textos(desenhoSecaoRadier({h: 12, bb: 25, hb: 30, cob: 4.5, t: 14, arranque: {phi: 10, espera: 55, embut: 7.5, gancho: 10, pos: 'N1', n: 9}}, 'Seção').prims);
    for (const x of ['55', '7,5', '10', '9 N1 Ø10 C=73 (arranque)', 'malha superior', 'malha inferior', 'alvenaria']) expect(s).toContain(x);
  });
  it('desenhos: família "Fundação" com a planta de armaduras do radier e a seção típica a 1:20', () => {
    const {S, pag, alv, fund} = projeto('radier');
    const L = desenhosDoProjeto({S, pag, alv, fund}, modeloPadrao()).filter(d => d.familia === 'Fundação');
    expect(L.find(d => d.chave === 'radier-secao')).toMatchObject({tipo: 'secao', escala: 20, pavimento: null});
    expect(L.find(d => d.chave === 'radier-secao')!.desenho.titulo).toBe('Seção típica do radier com o arranque da alvenaria');
    expect(L.some(d => d.chave.startsWith('radier|') && d.tipo === 'planta')).toBe(true);
  });
});

describe('avisos de tamanho das placas do radier (decisão do revisor 11/11/2026)', () => {
  it('placa 5 × 5 m (25 m², 5 m) não gera aviso', () => {
    expect(avisosPlacasRadier([{name: 'R1', x1: 0, y1: 0, x2: 500, y2: 500}])).toEqual([]);
  });
  it('placa 7 × 3 m: 21 m² mas acima de 6 m', () => {
    const w = avisosPlacasRadier([{name: 'R1', x1: 0, y1: 0, x2: 700, y2: 300}]);
    expect(w).toHaveLength(1); expect(w[0]).toMatch(/entre 6 e 8 m/); expect(w[0]).not.toMatch(/área/);
  });
  it('placa 9 × 4 m: 36 m² e entre 8 e 10 m', () => {
    const w = avisosPlacasRadier([{name: 'R2', x1: 0, y1: 0, x2: 900, y2: 400}])[0]!;
    expect(w).toMatch(/área 36,0 m² > 25 m²/); expect(w).toMatch(/entre 8 e 10 m/); expect(w).toMatch(/9,00 × 4,00 m/);
  });
  it('placa 11 × 2 m: acima do máximo', () => {
    expect(avisosPlacasRadier([{name: 'R3', x1: 0, y1: 0, x2: 200, y2: 1100}])[0]).toMatch(/acima de 10 m/);
  });
});
