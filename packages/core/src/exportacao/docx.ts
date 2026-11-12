/**
 * Gravador de documento .docx (Office Open XML, ECMA-376 parte 1, WordprocessingML) sem dependências, para o memorial
 * de cálculo editável: título, títulos de seção nos estilos de título do Word (entram no sumário), parágrafos com
 * negrito/itálico e índices subscritos (f_bk → f com bk subscrito), itens, notas, tabelas com cabeçalho em laranja #F1662E repetido nas páginas, sumário como campo
 * TOC (o Word pede para atualizar ao abrir), rodapé com "Página n de N", A4 com margens de 3 cm (esquerda e topo) e
 * 2 cm (direita e base), fonte Arial 10, idioma pt-BR.
 */
import {escreverZip} from './zip';

export interface Trecho { t: string; b?: boolean; i?: boolean; }
export type BlocoDoc =
  | {k: 'titulo'; texto: string; sub?: string}
  | {k: 'h'; n: 1 | 2 | 3; texto: string}
  | {k: 'p'; r: string | Trecho[]; estilo?: 'normal' | 'nota' | 'item' | 'ok' | 'nok' | 'arm'; centro?: boolean}
  | {k: 'tabela'; cab: string[]; linhas: string[][]; larguras?: number[]}
  | {k: 'sumario'}
  | {k: 'quebra'};
export interface DocumentoDocx { titulo: string; rodape?: string; blocos: BlocoDoc[]; }

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** texto das memórias do motor (HTML simples) em trechos: <b>/<strong> viram negrito, <i>/<em> itálico, o resto sai */
export function trechosDeHtml(s: string): Trecho[] {
  const out: Trecho[] = [];
  let b = false, i = false;
  for (const parte of String(s).split(/(<[^>]+>)/)) {
    if (!parte) continue;
    const tag = parte.match(/^<\s*(\/?)\s*([a-z0-9]+)/i);
    if (tag) { const fecha = tag[1] === '/', n = tag[2]!.toLowerCase(); if (n === 'b' || n === 'strong') b = !fecha; else if (n === 'i' || n === 'em') i = !fecha; else if (n === 'br') out.push({t: ' '}); continue; }
    const t = unesc(parte), u = out[out.length - 1];
    if (u && !!u.b === b && !!u.i === i) u.t += t; else out.push({t, ...(b ? {b} : {}), ...(i ? {i} : {})});
  }
  return out;
}

/**
 * Símbolos das memórias com índice em texto puro ("f_bk", "σ_d", "A_s,mín", "ℓ_b,nec", "V_Rd1") em pedaços com o
 * índice marcado, para sair subscrito no Word. O símbolo é uma letra só (latina, grega ou ℓ) que não continua uma
 * palavra; o índice são letras e algarismos, com qualificadores depois de vírgula sem espaço (",mín", ",nec").
 * Nomes de código como "EST_TIPOS" não casam (a letra antes do "_" continua uma palavra).
 */
export function comIndices(t: string): {t: string; sub?: true}[] {
  const out: {t: string; sub?: true}[] = [], re = /(?<![\p{L}\p{N}_])([\p{L}])_([\p{L}\p{N}]+(?:,[\p{L}]+)*)/gu;
  let i = 0;
  for (const m of t.matchAll(re)) {
    out.push({t: t.slice(i, m.index! + 1)}, {t: m[2]!, sub: true});
    i = m.index! + m[0].length;
  }
  out.push({t: t.slice(i)});
  return out.filter(x => x.t);
}

const run = (x: Trecho, extra = ''): string => {
  const pr = (x.b ? '<w:b/>' : '') + (x.i ? '<w:i/>' : '') + extra;
  return comIndices(x.t).map(p => {
    const q = pr + (p.sub ? '<w:vertAlign w:val="subscript"/>' : '');
    return `<w:r>${q ? `<w:rPr>${q}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(p.t)}</w:t></w:r>`;
  }).join('');
};
const par = (estilo: string | null, conteudo: string, ppr = ''): string => `<w:p>${estilo || ppr ? `<w:pPr>${estilo ? `<w:pStyle w:val="${estilo}"/>` : ''}${ppr}</w:pPr>` : ''}${conteudo}</w:p>`;
const LARGURA = 11906 - 1701 - 1134; // área útil do A4 em twips

function tabelaXml(cab: string[], linhas: string[][], larguras?: number[]): string {
  const n = cab.length, fr = larguras && larguras.length === n ? larguras : cab.map(() => 1), s = fr.reduce((a, b) => a + b, 0);
  const w = fr.map(x => Math.round(LARGURA * x / s)), num = (t: string) => /^[−\-+]?[\d.,\s]+$/.test(t.trim()) && /\d/.test(t);
  const cel = (t: string, j: number, topo: boolean) => `<w:tc><w:tcPr><w:tcW w:w="${w[j]}" w:type="dxa"/>${topo ? '<w:shd w:val="clear" w:color="auto" w:fill="F1662E"/>' : ''}</w:tcPr>`
    + par('Tabela', run({t, b: topo}, topo ? '<w:color w:val="FFFFFF"/>' : ''), topo ? '<w:jc w:val="center"/>' : num(t) ? '<w:jc w:val="right"/>' : '') + '</w:tc>';
  return `<w:tbl><w:tblPr><w:tblStyle w:val="TabelaHXF"/><w:tblW w:w="${LARGURA}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${w.map(x => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>`
    + `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${cab.map((t, j) => cel(t, j, true)).join('')}</w:tr>`
    + linhas.map(l => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${Array.from({length: n}, (_, j) => cel(l[j] ?? '', j, false)).join('')}</w:tr>`).join('') + '</w:tbl>' + par(null, '');
}

function corpoXml(d: DocumentoDocx): string {
  return d.blocos.map(b => {
    switch (b.k) {
      case 'titulo': return par('Title', run({t: b.texto})) + (b.sub ? par('Subtitle', run({t: b.sub})) : '');
      case 'h': return par(`Heading${b.n}`, run({t: b.texto}));
      case 'p': {
        const rs = typeof b.r === 'string' ? [{t: b.r}] : b.r;
        const estilo = b.estilo === 'nota' ? 'Nota' : b.estilo === 'item' ? 'Item' : b.estilo === 'ok' || b.estilo === 'nok' || b.estilo === 'arm' ? 'Item' : null;
        const cor = b.estilo === 'nok' ? '<w:color w:val="C00000"/>' : b.estilo === 'arm' ? '<w:color w:val="B05A00"/>' : '';
        return par(estilo, rs.map(x => run(x, cor)).join(''), b.centro ? '<w:jc w:val="center"/>' : '');
      }
      case 'tabela': return tabelaXml(b.cab, b.linhas, b.larguras);
      case 'sumario': return par('TOCHeading', run({t: 'Sumário'}))
        + `<w:p><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`
        + `<w:r><w:t xml:space="preserve">Atualize o sumário: clique com o botão direito aqui e escolha "Atualizar campo".</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
      case 'quebra': return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    }
  }).join('');
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="pt-BR" w:eastAsia="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="264" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="1800" w:after="200"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="600"/><w:jc w:val="center"/></w:pPr><w:rPr><w:color w:val="F1662E"/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="F1662E"/></w:pBdr><w:spacing w:before="360" w:after="160"/><w:jc w:val="left"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/><w:jc w:val="left"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="180" w:after="60"/><w:jc w:val="left"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="404040"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="Heading1"/><w:next w:val="Normal"/><w:pPr><w:outlineLvl w:val="9"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Nota"><w:name w:val="Nota"/><w:basedOn w:val="Normal"/><w:rPr><w:i/><w:color w:val="595959"/><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Item"><w:name w:val="Item"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/><w:ind w:left="360" w:hanging="200"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Tabela"><w:name w:val="Tabela"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr><w:rPr><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="TabelaHXF"><w:name w:val="Tabela HXF"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:left w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:right w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="808080"/></w:tblBorders><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;

/** arquivo .docx do documento */
export function escreverDocx(d: DocumentoDocx): Uint8Array {
  const rodape = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>`
    + `<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${esc(d.rodape ? d.rodape + ' · ' : '')}Página </w:t></w:r>`
    + '<w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve"> de </w:t></w:r>'
    + '<w:fldSimple w:instr=" NUMPAGES "><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${corpoXml(d)}`
    + '<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1701" w:right="1134" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>';
  return escreverZip([
    {nome: '[Content_Types].xml', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
      + '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'},
    {nome: '_rels/.rels', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'},
    {nome: 'docProps/core.xml', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(d.titulo)}</dc:title><dc:creator>HXF Alvenaria</dc:creator><dc:language>pt-BR</dc:language></cp:coreProperties>`},
    {nome: 'word/document.xml', dados: doc},
    {nome: 'word/_rels/document.xml.rels', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>'},
    {nome: 'word/styles.xml', dados: ESTILOS},
    {nome: 'word/settings.xml', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings ${NS}><w:updateFields w:val="true"/><w:defaultTabStop w:val="709"/><w:decimalSymbol w:val=","/><w:listSeparator w:val=";"/></w:settings>`},
    {nome: 'word/footer1.xml', dados: rodape}
  ]);
}
