/* DXF AutoCAD 2018 dos desenhos (sem pranchas, decisão do dono de 22/11/2026): modelo em escala real, uma fileira por família, títulos. */
import {describe, expect, it} from 'vitest';
import {desenhosDoProjeto, documentoCadDosDesenhos, escreverDxf2018, espessuraValida, modeloPadrao, novaAbertura, novaLaje, novaParede, pavimentoVazio} from '../src';
import {defaultConfig, migrate, paginate, floorView} from '../src/motor';

const C = defaultConfig('29');
function casa() {
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450);
  f.openings.push(novaAbertura(C, f.walls[0]!, 'porta', null, 'o'));
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l')!);
  f.name = 'Ação';
  const S = migrate({config: C, floors: [f]});
  return {S, pag: {F1: paginate(floorView(S, S.floors[0]))}};
}
/** pares código/valor e as entidades (cada uma com os seus pares) */
function ler(txt: string) {
  const L = txt.split('\r\n'), pares: [number, string][] = [];
  for (let i = 0; i + 1 < L.length; i += 2) pares.push([+L[i]!.trim(), L[i + 1]!]);
  const objs: {tipo: string; g: [number, string][]}[] = [];
  for (const [c, v] of pares) { if (c === 0) objs.push({tipo: v, g: []}); else objs[objs.length - 1]?.g.push([c, v]); }
  const val = (o: {g: [number, string][]}, c: number) => o.g.find(x => x[0] === c)?.[1];
  return {pares, objs, val};
}

describe('documento CAD dos desenhos', () => {
  const {S, pag} = casa(), M = modeloPadrao(), itens = desenhosDoProjeto({S, pag}, M), doc = documentoCadDosDesenhos(itens, M);
  it('só o modelo: uma aba de layout vazia (o CAD espera uma), sem janelas', () => {
    expect(doc.layouts).toHaveLength(1);
    expect(doc.layouts[0]!.janelas).toHaveLength(0); expect(doc.layouts[0]!.papel).toHaveLength(0);
  });
  it('cada desenho em escala real com o título acima (3,5 mm na escala recomendada: 0,35·escala cm)', () => {
    const it0 = itens[0]!, t = doc.modelo.find(m => m.grupo === 0 && m.e.t === 'texto' && m.e.s.startsWith('PLANTA DA 1ª FIADA'))!.e as {s: string; h: number; titulo: boolean};
    expect(t.s).toBe(`${it0.desenho.titulo.toUpperCase()} - ESC 1:50`); expect(t.h).toBeCloseTo(0.35 * 50, 9); expect(t.titulo).toBe(true);
    // a largura do desenho no modelo é a do desenho (cm reais)
    const xs = doc.modelo.filter(m => m.grupo === 0 && m.e.t === 'linha').flatMap(m => { const e = m.e as {x1: number; x2: number}; return [e.x1, e.x2]; });
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(it0.desenho.limites.x1 - it0.desenho.limites.x0 + 1e-6);
  });
  it('uma fileira por família: as modulações ficam abaixo das plantas; em mm, tudo ×10', () => {
    const y = (g: number) => Math.max(...doc.modelo.filter(m => m.grupo === g && m.e.t === 'texto').map(m => (m.e as {y: number}).y));
    const iMod = itens.findIndex(d => d.tipo === 'elevacao'), iPl = itens.findIndex(d => d.tipo === 'planta');
    expect(itens[iPl]!.familia).toBe(itens[iMod]!.familia); // mesma família (Paredes): mesma fileira
    const iFormas = itens.findIndex(d => d.familia === 'Formas');
    expect(y(iFormas)).toBeLessThan(y(iPl));
    const mm = documentoCadDosDesenhos(itens, {...M, unidadeDxf: 'mm'});
    const i = doc.modelo.findIndex(m => m.e.t === 'linha'), a = doc.modelo[i]!.e as {x1: number; y2: number}, b = mm.modelo[i]!.e as {x1: number; y2: number};
    expect(b.x1).toBeCloseTo(a.x1 * 10, 6); expect(b.y2).toBeCloseTo(a.y2 * 10, 6);
  });
  it('espessura de linha: a válida mais próxima do DXF (0,35 pt = 0,123 mm → 0,13)', () => {
    expect(espessuraValida(0.35 * 25.4 / 72)).toBe(0.13); expect(espessuraValida(0.21)).toBe(0.2);
  });
});

describe('DXF AutoCAD 2018', () => {
  const {S, pag} = casa(), M = modeloPadrao(), txt = escreverDxf2018(documentoCadDosDesenhos(desenhosDoProjeto({S, pag}, M), M)), {pares, objs, val} = ler(txt);
  const h = (c: string) => pares.findIndex(x => x[0] === 9 && x[1] === c);
  it('AC1032, unidade cm no modelo, abre no modelo ($TILEMODE 1) e o $HANDSEED acima de todos os identificadores', () => {
    expect(pares[h('$ACADVER') + 1]![1]).toBe('AC1032'); expect(pares[h('$INSUNITS') + 1]![1]).toBe('5'); expect(pares[h('$TILEMODE') + 1]![1]).toBe('1');
    const seed = parseInt(pares[h('$HANDSEED') + 1]![1], 16), hs = objs.filter(o => o.tipo !== 'SECTION').map(o => val(o, o.tipo === 'DIMSTYLE' ? 105 : 5)).filter((x): x is string => !!x).map(x => parseInt(x, 16));
    expect(Math.max(...hs)).toBeLessThan(seed);
  });
  it('identificadores únicos e todo dono (330) existe', () => {
    const hs = objs.filter(o => o.tipo !== 'SECTION').map(o => val(o, o.tipo === 'DIMSTYLE' ? 105 : 5)).filter((x): x is string => !!x);
    expect(new Set(hs).size).toBe(hs.length);
    const todos = new Set(hs);
    for (const o of objs) for (const [c, v] of o.g) if (c === 330 && v !== '0') expect(todos.has(v)).toBe(true);
  });
  it('layouts Model e Layout1, com *Model_Space e *Paper_Space; só a janela geral do layout vazio', () => {
    expect(objs.filter(o => o.tipo === 'LAYOUT').map(o => o.g.filter(x => x[0] === 1).pop()![1])).toEqual(['Model', 'Layout1']);
    expect(objs.filter(o => o.tipo === 'BLOCK_RECORD').map(o => val(o, 2))).toEqual(['*Model_Space', '*Paper_Space']);
    expect(objs.filter(o => o.tipo === 'VIEWPORT')).toHaveLength(1);
  });
  it('texto em UTF-8 (Ç e ã ficam), Ø vira %%c, estilos TrueType com a Chakra Petch nos títulos', () => {
    expect(objs.filter(o => o.tipo === 'STYLE').map(o => val(o, 3))).toEqual(['arial.ttf', 'arial.ttf', 'arialbd.ttf', 'ChakraPetch-SemiBold.ttf']);
    const titulo = objs.find(o => o.tipo === 'TEXT' && val(o, 1) === 'PLANTA DA 1ª FIADA DAS PAREDES - ESC 1:50')!;
    expect(val(titulo, 7)).toBe('HXF-TITULO');
    expect(txt).toContain('MODULAÇÃO DA PAREDE');
    expect(txt).not.toContain('Ø');
  });
  it('blocos como HATCH sólido com cor verdadeira, na camada dos blocos', () => {
    const hs = objs.filter(o => o.tipo === 'HATCH' && val(o, 8) === 'HXF-BLOCO');
    expect(hs.length).toBeGreaterThan(0); expect(val(hs[0]!, 2)).toBe('SOLID'); expect(val(hs[0]!, 420)).toBeDefined();
  });
});
