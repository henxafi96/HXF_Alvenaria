/* Entregáveis: desenhos, pranchas (NBR 10068), DXF lido de volta pelo próprio leitor e estrutura do PDF. */
import {describe, expect, it} from 'vitest';
import {
  desenhoFiada, desenhoElevacao, escalaQueCabe, areaUtil, larguraColuna, modeloPadrao, gerarPranchas, escreverDxf, escreverDxfPranchas, ESPACO_FOLHAS_DXF, FORMATOS, escreverPdf, textoPdf, larguraTexto,
  lerDxf, bytesCp1252, limitesDe, limitesNaFolha, tituloDaVista, novaParede, novaLaje, novaAbertura, pavimentoVazio, type DadosProjeto,
  CALC_VERSION
} from '../src';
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
const D: DadosProjeto = {obra: 'Casa A', cliente: 'João', endereco: '', revisao: '0', data: '10/11/2026', preliminar: false};

describe('desenhos', () => {
  it('planta da 1ª fiada: um polígono por peça; y para cima (a parede em y = 450 da planta fica em y = −450)', () => {
    const {pag} = casa(), R = pag.F1, d = desenhoFiada(R, 0, '1ª fiada');
    const nPecas = R.lines.reduce((a, l) => a + (l.courses[0]?.pieces.length ?? 0), 0);
    expect(d.prims.filter(p => p.t === 'poli' && p.c !== 'graute').length).toBe(nPecas);
    expect(d.limites.y0).toBeLessThan(-450);
    expect(d.prims.some(p => p.t === 'texto' && p.s === 'PAR001')).toBe(true);
  });
  it('elevação: altura do desenho cobre o topo da parede (280) e o vão aparece', () => {
    const {pag} = casa(), l = pag.F1.lines[0]!, d = desenhoElevacao(l, pag.F1.ch, C.bh);
    expect(d.limites.y1).toBeGreaterThanOrEqual(l.top);
    expect(d.prims.some(p => p.t === 'poli' && p.c === 'vao')).toBe(true);
  });
});

describe('pranchas', () => {
  it('A3: área útil de 380 mm de largura (420 − 25 − 10 − 5 − 5)', () => { const A = areaUtil('A3'); expect(A.x1 - A.x0).toBe(375); });
  it('escala: 6 m a 1:50 cabem (120 mm); 30 m vão para 1:100 (300 mm ≤ 375 mm)', () => {
    expect(escalaQueCabe({x0: 0, y0: 0, x1: 600, y1: 450}, 50, 'A3', true)).toEqual({escala: 50, cabe: true});
    expect(escalaQueCabe({x0: 0, y0: 0, x1: 3000, y1: 450}, 50, 'A3', true)).toEqual({escala: 100, cabe: true});
    expect(escalaQueCabe({x0: 0, y0: 0, x1: 3000, y1: 450}, 50, 'A3', false)).toEqual({escala: 50, cabe: false});
  });
  it('leiaute NBR em A3: uma folha por grupo (fiadas, modulação das 4 paredes a 1:25 e seções da canaleta a 1:5, formas, quadro de ferros, quantitativo e vistas 3D), numeradas 01/N … N/N', () => {
    // sem o resultado do concreto não há armação; a laje lançada dá a planta de formas e as barras verticais das paredes, o quadro de ferros
    const {S, pag} = casa(), P = gerarPranchas({S, pag}, {...modeloPadrao(), formato: 'A3', leiaute: 'nbr'}, D);
    const t = P.map(p => p.titulo), mod = P.filter(p => p.titulo.startsWith('Modulação das paredes'));
    expect(t.slice(0, 2)).toEqual(['Planta da 1ª fiada (marcação)', 'Plantas das fiadas']);
    expect(t.slice(-4)).toEqual(['Planta de formas', 'Quadro de ferros', 'Quantitativo de materiais', 'Vistas 3D']);
    expect(mod.length).toBe(P.length - 6);
    // 4 paredes + as seções da canaleta (1:5): bloco J no respaldo (laje de um lado só) e canaleta U
    expect(mod.reduce((a, p) => a + p.vistas.length, 0)).toBe(6);
    // a 1:25 a modulação com a armadura horizontal pode não caber na altura útil da A3: o ajuste automático sobe para 1:50
    expect(mod.every(p => p.escalas.every(e => e === 25 || e === 50 || e === 5))).toBe(true);
    const folha = (i: number) => P[i]!.papel.find(p => p.t === 'texto' && /^\d\d\/\d\d$/.test(p.s));
    const N = String(P.length).padStart(2, '0'); // carimbo NBR: "nn/NN"
    expect(folha(0)).toMatchObject({s: `01/${N}`}); expect(folha(P.length - 1)).toMatchObject({s: `${N}/${N}`});
    expect(P[0]!.papel.some(p => p.t === 'texto' && p.s === 'ESCALA')).toBe(true);
  });
  it('com pendências, a prancha leva a marca de preliminar', () => {
    const {S, pag} = casa(), P = gerarPranchas({S, pag}, {...modeloPadrao(), formato: 'A3', leiaute: 'nbr'}, {...D, preliminar: true});
    expect(P[0]!.papel.some(p => p.t === 'texto' && p.s.startsWith('PRELIMINAR'))).toBe(true);
    expect(P[0]!.papel.some(p => p.t === 'texto' && p.s.includes(`HXF Alvenaria ${CALC_VERSION}`))).toBe(true);
    const Pc = gerarPranchas({S, pag}, modeloPadrao(), D);
    expect(Pc[0]!.papel.some(p => p.t === 'texto' && p.s === `HXF Alvenaria ${CALC_VERSION}`)).toBe(true);
  });
});

describe('DXF', () => {
  it('lido de volta pelo leitor: unidade mm, camadas do modelo, coordenadas ×10 e textos', () => {
    const {pag} = casa(), d = desenhoFiada(pag.F1, 0, '1ª fiada'), M = {...modeloPadrao(), unidadeDxf: 'mm' as const};
    const txt = escreverDxf([d], M), b = lerDxf(txt, 'saida.dxf');
    expect(b.unidade).toBe(4); expect(b.escala).toBe(0.1);
    expect(Object.keys(b.camadas)).toContain('HXF-BLOCO');
    expect(b.textos.some(t => t.t === 'PAR001' && t.camada === 'HXF-TEXTO')).toBe(true);
    // largura do desenho: em cm no modelo, ×10 no arquivo em mm
    const G = limitesDe(d.prims.filter(p => p.t !== 'texto'));
    expect((b.limites!.x1 - b.limites!.x0) / 10).toBeCloseTo(G.x1 - G.x0, 1);
  });
  it('folhas montadas: mm de papel, uma A1 (841 mm) ao lado da outra com 50 mm; vistas na escala e papel igual ao do PDF', () => {
    const {S, pag} = casa(), M = modeloPadrao(), P = gerarPranchas({S, pag}, M, D);
    const b = lerDxf(escreverDxfPranchas(P, M), 'pranchas.dxf');
    expect(b.unidade).toBe(4); expect(b.escala).toBe(0.1);
    // moldura: de 0 a 841 mm na 1ª folha; a última folha começa em (N − 1)·(841 + 50)
    const W = FORMATOS.A1[0];
    expect(b.limites!.x0).toBeCloseTo(0, 6); expect(b.limites!.y0).toBeCloseTo(0, 6);
    expect(b.limites!.x1).toBeCloseTo((P.length - 1) * (W + ESPACO_FOLHAS_DXF) + W, 6); expect(b.limites!.y1).toBeCloseTo(FORMATOS.A1[1], 6);
    // número da folha no carimbo de cada folha, deslocado de folha em folha
    const f2 = b.textos.find(t => t.t === `2 / ${P.length}`)!, f1 = b.textos.find(t => t.t === `1 / ${P.length}`)!;
    expect(f2.x - f1.x).toBeCloseTo(W + ESPACO_FOLHAS_DXF, 6); expect(f2.h).toBeCloseTo(f1.h, 9);
    // PAR001 da planta da 1ª fiada (1ª vista da 1ª folha): posição = v.x + (x − x0)·10/escala
    const v = P[0]!.vistas[0]!, tp = v.desenho.prims.find((p): p is Extract<typeof p, {t: 'texto'}> => p.t === 'texto' && p.s === 'PAR001')!;
    const t = b.textos.filter(x => x.t === 'PAR001').sort((a, c) => a.x - c.x)[0]!;
    expect(t.h).toBeCloseTo(tp.h * 10 / v.escala, 6);
    expect(t.x).toBeCloseTo(v.x + (tp.x - v.desenho.limites.x0) * 10 / v.escala, 3);
  });
  it('nome de camada sem caracteres proibidos; Ø vira %%c; bytes em Windows-1252', () => {
    const M = {...modeloPadrao()}; M.camadas.texto = {nome: 'TEXTO/COTA', cor: 7};
    const t = escreverDxf([{titulo: 'Ø10 ação', prims: [{t: 'texto', c: 'texto', x: 0, y: 0, h: 5, s: 'Ø10'}], limites: {x0: 0, y0: 0, x1: 10, y1: 10}}], M);
    expect(t).toContain('TEXTO_COTA'); expect(t).toContain('%%c10');
    expect([...bytesCp1252('ação—')]).toEqual([0x61, 0xe7, 0xe3, 0x6f, 0x97]);
  });
});

describe('PDF', () => {
  it('textos em WinAnsi: ç → \\347, parênteses escapados, λ e ≤ por extenso', () => {
    expect(textoPdf('ação (1)')).toBe('a\\347\\343o \\(1\\)');
    expect(textoPdf('λ ≤ 24')).toBe('lambda <= 24');
    expect(textoPdf('—')).toBe('\\227');
  });
  it('largura da Helvetica: "HXF" a 10 pt = (722 + 667 + 611)/1000·10 = 20 pt', () => { expect(larguraTexto('HXF', 10)).toBeCloseTo(20, 9); });
  it('uma página por prancha, A3 na horizontal (1190,551 × 841,89 pt) e xref apontando para cada objeto', () => {
    const {S, pag} = casa(), P = gerarPranchas({S, pag}, {...modeloPadrao(), formato: 'A3', leiaute: 'nbr'}, D), pdf = escreverPdf(P);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true); expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdf.match(/\/Type \/Page /g)).toHaveLength(P.length);
    expect(pdf).toContain('/MediaBox [0 0 1190.551 841.89]');
    expect(/^[\x00-\x7f]*$/.test(pdf)).toBe(true);
    const xref = +pdf.slice(pdf.lastIndexOf('startxref') + 10).trim().split('\n')[0]!;
    const linhas = pdf.slice(xref).split('\n'), n = +linhas[1]!.split(' ')[1]!;
    for (let i = 1; i < n; i++) { const ofs = +linhas[2 + i]!.slice(0, 10); expect(pdf.slice(ofs, ofs + 12).startsWith(`${i} 0 obj`)).toBe(true); }
  });
});

describe('leiaute com coluna lateral (padrão do escritório)', () => {
  it('modelo padrão: A1, coluna de 190 mm; a área de desenho termina antes dela', () => {
    const M = modeloPadrao(), A = areaUtil('A1', 'coluna');
    expect(M.formato).toBe('A1'); expect(M.leiaute).toBe('coluna');
    expect(larguraColuna('A1')).toBe(190);
    expect(A.x1).toBe(841 - 10 - 190 - 6);
  });
  it('prancha no padrão do dono (PRANCHA TESTE.dxf): notas, pinos, carimbo com revisão vertical em laranja, folha "n / N" e formato fora da moldura', () => {
    const {S, pag} = casa(), M = {...modeloPadrao(), responsavel: 'Eng. Fulano', registro: 'CREA 1', contato: 'Telefone: 1\nemail@x'};
    const P = gerarPranchas({S, pag}, M, D), t = P[0]!.papel.filter(p => p.t === 'texto') as Extract<(typeof P)[0]['papel'][0], {t: 'texto'}>[];
    const s = t.map(x => x.s);
    expect(s).toContain('NOTAS DE PROJETO'); expect(s).toContain('DIÂMETRO DOS PINOS DE DOBRAMENTO');
    const rev = t.find(x => x.s === 'REVISÃO 0')!;
    expect(rev.rot).toBe(90); expect(rev.cor).toEqual([0xf1 / 255, 0x66 / 255, 0x2e / 255]);
    expect(s).toContain('PROJETO ESTRUTURAL - CASA A'); expect(s).toContain('JOÃO');
    for (const r of ['PROJETO:', 'ENDEREÇO:', 'PROPRIETÁRIOS:', 'DATA:', 'CONTEÚDO:', 'FOLHA', 'Eng. Fulano', 'CREA 1', 'Telefone: 1', 'email@x']) expect(s).toContain(r);
    expect(s).toContain(`1 / ${P.length}`);
    // "A1" na margem de baixo, à direita da moldura (x > 831, y < 10)
    const a1 = t.find(x => x.s === 'A1')!; expect(a1.x).toBeGreaterThan(831); expect(a1.y).toBeLessThan(10);
    expect(s.some(x => x.startsWith('1. O concreto deve ter'))).toBe(true);
  });
  it('título da vista no padrão do dono (TÍTULO DESENHO.dxf ×10): anel vinho com o número, faixa dupla de pelo menos 72 mm (laranja 71,75), nome a 3 mm e escala a 2 mm', () => {
    const {S, pag} = casa(), P = gerarPranchas({S, pag}, modeloPadrao(), D), v = P[0]!.vistas[0]!, L0 = limitesNaFolha(v);
    const t = tituloDaVista(v, 1, modeloPadrao());
    const cheios = t.filter((p): p is Extract<typeof p, {t: 'poli'}> => p.t === 'poli' && !!p.semContorno);
    expect(cheios.length).toBe(12); // 10 trapézios do anel + 2 faixas
    const vinho = [0x7c / 255, 0x16 / 255, 0x14 / 255], laranja = [0xf1 / 255, 0x66 / 255, 0x2e / 255];
    expect(cheios.filter(p => p.fundo!.every((c, i) => c === vinho[i])).length).toBe(11);
    const faixa = cheios.find(p => p.fundo!.every((c, i) => c === laranja[i]))!, xs = faixa.pts.filter((_, i) => i % 2 === 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(71.75 - 1e-9); // 1,268 a 8,443 no arquivo
    // laranja de 0,76 mm de altura; o anel começa na borda esquerda da vista
    const ys = faixa.pts.filter((_, i) => i % 2); expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.76, 9);
    const anelXs = cheios.filter(p => p !== faixa).flatMap(p => p.pts.filter((_, i) => i % 2 === 0));
    expect(Math.min(...anelXs)).toBeCloseTo(L0.x0 - 3.7 + 8.335 - 4.63, 6);
    const tx = t.filter((p): p is Extract<typeof p, {t: 'texto'}> => p.t === 'texto');
    expect(tx.map(x => [x.s, x.h])).toEqual([['1', 3], [v.desenho.titulo.toUpperCase(), 3], ['ESCALA: 1/50', 2]]);
  });
  it('os grupos dividem a folha: as plantas e as primeiras modulações dividem a A1, com as vistas numeradas e o conteúdo listando os grupos', () => {
    const {S, pag} = casa(), P = gerarPranchas({S, pag}, modeloPadrao(), D);
    expect(P[0]!.vistas.length).toBeGreaterThanOrEqual(4);
    expect(P[0]!.titulo.startsWith('Planta da 1ª fiada (marcação), plantas das fiadas e modulação das paredes')).toBe(true);
    const n = P[0]!.papel.filter(p => p.t === 'texto' && p.al === 'centro' && p.negrito && /^\d+$/.test(p.s)).map(p => (p as {s: string}).s);
    expect(n.slice(0, 3)).toEqual(['1', '2', '3']);
  });
  it('PDF: texto girado com matriz Tm e cor própria; faixas cheias sem contorno', () => {
    const {S, pag} = casa(), pdf = escreverPdf(gerarPranchas({S, pag}, modeloPadrao(), D));
    expect(pdf).toMatch(/0\.945 0\.4 0\.18 rg BT \/F2 [\d.]+ Tf 0 1 -1 0 [\d.]+ [\d.]+ Tm \(REVIS\\303O 0\) Tj ET 0 g/);
    // faixas e anel cheios sem contorno (operador f)
    expect(pdf).toMatch(/0\.486 0\.086 0\.078 rg [\d. ml]+h f/);
  });
});
