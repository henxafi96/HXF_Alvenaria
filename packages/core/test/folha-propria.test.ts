/* Folha própria do escritório (portada do HXF_CAD): leitura do DXF, campos, reescala e uso nas pranchas. */
import {describe, expect, it} from 'vitest';
import {
  colunaDoModelo, documentoCad, escreverDxf2018, gerarPranchas, larguraTextoFolha, lerFolhaDxf, lerMtext, modeloNoFormato, modeloPadrao, novaAbertura, novaLaje, novaParede,
  pavimentoVazio, resolverModelo, valorDoCampo, type ContextoFolha, type DadosProjeto, type TextoFolha
} from '../src';
import {defaultConfig, migrate, paginate, floorView} from '../src/motor';

/** DXF R12 de uma folha A3 de escritório: papel, moldura, coluna lateral em x = 330, carimbo com rótulos, logotipo e notas */
function folhaA3(): string {
  const L: string[] = [];
  const g = (c: number, v: string | number) => L.push(String(c), String(v));
  const linha = (x1: number, y1: number, x2: number, y2: number) => { g(0, 'LINE'); g(8, 'MOLDURA'); g(10, x1); g(20, y1); g(11, x2); g(21, y2); };
  const ret = (x0: number, y0: number, x1: number, y1: number) => { g(0, 'LWPOLYLINE'); g(8, 'MOLDURA'); g(90, 4); g(70, 1); for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) { g(10, x); g(20, y); } };
  const txt = (x: number, y: number, h: number, s: string) => { g(0, 'TEXT'); g(8, 'TEXTO'); g(10, x); g(20, y); g(40, h); g(1, s); };
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  ret(0, 0, 420, 297); ret(25, 10, 410, 287); linha(330, 10, 330, 287);
  txt(335, 60, 1.5, 'PROJETO:'); txt(337, 55, 3, 'NOME DO PROJETO');
  txt(335, 45, 1.5, 'CLIENTE:'); txt(337, 40, 2, 'FULANO');
  linha(380, 10, 380, 35);
  txt(382, 30, 1.5, 'FOLHA'); txt(385, 20, 4, '01/05');
  txt(335, 30, 1.5, 'DATA:'); txt(337, 24, 2, '05/11/2026');
  txt(60, 150, 30, 'ÁREA DE DESENHO');
  // logotipo: quadrado cheio com furo (HATCH sólida de 2 caminhos)
  g(0, 'HATCH'); g(8, 'LOGO'); g(62, 1); g(10, 0); g(20, 0); g(2, 'SOLID'); g(70, 1); g(71, 0); g(91, 2);
  for (const [a, b] of [[340, 360], [345, 355]] as const) { g(92, 2); g(72, 0); g(73, 1); g(93, 4); for (const [x, y] of [[a, 70 + a - 340], [b, 70 + a - 340], [b, 70 + b - 340], [a, 70 + b - 340]] as const) { g(10, x); g(20, y); } g(97, 0); }
  g(75, 0); g(76, 1); g(98, 0);
  txt(335, 200, 2.5, 'NOTAS DE PROJETO');
  g(0, 'MTEXT'); g(8, 'TEXTO'); g(10, 335); g(20, 195); g(40, 1.8); g(41, 70); g(71, 1); g(1, '\\pxqj;1. CONCRETO C30.\\P2. GRAUTE 15 MPA.');
  g(0, 'ENDSEC'); g(0, 'EOF');
  return L.join('\n');
}

describe('leitura da folha (DXF)', () => {
  const m = lerFolhaDxf(folhaA3(), 'escritorio.dxf');
  it('A3 pela moldura do papel; área até a linha da coluna (330 − 6) e carimbo à direita dela', () => {
    expect(m.formato).toBe('A3'); expect(m.w).toBe(420); expect(m.h).toBe(297); expect(m.info?.detectado).toBe('folha A3');
    expect(m.area).toEqual({x0: 31, y0: 16, x1: 324, y1: 281});
    expect(m.selo.x0).toBeLessThanOrEqual(330); expect(m.selo.x1).toBe(410);
    expect(colunaDoModelo(m)).not.toBeNull();
  });
  it('campos sugeridos pelos rótulos: projeto (com o texto do modelo como exemplo), cliente, folha/total, data e as notas', () => {
    const c = Object.fromEntries(m.entidades.filter((e): e is TextoFolha => e.k === 'text' && !!e.campo).map(e => [e.s.split('\n')[0], e.campo!.chave]));
    expect(c).toMatchObject({'NOME DO PROJETO': 'PROJETO', FULANO: 'CLIENTE', '01/05': 'AUTO_FOLHA_TOTAL', '05/11/2026': 'AUTO_DATA'});
    expect(Object.values(c)).toContain('NOTAS');
  });
  it('texto-guia "ÁREA DE DESENHO" retirado; logotipo como preenchimento com furo; altura do texto = altura de maiúscula / 0,72', () => {
    expect(m.entidades.some(e => e.k === 'text' && /ÁREA DE/.test(e.s))).toBe(false);
    expect(m.info?.avisos.some(a => /ÁREA DE/.test(a))).toBe(true);
    const logo = m.entidades.find(e => e.k === 'fill')!;
    expect(logo.k === 'fill' && logo.aneis?.length).toBe(2);
    const t = m.entidades.find((e): e is TextoFolha => e.k === 'text' && e.s === 'FULANO')!;
    expect(t.h).toBeCloseTo(2 / 0.72, 9);
  });
  it('MTEXT: parágrafos, justificado e quebra de linha', () => {
    expect(lerMtext('\\pxqj;1. A\\P2. {\\fArial|b1;B}')).toMatchObject({paras: ['1. A', '2. B'], align: 'justify', bold: true});
  });
});

describe('campos e reescala', () => {
  const m = lerFolhaDxf(folhaA3(), 'escritorio.dxf');
  const ctx: ContextoFolha = {folha: 3, total: 12, titulo: 'Modulação das paredes', escala: '1:25', formato: 'A3', data: '12/11/2026', obra: 'Edifício Muito Comprido de Nome Grande', endereco: 'Rua A', cliente: 'Maria',
    empresa: 'HXF', responsavel: 'Eng. X', registro: 'CREA 1', contato: '', revisao: '2', notas: '1. Nota A\n2. Nota B'};
  it('valores: folha/total com zeros, mês/ano da data, revisão com rótulo', () => {
    expect(valorDoCampo('AUTO_FOLHA_TOTAL', ctx)).toBe('03/12'); expect(valorDoCampo('AUTO_MES_ANO', ctx)).toBe('NOV/26'); expect(valorDoCampo('REVISAO_TEXTO', ctx)).toBe('REVISÃO 2');
    expect(valorDoCampo('DISCIPLINA', ctx)).toBe('ESTRUTURA');
  });
  it('campo de uma linha encolhe até a largura da célula; notas quebram na caixa', () => {
    const r = resolverModelo(m, ctx), proj = r.find((e): e is TextoFolha => e.k === 'text' && e.s === ctx.obra)!;
    const orig = m.entidades.find((e): e is TextoFolha => e.k === 'text' && e.campo?.chave === 'PROJETO')!;
    expect(larguraTextoFolha(proj.s, proj.h, proj.bold)).toBeLessThanOrEqual(orig.campo!.larguraMax! + 1e-9);
    expect(proj.h).toBeLessThan(orig.h);
    expect(r.filter(e => e.k === 'text' && /^\d\. Nota/.test(e.s)).length).toBe(2);
  });
  it('A3 → A1: a coluna e o carimbo ficam do tamanho real (escala 1), a área estica e o texto "A3" não muda (não é campo nem só o formato)', () => {
    const a1 = modeloNoFormato(m, 'A1');
    expect(a1.w).toBe(841); expect(a1.h).toBe(594); expect(a1.derivado?.escala).toBe(1);
    expect(a1.area.x1 - a1.area.x0).toBeGreaterThan(m.area.x1 - m.area.x0 + 400);
    const col = colunaDoModelo(a1)!, col0 = colunaDoModelo(m)!;
    expect(col.x1 - col.x0).toBeCloseTo(col0.x1 - col0.x0, 6);
  });
});

describe('pranchas na folha própria', () => {
  const C = defaultConfig('29');
  const f = pavimentoVazio('F1', 'Térreo');
  const p = (id: string, x1: number, y1: number, x2: number, y2: number) => f.walls.push(novaParede(f, {x: x1, y: y1}, {x: x2, y: y2}, 'estrutural', id)!);
  p('a', 0, 0, 600, 0); p('b', 0, 0, 0, 450); p('c', 600, 0, 600, 450); p('d', 0, 450, 600, 450);
  f.openings.push(novaAbertura(C, f.walls[0]!, 'porta', null, 'o'));
  f.slabs.push(novaLaje(f, {x: 0, y: 0}, {x: 600, y: 450}, C, 'l')!);
  const S = migrate({config: C, floors: [f]}), pag = {F1: paginate(floorView(S, S.floors[0]))};
  const D: DadosProjeto = {obra: 'Casa B', cliente: 'Ana', endereco: 'Rua 1', revisao: '0', data: '12/11/2026', preliminar: false};
  const folha = lerFolhaDxf(folhaA3(), 'escritorio.dxf');
  const M = {...modeloPadrao(), formato: 'A3' as const, leiaute: 'propria' as const, folhaPropria: folha};
  const P = gerarPranchas({S, pag}, M, D);
  it('as vistas ficam dentro da área do modelo; o papel tem os valores dos campos e "01/N"', () => {
    for (const pr of P.slice(0, -3)) for (const v of pr.vistas) { expect(v.x).toBeGreaterThanOrEqual(folha.area.x0 - 1e-6); expect(v.y).toBeGreaterThanOrEqual(folha.area.y0 - 1e-6); }
    const t = P[0]!.papel.filter(q => q.t === 'texto').map(q => (q as {s: string}).s);
    expect(t).toContain('Casa B'); expect(t).toContain('Ana'); expect(t).toContain(`01/${String(P.length).padStart(2, '0')}`); expect(t).toContain('12/11/2026');
    expect(t).toContain('LEGENDA'); // a legenda dos blocos vai na coluna lateral do modelo
  });
  it('DXF: o logotipo sai como HATCH de 2 caminhos (furo)', () => {
    const L = escreverDxf2018(documentoCad(P.slice(0, 1), M)).split('\r\n'), caminhos: number[] = [];
    for (let i = 0; i + 1 < L.length; i += 2) if (L[i] === '0' && L[i + 1] === 'HATCH') { let j = i + 2; while (L[j] !== '0') { if (L[j] === '91') caminhos.push(+L[j + 1]!); j += 2; } }
    expect(caminhos).toContain(2);
  });
});
