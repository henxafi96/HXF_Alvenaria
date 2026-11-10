/* Pranchas de formas e armação: desenho a partir do quadro de ferros do motor, quadro de ferros paginado. */
import {describe, expect, it} from 'vitest';
import {
  desenhoViga, desenhoSecaoViga, ESCALA_SECAO, resumoComPerdas, desenhoFormas, desenhoArmacaoLajes, vigasParaDetalhe, tabelasEmFolhas, gerarPranchas, modeloPadrao, barrasDoProjeto,
  novaParede, novaLaje, novaViga, novaAbertura, pavimentoVazio, type DadosProjeto, type Primitiva
} from '../src';
import {defaultConfig, migrate, paginate, floorView, calcStructure, concAll, fundAll, fundAutoEls, barRow, hook90, steelSummary} from '../src/motor';

const C = defaultConfig('29');
/** casa 600 × 450 com parede interna em x = 300, laje maciça e uma viga aérea; fundação em blocos gerada */
function projeto() {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450); p('e', 300, 0, 300, 450);
  f.openings.push(novaAbertura(C, f.walls[0]!, 'porta', null, 'o'));
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l')!);
  f.beams.push(novaViga(f, {x: 0, y: 225}, {x: 300, y: 225}, C, 'v')!);
  const S = migrate({config: C, floors: [f]});
  const pag = {F1: paginate(floorView(S, S.floors[0]))};
  let alv = calcStructure(S, pag);
  S.fund.els = fundAutoEls(S, pag, alv, 'estaca');
  alv = calcStructure(S, pag);
  return {S, pag, conc: concAll(S, pag, alv), fund: fundAll(S, pag, alv)};
}
const textos = (ps: Primitiva[]) => ps.filter((p): p is Extract<Primitiva, {t: 'texto'}> => p.t === 'texto').map(p => p.s);
const D: DadosProjeto = {obra: 'Casa A', cliente: '', endereco: '', revisao: '0', data: '10/11/2026', preliminar: false};

describe('detalhe de viga (padrão do escritório)', () => {
  // viga 400 × 14 × 40, c = 3: estribos Ø5 c/15 → ⌊(400 − 6)/15⌋ + 1 = 27 em vista
  const rows = [barRow('V1', 'N1', 10, 2, 412, 'inferior'), barRow('V1', 'N2', 6.3, 2, 410), barRow('V1', 'N3', 5, 28, 96, 'estribo c/15')];
  const V = {titulo: 'V1', el: 'V1', L: 400, b: 14, h: 40, c: 3, inf: {n: 2, d: 10}, sup: {n: 2, d: 6.3}, est: {d: 5, s: 15}, ganchos: true, apoios: ['PAR001', 'PAR002'] as [string, string], larguraApoio: 14, topo: 280};
  const d = desenhoViga(V, rows), t = textos(d.prims);
  it('estribos em vista no espaçamento e chamadas iguais às do quadro, nas barras desenhadas à parte', () => {
    expect(d.prims.filter(p => p.t === 'linha' && p.c === 'armadura' && p.x1 === p.x2).length).toBe(27);
    expect(t).toContain('N1 2Ø10 C=412');
    expect(t).toContain('N2 2Ø6,3 C=410');
    expect(t).toContain('28 N3 c/15');
  });
  it('apoios, vão livre (400 − 2 × 14 = 372), seção, nível +2,80 e corte A-A', () => {
    for (const s2 of ['PAR001', 'PAR002', '372', '14 x 40', '400', '+2,80', 'A']) expect(t).toContain(s2);
  });
  it('gancho de 90° com hook90(Ø10) = 10 cm na elevação e na barra desenhada (reta 394 = 400 − 2 × 3)', () => {
    const inf = d.prims.find(p => p.t === 'poli' && p.c === 'armadura' && !p.fechada) as Extract<Primitiva, {t: 'poli'}>;
    expect(hook90(10)).toBe(10);
    expect(inf.pts[1]! - inf.pts[3]!).toBe(10);
    expect(t).toContain('394');
  });
  it('seção A-A (1:25): 4 barras, estribo aberto com 8 × 34 (14 − 6 e 40 − 6) e a chamada do quadro', () => {
    const s2 = desenhoSecaoViga(V, rows), ts = textos(s2.prims);
    expect(ESCALA_SECAO).toBe(25);
    expect(s2.titulo).toBe('Seção A-A - V1');
    expect(s2.prims.filter(p => p.t === 'circulo')).toHaveLength(4);
    for (const x of ['8', '34', '28 N3 Ø5 C=96', '14', '40']) expect(ts).toContain(x);
  });
});

describe('resumo do aço com perdas', () => {
  it('32,25 m de Ø10 → +10% = 35,475 m → 3 barras de 12 m → 3 × 12 × 0,617 = 22,2 kg (planilha de referência, item 1.1.4)', () => {
    const r = resumoComPerdas([barRow('R1', 'N1', 10, 1, 3225)]);
    expect(r).toHaveLength(1);
    expect(r[0]!.mPerda).toBeCloseTo(35.475, 6);
    expect(r[0]!.barras).toBe(3);
    expect(r[0]!.kg).toBeCloseTo(22.212, 3);
  });
});

describe('projeto completo', () => {
  const {S, pag, conc, fund} = projeto();
  it('formas: viga cheia com a seção, círculo da laje com H, nível, cotas encadeadas, legenda e tabelas', () => {
    const d = desenhoFormas(pag.F1, S.floors[0], 'Formas', S.config, {base: 0, lajes: conc.slabs}), t = textos(d.prims);
    for (const x of ['L001', 'H=10', 'Vigas', 'Lajes (cargas em kN/m²)', 'Viga', 'Parede de alvenaria sem viga de concreto']) expect(t).toContain(x);
    expect(t.some(s => /^V001 14x\d+$/.test(s))).toBe(true);
    // viga cheia (com fundo), nível da laje = 280 + 10 = +2,90
    expect(d.prims.some(p => p.t === 'poli' && p.c === 'concreto' && p.fundo)).toBe(true);
    expect(t).toContain('+2,90');
    // cotas encadeadas entre os eixos x = 0, 300, 600
    expect(t.filter(x => x === '300').length).toBeGreaterThanOrEqual(2);
  });
  it('armação das lajes: cada positiva do quadro aparece como chamada no desenho', () => {
    const lajes = conc.slabs.filter((r: any) => r.dirs), d = desenhoArmacaoLajes(pag.F1, lajes, conc.bars, '', 'Lajes'), t = textos(d.prims);
    const positivas = conc.bars.filter(r => r.obs.startsWith('positiva'));
    expect(positivas.length).toBeGreaterThan(0);
    for (const r of positivas) expect(t.some(s => s.startsWith(`${r.pos} ${r.n}Ø`) && s.includes(`C=${r.comp}`))).toBe(true);
  });
  it('vigas a detalhar: a aérea, as cintas de respaldo por trecho e os baldrames', () => {
    const v = vigasParaDetalhe(S, conc, fund);
    expect(v.find(x => x.el === 'V001')?.topo).toBe(280);
    expect(v.filter(x => x.el.startsWith('VR')).length).toBe(conc.cintas!.reduce((a, c) => a + c.cb.segs.length, 0));
    expect(v.filter(x => fund.beams.some((b: any) => b.vb?.name === x.el)).length).toBe(fund.beams.length);
  });
  it('pranchas: formas, armação e quadro de ferros com todas as linhas e o total de aço', () => {
    const P = gerarPranchas({S, pag, conc, fund}, {...modeloPadrao(), formato: 'A3', leiaute: 'nbr'}, D), titulos = P.map(p => p.titulo);
    for (const g of ['Planta de formas', 'Armação das lajes', 'Armação das vigas', 'Quadro de ferros']) expect(titulos.some(s => s.startsWith(g))).toBe(true);
    const q = P.filter(p => p.titulo.startsWith('Quadro de ferros')).flatMap(p => textos(p.papel)), rows = barrasDoProjeto({S, pag, conc, fund});
    // cada linha do quadro: elemento e posição na mesma ordem
    expect(q.filter(s => /^N\d+$/.test(s)).length).toBe(rows.length);
    const tot = resumoComPerdas(rows).reduce((a, r) => a + r.kg, 0);
    expect(q).toContain(tot.toFixed(1).replace('.', ','));
    expect(q).toContain('Barras 12 m');
  });
});

describe('tabelas em folhas', () => {
  it('100 linhas numa A4 passam para outras colunas/folhas sem perder linha e repetem o cabeçalho', () => {
    const linhas = [['Item', 'Valor'], ...Array.from({length: 100}, (_, i) => [`item ${i + 1}`, String(i + 1)])];
    const F = tabelasEmFolhas([{titulo: 'T', linhas, larguras: [60, 30]}], 'A4');
    const t = F.flatMap(textos);
    expect(t.filter(s => /^item \d+$/.test(s)).length).toBe(100);
    expect(t.filter(s => s === 'Item').length).toBeGreaterThan(1);
    expect(t).toContain('T (continuação)');
  });
});
