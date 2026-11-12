import {describe, expect, it} from 'vitest';
import {pontoNoQuadrante, pontosDaBase, verticesDaBase, ortogonal, type PlantaBase} from '../src';

/**
 * Ferramenta de quadrante (QiBuilder; vídeo do dono de 12/11/2026, lancamento-quadrante.md). Valores de referência
 * à mão, parede de 15 cm na planta de arquitetura → deslocamento 7,5 × 7,5 (padrão pedido pelo dono).
 */
describe('ponto no quadrante', () => {
  it('canto externo da face + (7,5; 7,5) para dentro = cruzamento dos eixos', () => {
    expect(pontoNoQuadrante({x: 0, y: 0}, {x: 3, y: 4}, 7.5, 7.5)).toEqual({x: 7.5, y: 7.5, sx: 1, sy: 1});
    expect(pontoNoQuadrante({x: 400, y: 0}, {x: 390, y: 20}, 7.5, 7.5)).toMatchObject({x: 392.5, y: 7.5});
    expect(pontoNoQuadrante({x: 400, y: 300}, {x: 399, y: 299}, 7.5, 7.5)).toMatchObject({x: 392.5, y: 292.5});
    expect(pontoNoQuadrante({x: 0, y: 300}, {x: 1, y: 250}, 7.5, 7.5)).toMatchObject({x: 7.5, y: 292.5});
  });
  it('cômodo de 400 × 300 nas faces externas, paredes de 15 cm: eixos de 385 × 285 em cadeia', () => {
    const d = 7.5, pts = [[{x: 0, y: 0}, {x: 5, y: 5}], [{x: 400, y: 0}, {x: 395, y: 5}], [{x: 400, y: 300}, {x: 395, y: 295}], [{x: 0, y: 300}, {x: 5, y: 295}]]
      .map(([r, c]) => pontoNoQuadrante(r!, c!, d, d));
    const comp = pts.map((p, i) => { const q = pts[(i + 1) % 4]!, b = ortogonal(p, q); return Math.abs(b.x - p.x) + Math.abs(b.y - p.y); });
    expect(comp).toEqual([385, 285, 385, 285]);
  });
  it('dx e dy diferentes; cursor sobre a linha da referência vai para o lado positivo; sinal do deslocamento ignorado', () => {
    expect(pontoNoQuadrante({x: 100, y: 50}, {x: 90, y: 60}, 10, 7.5)).toMatchObject({x: 90, y: 57.5, sx: -1, sy: 1});
    expect(pontoNoQuadrante({x: 100, y: 50}, {x: 100, y: 50}, 7.5, 7.5)).toMatchObject({x: 107.5, y: 57.5});
    expect(pontoNoQuadrante({x: 0, y: 0}, {x: -1, y: -1}, -7.5, -7.5)).toMatchObject({x: -7.5, y: -7.5});
    expect(pontoNoQuadrante({x: 0.123, y: 0}, {x: 1, y: 1}, 7.5, 7.5).x).toBe(7.62);
  });
});

describe('pontos de encaixe da planta base', () => {
  // planta em cm (escala 1, origem 0): face de uma parede horizontal e a face de uma parede que chega nela em T
  const base = (camadas: Record<string, number[]>, ocultas: string[] = []): PlantaBase =>
    ({nome: 't', unidade: 'cm', camadas, textos: [], limites: null, escala: 1, origem: {x: 0, y: 0}, ocultas, visivel: true} as unknown as PlantaBase);
  it('o canto do encontro em T só existe como interseção: entra junto com os vértices', () => {
    // face y = 0 de 0 a 400; parede que chega: faces x = 192,5 e x = 207,5 de y = 0 a y = -200 (para cima no DXF)
    const b = base({A: [0, 0, 400, 0, 192.5, 0, 192.5, -200, 207.5, 0, 207.5, -200]});
    const v = verticesDaBase(b), p = pontosDaBase(b);
    expect(v).toHaveLength(6);
    expect(p).toHaveLength(6); // os toques em T já são vértices
    // agora a face horizontal passa por cima do encontro sem vértice ali (linha contínua) e uma parede cruza
    const c = base({A: [0, 0, 400, 0, 100, -50, 100, 50]});
    expect(verticesDaBase(c)).toHaveLength(4);
    expect(pontosDaBase(c)).toEqual(expect.arrayContaining([{x: 100, y: 0}]));
    expect(pontosDaBase(c)).toHaveLength(5);
  });
  it('camadas ocultas e linhas inclinadas não geram interseção; planta oculta não gera pontos', () => {
    const c = base({A: [0, 0, 400, 0], B: [100, -50, 100, 50], C: [0, -50, 400, 50]}, ['B']);
    expect(pontosDaBase(c)).toHaveLength(4);
    expect(pontosDaBase({...c, visivel: false} as PlantaBase)).toHaveLength(0);
  });
});
