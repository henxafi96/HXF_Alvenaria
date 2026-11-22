/**
 * Gravador DXF AutoCAD 2018 (AC1032, texto UTF-8) do documento CAD: espaço do modelo em escala real e as abas de
 * layout, com as janelas de visualização (VIEWPORT) travadas na escala de cada vista. Os desenhos do programa saem
 * só no modelo, com uma aba vazia (documentoCadDosDesenhos).
 *
 * Estrutura mínima que o AutoCAD exige a partir da versão 2000 (Autodesk, "DXF Reference", 2018):
 *  - HEADER com $ACADVER, $HANDSEED (próximo identificador livre) e $INSUNITS;
 *  - CLASSES das classes de objeto usadas (LAYOUT, ACDBDICTIONARYWDFLT, ACDBPLACEHOLDER);
 *  - as nove tabelas (VPORT, LTYPE, LAYER, STYLE, VIEW, UCS, APPID, DIMSTYLE, BLOCK_RECORD), cada registro com
 *    identificador (5; 105 no DIMSTYLE) e dono (330);
 *  - BLOCKS com *Model_Space, *Paper_Space (o layout ativo, a 1ª prancha) e *Paper_SpaceN (as demais, com as
 *    entidades dentro do bloco);
 *  - ENTITIES com o modelo e o layout ativo (67 = 1);
 *  - OBJECTS com o dicionário raiz, ACAD_GROUP, ACAD_PLOTSTYLENAME (Normal) e ACAD_LAYOUT com um LAYOUT por aba.
 * Cada layout tem a janela geral (id 1, a folha inteira) antes das janelas das vistas.
 * Cores: cor verdadeira (420) nas entidades com cor própria; o resto segue a camada. Textos com estilos de fonte
 * TrueType: Arial, Arial Negrito e Chakra Petch SemiBold (títulos, padrão do dono).
 */
import {aciMaisProximo} from './cores';
import type {CamadaId, Cor} from './desenho';
import type {DocumentoCad, EntidadeCad, LayoutCad} from './cad';

const INSUNITS = {mm: 4, cm: 5, m: 6} as const;
const n = (v: number): string => { const r = Math.round(v * 1e6) / 1e6; return Object.is(r, -0) ? '0' : String(r); };
const rgb = (c: Cor): number => (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255);
/** nome de camada sem os caracteres que o CAD não aceita */
const limpo = (s: string) => s.replace(/[<>/\\":;?*|=`]/g, '_');
/** texto do DXF 2007+: UTF-8; Ø vira %%c (aparece em qualquer fonte), quebras viram espaço */
const textoDxf = (s: string) => s.replace(/Ø/g, '%%c').replace(/[\r\n]+/g, ' ');

const ESTILOS = [
  {nome: 'HXF-TEXTO', arquivo: 'arial.ttf', familia: 'Arial', flags: 34},
  {nome: 'HXF-NEGRITO', arquivo: 'arialbd.ttf', familia: 'Arial', flags: 33554466},
  {nome: 'HXF-TITULO', arquivo: 'ChakraPetch-SemiBold.ttf', familia: 'Chakra Petch SemiBold', flags: 2}
];
/** papel do layout no nome que o "DWG To PDF.pc3" reconhece */
const papelPc3 = (W: number, H: number, f: string) => `ISO_full_bleed_${f}_(${W.toFixed(2)}_x_${H.toFixed(2)}_MM)`;

export function escreverDxf2018(doc: DocumentoCad): string {
  const L: string[] = [];
  const g = (c: number, v: string | number) => { L.push(String(c), typeof v === 'number' ? n(v) : v); };
  let prox = 1;
  const novo = () => (prox++).toString(16).toUpperCase();
  const ids = Object.keys(doc.camadas) as CamadaId[];
  const camada = (c: CamadaId) => limpo(doc.camadas[c]?.nome || c);

  // identificadores fixos
  const H = {
    vportT: novo(), ltypeT: novo(), layerT: novo(), styleT: novo(), viewT: novo(), ucsT: novo(), appidT: novo(), dimT: novo(), brT: novo(),
    dicRaiz: novo(), dicGrupo: novo(), dicLayout: novo(), dicEstilo: novo(), normal: novo(),
    brModelo: novo(), blModelo: novo(), fimModelo: novo(), layModelo: novo()
  };
  const abas = doc.layouts.map((lay, i) => ({lay, i, br: novo(), bl: novo(), fim: novo(), obj: novo(), geral: novo(), nomeBloco: i === 0 ? '*Paper_Space' : `*Paper_Space${i - 1}`}));

  // ---- entidades
  const comum = (tipo: string, dono: string, papel: boolean, cam: string, extra?: () => void) => {
    g(0, tipo); g(5, novo()); g(330, dono); g(100, 'AcDbEntity'); if (papel) g(67, 1); g(8, cam); extra?.();
  };
  function entidade(e: EntidadeCad, dono: string, papel: boolean): void {
    const cam = camada(e.camada);
    const cor = () => { if (e.cor) { g(62, aciMaisProximo(e.cor)); g(420, rgb(e.cor)); } };
    if (e.t === 'linha') {
      comum('LINE', dono, papel, cam, () => { if (e.tracejada) g(6, 'TRACEJADA'); cor(); g(370, Math.round(e.peso * 100)); });
      g(100, 'AcDbLine'); g(10, e.x1); g(20, e.y1); g(30, 0); g(11, e.x2); g(21, e.y2); g(31, 0);
    } else if (e.t === 'poli') {
      comum('LWPOLYLINE', dono, papel, cam, () => { cor(); g(370, Math.round(e.peso * 100)); });
      g(100, 'AcDbPolyline'); g(90, e.pts.length / 2); g(70, e.fechada ? 1 : 0); g(43, 0);
      for (let i = 0; i < e.pts.length; i += 2) { g(10, e.pts[i]!); g(20, e.pts[i + 1]!); }
    } else if (e.t === 'hachura') {
      comum('HATCH', dono, papel, cam, cor);
      g(100, 'AcDbHatch'); g(10, 0); g(20, 0); g(30, 0); g(210, 0); g(220, 0); g(230, 1); g(2, 'SOLID'); g(70, 1); g(71, 0);
      const aneis = [e.pts, ...(e.aneis ?? [])];
      g(91, aneis.length);
      aneis.forEach((r, k) => {
        g(92, k ? 2 : 3); g(72, 0); g(73, 1); g(93, r.length / 2);
        for (let i = 0; i < r.length; i += 2) { g(10, r[i]!); g(20, r[i + 1]!); }
        g(97, 0);
      });
      g(75, 0); g(76, 1); g(98, 0);
    } else if (e.t === 'circulo') {
      comum('CIRCLE', dono, papel, cam, () => { cor(); g(370, Math.round(e.peso * 100)); });
      g(100, 'AcDbCircle'); g(10, e.x); g(20, e.y); g(30, 0); g(40, e.r);
    } else {
      comum('TEXT', dono, papel, cam, cor);
      const al = e.al === 'centro' ? 1 : e.al === 'dir' ? 2 : 0;
      // altura do TEXT no CAD = altura de maiúscula = 0,72 do corpo da fonte usado no PDF
      g(100, 'AcDbText'); g(10, e.x); g(20, e.y); g(30, 0); g(40, e.h * 0.72); g(1, textoDxf(e.s)); if (e.rot) g(50, e.rot);
      g(7, e.titulo ? 'HXF-TITULO' : e.negrito ? 'HXF-NEGRITO' : 'HXF-TEXTO');
      if (al) { g(72, al); g(11, e.x); g(21, e.y); g(31, 0); }
      g(100, 'AcDbText');
    }
  }
  /** janela de visualização: id 1 é a geral (a folha inteira); as das vistas ficam travadas */
  function janela(dono: string, papel: boolean, id: number, cx: number, cy: number, w: number, h: number, alvo: [number, number], alturaModelo: number, geral: boolean, handle?: string): void {
    g(0, 'VIEWPORT'); g(5, handle ?? novo()); g(330, dono); g(100, 'AcDbEntity'); if (papel) g(67, 1); g(8, 'HXF-JANELAS');
    g(100, 'AcDbViewport'); g(10, cx); g(20, cy); g(30, 0); g(40, w); g(41, h); g(68, geral ? 1 : 2); g(69, id);
    g(12, alvo[0]); g(22, alvo[1]); g(13, 0); g(23, 0); g(14, 10); g(24, 10); g(15, 10); g(25, 10);
    g(16, 0); g(26, 0); g(36, 1); g(17, 0); g(27, 0); g(37, 0); g(42, 50); g(43, 0); g(44, 0); g(45, alturaModelo); g(50, 0); g(51, 0);
    g(72, 100); g(90, geral ? 557088 : 16384 | 32); g(1, ''); g(281, 0); g(71, 0); g(74, 0);
    g(110, 0); g(120, 0); g(130, 0); g(111, 1); g(121, 0); g(131, 0); g(112, 0); g(122, 1); g(132, 0); g(79, 0); g(146, 0); g(282, 0);
  }
  function conteudoLayout(a: typeof abas[number]): void {
    const papel = a.i === 0, lay: LayoutCad = a.lay;
    janela(a.br, papel, 1, lay.W / 2, lay.H / 2, lay.W * 1.1, lay.H * 1.1, [lay.W / 2, lay.H / 2], lay.H * 1.1, true, a.geral);
    lay.janelas.forEach((j, i) => janela(a.br, papel, i + 2, j.cx, j.cy, j.w, j.h, j.alvo, j.h / j.s, false));
    for (const e of lay.papel) entidade(e, a.br, papel);
  }

  // as entidades vão para buffers separados porque o $HANDSEED precisa do último identificador
  const sec = (f: () => void): string[] => { const ini = L.length; f(); return L.splice(ini); };
  const blocos = sec(() => {
    const bloco = (br: string, bl: string, fim: string, nome: string, papel: boolean, dentro?: () => void) => {
      g(0, 'BLOCK'); g(5, bl); g(330, br); g(100, 'AcDbEntity'); if (papel) g(67, 1); g(8, '0'); g(100, 'AcDbBlockBegin'); g(2, nome); g(70, 0); g(10, 0); g(20, 0); g(30, 0); g(3, nome); g(1, '');
      dentro?.();
      g(0, 'ENDBLK'); g(5, fim); g(330, br); g(100, 'AcDbEntity'); if (papel) g(67, 1); g(8, '0'); g(100, 'AcDbBlockEnd');
    };
    bloco(H.brModelo, H.blModelo, H.fimModelo, '*Model_Space', false);
    for (const a of abas) bloco(a.br, a.bl, a.fim, a.nomeBloco, true, a.i === 0 ? undefined : () => conteudoLayout(a));
  });
  const entidades = sec(() => {
    for (const {e} of doc.modelo) entidade(e, H.brModelo, false);
    if (abas[0]) conteudoLayout(abas[0]);
  });

  // ---- arquivo
  const tabela = (nome: string, h: string, qtd: number, registros: () => void, extra?: () => void) => {
    g(0, 'TABLE'); g(2, nome); g(5, h); g(330, '0'); g(100, 'AcDbSymbolTable'); g(70, qtd); extra?.(); registros(); g(0, 'ENDTAB');
  };
  const reg = (tipo: string, dono: string, sub: string) => { g(0, tipo); g(5, novo()); g(330, dono); g(100, 'AcDbSymbolTableRecord'); g(100, sub); };
  const tabelas = sec(() => {
    tabela('VPORT', H.vportT, 1, () => {
      reg('VPORT', H.vportT, 'AcDbViewportTableRecord'); g(2, '*Active'); g(70, 0);
      g(10, 0); g(20, 0); g(11, 1); g(21, 1); g(12, 0); g(22, 0); g(13, 0); g(23, 0); g(14, 10); g(24, 10); g(15, 10); g(25, 10);
      g(16, 0); g(26, 0); g(36, 1); g(17, 0); g(27, 0); g(37, 0); g(40, 1000); g(41, 1.4); g(42, 50); g(43, 0); g(44, 0); g(50, 0); g(51, 0);
      g(71, 0); g(72, 1000); g(73, 1); g(74, 3); g(75, 0); g(76, 0); g(77, 0); g(78, 0); g(281, 0); g(65, 1); g(146, 0);
    });
    tabela('LTYPE', H.ltypeT, 4, () => {
      for (const nm of ['ByBlock', 'ByLayer', 'Continuous']) { reg('LTYPE', H.ltypeT, 'AcDbLinetypeTableRecord'); g(2, nm); g(70, 0); g(3, nm === 'Continuous' ? 'Contínua' : ''); g(72, 65); g(73, 0); g(40, 0); }
      // tracejado de 10 e 5 (unidades do arquivo); no papel a escala de tipo de linha do layout ajusta
      reg('LTYPE', H.ltypeT, 'AcDbLinetypeTableRecord'); g(2, 'TRACEJADA'); g(70, 0); g(3, 'Tracejada __ __ __'); g(72, 65); g(73, 2); g(40, 15);
      g(49, 10); g(74, 0); g(49, -5); g(74, 0);
    });
    tabela('LAYER', H.layerT, ids.length + 2, () => {
      const camadaReg = (nome: string, cor: number, plota = true) => { reg('LAYER', H.layerT, 'AcDbLayerTableRecord'); g(2, nome); g(70, 0); g(62, cor); g(6, 'Continuous'); if (!plota) g(290, 0); g(370, -3); g(390, H.normal); };
      camadaReg('0', 7);
      for (const c of ids) camadaReg(camada(c), Math.max(1, Math.min(255, Math.round(doc.camadas[c].cor))));
      camadaReg('HXF-JANELAS', 8, false);
    });
    tabela('STYLE', H.styleT, ESTILOS.length + 1, () => {
      const est = (nome: string, arq: string, fam?: string, fl?: number) => {
        reg('STYLE', H.styleT, 'AcDbTextStyleTableRecord'); g(2, nome); g(70, 0); g(40, 0); g(41, 1); g(50, 0); g(71, 0); g(42, 2.5); g(3, arq); g(4, '');
        if (fam) { g(1001, 'ACAD'); g(1000, fam); g(1071, fl ?? 34); }
      };
      est('Standard', 'arial.ttf', 'Arial', 34);
      for (const e of ESTILOS) est(e.nome, e.arquivo, e.familia, e.flags);
    });
    tabela('VIEW', H.viewT, 0, () => {});
    tabela('UCS', H.ucsT, 0, () => {});
    tabela('APPID', H.appidT, 1, () => { reg('APPID', H.appidT, 'AcDbRegAppTableRecord'); g(2, 'ACAD'); g(70, 0); });
    tabela('DIMSTYLE', H.dimT, 1, () => {
      g(0, 'DIMSTYLE'); g(105, novo()); g(330, H.dimT); g(100, 'AcDbSymbolTableRecord'); g(100, 'AcDbDimStyleTableRecord'); g(2, 'Standard'); g(70, 0);
    }, () => g(100, 'AcDbDimStyleTable'));
    tabela('BLOCK_RECORD', H.brT, abas.length + 1, () => {
      const br = (h: string, nome: string, lay: string) => { g(0, 'BLOCK_RECORD'); g(5, h); g(330, H.brT); g(100, 'AcDbSymbolTableRecord'); g(100, 'AcDbBlockTableRecord'); g(2, nome); g(340, lay); g(70, 0); g(280, 1); g(281, 0); };
      br(H.brModelo, '*Model_Space', H.layModelo);
      for (const a of abas) br(a.br, a.nomeBloco, a.obj);
    });
  });
  const objetos = sec(() => {
    const dic = (h: string, dono: string, itens: [string, string][]) => { g(0, 'DICTIONARY'); g(5, h); g(330, dono); g(100, 'AcDbDictionary'); g(281, 1); for (const [k, v] of itens) { g(3, k); g(350, v); } };
    dic(H.dicRaiz, '0', [['ACAD_GROUP', H.dicGrupo], ['ACAD_LAYOUT', H.dicLayout], ['ACAD_PLOTSTYLENAME', H.dicEstilo]]);
    dic(H.dicGrupo, H.dicRaiz, []);
    dic(H.dicLayout, H.dicRaiz, [['Model', H.layModelo], ...abas.map(a => [a.lay.nome, a.obj] as [string, string])]);
    g(0, 'ACDBDICTIONARYWDFLT'); g(5, H.dicEstilo); g(330, H.dicRaiz); g(100, 'AcDbDictionary'); g(281, 1); g(3, 'Normal'); g(350, H.normal); g(100, 'AcDbDictionaryWithDefault'); g(340, H.normal);
    g(0, 'ACDBPLACEHOLDER'); g(5, H.normal); g(330, H.dicEstilo);
    const layout = (h: string, nome: string, br: string, ordem: number, W: number, Hh: number, papel: string, geral?: string) => {
      g(0, 'LAYOUT'); g(5, h); g(330, H.dicLayout);
      g(100, 'AcDbPlotSettings'); g(1, ''); g(2, 'DWG To PDF.pc3'); g(4, papel); g(6, '');
      g(40, 0); g(41, 0); g(42, 0); g(43, 0); g(44, W); g(45, Hh); g(46, 0); g(47, 0); g(48, 0); g(49, 0); g(140, 0); g(141, 0); g(142, 1); g(143, 1);
      g(70, ordem ? 672 : 1024); g(72, 1); g(73, 0); g(74, ordem ? 5 : 0); g(7, 'monochrome.ctb'); g(75, 16); g(76, 0); g(77, 2); g(78, 300); g(147, 1); g(148, 0); g(149, 0);
      g(100, 'AcDbLayout'); g(1, nome); g(70, 1); g(71, ordem);
      g(10, 0); g(20, 0); g(11, W); g(21, Hh); g(12, 0); g(22, 0); g(32, 0);
      g(14, 0); g(24, 0); g(34, 0); g(15, W); g(25, Hh); g(35, 0); g(146, 0);
      g(13, 0); g(23, 0); g(33, 0); g(16, 1); g(26, 0); g(36, 0); g(17, 0); g(27, 1); g(37, 0); g(76, 1);
      g(330, br); if (geral) g(331, geral);
    };
    layout(H.layModelo, 'Model', H.brModelo, 0, 1189, 841, papelPc3(1189, 841, 'A0'));
    for (const a of abas) layout(a.obj, a.lay.nome, a.br, a.i + 1, a.lay.W, a.lay.H, papelPc3(a.lay.W, a.lay.H, a.lay.W === 1189 ? 'A0' : a.lay.W === 841 ? 'A1' : a.lay.W === 594 ? 'A2' : a.lay.W === 420 ? 'A3' : 'A4'), a.geral);
  });

  g(0, 'SECTION'); g(2, 'HEADER');
  g(9, '$ACADVER'); g(1, 'AC1032');
  g(9, '$ACADMAINTVER'); g(90, 4);
  g(9, '$DWGCODEPAGE'); g(3, 'ANSI_1252');
  g(9, '$HANDSEED'); g(5, novo());
  g(9, '$INSUNITS'); g(70, INSUNITS[doc.unidade]);
  g(9, '$MEASUREMENT'); g(70, 1);
  g(9, '$LUNITS'); g(70, 2);
  g(9, '$PSLTSCALE'); g(70, 1);
  g(9, '$LWDISPLAY'); g(290, 1);
  g(9, '$TILEMODE'); g(70, abas.some(a => a.lay.janelas.length || a.lay.papel.length) ? 0 : 1);
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'CLASSES');
  for (const [nome, cpp] of [['ACDBDICTIONARYWDFLT', 'AcDbDictionaryWithDefault'], ['ACDBPLACEHOLDER', 'AcDbPlaceHolder'], ['LAYOUT', 'AcDbLayout']] as const) {
    g(0, 'CLASS'); g(1, nome); g(2, cpp); g(3, 'ObjectDBX Classes'); g(90, 0); g(91, 1); g(280, 0); g(281, 0);
  }
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); for (const x of tabelas) L.push(x); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'BLOCKS'); for (const x of blocos) L.push(x); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES'); for (const x of entidades) L.push(x); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'OBJECTS'); for (const x of objetos) L.push(x); g(0, 'ENDSEC');
  g(0, 'EOF');
  return L.join('\r\n') + '\r\n';
}
