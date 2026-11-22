/* Vistas 3D da folha de perspectivas: projeção, ocultação pelo pintor, corpos da cena e a folha no conjunto. */
import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {aciMaisProximo, projecao, cenaDoProjeto, corposDaCena, desenhoVista3D, escreverDxf, gerarPranchas, modeloPadrao, ordemDoPintor, vistas3D, type Cena3D, type Primitiva} from '../src';
import {migrate, paginate, floorView, calcStructure, fundAll, fundAutoEls} from '../src/motor';

type V3 = [number, number, number];
const caixa = (min: V3, max: V3) => ({min, max, centro: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] as V3});
// observador a sudeste e de cima (az −45°, el 30°): d = (cos30·cos45, −cos30·sin45, sin30)
const {d, P} = projecao(-45, 30);

function projeto(nome: string) {
  const S = migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${nome}.json`, import.meta.url), 'utf8')));
  const pag: Record<string, any> = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
  let alv = calcStructure(S, pag);
  S.fund.els = fundAutoEls(S, pag, alv, 'radier'); alv = calcStructure(S, pag);
  return {S, pag, alv, fund: fundAll(S, pag, alv)};
}

describe('ordem do pintor', () => {
  it('bloco de cima depois do de baixo; o mais próximo do observador (leste, sul) depois', () => {
    const baixo = caixa([0, 0, 0], [39, 14, 19]), cima = caixa([0, 0, 20], [39, 14, 39]);
    const oeste = caixa([0, 0, 0], [39, 14, 19]), leste = caixa([40, 0, 0], [79, 14, 19]);
    expect(ordemDoPintor([cima, baixo], d, P)).toEqual([1, 0]);
    expect(ordemDoPintor([leste, oeste], d, P)).toEqual([1, 0]);
    // y de mundo = −y da planta: o sul tem y menor e fica mais perto do observador de sudeste
    const norte = caixa([0, 20, 0], [39, 34, 19]), sul = caixa([0, 0, 0], [39, 14, 19]);
    expect(ordemDoPintor([sul, norte], d, P)).toEqual([1, 0]);
  });
  it('laje comprida sobre blocos: a profundidade do centro erraria (centro da laje mais perto), o eixo z separa', () => {
    const laje = caixa([-500, -500, 280], [500, 500, 290]), bloco = caixa([120, -134, 0], [159, -120, 19]);
    // o bloco está mais perto do observador que o centro da laje, mas fica embaixo dela
    expect(bloco.centro[0] * d[0] + bloco.centro[1] * d[1] + bloco.centro[2] * d[2]).toBeGreaterThan(laje.centro[0] * d[0] + laje.centro[1] * d[1] + laje.centro[2] * d[2]);
    expect(ordemDoPintor([laje, bloco], d, P)).toEqual([1, 0]);
  });
});

describe('desenho de uma vista', () => {
  const cena = (): Cena3D => ({pavs: [], C: {bh: 19, joint: 1, wallH: 280}, fund: null});
  it('sem paredes nem fundação não há vista', () => { expect(desenhoVista3D(cena(), 'opaca', -45, 'x')).toBeNull(); });
  it('caixa vista de sudeste e de cima: 3 faces (topo, sul, leste); o topo é a mais clara', () => {
    const so = {lines: [], slabs: [], beams: [], pillars: [{pl: {id: 'p', name: 'P1', x: 0, y: 0, bx: 20, by: 20}, bot: 0, top: 100}]};
    const v = desenhoVista3D({...cena(), pavs: [{id: 'F1', nome: 'T', repete: 1, R: so as any, escadas: []}]}, 'opaca', -45, 'P')!;
    const faces = v.prims.filter((p): p is Extract<Primitiva, {t: 'poli'}> => p.t === 'poli');
    expect(faces.length).toBe(3);
    expect(v.semEscala).toBe(true);
    // topo: a face com os 4 vértices mais altos na tela; luz de cima → maior fator de cor
    const alto = faces.reduce((a, f) => (Math.min(...f.pts.filter((_, i) => i % 2)) > Math.min(...a.pts.filter((_, i) => i % 2)) ? f : a));
    expect(Math.max(...faces.map(f => f.fundo![0]))).toBe(alto.fundo![0]);
  });
});

describe('corpos da cena (casa-29 com radier)', () => {
  const {S, pag, alv, fund} = projeto('casa-29');
  const cena = cenaDoProjeto({S, pag, alv, fund});
  it('opaca: um corpo por peça da paginação, mais lajes, concreto e fundação; sem armaduras', () => {
    const R = pag.F1, pecas = R.lines.reduce((a: number, l: any) => a + l.courses.reduce((b: number, c: any) => b + c.pieces.length, 0), 0);
    const {corpos, barras} = corposDaCena(cena, 'opaca');
    expect(corpos.filter(c => c.cheio && (c.camada === 'bloco' || c.camada === 'especial' || c.camada === 'canaleta' || c.camada === 'graute')).length).toBe(pecas);
    expect(corpos.filter(c => !c.cheio).length).toBe(R.slabs.length);
    expect(corpos.some(c => c.camada === 'fundacao')).toBe(true);
    expect(barras.length).toBe(0);
  });
  it('transparente: uma barra por ponto de graute não repetido das paredes estruturais, do piso a top + 30', () => {
    const R = pag.F1, n = R.lines.filter((l: any) => l.kind !== 'vedacao').reduce((a: number, l: any) => a + l.pts.filter((p: any) => !p.dup && p.d >= 0 && p.d <= l.L).length, 0);
    const {corpos, barras} = corposDaCena(cena, 'transparente');
    expect(n).toBeGreaterThan(0); expect(barras.length).toBe(n);
    expect(barras.every(([a, b]) => a[2] === 0 && b[2] > 280)).toBe(true);
    expect(corpos.some(c => c.camada === 'graute' && c.max[2] - c.min[2] > 100)).toBe(true); // coluna de graute de vários cursos
  });
  it('quatro vistas: opaca e transparente, de sudeste e de noroeste', () => {
    expect(vistas3D(cena).map(v => v.titulo)).toEqual(['Vista 3D opaca - sudeste', 'Vista 3D opaca - noroeste', 'Vista 3D transparente - sudeste', 'Vista 3D transparente - noroeste']);
  });
});

describe('folha de vistas 3D e DXF', () => {
  it('última folha "Vistas 3D" com as 4 vistas em grade 2 × 2, "SEM ESCALA" e fora das escalas do carimbo', () => {
    const {S, pag, alv, fund} = projeto('sobrado-blc39');
    const P = gerarPranchas({S, pag, alv, fund}, modeloPadrao(), {obra: 'S', cliente: '', endereco: '', revisao: '0', data: '', preliminar: false});
    const f = P[P.length - 1]!;
    expect(f.titulo).toBe('Vistas 3D'); expect(f.vistas.length).toBe(4); expect(f.escalas).toEqual([]); expect(f.avisos).toEqual([]);
    expect(f.papel.filter(p => p.t === 'texto' && p.s === 'SEM ESCALA').length).toBe(4);
    const [a, b, c, e] = f.vistas as [typeof f.vistas[0], typeof f.vistas[0], typeof f.vistas[0], typeof f.vistas[0]];
    expect(a.x).toBeLessThan(b.x); expect(c.x).toBeLessThan(e.x); expect(a.y).toBeGreaterThan(c.y); expect(b.y).toBeGreaterThan(e.y);
  });
  it('DXF: faces cheias como SOLID (uma por face com fundo) antes do contorno', () => {
    const {S, pag, alv, fund} = projeto('casa-29'), v = vistas3D(cenaDoProjeto({S, pag, alv, fund}))[0]!;
    const dxf = escreverDxf([v], modeloPadrao());
    const cheias = v.prims.filter(p => p.t === 'poli' && p.solido).length;
    expect(dxf.split('\r\n').filter(l => l === 'SOLID').length).toBe(cheias);
    expect(dxf.indexOf('SOLID')).toBeLessThan(dxf.indexOf('POLYLINE'));
  });
  it('cor ACI mais próxima: vermelho 10, verde 90, azul 170, cinza médio 252, branco 255', () => {
    expect(aciMaisProximo([1, 0, 0])).toBe(10); expect(aciMaisProximo([0, 1, 0])).toBe(90); expect(aciMaisProximo([0, 0, 1])).toBe(170);
    expect(aciMaisProximo([0.5, 0.5, 0.5])).toBe(252); expect(aciMaisProximo([1, 1, 1])).toBe(255);
  });
});
