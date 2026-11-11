/**
 * Gravador de planilha .xlsx (Office Open XML, ECMA-376 parte 1, SpreadsheetML) sem dependências: abas com células de
 * texto, número ou fórmula (com o valor já calculado, para leitores que não recalculam), estilos fixos no padrão da
 * lista de materiais do escritório (cabeçalho e seções em laranja #F1662E), larguras de coluna, células mescladas,
 * A4 retrato ajustado à largura e linhas de título repetidas em cada página impressa.
 *
 * Fórmulas no arquivo usam a sintaxe invariante (nomes em inglês, vírgula como separador de argumentos, ponto
 * decimal); o Excel e o LibreOffice mostram na língua e no separador do usuário.
 */
import {escreverZip} from './zip';

export type EstiloXlsx = 'normal' | 'cabecalho' | 'secao' | 'subsecao' | 'num2' | 'num0' | 'num1' | 'titulo' | 'rotulo' | 'texto' | 'descricao' | 'unidade' | 'numSecao' | 'tituloDir';
export interface CelulaXlsx { v?: number | string | null; f?: string; e?: EstiloXlsx; }
export interface PlanilhaXlsx {
  nome: string;
  linhas: (CelulaXlsx | null)[][];
  /** larguras das colunas, em caracteres */ larguras: number[];
  /** intervalos mesclados, ex. "A1:H1" */ mesclar?: string[];
  /** linhas (1, n) repetidas no topo de cada página impressa */ titulosImpressao?: [number, number];
  /** texto do rodapé central (o número da folha vai junto) */ rodape?: string;
}

const ESTILOS: EstiloXlsx[] = ['normal', 'cabecalho', 'secao', 'subsecao', 'num2', 'num0', 'num1', 'titulo', 'rotulo', 'texto', 'descricao', 'unidade', 'numSecao', 'tituloDir'];
/** xf de cada estilo: [numFmt, fonte, preenchimento, borda, alinhamento] */
const XF: Record<EstiloXlsx, [number, number, number, number, string]> = {
  normal: [0, 0, 0, 1, '<alignment vertical="center"/>'],
  cabecalho: [0, 2, 2, 1, '<alignment horizontal="center" vertical="center" wrapText="1"/>'],
  secao: [0, 2, 2, 1, '<alignment vertical="center"/>'],
  subsecao: [0, 1, 3, 1, '<alignment vertical="center"/>'],
  num2: [164, 0, 0, 1, '<alignment vertical="center"/>'],
  num0: [165, 0, 0, 1, '<alignment vertical="center"/>'],
  num1: [166, 0, 0, 1, '<alignment vertical="center"/>'],
  titulo: [0, 3, 0, 0, '<alignment vertical="center"/>'],
  rotulo: [0, 1, 0, 0, '<alignment vertical="center"/>'],
  texto: [0, 0, 0, 0, '<alignment vertical="center"/>'],
  descricao: [0, 0, 0, 1, '<alignment vertical="center" wrapText="1"/>'],
  unidade: [0, 0, 0, 1, '<alignment horizontal="center" vertical="center"/>'],
  numSecao: [165, 2, 2, 1, '<alignment vertical="center"/>'],
  tituloDir: [0, 3, 0, 0, '<alignment horizontal="right" vertical="center"/>']
};

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** letra da coluna (0 → A, 25 → Z, 26 → AA) */
export const colunaXlsx = (i: number): string => (i >= 26 ? colunaXlsx(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

function estilosXml(): string {
  const xfs = ESTILOS.map(k => { const [nf, fo, fi, bo, al] = XF[k]; return `<xf numFmtId="${nf}" fontId="${fo}" fillId="${fi}" borderId="${bo}" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al}</xf>`; }).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0"/><numFmt numFmtId="166" formatCode="#,##0.0"/></numFmts>'
    + '<fonts count="4"><font><sz val="9"/><name val="Arial"/></font><font><b/><sz val="9"/><name val="Arial"/></font><font><b/><sz val="9"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font></fonts>'
    + '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1662E"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE1D7"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF808080"/></left><right style="thin"><color rgb="FF808080"/></right><top style="thin"><color rgb="FF808080"/></top><bottom style="thin"><color rgb="FF808080"/></bottom><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${ESTILOS.length}">${xfs}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}

function planilhaXml(p: PlanilhaXlsx): string {
  const rows = p.linhas.map((ln, i) => {
    const cs = ln.map((c, j) => {
      if (!c) return '';
      const r = `${colunaXlsx(j)}${i + 1}`, s = ESTILOS.indexOf(c.e ?? (typeof c.v === 'number' ? 'num2' : 'normal'));
      if (c.f) return `<c r="${r}" s="${s}"${typeof c.v === 'string' ? ' t="str"' : ''}><f>${esc(c.f)}</f>${c.v != null ? `<v>${typeof c.v === 'number' ? c.v : esc(c.v)}</v>` : ''}</c>`;
      if (typeof c.v === 'number' && Number.isFinite(c.v)) return `<c r="${r}" s="${s}"><v>${c.v}</v></c>`;
      if (c.v == null || c.v === '') return `<c r="${r}" s="${s}"/>`;
      return `<c r="${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(String(c.v))}</t></is></c>`;
    }).join('');
    return `<row r="${i + 1}">${cs}</row>`;
  }).join('');
  const nc = Math.max(1, p.larguras.length, ...p.linhas.map(l => l.length)), dim = `A1:${colunaXlsx(nc - 1)}${Math.max(1, p.linhas.length)}`;
  const cols = p.larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const mc = p.mesclar?.length ? `<mergeCells count="${p.mesclar.length}">${p.mesclar.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' + `<dimension ref="${dim}"/>` + '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>'
    + '<sheetFormatPr defaultRowHeight="13"/>' + (cols ? `<cols>${cols}</cols>` : '') + `<sheetData>${rows}</sheetData>` + mc
    + '<pageMargins left="0.5" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>'
    + '<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>'
    + `<headerFooter><oddFooter>&amp;C${esc((p.rodape ? p.rodape + ' · ' : '').replace(/&/g, '&&'))}Folha &amp;P de &amp;N</oddFooter></headerFooter></worksheet>`;
}

/** arquivo .xlsx com as abas na ordem dada */
export function escreverXlsx(planilhas: readonly PlanilhaXlsx[]): Uint8Array {
  const nomes = planilhas.map((p, i) => (p.nome.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Planilha${i + 1}`));
  const dn = planilhas.map((p, i) => (p.titulosImpressao ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${nomes[i]!.replace(/'/g, "''")}'!$${p.titulosImpressao[0]}:$${p.titulosImpressao[1]}</definedName>` : '')).join('');
  return escreverZip([
    {nome: '[Content_Types].xml', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + planilhas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>'},
    {nome: '_rels/.rels', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {nome: 'xl/workbook.xml', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + nomes.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets>' + (dn ? `<definedNames>${dn}</definedNames>` : '') + '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'},
    {nome: 'xl/_rels/workbook.xml.rels', dados: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + planilhas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${planilhas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`},
    {nome: 'xl/styles.xml', dados: estilosXml()},
    ...planilhas.map((p, i) => ({nome: `xl/worksheets/sheet${i + 1}.xml`, dados: planilhaXml(p)}))
  ]);
}
