/* Organização das pranchas em Prancha → Viewport → Desenho (modelo do HXF_CAD): catálogo, distribuição, conciliação e edição. */
import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {
  areaUtil, arranjoAutomatico, catalogoDesenhos, conciliarArranjo, gerarPranchas, incluirDesenho, levarViewport, limitesDaViewport, modeloPadrao,
  moldura, moverViewport, mudarEscala, problemasDoArranjo, tirarDesenho, tamanhoDesenho, type ArranjoPranchas, type DadosProjeto
} from '../src';
import {migrate, paginate, floorView, calcStructure, concAll, fundAll, fundAutoEls} from '../src/motor';

function projeto(nome: string) {
  const S = migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${nome}.json`, import.meta.url), 'utf8')));
  const pag: Record<string, any> = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
  let alv = calcStructure(S, pag); S.fund.els = fundAutoEls(S, pag, alv, 'radier'); alv = calcStructure(S, pag);
  return {S, pag, alv, conc: concAll(S, pag, alv), fund: fundAll(S, pag, alv)};
}
const D: DadosProjeto = {obra: 'X', cliente: '', endereco: '', revisao: '0', data: '', preliminar: false};
const M = modeloPadrao();
const copia = (a: ArranjoPranchas): ArranjoPranchas => JSON.parse(JSON.stringify(a));

describe('catálogo', () => {
  it('chaves únicas e estáveis ("grupo|título"); vigas e seções das vigas em viewports de grupo, elevações antes das seções', () => {
    const E = projeto('escada-patamar'), c1 = catalogoDesenhos(E, M), c2 = catalogoDesenhos(E, M);
    expect(new Set(c1.map(i => i.chave)).size).toBe(c1.length);
    expect(c1.map(i => i.chave)).toEqual(c2.map(i => i.chave));
    const vigas = c1.filter(i => i.familia === 'Armação das vigas');
    expect(vigas.length).toBeGreaterThan(1);
    expect(vigas.map(i => i.vp?.gid)).toEqual([...vigas.filter(i => i.vp?.gid === 'vigas').map(() => 'vigas'), ...vigas.filter(i => i.vp?.gid === 'secoes-vigas').map(() => 'secoes-vigas')]);
    // plantas, modulações e escadas: uma viewport por desenho
    expect(c1.filter(i => i.familia.startsWith('Plantas das fiadas') || i.familia === 'Escadas').every(i => i.vp === null)).toBe(true);
  });
});

describe('distribuição automática', () => {
  const E = projeto('escada-patamar'), cat = catalogoDesenhos(E, M), mapa = new Map(cat.map(i => [i.chave, i])), arr = arranjoAutomatico(cat, M), A = areaUtil(M.formato, M.leiaute);
  it('todo desenho do catálogo numa viewport, uma vez; nada fora', () => {
    const ks = arr.folhas.flatMap(f => f.viewports.flatMap(v => v.desenhos.map(d => d.chave)));
    expect(ks.sort()).toEqual(cat.map(i => i.chave).sort()); expect(arr.fora).toEqual([]);
  });
  it('as viewports cabem na área de desenho e não se sobrepõem', () => {
    expect(problemasDoArranjo(arr, cat).flat()).toEqual([]);
    for (const f of arr.folhas) for (const v of f.viewports) { const m = moldura(v, mapa, arr.leiaute)!; expect(m.x0).toBeGreaterThanOrEqual(A.x0 - 1e-6); expect(m.y0).toBeGreaterThanOrEqual(A.y0 - 1e-6); }
  });
  it('viewport de grupo: as vigas juntas, na mesma escala, cada desenho com a faixa do nome acima (7 mm)', () => {
    const vp = arr.folhas.flatMap(f => f.viewports).find(v => v.gid === 'vigas')!;
    expect(vp.desenhos.length).toBe(cat.filter(i => i.vp?.gid === 'vigas').length);
    const [a, b] = vp.desenhos;
    if (a && b && Math.abs(a.y + tamanhoDesenho(mapa.get(a.chave)!.desenho, vp.escala)[1] - (b.y + tamanhoDesenho(mapa.get(b.chave)!.desenho, vp.escala)[1])) > 1) {
      // fileiras diferentes: entre o pé de uma e o topo da outra há 10 mm + 7 mm do nome
      expect(a.y - (b.y + tamanhoDesenho(mapa.get(b.chave)!.desenho, vp.escala)[1])).toBeGreaterThanOrEqual(17 - 1e-6);
    }
  });
  it('as pranchas saem do arranjo: uma viewport de grupo tem um título e os nomes dos desenhos', () => {
    const P = gerarPranchas(E, M, D, arr), p = P.find(x => x.viewports?.some(v => v.grupo))!;
    const vp = p.viewports!.find(v => v.grupo)!, textos = p.papel.filter(q => q.t === 'texto').map(q => (q as {s: string}).s);
    expect(textos).toContain(vp.nome.toUpperCase());
    for (const k of vp.vistas) expect(textos).toContain(p.vistas[k]!.desenho.titulo.toUpperCase());
  });
});

describe('conciliação', () => {
  const E = projeto('escada-patamar'), cat = catalogoDesenhos(E, M), arr = arranjoAutomatico(cat, M);
  it('um desenho que sumiu sai; um novo entra sozinho; o que o usuário tirou fica fora', () => {
    const a = copia(arr), sumiu = cat[0]!.chave, tirado = cat[1]!.chave;
    tirarDesenho(a, tirado);
    const cat2 = cat.filter(i => i.chave !== sumiu), novo = {...cat[2]!, chave: 'Novo|Desenho novo'};
    const c = conciliarArranjo(a, [...cat2, novo], M), ks = c.folhas.flatMap(f => f.viewports.flatMap(v => v.desenhos.map(d => d.chave)));
    expect(ks).not.toContain(sumiu); expect(ks).not.toContain(tirado); expect(c.fora).toEqual([tirado]);
    expect(ks).toContain('Novo|Desenho novo');
  });
  it('formato ou leiaute diferentes: refaz a distribuição', () => {
    const c = conciliarArranjo({...copia(arr), formato: 'A3'}, cat, M);
    expect(c.formato).toBe('A1'); expect(c.folhas.length).toBe(arr.folhas.length);
  });
  it('sem mudança no projeto, o arranjo guardado volta igual (posições do usuário preservadas)', () => {
    const a = copia(arr), vp = a.folhas[0]!.viewports[0]!;
    moverViewport(a, vp.id, 3, -2);
    expect(conciliarArranjo(a, cat, M)).toEqual(a);
  });
});

describe('edição', () => {
  const E = projeto('escada-patamar'), cat = catalogoDesenhos(E, M), mapa = new Map(cat.map(i => [i.chave, i]));
  it('mudar a escala da viewport: todos os desenhos dela mudam de tamanho e o canto de cima à esquerda fica', () => {
    const a = arranjoAutomatico(cat, M), vp = a.folhas[0]!.viewports[0]!, b0 = limitesDaViewport(vp, mapa)!;
    mudarEscala(a, vp.id, 100, cat);
    const b1 = limitesDaViewport(vp, mapa)!;
    expect(vp.escala).toBe(100); expect(b1.x0).toBeCloseTo(b0.x0, 9); expect(b1.y1).toBeCloseTo(b0.y1, 9);
    expect(b1.x1 - b1.x0).toBeCloseTo((b0.x1 - b0.x0) * 50 / 100, 6);
    expect(gerarPranchas(E, M, D, a)[0]!.viewports![0]!.escala).toBe(100);
  });
  it('levar uma viewport para uma folha nova e incluir de volta um desenho tirado', () => {
    const a = arranjoAutomatico(cat, M), n = a.folhas.length, vp = a.folhas[0]!.viewports[0]!;
    levarViewport(a, vp.id, null, cat);
    expect(a.folhas.length).toBe(n + 1); expect(a.folhas[a.folhas.length - 1]!.viewports[0]!.id).toBe(vp.id);
    const k = vp.desenhos[0]!.chave;
    tirarDesenho(a, k); expect(a.fora).toContain(k);
    incluirDesenho(a, k, cat, M); expect(a.fora).not.toContain(k);
    expect(a.folhas.flatMap(f => f.viewports.flatMap(v => v.desenhos.map(d => d.chave)))).toContain(k);
    expect(problemasDoArranjo(a, cat).flat()).toEqual([]);
  });
});
