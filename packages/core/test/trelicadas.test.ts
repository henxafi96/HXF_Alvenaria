/* Lajes treliçadas: vigotas, enchimento, áreas e treliças a partir do cálculo das lajes (concAll). */
import {describe, expect, it} from 'vitest';
import {
  nomeVigota, vigotasDosPaineis, desenhoPlantaVigotas, desenhoVigota, desenhoSecaoTrelicada, tabelasTrelicadas, comprimentoBloco, telasNegativas, quantidadeTelas, desenhosDoProjeto, arquivoHxfd, modeloPadrao,
  novaParede, novaLaje, pavimentoVazio, type Primitiva
} from '../src';
import {defaultConfig, migrate, paginate, floorView, calcStructure, concAll} from '../src/motor';

const C = defaultConfig('29');
/** casa 600 × 450 com parede em x = 300; laje treliçada H12 (capa 4, intereixo 42) no painel 300 × 450 e maciça no outro */
function projeto() {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450); p('e', 300, 0, 300, 450);
  const t = novaLaje(f, {x: 0, y: 0}, {x: 300, y: 450}, C, 'l1')!; f.slabs.push(t);
  Object.assign(t, {tipo: 'tre1', esp: 12, capa: 4, ie: 42, bw: 9, dir: 'x'});
  f.slabs.push(novaLaje(f, {x: 300, y: 0}, {x: 600, y: 450}, C, 'l2')!);
  const S = migrate({config: C, floors: [f]}), pag = {F1: paginate(floorView(S, S.floors[0]))}, alv = calcStructure(S, pag), conc = concAll(S, pag, alv);
  return {S, pag, alv, conc, lajes: conc.slabs.filter((r: any) => r.tipo === 'tre1')};
}
const textos = (ps: Primitiva[]) => ps.filter((p): p is Extract<Primitiva, {t: 'texto'}> => p.t === 'texto').map(p => p.s);

describe('vigotas', () => {
  it('nome do tipo: L001 → VT001; bidirecional ganha a direção', () => {
    expect(nomeVigota('L001', 'x', false)).toBe('VT001'); expect(nomeVigota('L101a', 'y', true)).toBe('VT101ay');
  });
  it('vigotas em x no painel 300 × 450: ⌊450/42⌋ = 10 unidades de 300 + 10 = 310 cm, a treliça do cálculo', () => {
    const {conc, lajes} = projeto(), v = vigotasDosPaineis(lajes, '', conc.bars);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({nome: 'VT001', dd: 'x', n: 10, comp: 310, ie: 42, capa: 4, h: 12});
    expect(v[0]!.trelica).toBe(lajes[0]!.dirs![0]!.tr!.nome);
    // vigotas centradas: (450 − 9 × 42)/2 = 36 cm da borda
    expect(v[0]!.posicoes[0]).toBe(36); expect(v[0]!.posicoes[9]).toBe(36 + 9 * 42);
    // bate com a lista de treliças do cálculo (conc.trel)
    expect(conc.trel.find((t: any) => t.el === 'L001')).toMatchObject({n: 10, comp: 310});
  });
  it('desenhos: uma linha por vigota na planta; detalhe com a chamada da treliça; seção com capa e enchimento', () => {
    const {pag, conc, lajes} = projeto(), v = vigotasDosPaineis(lajes, '', conc.bars);
    const pl = desenhoPlantaVigotas(pag.F1, v, 'Planta de vigotas');
    expect(pl.prims.filter(p => p.t === 'linha' && p.c === 'armadura')).toHaveLength(10);
    expect(textos(pl.prims)).toContain('VT001 - 10 x 310');
    expect(textos(desenhoVigota(v[0]!).prims)).toContain(`10 ${v[0]!.trelica} C=310`);
    const sc = textos(desenhoSecaoTrelicada(v[0]!, 'Seção').prims);
    for (const s of ['8 (enchimento)', '4 (capa)', 'intereixo 42', 'alma 9', 'EPS']) expect(sc).toContain(s);
  });
});

describe('quantitativos da laje treliçada', () => {
  it('EPS 8 × 33 × 100: 10 fileiras × ⌈300/100⌉ = 30; área 3,00 × 4,50 = 13,5 m²; treliça 10 × 3,10 = 31 m → ⌈31 × 1,1 / 6⌉ = 6 peças', () => {
    const {conc, lajes} = projeto(), v = vigotasDosPaineis(lajes, '', conc.bars), t = tabelasTrelicadas(v, lajes);
    expect(comprimentoBloco('eps')).toBe(100); expect(comprimentoBloco('ceramica')).toBe(20);
    expect(t.enchimento[1]).toEqual(['EPS', '8 x 33 x 100', '30']);
    expect(t.area[1]).toEqual(['Treliçada unidirecional', '12', '13,5']);
    expect(t.trelicas[1]).toEqual([v[0]!.trelica, '31', '6']);
  });
  it('desenhos: lajes treliçadas com a seção a 1:10, a tabela e cada vigota; treliças e telas nas tabelas do .hxfd', () => {
    const {S, pag, alv, conc} = projeto();
    const L = desenhosDoProjeto({S, pag, alv, conc}, modeloPadrao()).filter(d => d.familia === 'Lajes' && d.chave !== 'armacao|F1');
    expect(L.map(d => d.desenho.titulo)).toEqual(['Planta de vigotas', 'Seção típica da laje treliçada', 'Quantitativos da laje treliçada', 'VT001 (L001) - 10 unidades']);
    expect(L.map(d => d.tipo)).toEqual(['planta', 'secao', 'tabela', 'detalhe']);
    expect(L[1]!.escala).toBe(10);
    const T = arquivoHxfd({S, pag, alv, conc}, modeloPadrao(), {obra: '', cliente: '', endereco: '', revisao: '0', data: '', preliminar: false}).tabelas!.map(t => t.titulo);
    expect(T).toContain('Treliças (+10%, peças de 6 m)');
    expect(T).toContain('Telas soldadas (+10%, painéis 2,45 × 6,00 m)');
  });
});

describe('negativo construtivo Q92 (decisão do revisor 11/11/2026)', () => {
  it('apoio contínuo em x = 300 com a laje vizinha: faixa de 0,25 × 300 = 75 cm × 450 = 3,375 m²; 1 painel 2,45 × 6,00 = 14,7 × 1,48 = 21,8 kg', () => {
    const {lajes} = projeto(), t = telasNegativas(lajes);
    expect(t).toHaveLength(1);
    expect(t[0]!.x2 - t[0]!.x1).toBeCloseTo(75, 6); expect(t[0]!.x2).toBeCloseTo(300, 6); expect(t[0]!.area).toBeCloseTo(3.375, 6);
    const q = quantidadeTelas(t[0]!.area);
    expect(q.paineis).toBe(1); expect(q.kg).toBeCloseTo(21.756, 3);
    expect(tabelasTrelicadas([], lajes).telas[1]).toEqual(['Q92', '3,38', '1', '21,8']);
  });
  it('quantidade: 30 m² × 1,1 = 33 / 14,7 → 3 painéis', () => { expect(quantidadeTelas(30).paineis).toBe(3); expect(quantidadeTelas(0)).toEqual({paineis: 0, kg: 0}); });
});
