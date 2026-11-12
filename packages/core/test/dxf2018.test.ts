/* Documento CAD das pranchas e DXF AutoCAD 2018: modelo em escala real, um layout por prancha, janelas nas escalas. */
import {describe, expect, it} from 'vitest';
import {documentoCad, escreverDxf2018, espessuraValida, gerarPranchas, modeloPadrao, novaAbertura, novaLaje, novaParede, pavimentoVazio, type DadosProjeto} from '../src';
import {defaultConfig, migrate, paginate, floorView} from '../src/motor';

const C = defaultConfig('29');
function casa() {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450);
  f.openings.push(novaAbertura(C, f.walls[0]!, 'porta', null, 'o'));
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l')!);
  const S = migrate({config: C, floors: [f]});
  return {S, pag: {F1: paginate(floorView(S, S.floors[0]))}};
}
const D: DadosProjeto = {obra: 'Casa Ação', cliente: 'João', endereco: '', revisao: '0', data: '11/11/2026', preliminar: false};
/** pares código/valor e as entidades (cada uma com os seus pares) */
function ler(txt: string) {
  const L = txt.split('\r\n'), pares: [number, string][] = [];
  for (let i = 0; i + 1 < L.length; i += 2) pares.push([+L[i]!.trim(), L[i + 1]!]);
  const objs: {tipo: string; g: [number, string][]}[] = [];
  for (const [c, v] of pares) { if (c === 0) objs.push({tipo: v, g: []}); else objs[objs.length - 1]?.g.push([c, v]); }
  const val = (o: {g: [number, string][]}, c: number) => o.g.find(x => x[0] === c)?.[1];
  return {pares, objs, val};
}

describe('documento CAD', () => {
  const {S, pag} = casa(), M = modeloPadrao(), P = gerarPranchas({S, pag}, M, D), doc = documentoCad(P, M);
  it('um layout por prancha e uma janela por viewport (as seções da canaleta dividem uma); o papel é o da prancha', () => {
    expect(doc.layouts.length).toBe(P.length);
    doc.layouts.forEach((l, i) => { expect(l.janelas.length).toBe((P[i]!.viewports ?? P[i]!.vistas).length); expect(l.W).toBe(841); expect(l.H).toBe(594); });
    expect(P.flatMap(p => p.viewports ?? []).some(v => v.grupo && v.vistas.length === 2 && v.nome.startsWith('Seções da canaleta'))).toBe(true);
  });
  it('a janela leva o modelo ao mesmo lugar da folha que a vista: papel = v.x + (x − x0)·10/escala', () => {
    const v = P[0]!.vistas[0]!, j = doc.layouts[0]!.janelas[0]!, d = v.desenho;
    // texto PAR001 da planta: no modelo (cm reais) e no papel pela janela
    const tp = d.prims.find((q): q is Extract<typeof q, {t: 'texto'}> => q.t === 'texto' && q.s === 'PAR001')!;
    const tm = doc.modelo.find(m => m.grupo === j.grupo && m.e.t === 'texto' && m.e.s === 'PAR001')!.e as {x: number; y: number; h: number};
    expect(j.s).toBeCloseTo(10 / v.escala, 12); expect(tm.h).toBeCloseTo(tp.h, 12);
    expect(j.cx + (tm.x - j.alvo[0]) * j.s).toBeCloseTo(v.x + (tp.x - d.limites.x0) * 10 / v.escala, 9);
    expect(j.cy + (tm.y - j.alvo[1]) * j.s).toBeCloseTo(v.y + (tp.y - d.limites.y0) * 10 / v.escala, 9);
  });
  it('modelo em mm: coordenadas ×10 e a escala da janela ÷10', () => {
    const d2 = documentoCad(P, {...M, unidadeDxf: 'mm'}), j1 = doc.layouts[0]!.janelas[0]!, j2 = d2.layouts[0]!.janelas[0]!;
    expect(j2.s).toBeCloseTo(j1.s / 10, 12); expect(j2.alvo[0]).toBeCloseTo(j1.alvo[0] * 10, 9);
  });
  it('espessura de linha: a válida mais próxima do DXF (0,35 pt = 0,123 mm → 0,13)', () => {
    expect(espessuraValida(0.35 * 25.4 / 72)).toBe(0.13); expect(espessuraValida(0.21)).toBe(0.2);
  });
});

describe('DXF AutoCAD 2018', () => {
  const {S, pag} = casa(), M = modeloPadrao(), P = gerarPranchas({S, pag}, M, D), txt = escreverDxf2018(documentoCad(P, M)), {pares, objs, val} = ler(txt);
  it('AC1032, unidade cm no modelo e o $HANDSEED acima de todos os identificadores', () => {
    const h = (c: string) => pares.findIndex(x => x[0] === 9 && x[1] === c);
    expect(pares[h('$ACADVER') + 1]![1]).toBe('AC1032'); expect(pares[h('$INSUNITS') + 1]![1]).toBe('5');
    const seed = parseInt(pares[h('$HANDSEED') + 1]![1], 16), hs = objs.filter(o => o.tipo !== 'SECTION').map(o => val(o, o.tipo === 'DIMSTYLE' ? 105 : 5)).filter((x): x is string => !!x).map(x => parseInt(x, 16));
    expect(Math.max(...hs)).toBeLessThan(seed);
  });
  it('identificadores únicos e todo dono (330) existe', () => {
    const hs = objs.filter(o => o.tipo !== 'SECTION').map(o => val(o, o.tipo === 'DIMSTYLE' ? 105 : 5)).filter((x): x is string => !!x);
    expect(new Set(hs).size).toBe(hs.length);
    const todos = new Set(hs);
    for (const o of objs) for (const [c, v] of o.g) if (c === 330 && v !== '0') expect(todos.has(v)).toBe(true);
  });
  it('um LAYOUT por prancha, além do Model; cada um com o seu bloco *Paper_Space e a janela geral (id 1) antes das vistas', () => {
    const lays = objs.filter(o => o.tipo === 'LAYOUT');
    expect(lays.map(o => o.g.filter(x => x[0] === 1).pop()![1])).toEqual(['Model', ...P.map(p => `${String(p.folha).padStart(2, '0')} ${p.titulo}`.replace(/[<>/\\":;?*|=,`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60))]);
    const vps = objs.filter(o => o.tipo === 'VIEWPORT');
    expect(vps.length).toBe(P.reduce((a, p) => a + (p.viewports ?? p.vistas).length + 1, 0));
    expect(val(vps[0]!, 69)).toBe('1');
    // a 1ª prancha é o *Paper_Space (entidades na seção ENTITIES com 67 = 1); as outras ficam nos blocos *Paper_SpaceN
    const brs = objs.filter(o => o.tipo === 'BLOCK_RECORD').map(o => val(o, 2));
    expect(brs).toEqual(['*Model_Space', '*Paper_Space', ...P.slice(1).map((_, i) => `*Paper_Space${i}`)]);
  });
  it('janela da vista a 1:50 com o modelo em cm: altura no papel ÷ altura no modelo = 10/50, travada', () => {
    // janelas da 1ª prancha: donas = registro do *Paper_Space
    const br = val(objs.find(o => o.tipo === 'BLOCK_RECORD' && val(o, 2) === '*Paper_Space')!, 5);
    const v = P[0]!.vistas[0]!, vp = objs.find(o => o.tipo === 'VIEWPORT' && val(o, 330) === br && val(o, 69) === '2')!;
    expect(+val(vp, 41)! / +val(vp, 45)!).toBeCloseTo(10 / v.escala, 9);
    expect(+val(vp, 90)! & 16384).toBe(16384);
  });
  it('texto em UTF-8 (Ç e ã ficam), Ø vira %%c, estilos TrueType com a Chakra Petch nos títulos', () => {
    expect(txt).toContain('PROJETO ESTRUTURAL - CASA AÇÃO');
    expect(objs.filter(o => o.tipo === 'STYLE').map(o => val(o, 3))).toEqual(['arial.ttf', 'arial.ttf', 'arialbd.ttf', 'ChakraPetch-SemiBold.ttf']);
    const titulo = objs.find(o => o.tipo === 'TEXT' && val(o, 1) === 'PLANTA DA 1ª FIADA DAS PAREDES')!;
    expect(val(titulo, 7)).toBe('HXF-TITULO');
    expect(txt).not.toContain('Ø');
  });
  it('faixas do título como HATCH sólido com cor verdadeira (laranja #F1662E = 15820334)', () => {
    const h = objs.filter(o => o.tipo === 'HATCH' && val(o, 420) === String(0xf1662e));
    expect(h.length).toBeGreaterThan(0); expect(val(h[0]!, 2)).toBe('SOLID');
  });
});
