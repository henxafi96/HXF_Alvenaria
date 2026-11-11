/* Níveis intermediários e lançamento da fundação: valores de referência à mão (fiada de 20 cm, pé-direito 280). */
import {describe, expect, it} from 'vitest';
import {
  novoNivel, alturaDeNivel, definirAlturaNivel, excluirNivel, vincularNivel, novaParede, novaViga, novaLaje, novaEscada, pavimentoVazio,
  novoBloco, novaSapata, novaBaldrame, novoRadier, moverFundacao, moverAlcaFundacao, excluirFundacao, editarFundacao, type PavimentoL, type ProjetoComFundacao
} from '../src';
import {defaultConfig, migrate, paginate, floorView, calcStructure, fundAll, type ElementosFundacao} from '../src/motor';

const C = defaultConfig('29');
function casa(): PavimentoL {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450); p('e', 300, 0, 300, 450);
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'L')!);
  return f;
}

describe('níveis intermediários', () => {
  it('nível novo a meia altura: 280/2 = 140 (7 fiadas); já ocupado → 120', () => {
    const f = casa(), n1 = novoNivel(f, C, 'n1');
    expect(n1).toEqual({id: 'n1', name: 'Patamar 1', z: 140});
    f.niveis.push(n1);
    expect(novoNivel(f, C, 'n2')).toEqual({id: 'n2', name: 'Patamar 2', z: 120});
  });
  it('altura em fiadas inteiras: 133 → 140, 5 → 20 (mínimo uma fiada)', () => {
    expect(alturaDeNivel(C, 133)).toBe(140); expect(alturaDeNivel(C, 5)).toBe(20);
  });
  it('elementos lançados no nível: parede até 140, viga com topo 140, patamar L002 com uso de corredor, escada chega a 150', () => {
    const f = casa(), n = novoNivel(f, C, 'n'); f.niveis.push(n);
    expect(novaParede(f, {x: 0, y: 200}, {x: 300, y: 200}, 'estrutural', 'w', n)).toMatchObject({h: 140, nv: 'n'});
    expect(novaViga(f, {x: 0, y: 200}, {x: 300, y: 200}, C, 'v', n)).toMatchObject({top: 140, nv: 'n'});
    expect(novaLaje(f, {x: 0, y: 300}, {x: 300, y: 450}, C, 'l', n)).toMatchObject({name: 'L002', level: 140, nv: 'n', uso: 'corr'});
    expect(novaEscada(f, {x: 0, y: 0}, {x: 90, y: 300}, C, 'e', n)).toMatchObject({base: 0, top: 150, nv: 'n'});
  });
  it('mudar a altura leva junto laje, viga, parede e a chegada da escada; excluir desfaz o vínculo', () => {
    const f = casa(), n = novoNivel(f, C, 'n'); f.niveis.push(n);
    f.walls.push(novaParede(f, {x: 0, y: 200}, {x: 300, y: 200}, 'estrutural', 'w', n)!);
    f.beams.push(novaViga(f, {x: 300, y: 200}, {x: 600, y: 200}, C, 'v', n)!);
    f.slabs.push(novaLaje(f, {x: 0, y: 300}, {x: 300, y: 450}, C, 'l', n)!);
    f.stairs.push(novaEscada(f, {x: 0, y: 0}, {x: 90, y: 300}, C, 'e', n)!);
    definirAlturaNivel(f, C, 'n', 163);
    expect(f.niveis[0]!.z).toBe(160);
    expect(f.walls.find(w => w.id === 'w')!.h).toBe(160); expect(f.beams[0]!.top).toBe(160);
    expect(f.slabs.find(s => s.id === 'l')!.level).toBe(160); expect(f.stairs[0]!.top).toBe(170);
    excluirNivel(f, 'n');
    expect(f.niveis).toHaveLength(0); expect(f.slabs.find(s => s.id === 'l')).not.toHaveProperty('nv');
    expect(f.slabs.find(s => s.id === 'l')!.level).toBe(160);
  });
  it('desvincular: laje volta ao pé-direito (280), parede e viga ao automático (null)', () => {
    const l: Record<string, unknown> = {nv: 'n', level: 140}, w: Record<string, unknown> = {nv: 'n', h: 140};
    vincularNivel(l, 'laje', null, C); vincularNivel(w, 'parede', null, C);
    expect(l).toEqual({level: 280}); expect(w).toEqual({h: null});
    vincularNivel(w, 'parede', {id: 'k', name: 'Patamar 1', z: 120}, C); expect(w).toEqual({h: 120, nv: 'k'});
  });
  it('a paginação aceita a parede que sobe só até o nível (7 fiadas de 20 = 140)', () => {
    const f = casa(), n = novoNivel(f, C, 'n'); f.niveis.push(n);
    f.walls.push(novaParede(f, {x: 0, y: 225}, {x: 300, y: 225}, 'estrutural', 'w', n)!);
    const S = migrate({config: C, floors: [f]}), R = paginate(floorView(S, S.floors[0]));
    expect(R.lines.find(l => l.ids.includes('w'))!.nC).toBe(7);
  });
});

describe('lançamento da fundação', () => {
  const vazio = (): ElementosFundacao => ({blocos: [], sapatas: [], baldrames: [], radiers: []});
  it('bloco com 1 estaca do tipo padrão, alinhado com a parede; sapata automática', () => {
    const els = vazio();
    expect(novoBloco(els, {x: 0, y: 225}, true, 'E1', 'b')).toEqual({id: 'b', name: 'B1', x: 0, y: 225, n: 1, dir: 'y', est: 'E1'});
    expect(novaSapata(els, {x: 300, y: 0}, 's')).toEqual({id: 's', name: 'S1', x: 300, y: 0, B: null, h: null});
  });
  it('baldrame normalizada e ortogonal; radier pelos cantos', () => {
    const els = vazio();
    expect(novaBaldrame(els, {x: 300, y: 450}, {x: 300, y: 0}, 'v')).toMatchObject({name: 'VB1', x1: 300, y1: 0, x2: 300, y2: 450, b: null, corrida: false});
    expect(novaBaldrame(els, {x: 0, y: 0}, {x: 30, y: 40}, 'v')).toBeNull();
    expect(novoRadier(els, {x: 610, y: 460}, {x: -10, y: -10}, 'r')).toEqual({id: 'r', name: 'R1', x1: -10, y1: -10, x2: 610, y2: 460, h: null});
  });
  it('mover, alças e excluir', () => {
    const els = vazio();
    els.blocos.push(novoBloco(els, {x: 0, y: 0}, false, 'E1', 'b'));
    els.baldrames.push(novaBaldrame(els, {x: 0, y: 0}, {x: 600, y: 0}, 'v')!);
    els.radiers.push(novoRadier(els, {x: 0, y: 0}, {x: 600, y: 450}, 'r')!);
    moverFundacao(els, 'bloco', 'b', 15, -30); expect(els.blocos[0]).toMatchObject({x: 15, y: -30});
    moverFundacao(els, 'baldrame', 'v', 0, 30); expect(els.baldrames[0]).toMatchObject({y1: 30, y2: 30});
    moverAlcaFundacao(els, 'baldrame', 'v', 2, {x: 450, y: 50}); expect(els.baldrames[0]).toMatchObject({x1: 0, x2: 450, y2: 30});
    moverAlcaFundacao(els, 'radier', 'r', 0, {x: -15, y: -15}); expect(els.radiers[0]).toMatchObject({x1: -15, y1: -15, x2: 600, y2: 450});
    expect(excluirFundacao(els, 'bloco', 'b')).toBe(true); expect(els.blocos).toHaveLength(0);
  });
  it('editarFundacao cria as listas que faltam e não altera o original', () => {
    const S: ProjetoComFundacao = {fund: {sigma: 150}};
    const N = editarFundacao(S, els => { els.sapatas.push(novaSapata(els, {x: 0, y: 0}, 's')); });
    expect(S).toEqual({fund: {sigma: 150}});
    expect(N.fund.els).toMatchObject({blocos: [], baldrames: [], radiers: [], sapatas: [{name: 'S1'}]});
  });
  it('radier lançado sob a casa recebe todas as paredes (nenhuma parede sem fundação)', () => {
    const S = migrate({config: C, floors: [casa()]});
    const N = editarFundacao(S, els => { els.radiers.push(novoRadier(els, {x: -17, y: -17}, {x: 617, y: 467}, 'r')!); });
    const pag = {F1: paginate(floorView(N, N.floors[0]))}, K = fundAll(N, pag, calcStructure(N, pag));
    expect(K.radiers).toHaveLength(1);
    expect(K.free).toEqual([]);
  });
});
