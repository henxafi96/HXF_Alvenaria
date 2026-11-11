/* Modulação das paredes e leitura das plantas de fiadas (padrão do escritório). */
import {describe, expect, it} from 'vitest';
import {
  lerBarra, barrasDaParede, materiaisDaParede, desenhoModulacao, eixosDaPlanta, leituraDaPlanta, fiadaDeCanaleta, desenhoFiada, lajeNoTopo,
  novaParede, novaLaje, novaAbertura, pavimentoVazio, ESPERA_PADRAO_PHI, premissa, padraoDe, type Primitiva,
  trechosDeCanaleta, acoDasParedes, BARRA_CINTA_PADRAO
} from '../src';
import {defaultConfig, migrate, paginate, floorView, calcStructure} from '../src/motor';

const C = defaultConfig('29');
function casa() {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450); p('e', 300, 0, 300, 450);
  f.openings.push(novaAbertura(C, f.walls[0]!, 'janela', null, 'o'));
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l')!);
  const S = migrate({config: C, floors: [f]});
  return {S, R: paginate(floorView(S, S.floors[0]))};
}
const textos = (ps: Primitiva[]) => ps.filter((p): p is Extract<Primitiva, {t: 'texto'}> => p.t === 'texto');

describe('armadura vertical da parede', () => {
  it('especificação do ponto: "1Ø10" → 1 × Ø10; "2Ø12,5" → 2 × Ø12,5', () => {
    expect(lerBarra('1Ø10')).toEqual({n: 1, phi: 10}); expect(lerBarra('2Ø12,5')).toEqual({n: 2, phi: 12.5}); expect(lerBarra('Ø8')).toEqual({n: 1, phi: 8});
    expect(lerBarra('')).toBeNull();
  });
  it('comprimento = parede 280 + laje 10 + espera 55φ (Ø10 → 55) = 345; no último pavimento, 290', () => {
    const {R} = casa(), l = R.lines.find(x => x.label === 'PAR001')!;
    expect(lajeNoTopo(l)).toBe(10);
    const com = barrasDaParede(l, 'PAR001', {temAcima: true}), sem = barrasDaParede(l, 'PAR001', {temAcima: false});
    const n = l.pts.filter(p => !p.dup).length;
    expect(com.linhas).toHaveLength(1);
    expect(com.linhas[0]).toMatchObject({el: 'PAR001', pos: 'N1', phi: 10, n, comp: 345});
    expect(sem.linhas[0]!.comp).toBe(290);
    expect(com.posDoPonto.size).toBe(n);
  });
  it('a premissa da espera tem padrão 55φ (projeto de referência do escritório)', () => {
    const {S} = casa();
    expect(ESPERA_PADRAO_PHI).toBe(55);
    expect(padraoDe(S, premissa('config.esperaPhi')!)).toBe(55);
  });
});

describe('materiais da parede', () => {
  it('peças por tipo somam as peças das fiadas; argamassa com junta cheia = Σ (L·j + 19·j)·t', () => {
    const {R} = casa(), l = R.lines[0]!, M = materiaisDaParede(l, 'bloco', 1);
    const pecas = l.courses.reduce((a, c) => a + c.pieces.length, 0);
    expect(M.pecas.reduce((a, [, n]) => a + n, 0)).toBe(pecas);
    const arg = l.courses.reduce((a, c) => a + c.pieces.filter(p => !p.grf && p.kind !== 'comp').reduce((b, p) => b + (p.L + 19) * 1 * l.t, 0), 0) / 1e6;
    expect(M.argamassaM3).toBeCloseTo(arg, 9);
    expect(M.grauteM3).toBeCloseTo(l.grautL / 1000, 9);
  });
});

describe('desenho da modulação', () => {
  it('chamadas iguais às do quadro, faixas rotuladas, 1ª e 2ª fiadas e tabelas', () => {
    const {R} = casa(), l = R.lines.find(x => x.label === 'PAR001')!, aco = barrasDaParede(l, 'PAR001', {temAcima: true});
    const d = desenhoModulacao(l, R, {bh: 19, sistema: 'bloco', junta: 1, titulo: 'Modulação da parede PAR001', el: 'PAR001', aco}), t = textos(d.prims).map(x => x.s);
    const r = aco.linhas[0]!;
    expect(t).toContain(`${r.n} Ø10 C=345 (N1)`);
    expect(t).toContain('1 (N1)');
    for (const s of ['Elevação', 'Fiada 1', 'Fiada 2', 'Lista de materiais - PAR001', 'Relação do aço', 'LAJE L001']) expect(t).toContain(s);
    expect(t.some(s => /^\d+x\d+x\d+$/.test(s))).toBe(true); // janela: largura x altura x peitoril
    expect(textos(d.prims).find(x => x.s === '1 (N1)')!.rot).toBe(90);
  });
});

describe('leitura da planta de fiadas', () => {
  it('eixos: letras nas horizontais de cima para baixo (A y=0, B y=450), números nas verticais (1 x=0, 2 x=300, 3 x=600)', () => {
    const {R} = casa(), E = eixosDaPlanta(R);
    expect(E.letras).toEqual([{nome: 'A', y: 0}, {nome: 'B', y: 450}]);
    expect(E.numeros).toEqual([{nome: '1', x: 0}, {nome: '2', x: 300}, {nome: '3', x: 600}]);
  });
  it('cotas entre eixos, indicação de cada parede e o vão anotado', () => {
    const {R} = casa(), d = desenhoFiada(R, 0, 'f'); leituraDaPlanta(R, d.prims);
    const t = textos(d.prims).map(x => x.s);
    expect(t.filter(s => s === '300')).toHaveLength(2); // 1–2 e 2–3
    expect(t).toContain('450');
    for (const l of R.lines) expect(t.filter(s => s === l.label).length).toBeGreaterThanOrEqual(1);
    expect(d.prims.filter(p => p.t === 'poli' && p.c === 'texto' && p.fundo?.[0] === 0).length).toBe(R.lines.length);
    expect(d.prims.filter(p => p.c === 'eixo' && p.t === 'circulo')).toHaveLength(5);
  });
  it('fiada de canaleta: a de mais canaletas entre a 3ª e a penúltima', () => {
    const {R} = casa(), k = fiadaDeCanaleta(R);
    if (k != null) {
      const n = (kk: number) => R.lines.reduce((a, l) => a + (l.courses[kk]?.pieces.filter(p => p.can || p.lb).length ?? 0), 0);
      for (let j = 2; j < R.maxC - 1; j++) expect(n(k)).toBeGreaterThanOrEqual(n(j));
    }
  });
});

describe('armadura horizontal e quinas sem barra repetida', () => {
  const montar = () => {
    const {S, R} = casa(), pag = {F1: R}, alv = calcStructure(S, pag);
    return {S, R, alv, A: acoDasParedes({S, pag, alv})};
  };
  it('cinta do respaldo: corrida na parede de 450 (464 entre faces) e ancorada 55φ nas duas quinas → 464 + 55 + 55 = 574', () => {
    const {R, A} = montar(), l = R.lines.find(x => x.label === 'PAR002')!, a = A.get('F1|' + l.key)!;
    const top = l.courses.length - 1;
    expect(trechosDeCanaleta(l, top)).toEqual([[-7, 457]]);
    expect(a.linhas.find(r => r.obs.startsWith('horizontal na cinta'))).toMatchObject({phi: 10, n: 1, comp: 574});
  });
  it('respaldo da parede com encontro no meio: dois trechos iguais (280 + 55) na mesma posição, 2 barras', () => {
    const {R, A} = montar(), l = R.lines.find(x => x.label === 'PAR001')!, cintas = A.get('F1|' + l.key)!.linhas.filter(r => r.obs.startsWith('horizontal na cinta'));
    expect(cintas).toHaveLength(1);
    expect(cintas[0]).toMatchObject({n: 2, comp: 335});
  });
  it('verga e contraverga de alvenaria armada com a barra dimensionada e o comprimento do motor (vão + 2 × 30)', () => {
    const {S, R, alv, A} = montar(), l = R.lines.find(x => x.label === 'PAR001')!, o = l.ops[0]!, rows = A.get('F1|' + l.key)!.linhas;
    const v = alv.vergas.find((x: any) => x.o.id === o.id)!, b = lerBarra(v.rec.r.sol!.txt)!;
    expect(rows.find(r => r.obs === 'verga de alvenaria armada')).toMatchObject({phi: b.phi, n: b.n, comp: o.w + 2 * S.config.apoio});
    expect(rows.some(r => r.obs === 'contraverga de alvenaria armada')).toBe(true);
  });
  it('ponto de graute de quina ou encontro conta numa parede só; a outra indica a dona', () => {
    const {R, A} = montar();
    const fisico = new Set<string>();
    for (const l of R.lines) for (const p of l.pts) fisico.add(l.o === 'H' ? `${l.x1 + p.d},${l.y1}` : `${l.x1},${l.y1 + p.d}`);
    const contadas = [...A.values()].reduce((s, a) => s + a.linhas.filter(r => r.obs.startsWith('vertical')).reduce((t, r) => t + r.n, 0), 0);
    expect(contadas).toBe(fisico.size);
    const interna = A.get('F1|' + R.lines.find(x => x.label === 'PAR005')!.key)!;
    expect(interna.linhas.filter(r => r.obs.startsWith('vertical'))).toHaveLength(0);
    expect([...interna.donoDoPonto!.values()].sort()).toEqual(['PAR001', 'PAR004']);
  });
  it('verga na fiada do respaldo (porta de 260): sai a barra da cinta e também a da verga, uma vez', () => {
    const f = pavimentoVazio('F1', 'Térreo');
    const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
    p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450);
    const o = novaAbertura(C, f.walls[0]!, 'porta', null, 'o'); o.h = 260; f.openings.push(o);
    f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l')!);
    const S = migrate({config: C, floors: [f]}), R = paginate(floorView(S, S.floors[0])), alv = calcStructure(S, {F1: R});
    const l = R.lines.find(x => x.label === 'PAR001')!, lo = l.ops[0]!;
    expect(lo.kVerga).toBe(l.courses.length - 1);
    const rows = acoDasParedes({S, pag: {F1: R}, alv}).get('F1|' + l.key)!.linhas;
    const v = alv.vergas.find((x: any) => x.o.id === lo.id)!;
    if (!v.concreto) expect(rows.filter(r => r.obs === 'verga de alvenaria armada').reduce((a, r) => a + r.n, 0)).toBe(lerBarra(v.rec.r.sol!.txt)!.n);
    expect(rows.some(r => r.obs.startsWith('horizontal na cinta'))).toBe(true);
  });
  it('a barra das cintas vem da premissa (padrão 1Ø10)', () => {
    const {S} = casa();
    expect(BARRA_CINTA_PADRAO).toBe('1Ø10');
    expect(padraoDe(S, premissa('config.barraCinta')!)).toBe('1Ø10');
  });
});
