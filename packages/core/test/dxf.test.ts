/* Planta base em DXF: geometria conferida à mão (arcos, blocos com escala e rotação, unidades e origem). */
import {describe, expect, it} from 'vitest';
import {lerDxf, paraProjeto, paraDxf, matrizSvg, calibrar, verticesDaBase, tamanhoDaBase} from '../src';

const g = (...xs: (string | number)[]): string => xs.map(String).join('\n');
/** monta um DXF mínimo: cabeçalho opcional com $INSUNITS, blocos e entidades */
function dxf({unidade, blocos = '', ents}: {unidade?: number; blocos?: string; ents: string}): string {
  const head = unidade != null ? g(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, unidade, 0, 'ENDSEC') : '';
  return [head, g(0, 'SECTION', 2, 'BLOCKS'), blocos, g(0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES'), ents, g(0, 'ENDSEC', 0, 'EOF')].filter(Boolean).join('\n');
}
const line = (cam: string, x1: number, y1: number, x2: number, y2: number) => g(0, 'LINE', 8, cam, 10, x1, 20, y1, 11, x2, 21, y2);

describe('leitura', () => {
  it('LINE em mm: escala 0,1 cm/unidade, limites e origem no canto superior esquerdo', () => {
    const b = lerDxf(dxf({unidade: 4, ents: line('PAREDE', 0, 0, 6000, 0) + '\n' + line('PAREDE', 0, 0, 0, 4500)}), 'casa.dxf');
    expect(b.escala).toBe(0.1); expect(b.unidade).toBe(4);
    expect(b.camadas.PAREDE).toEqual([0, 0, 6000, 0, 0, 0, 0, 4500]);
    expect(b.limites).toEqual({x0: 0, y0: 0, x1: 6000, y1: 4500});
    expect(b.origem).toEqual({x: 0, y: 4500});
    // canto inferior direito do desenho → (600, 450) na planta
    expect(paraProjeto(b, 6000, 0)).toEqual({x: 600, y: 450});
  });
  it('sem $INSUNITS, a escala sai do tamanho: 8 000 → mm; 12 → m; 600 → cm', () => {
    expect(lerDxf(dxf({ents: line('0', 0, 0, 8000, 0)}), 'a').escala).toBe(0.1);
    expect(lerDxf(dxf({ents: line('0', 0, 0, 12, 0)}), 'a').escala).toBe(100);
    expect(lerDxf(dxf({ents: line('0', 0, 0, 600, 0)}), 'a').escala).toBe(1);
  });
  it('LWPOLYLINE fechada: 4 lados do retângulo', () => {
    const b = lerDxf(dxf({ents: g(0, 'LWPOLYLINE', 8, 'A', 90, 4, 70, 1, 10, 0, 20, 0, 10, 10, 20, 0, 10, 10, 20, 5, 10, 0, 20, 5)}), 'a');
    expect(b.camadas.A).toEqual([0, 0, 10, 0, 10, 0, 10, 5, 10, 5, 0, 5, 0, 5, 0, 0]);
  });
  it('bulge 1 = semicírculo de (0,0) a (2,0) passando por (1,−1), em 18 trechos de 10°', () => {
    const s = lerDxf(dxf({ents: g(0, 'LWPOLYLINE', 8, 'A', 90, 2, 70, 0, 10, 0, 20, 0, 42, 1, 10, 2, 20, 0)}), 'a').camadas.A!;
    expect(s.length / 4).toBe(18);
    for (let k = 0; k < s.length; k += 2) expect(Math.hypot(s[k]! - 1, s[k + 1]!)).toBeCloseTo(1, 3);
    expect(s.some((v, k) => k % 2 === 0 && Math.abs(v - 1) < 1e-3 && Math.abs(s[k + 1]! + 1) < 1e-3)).toBe(true);
  });
  it('ARC de 0° a 90° com raio 10: 9 trechos, termina em (0, 10)', () => {
    const s = lerDxf(dxf({ents: g(0, 'ARC', 8, 'A', 10, 0, 20, 0, 40, 10, 50, 0, 51, 90)}), 'a').camadas.A!;
    expect(s.length / 4).toBe(9); expect(s.slice(-2)).toEqual([0, 10]);
  });
  it('INSERT com base (5,5), escala 2 e rotação 90° em (100, 0); a camada 0 do bloco herda a do INSERT', () => {
    const blocos = g(0, 'BLOCK', 8, '0', 2, 'PORTA', 70, 0, 10, 5, 20, 5) + '\n' + line('0', 5, 5, 15, 5) + '\n' + g(0, 'ENDBLK');
    const b = lerDxf(dxf({blocos, ents: g(0, 'INSERT', 8, 'PORTAS', 2, 'PORTA', 10, 100, 20, 0, 41, 2, 42, 2, 50, 90)}), 'a');
    // (5,5)–(15,5) − base → (0,0)–(10,0) → ×2 → (0,0)–(20,0) → 90° → (0,0)–(0,20) → + (100, 0)
    expect(b.camadas.PORTAS).toEqual([100, 0, 100, 20]);
  });
  it('POLYLINE com VERTEX e SEQEND; TEXT com altura e rotação', () => {
    const ents = g(0, 'POLYLINE', 8, 'P', 66, 1, 70, 0, 0, 'VERTEX', 8, 'P', 10, 0, 20, 0, 0, 'VERTEX', 8, 'P', 10, 3, 20, 4, 0, 'SEQEND')
      + '\n' + g(0, 'TEXT', 8, 'T', 10, 1, 20, 2, 40, 0.25, 1, 'SALA', 50, 0);
    const b = lerDxf(dxf({ents}), 'a');
    expect(b.camadas.P).toEqual([0, 0, 3, 4]);
    expect(b.textos).toEqual([{x: 1, y: 2, h: 0.25, rot: 0, t: 'SALA', camada: 'T'}]);
  });
});

describe('escala e origem', () => {
  const b = {...lerDxf(dxf({unidade: 4, ents: line('A', 1000, 2000, 7000, 2000)}), 'a'), origem: {x: 1000, y: 2000}};
  it('ida e volta entre DXF e planta', () => {
    expect(paraProjeto(b, 7000, 2000)).toEqual({x: 600, y: -0});
    const p = paraProjeto(b, 4000, 500); expect(paraDxf(b, p.x, p.y)).toEqual({x: 4000, y: 500});
  });
  it('a matriz SVG leva o DXF ao mesmo ponto da planta', () => {
    const [a, , , d, e, f] = matrizSvg(b), p = paraProjeto(b, 4000, 500);
    expect(a * 4000 + e).toBeCloseTo(p.x, 9); expect(d * 500 + f).toBeCloseTo(p.y, 9);
  });
  it('calibrar: 6 000 unidades medem 600 cm → 0,1 cm por unidade', () => {
    expect(calibrar({x: 1000, y: 2000}, {x: 7000, y: 2000}, 600)).toBeCloseTo(0.1, 12);
    expect(calibrar({x: 0, y: 0}, {x: 0, y: 0}, 600)).toBeNull();
  });
  it('vértices para o encaixe: sem repetição e sem as camadas ocultas', () => {
    const c = lerDxf(dxf({unidade: 5, ents: [line('A', 0, 0, 100, 0), line('A', 100, 0, 100, 50), line('B', 0, 0, 0, 50)].join('\n')}), 'a');
    expect(verticesDaBase(c)).toHaveLength(4);
    expect(verticesDaBase({...c, ocultas: ['B']})).toHaveLength(3);
    expect(verticesDaBase({...c, visivel: false})).toHaveLength(0);
    expect(tamanhoDaBase(c)).toEqual({segmentos: 3, textos: 0});
  });
});
