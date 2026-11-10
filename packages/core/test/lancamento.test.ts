/* Lançamento e edição em planta: valores de referência calculados à mão (família 29: M = 14 + 1 = 15 cm, fiada 20 cm). */
import {describe, expect, it} from 'vitest';
import {nomePorPavimento, numerarPavimentos, renomearPorPavimento, 
  proximoNome, encaixar, referenciasDeEncaixe, ortogonal, novaParede, novaViga, novaLaje, novaEscada, novaAbertura, novoPontoGraute,
  novoPilar, inicioModulado, ajustarAbertura, ajustarPilar, moverParede, moverPonta, moverPontaViga, moverCanto, excluirElemento, copiarPavimento,
  pavimentoVazio, editarPavimento, paredeEm, modulo, alturaFiada, type PavimentoL, type ParedeL, type ProjetoL
} from '../src';
import {defaultConfig, migrate, paginate, floorView, openingIssues} from '../src/motor';

const C = defaultConfig('29');
let n = 0;
const id = (): string => 'id' + ++n;

/** casa 600 × 450 com parede interna em x = 300 e laje em todo o retângulo */
function casa(): PavimentoL {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id())!);
  p(0, 0, 600, 0); p(0, 0, 0, 450); p(600, 0, 600, 450); p(0, 450, 600, 450); p(300, 0, 300, 450);
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, id())!);
  return f;
}
const parede = (f: PavimentoL, nome: string): ParedeL => f.walls.find(w => w.name === nome)!;

describe('módulo e nomes', () => {
  it('família 29: M = 15 cm e fiada de 20 cm', () => { expect(modulo(C)).toBe(15); expect(alturaFiada(C)).toBe(20); });
  it('próximo nome continua do maior número', () => {
    expect(proximoNome([], 'P')).toBe('P1');
    expect(proximoNome([{name: 'P1'}, {name: 'P7'}, {name: 'PL3'}], 'P')).toBe('P8');
    expect(proximoNome([{name: 'P1'}, {name: 'PL3'}], 'PL')).toBe('PL4');
  });
});

describe('encaixe do cursor', () => {
  const ref = referenciasDeEncaixe(casa().walls);
  it('prende na ponta da parede dentro da tolerância', () => expect(encaixar({x: 598, y: 447}, ref, 10, 15)).toEqual({x: 600, y: 450, tipo: 'ponta'}));
  it('alinha com o eixo x = 300 e põe y na malha de 15 (212 → 210)', () => expect(encaixar({x: 297, y: 212}, ref, 10, 15)).toEqual({x: 300, y: 210, tipo: 'alinhamento'}));
  it('longe de tudo: malha de 15 (157, 233 → 150, 240)', () => expect(encaixar({x: 157, y: 233}, ref, 2, 15)).toEqual({x: 150, y: 240, tipo: 'malha'}));
  it('ortogonal mantém a maior componente', () => {
    expect(ortogonal({x: 0, y: 0}, {x: 300, y: 40})).toEqual({x: 300, y: 0});
    expect(ortogonal({x: 0, y: 0}, {x: 30, y: -200})).toEqual({x: 0, y: -200});
  });
});

describe('criação', () => {
  it('parede normalizada (da esquerda para a direita) e recusa inclinada ou de comprimento zero', () => {
    const f = pavimentoVazio('F', 'T');
    expect(novaParede(f, {x: 600, y: 0}, {x: 0, y: 0}, 'vedacao', 'a')).toMatchObject({x1: 0, x2: 600, name: 'PAR001', kind: 'vedacao', t: null, h: null});
    expect(novaParede(f, {x: 0, y: 0}, {x: 10, y: 10}, 'estrutural', 'b')).toBeNull();
    expect(novaParede(f, {x: 5, y: 5}, {x: 5, y: 5}, 'estrutural', 'c')).toBeNull();
  });
  it('viga 14 × 40 (2 fiadas de 20), laje de 10 cm no pé-direito 280, escada sobe no lado maior até 290', () => {
    const f = casa();
    expect(novaViga(f, {x: 0, y: 200}, {x: 300, y: 200}, C, 'v')).toMatchObject({name: 'V001', b: 14, h: 40, top: null});
    expect(novaLaje(f, {x: 600, y: 450}, {x: 300, y: 0}, C, 'l')).toMatchObject({name: 'L002', x1: 300, y1: 0, x2: 600, y2: 450, esp: 10, level: 280});
    expect(novaEscada(f, {x: 0, y: 0}, {x: 90, y: 300}, C, 'e')).toMatchObject({dir: '+y', base: 0, top: 290, esp: 12});
  });
  it('porta: 90 → 91 (6 M + junta), início 157 = 7 + 10·15, topo 220 (11 fiadas)', () => {
    const w = parede(casa(), 'PAR001');
    // pos = snap(200 − 45,5 − 7 = 147,5; 15) + 7 = 150 + 7
    expect(novaAbertura(C, w, 'porta', 200, 'o')).toEqual({id: 'o', wallId: w.id, type: 'porta', pos: 157, w: 91, sill: 0, h: 220});
  });
  it('janela: 120 → 121, início 247 (snap(232,5) = 240), peitoril 100 e vão de 120', () => {
    const w = parede(casa(), 'PAR001');
    expect(novaAbertura(C, w, 'janela', 300, 'o')).toMatchObject({pos: 247, w: 121, sill: 100, h: 120});
  });
  it('sem bloco especial (T), a largura vai a múltiplo de 2M = 30: 90 → 90 + 1; 120 → 120 + 1', () => {
    const C2 = {...C, blocks: C.blocks.map(b => b.kind === 'especial' ? {...b, active: false} : b)};
    const w = parede(casa(), 'PAR001');
    expect(novaAbertura(C2, w, 'porta', 200, 'o').w).toBe(91);
    expect(novaAbertura(C2, w, 'janela', 200, 'o').w).toBe(121);
  });
  it('a abertura padrão fica modulada: a paginação não aponta problema nela', () => {
    const f = casa(), w = parede(f, 'PAR001');
    f.openings.push(novaAbertura(C, w, 'porta', 150, 'pt'), novaAbertura(C, w, 'janela', 450, 'jn'));
    const S = migrate({config: C, floors: [f]}), R = paginate(floorView(S, S.floors[0]));
    const l = R.lines.find(x => x.ids.includes(w.id))!;
    for (const o of l.ops) expect(openingIssues(o, l, C, 15)).toEqual([]);
  });
  it('arrastar um vão de 121: centro em 400 → início 337 (snap(332,5) = 330 + 7); perto da ponta fica a 7 da face', () => {
    const w = parede(casa(), 'PAR001');
    expect(inicioModulado(C, w, 121, 400)).toBe(337);
    expect(inicioModulado(C, w, 121, 30)).toBe(7);
    expect(inicioModulado(C, w, 121, 590)).toBe(472);
  });
  it('ponto de graute no múltiplo de M (103 → 105) com a barra padrão, limitado ao comprimento', () => {
    const w = parede(casa(), 'PAR001');
    expect(novoPontoGraute(C, w, 103, 'g')).toEqual({id: 'g', wallId: w.id, type: 'ponto', pos: 105, bar: '1Ø10'});
    expect(novoPontoGraute(C, w, 640, 'g').pos).toBe(600);
  });
  it('pilar no meio da parede: 29 × 14 com centro em 202,5 (faces em 188 e 217); na ponta: 14 × 14', () => {
    const f = casa(), w = parede(f, 'PAR001');
    // centro = snap(200 − 7,5; 15) + 7,5 = 195 + 7,5
    expect(novoPilar(f, C, {x: 200, y: 0}, w, 'p')).toMatchObject({x: 202.5, y: 0, bx: 29, by: 14, name: 'P001', mat: 'concreto'});
    expect(novoPilar(f, C, {x: 600, y: 0}, w, 'p')).toMatchObject({x: 600, y: 0, bx: 14, by: 14});
    const v = parede(f, 'PAR002');
    expect(novoPilar(f, C, {x: 0, y: 100}, v, 'p')).toMatchObject({x: 0, y: 97.5, bx: 14, by: 29});
  });
  it('parede sob o cursor pela faixa de espessura', () => {
    const f = casa();
    expect(paredeEm(f.walls, C, {x: 150, y: 6}, 0)?.name).toBe('PAR001');
    expect(paredeEm(f.walls, C, {x: 150, y: 12}, 0)).toBeNull();
    expect(paredeEm(f.walls, C, {x: 150, y: 12}, 6)?.name).toBe('PAR001');
  });
});

describe('ajustes à modulação', () => {
  it('vão 100 × 120 em 150 com peitoril 95 → início 157, largura 106, peitoril 100, topo 220', () => {
    // pos: snap(143; 15) + 7 = 157 · w: snap(99; 15) + 1 = 106 · topo: snap(215; 20) = 220 · peitoril: snap(95; 20) = 100
    expect(ajustarAbertura(C, 14, {pos: 150, w: 100, sill: 95, h: 120})).toEqual({pos: 157, w: 106, sill: 100, h: 120});
  });
  it('pilar 30 × 20 em (205, 3) sobre parede horizontal em y = 0 → 29 × 20: só a direção da parede (x) é ajustada', () => {
    // bx = 14 + round(16/15)·15 = 29; off = 7,5; x = 0 + snap(205 − 7,5; 15) + 7,5 = 195 + 7,5
    expect(ajustarPilar(15, {x: 205, y: 3, bx: 30, by: 20}, {x1: 0, t: 14}, null)).toEqual({x: 202.5, y: 3, bx: 29, by: 20});
  });
});

describe('edição', () => {
  it('mover a parede de baixo 30 cm para cima leva as pontas das verticais e a borda da laje', () => {
    const f = casa(), p4 = parede(f, 'PAR004');
    expect(moverParede(f, p4.id, -30)).toBe(true);
    expect(p4).toMatchObject({y1: 420, y2: 420});
    for (const nome of ['PAR002', 'PAR003', 'PAR005']) expect(parede(f, nome).y2).toBe(420);
    expect(parede(f, 'PAR001').y1).toBe(0);
    expect(f.slabs[0]).toMatchObject({y1: 0, y2: 420});
  });
  it('mover a parede interna leva só o que encosta nela (a laje inteira não tem borda em x = 300)', () => {
    const f = casa(), p5 = parede(f, 'PAR005');
    f.pillars.push(novoPilar(f, C, {x: 300, y: 450}, p5, 'pl'));
    moverParede(f, p5.id, 45);
    expect(p5).toMatchObject({x1: 345, x2: 345});
    expect(parede(f, 'PAR001')).toMatchObject({x1: 0, x2: 600});
    expect(f.slabs[0]).toMatchObject({x1: 0, x2: 600});
    expect(f.pillars[0]).toMatchObject({x: 345, y: 450});
  });
  it('mover a ponta inicial mantém aberturas e graute no mesmo lugar da planta', () => {
    const f = casa(), w = parede(f, 'PAR001');
    f.openings.push(novaAbertura(C, w, 'porta', 200, 'o')); f.grout.push(novoPontoGraute(C, w, 300, 'g'));
    expect(moverPonta(f, w.id, 1, -30)).toBe(true);
    expect(w.x1).toBe(-30); expect(f.openings[0]!.pos).toBe(187); expect(f.grout[0]!.pos).toBe(330);
    expect(moverPonta(f, w.id, 2, 630)).toBe(true); expect(w.x2).toBe(630); expect(f.openings[0]!.pos).toBe(187);
    expect(moverPonta(f, w.id, 2, -30)).toBe(false);
  });
  it('ponta de viga fica ortogonal; canto de laje normaliza o retângulo', () => {
    const f = casa(); f.beams.push(novaViga(f, {x: 0, y: 200}, {x: 300, y: 200}, C, 'v')!);
    moverPontaViga(f, 'v', 2, {x: 450, y: 210}); expect(f.beams[0]).toMatchObject({x1: 0, y1: 200, x2: 450, y2: 200});
    const l = f.slabs[0]!; moverCanto(l, 2, {x: -60, y: 300});
    expect(l).toMatchObject({x1: -60, y1: 0, x2: 0, y2: 300});
  });
  it('excluir parede remove as aberturas e o graute dela', () => {
    const f = casa(), w = parede(f, 'PAR001');
    f.openings.push(novaAbertura(C, w, 'porta', 200, 'o')); f.grout.push(novoPontoGraute(C, w, 300, 'g'));
    expect(excluirElemento(f, 'parede', w.id)).toBe(true);
    expect(f.walls).toHaveLength(4); expect(f.openings).toHaveLength(0); expect(f.grout).toHaveLength(0);
    expect(excluirElemento(f, 'laje', 'nada')).toBe(false);
  });
});

describe('pavimentos e projeto', () => {
  it('cópia de pavimento troca os ids e remapeia aberturas', () => {
    const f = casa(), w = parede(f, 'PAR001'); f.openings.push(novaAbertura(C, w, 'porta', 200, 'o'));
    let k = 0; const g = copiarPavimento(f, '1º pavimento', () => 'c' + ++k);
    expect(g.walls.map(x => x.name)).toEqual(f.walls.map(x => x.name));
    expect(new Set(g.walls.map(x => x.id)).has(w.id)).toBe(false);
    expect(g.openings[0]!.wallId).toBe(g.walls[0]!.id);
  });
  it('editarPavimento não altera o original e espelha o pavimento editado no topo', () => {
    const S: ProjetoL = migrate({config: C, floors: [casa(), pavimentoVazio('F2', 'Superior')]});
    const antes = JSON.stringify(S);
    const N = editarPavimento(S, 'F2', f => { f.walls.push(novaParede(f, {x: 0, y: 0}, {x: 300, y: 0}, 'estrutural', 'nova')!); });
    expect(JSON.stringify(S)).toBe(antes);
    expect(N.active).toBe('F2');
    expect((N as unknown as {walls: unknown}).walls).toBe(N.floors[1]!.walls);
    expect(N.floors[1]!.walls).toHaveLength(1);
    // depois da edição, o projeto continua válido para a paginação
    expect(paginate(floorView(migrate(N), N.floors[1])).lines).toHaveLength(1);
  });
});

describe('nomenclatura por pavimento (padrão do escritório)', () => {
  it('térreo 00X, superior 10X: a sequência continua dentro da centena do pavimento', () => {
    expect(nomePorPavimento([], 'PAR', 0)).toBe('PAR001');
    expect(nomePorPavimento([{name: 'PAR001'}, {name: 'PAR007'}, {name: 'PAR103'}, {name: 'P1'}], 'PAR', 0)).toBe('PAR008');
    expect(nomePorPavimento([{name: 'PAR001'}, {name: 'PAR103'}], 'PAR', 1)).toBe('PAR104');
    expect(nomePorPavimento([{name: 'PAR001'}], 'P', 0)).toBe('P001');
    expect(nomePorPavimento([{name: 'LE001'}], 'L', 2)).toBe('L201');
  });
  it('pavimento novo nasce com a centena dele; cópia do térreo vira 10X com a mesma sequência', () => {
    const f = casa(); f.num = 0;
    const g = copiarPavimento(f, 'Superior', (() => { let i = 0; return () => 'id' + i++; })());
    const S = {floors: [f, g]}; numerarPavimentos(S);
    expect(g.walls.map(w => w.name)).toEqual(['PAR101', 'PAR102', 'PAR103', 'PAR104', 'PAR105']);
    expect(f.walls[0]!.name).toBe('PAR001');
    expect(novaParede(g, {x: 0, y: 200}, {x: 300, y: 200}, 'estrutural', 'z')!.name).toBe('PAR106');
  });
  it('renomear pelo padrão: horizontais de cima para baixo, depois verticais da esquerda para a direita', () => {
    const f = casa();
    for (const w of f.walls) w.name = 'X';
    renomearPorPavimento(f, 1);
    const nome = (x1: number, y1: number, x2: number, y2: number) => f.walls.find(w => w.x1 === x1 && w.y1 === y1 && w.x2 === x2 && w.y2 === y2)!.name;
    expect(nome(0, 0, 600, 0)).toBe('PAR101');
    expect(nome(0, 450, 600, 450)).toBe('PAR102');
    expect(nome(0, 0, 0, 450)).toBe('PAR103');
    expect(nome(300, 0, 300, 450)).toBe('PAR104');
    expect(nome(600, 0, 600, 450)).toBe('PAR105');
  });
});
