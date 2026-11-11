/* Memorial de cálculo (.docx): documento montado com as memórias do motor e o gravador WordprocessingML. */
import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {CALC_VERSION, trechosDeHtml, escreverDocx, memorialDeCalculo, docxMemorial, modeloPadrao, type BlocoDoc} from '../src';
import {migrate, paginate, floorView, calcStructure, concAll, fundAll, fundAutoEls} from '../src/motor';

function projeto(nome: string) {
  const S = migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${nome}.json`, import.meta.url), 'utf8')));
  const pag: Record<string, any> = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
  let alv = calcStructure(S, pag); S.fund.els = fundAutoEls(S, pag, alv, 'radier'); alv = calcStructure(S, pag);
  return {S, pag, alv, conc: concAll(S, pag, alv), fund: fundAll(S, pag, alv)};
}
const D = {obra: 'Casa teste', cliente: 'Cliente', endereco: 'Rua A, 1', revisao: '0', data: '11/11/2026', preliminar: false};
const M = {...modeloPadrao(), responsavel: 'Eng. Fulano', registro: 'CREA 000'};
const texto = (b: BlocoDoc): string => (b.k === 'p' ? (typeof b.r === 'string' ? b.r : b.r.map(x => x.t).join('')) : b.k === 'h' || b.k === 'titulo' ? b.texto : '');

describe('memórias do motor em trechos de Word', () => {
  it('<b> vira negrito; entidades desfeitas; tags desconhecidas saem', () => {
    expect(trechosDeHtml('A_s = 2 cm² → <b>Ø6,3 c/11</b>; a &lt; b &amp; <span>c</span>')).toEqual([
      {t: 'A_s = 2 cm² → '}, {t: 'Ø6,3 c/11', b: true}, {t: '; a < b & c'}
    ]);
  });
});

describe('docx', () => {
  it('pacote com document, styles, settings e rodapé; título nos estilos de título; tabela com cabeçalho repetido', () => {
    const z = escreverDocx({titulo: 'T', rodape: 'R', blocos: [{k: 'h', n: 1, texto: '1 A & B'}, {k: 'tabela', cab: ['x', 'y'], linhas: [['a', '1,5']]}, {k: 'sumario'}]});
    const s = new TextDecoder().decode(z);
    for (const parte of ['word/document.xml', 'word/styles.xml', 'word/settings.xml', 'word/footer1.xml', '[Content_Types].xml']) expect(s).toContain(parte);
    expect(s).toContain('<w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">1 A &amp; B</w:t>');
    expect(s).toContain('<w:tblHeader/>'); expect(s).toContain('w:fill="F1662E"'); expect(s).toContain('TOC \\o "1-2"'); expect(s).toContain('<w:updateFields w:val="true"/>');
    expect(s).toContain('<w:jc w:val="right"/></w:pPr><w:r><w:t xml:space="preserve">1,5</w:t>');
  });
});

describe('memorial do projeto', () => {
  it('as 12 seções na ordem, com identificação, materiais por nível e responsável', () => {
    const E: any = projeto('escada-patamar'), doc = memorialDeCalculo(E, D, M);
    const h1 = doc.blocos.filter(b => b.k === 'h' && b.n === 1).map(texto);
    expect(h1.map(t => t.split(' ')[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    expect(h1[0]).toBe('1 IDENTIFICAÇÃO E OBJETO'); expect(h1[11]).toBe('12 CONCLUSÃO E RESPONSABILIDADE TÉCNICA');
    const tudo = doc.blocos.map(texto).join('\n');
    expect(tudo).toContain('Casa teste'); expect(tudo).toContain(`HXF Alvenaria ${CALC_VERSION}`); expect(doc.rodape).toContain(CALC_VERSION); expect(tudo).toContain('Eng. Fulano'); expect(tudo).toContain('ABNT NBR 16868-1:2020');
    const mat = doc.blocos.find(b => b.k === 'tabela' && b.cab[0] === 'Nível' && b.cab[1] === 'f_bk (MPa)') as Extract<BlocoDoc, {k: 'tabela'}>;
    expect(mat.linhas[0]![0]).toBe(E.alv.levels[0].name); expect(mat.linhas[0]![1]).toBe(String(E.alv.levels[0].spec.fbk).replace('.', ','));
  });
  it('uma linha por trecho de parede em cada nível, e as verificações do motor em itens', () => {
    const E: any = projeto('escada-patamar'), doc = memorialDeCalculo(E, D, M);
    const tab = doc.blocos.filter(b => b.k === 'tabela' && b.cab[0] === 'Trecho') as Extract<BlocoDoc, {k: 'tabela'}>[];
    expect(tab.map(t => t.linhas.length)).toEqual(E.alv.levels.filter((l: any) => l.spec).map((l: any) => l.rows.length));
    const nChecks = E.alv.levels.reduce((a: number, l: any) => a + l.rows.reduce((s: number, r: any) => s + r.checks.length, 0), 0)
      + E.conc.slabs.filter((r: any) => r.dirs).reduce((a: number, r: any) => a + r.checks.length, 0);
    expect(doc.blocos.filter(b => b.k === 'p' && (b.estilo === 'ok' || b.estilo === 'nok' || b.estilo === 'arm')).length).toBeGreaterThanOrEqual(nChecks);
    // as memórias das lajes entram com o negrito da solução
    const r0 = E.conc.slabs.find((r: any) => r.dirs)!;
    expect(doc.blocos.some(b => b.k === 'p' && Array.isArray(b.r) && b.r.some(x => x.b && x.t === (r0.memo[1]!.match(/<b>(.*?)<\/b>/)?.[1])))).toBe(true);
  });
  it('conclusão lista os elementos que não atendem (a viga VP1 do exemplo falha na ancoragem)', () => {
    const E: any = projeto('escada-patamar'), doc = memorialDeCalculo(E, D, M), tudo = doc.blocos.map(texto).join('\n');
    const falha = E.conc.beams.some((v: any) => v.checks.some((c: any) => !c.ok));
    if (falha) expect(tudo).toMatch(/elemento\(s\) não atendem/); else expect(tudo).toMatch(/Todos os \d+ elementos/);
  });
  it('casa-29 com vergas: tabela de vergas com uma linha por abertura; arquivo .docx gerado', () => {
    const E: any = projeto('casa-29'), doc = memorialDeCalculo(E, D, M);
    const tv = doc.blocos.find(b => b.k === 'tabela' && b.cab[0] === 'Abertura') as Extract<BlocoDoc, {k: 'tabela'}>;
    expect(tv.linhas).toHaveLength(E.alv.vergas.length);
    const z = docxMemorial(E, D, M);
    expect(new DataView(z.buffer).getUint32(0, true)).toBe(0x04034b50);
  });
});
