import {describe, expect, it} from 'vitest';
import {alturaBaseSapata, limitesForma, posicoesEstacas, solidosEscada, solidosFundacao, solidosPavimento, volume, type Solido} from '../src/resultados/modelo3d';
import type {ResultadoFundacao} from '../src/motor/fundacoes';

const soma = (s: Solido[]) => s.reduce((a, x) => a + volume(x.forma), 0);
const Fp = {hB: 30, bB: 15, radH: 12, radBb: 25, radHb: 30, estDef: 'e1', estacas: [{id: 'e1', nome: 'Escavada Ø25', tipo: 'escavada', D: 25, L: 6, Padm: null}]};

describe('volumes das formas (conta à mão)', () => {
  it('caixa e cilindro', () => {
    expect(volume({t: 'caixa', x1: 0, y1: 0, z1: 0, x2: 10, y2: 20, z2: 30})).toBe(6000);
    // π · 12,5² · 600 = 294 524,3 cm³
    expect(volume({t: 'cilindro', x: 0, y: 0, r: 12.5, z1: -600, z2: 0})).toBeCloseTo(294524.31, 1);
  });
});

describe('posições das estacas no bloco', () => {
  it('3 estacas: triângulo equilátero de lado e com o centro de gravidade no centro', () => {
    const p = posicoesEstacas(3, 75), d = (i: number, j: number) => Math.hypot(p[i]![0] - p[j]![0], p[i]![1] - p[j]![1]);
    expect(d(0, 1)).toBeCloseTo(75, 9); expect(d(1, 2)).toBeCloseTo(75, 9); expect(d(0, 2)).toBeCloseTo(75, 9);
    expect(p.reduce((a, q) => a + q[0], 0)).toBeCloseTo(0, 9); expect(p.reduce((a, q) => a + q[1], 0)).toBeCloseTo(0, 9);
  });
  it('2 e 4 estacas', () => {
    expect(posicoesEstacas(2, 75)).toEqual([[-37.5, 0], [37.5, 0]]);
    expect(posicoesEstacas(4, 80)).toEqual([[-40, -40], [40, -40], [-40, 40], [40, 40]]);
  });
});

describe('escada', () => {
  // lance em +x de 280 cm, subindo 280 cm: 16 degraus de 17,5 × 17,5 cm (α = 45°)
  const e = {id: 'e', name: 'E1', x1: 0, y1: 0, x2: 280, y2: 100, dir: '+x', base: 0, top: 280, esp: 10};
  it('laje inclinada: espessura vertical esp/cos α e volume L · largura · esp/cos α', () => {
    const s = solidosEscada(e, {espelho: 17.5}), laje = s[0]!;
    expect(s.length).toBe(17);
    expect(limitesForma(laje.forma).min[2]).toBeCloseTo(-10 * Math.SQRT2, 9);
    // 280 · 100 · 14,142 = 395 979,8 cm³
    expect(volume(laje.forma)).toBeCloseTo(395979.8, 0);
  });
  it('degraus em cunha: ½ · piso · espelho · largura cada', () => {
    const s = solidosEscada(e, {espelho: 17.5}).slice(1);
    expect(volume(s[0]!.forma)).toBeCloseTo(15312.5, 6);
    expect(soma(s)).toBeCloseTo(16 * 15312.5, 4);
    expect(limitesForma(s[15]!.forma).max[2]).toBeCloseTo(280, 9);
  });
  it('o sentido da subida não muda os volumes (faces sempre para fora)', () => {
    for (const dir of ['-x', '+y', '-y']) {
      const f = dir.endsWith('y') ? {...e, x2: 100, y2: 280, dir} : {...e, dir};
      expect(soma(solidosEscada(f, {espelho: 17.5}))).toBeCloseTo(395979.8 + 245000, 0);
    }
  });
});

describe('pavimento', () => {
  it('viga com fundo em top − h e pilar da paginação', () => {
    const R: any = {
      beams: [{bm: {id: 'v1', name: 'V1', x1: 0, y1: 100, x2: 400, y2: 100, b: 14, h: 40}, top: 280, bot: 240, bo: 'H'}],
      pillars: [{pl: {id: 'p1', name: 'P1', x: 0, y: 0, bx: 20, by: 30}, top: 280, bot: 0}]
    };
    const s = solidosPavimento(R, [], {});
    expect(s[0]!.forma).toEqual({t: 'caixa', x1: 0, y1: 93, z1: 240, x2: 400, y2: 107, z2: 280});
    expect(volume(s[0]!.forma)).toBe(400 * 14 * 40);
    expect(s[1]!.forma).toEqual({t: 'caixa', x1: -10, y1: -15, z1: 0, x2: 10, y2: 15, z2: 280});
    expect(s.map(x => x.el.tipo)).toEqual(['viga', 'pilar']);
  });
});

describe('fundação', () => {
  it('sapata chanfrada: base h0 e tronco de pirâmide até o colarinho', () => {
    // B = 100, h = 45 → h0 = 20; topo 20 × 20 (bB + 5); tronco: 25/3 · (100² + 20² + 100·20) = 103 333,3
    expect(alturaBaseSapata(45)).toBe(20);
    expect(alturaBaseSapata(90)).toBe(30);
    const s = solidosFundacao({blocos: [], sapatas: [{id: 's', name: 'S1', x: 0, y: 0, B: 100, h: 45}], baldrames: [], radiers: []}, null, Fp);
    expect(s.length).toBe(2);
    expect(volume(s[0]!.forma)).toBe(200000);
    expect(volume(s[1]!.forma)).toBeCloseTo(103333.33, 1);
    expect(limitesForma(s[1]!.forma).max[2]).toBe(-30);
    expect(limitesForma(s[0]!.forma).min[2]).toBe(-75);
  });
  it('bloco com as dimensões do motor e estacas abaixo dele', () => {
    const K = {blocks: [{el: {id: 'b'}, a: 120, b: 60, h: 50, e: 75}]} as unknown as ResultadoFundacao; // só os campos lidos pelo 3D
    const s = solidosFundacao({blocos: [{id: 'b', name: 'B1', x: 200, y: 100, n: 2, dir: 'x', est: 'e1'}], sapatas: [], baldrames: [], radiers: []}, K, Fp);
    expect(s[0]!.forma).toEqual({t: 'caixa', x1: 140, y1: 70, z1: -80, x2: 260, y2: 130, z2: -30});
    expect(s.slice(1).map(x => x.forma)).toEqual([
      {t: 'cilindro', x: 162.5, y: 100, r: 12.5, z1: -680, z2: -75},
      {t: 'cilindro', x: 237.5, y: 100, r: 12.5, z1: -680, z2: -75}]);
  });
  it('radier com viga de borda no perímetro', () => {
    // laje 500 × 400 × 12 = 2 400 000; borda: (500·400 − 450·350) · (30 − 12) = 42 500 · 18 = 765 000
    const s = solidosFundacao({blocos: [], sapatas: [], baldrames: [], radiers: [{id: 'r', name: 'R1', x1: 0, y1: 0, x2: 500, y2: 400, h: null}]}, null, Fp);
    expect(volume(s[0]!.forma)).toBe(2400000);
    expect(soma(s.slice(1))).toBe(765000);
  });
  it('baldrame com topo em z = 0 e sapata corrida embaixo', () => {
    const K = {beams: [{vb: {id: 'v'}, b: 15, h: 30, Bc: 50, hc: 25}]} as unknown as ResultadoFundacao;
    const s = solidosFundacao({blocos: [], sapatas: [], baldrames: [{id: 'v', name: 'VB1', x1: 0, y1: 0, x2: 0, y2: 300, b: null, h: null, corrida: true, Bc: null}], radiers: []}, K, Fp);
    expect(s[0]!.forma).toEqual({t: 'caixa', x1: -7.5, y1: -7.5, z1: -30, x2: 7.5, y2: 307.5, z2: 0});
    expect(s[1]!.forma).toEqual({t: 'caixa', x1: -25, y1: -7.5, z1: -55, x2: 25, y2: 307.5, z2: -30});
  });
});
