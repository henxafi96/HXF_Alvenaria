/* Lista de materiais no formato da LM do escritório e o gravador .xlsx (zip + SpreadsheetML). */
import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {
  crc32, escreverZip, utf8, escreverXlsx, colunaXlsx, itensDeAco, listaDeMateriais, planilhaListaMateriais, xlsxListaMateriais, barrasDoProjeto, modeloPadrao
} from '../src';
import {migrate, paginate, floorView, calcStructure, concAll, fundAll, fundAutoEls, barRow} from '../src/motor';

function projeto() {
  const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/escada-patamar.json', import.meta.url), 'utf8')));
  const pag: Record<string, any> = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
  let alv = calcStructure(S, pag); S.fund.els = fundAutoEls(S, pag, alv, 'radier'); alv = calcStructure(S, pag);
  return {S, pag, alv, conc: concAll(S, pag, alv), fund: fundAll(S, pag, alv)};
}
const D = {obra: 'Casa teste', cliente: '', endereco: '', revisao: '0', data: '11/11/2026', preliminar: false};

describe('zip e xlsx', () => {
  it('CRC-32 de "123456789" = 0xCBF43926 (valor de verificação do padrão)', () => { expect(crc32(utf8('123456789'))).toBe(0xcbf43926); });
  it('UTF-8: "ç" = C3 A7, "m³" = 6D C2 B3, "≥" = E2 89 A5', () => {
    expect([...utf8('ç')]).toEqual([0xc3, 0xa7]); expect([...utf8('m³')]).toEqual([0x6d, 0xc2, 0xb3]); expect([...utf8('≥')]).toEqual([0xe2, 0x89, 0xa5]);
  });
  it('zip: assinaturas local, central e fim, e os nomes na ordem', () => {
    const z = escreverZip([{nome: 'a.txt', dados: 'abc'}, {nome: 'b/c.xml', dados: '<x/>'}]), v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const fim = z.length - 22; expect(v.getUint32(fim, true)).toBe(0x06054b50); expect(v.getUint16(fim + 10, true)).toBe(2);
    const cen = v.getUint32(fim + 16, true); expect(v.getUint32(cen, true)).toBe(0x02014b50);
    expect(v.getUint32(14, true)).toBe(crc32(utf8('abc')));
  });
  it('colunas: 0 → A, 25 → Z, 26 → AA, 27 → AB', () => { expect([0, 25, 26, 27].map(colunaXlsx)).toEqual(['A', 'Z', 'AA', 'AB']); });
  it('xlsx com fórmula e valor calculado; texto escapado', () => {
    const z = escreverXlsx([{nome: 'T', linhas: [[{v: 'a<b & c'}, {v: 10, f: 'ROUNDUP(B2*1.1/12,0)', e: 'num0'}]], larguras: [10, 10]}]);
    const s = new TextDecoder().decode(z);
    expect(s).toContain('<f>ROUNDUP(B2*1.1/12,0)</f><v>10</v>'); expect(s).toContain('a&lt;b &amp; c'); expect(s).toContain('xl/worksheets/sheet1.xml');
  });
});

describe('aço por bitola (padrão da LM)', () => {
  it('100 m de Ø10: ⌈110/12⌉ = 10 vergalhões → 10 × 12 × 0,617 = 74,04 kg; Ø5 vira CA-60', () => {
    const it = itensDeAco([barRow('x', 'N1', 10, 10, 1000), barRow('y', 'N1', 5, 2, 50)]);
    expect(it).toHaveLength(2);
    const a10 = it.find(x => /10,0 MM/.test(x.desc))!;
    expect(a10.desc).toBe('VERGALHÃO NERVURADO, AÇO CA-50, COMPRIMENTO 12 METROS, DIÂMETRO 10,0 MM');
    expect(a10.q.map(q => q.v)).toEqual([100, 10, expect.closeTo(74.04, 9)]);
    expect(a10.q[1]!.f).toBe('ROUNDUP({0}*1.1/12,0)');
    expect(it[1]!.desc).toMatch(/^BARRA DE AÇO CA-60/);
  });
});

describe('lista de materiais do projeto escada-patamar com radier', () => {
  it('hierarquia: 1 FUNDAÇÕES / 1.1 RADIER, 2 PAVIMENTO TÉRREO com paredes, vigas, escada e lajes', () => {
    const L = listaDeMateriais(projeto());
    expect(L.filter(i => i.nivel === 1).map(i => `${i.num} ${i.desc}`)).toEqual(['1 FUNDAÇÕES', '2 PAVIMENTO TÉRREO']);
    expect(L.filter(i => i.nivel === 2).map(i => `${i.num} ${i.desc.split(' - ')[0]}`)).toEqual(['1.1 RADIER', '2.1 PAREDES DE ALVENARIA ESTRUTURAL', '2.2 VIGAS DE CONCRETO', '2.3 ESCADA', '2.4 LAJES']);
    expect(L.find(i => i.num === '1.1.1')!.desc).toMatch(/^CONCRETO USINADO/);
    expect(L.some(i => /^BLOCO DE CONCRETO PARA ALVENARIA ESTRUTURAL, FBK \d+ MPA, 14x\d+x19, INTEIRO$/.test(i.desc))).toBe(true);
    expect(L.some(i => /^GRAUTE ESTRUTURAL/.test(i.desc) && i.q[0]!.un === 'm³')).toBe(true);
  });
  it('todo o aço do quadro de ferros entra uma vez: soma dos metros da lista = soma do quadro (paredes, concreto, fundação e arranques)', () => {
    const E = projeto(), L = listaDeMateriais(E), tot = barrasDoProjeto(E).reduce((a, r) => a + r.tot, 0);
    const m = L.filter(i => /^(VERGALHÃO|BARRA DE AÇO)/.test(i.desc)).reduce((a, i) => a + i.q[0]!.v, 0);
    expect(tot).toBeGreaterThan(100); expect(m).toBeCloseTo(tot, 6);
  });
  it('radier: concreto = A·h + viga de borda b·(h_b − h)·perímetro, brita = 10 cm de lastro', () => {
    const E = projeto(), Fp: any = E.S.fund, L = listaDeMateriais(E);
    let v = 0, A = 0;
    for (const r of Fp.els.radiers) { const a = Math.abs(r.x2 - r.x1), b = Math.abs(r.y2 - r.y1), h = r.h ?? Fp.radH; A += a * b / 1e4; v += a * b * h / 1e6 + (Fp.radBb ?? 25) * Math.max(0, (Fp.radHb ?? 30) - h) * 2 * (a + b) / 1e6; }
    expect(L.find(i => i.num === '1.1.1')!.q[0]!.v).toBeCloseTo(v, 9);
    expect(L.find(i => /^BRITA/.test(i.desc))!.q[0]!.v).toBeCloseTo(A * 0.1, 9);
  });
  it('escada: concreto = largura·(ℓ_inclinado·h + n·e·p/2) somado nos lances', () => {
    const E = projeto(), it = listaDeMateriais(E).filter(i => i.num.startsWith('2.3.'));
    let v = 0;
    for (const r of E.conc.stairs!) { const st = r.rec.st, Lh = r.Lh * 100, Lin = Lh / r.rec.cosA, w = r.rec.width * 100, n = Math.round((st.top - st.base) / 17.5); v += w * (Lin * r.h + n * ((st.top - st.base) / n) * (Lh / n) / 2) / 1e6; }
    expect(it[0]!.q[0]!.v).toBeCloseTo(v, 9);
    expect(it.some(i => /VERGALHÃO|BARRA/.test(i.desc))).toBe(true);
  });
  it('planilha: cabeçalho da LM, fórmulas nas colunas E e G apontando para a própria linha, títulos repetidos na impressão', () => {
    const E = projeto(), P = planilhaListaMateriais(listaDeMateriais(E), D, modeloPadrao());
    const cab = P.linhas.findIndex(l => l[0]?.v === 'ITEM Nº');
    expect(P.linhas[cab]!.map(c => c?.v)).toEqual(['ITEM Nº', 'DESCRIÇÃO', 'QUANT.', 'UNID.', 'QUANT.', 'UNID.', 'QUANT.', 'UNID.']);
    expect(P.titulosImpressao).toEqual([1, cab + 1]);
    const i = P.linhas.findIndex(l => /^VERGALHÃO/.test(String(l[1]?.v)));
    expect(P.linhas[i]![4]!.f).toBe(`ROUNDUP(C${i + 1}*1.1/12,0)`); expect(P.linhas[i]![6]!.f).toMatch(new RegExp(`^E${i + 1}\\*12\\*0\\.\\d+$`));
    const z = xlsxListaMateriais(E, D, modeloPadrao());
    expect(z.length).toBeGreaterThan(3000);
  });
});

describe('concreto da fundação na lista de materiais (blocos e sapatas corridas)', () => {
  function casaEstacas(corrida: boolean) {
    const S = migrate(JSON.parse(readFileSync(new URL('../../../prototipo/test/fixtures/casa-29.json', import.meta.url), 'utf8')));
    const pag: Record<string, any> = Object.fromEntries(S.floors.map((f: any) => [f.id, paginate(floorView(S, f))]));
    let alv = calcStructure(S, pag); S.fund.els = fundAutoEls(S, pag, alv, 'estaca');
    if (corrida) Object.assign(S.fund.els.baldrames[0], {corrida: true, Bc: 60});
    alv = calcStructure(S, pag);
    const conc = concAll(S, pag, alv), fund = fundAll(S, pag, alv);
    const L = listaDeMateriais({S, pag, alv, conc, fund});
    const vol = L.find(i => i.num.startsWith('1.') && i.nivel === 3 && i.desc.startsWith('CONCRETO'))!.q[0]!.v;
    return {fund, vol};
  }
  it('11 blocos de 1 estaca Ø25: a = max(⌈D + 30⌉₅, ⌈b_B + 20⌉₅, 60) = 60, h = max(40, ⌈D + 15⌉₅) = 40 → 0,144 m³ cada, 1,584 m³ somados aos baldrames', () => {
    const {fund, vol} = casaEstacas(false);
    expect(fund.blocks.map(b => [b.n, b.a, b.b, b.h])).toEqual(Array(11).fill([1, 60, 60, 40]));
    // baldrames 15 × 30 cm: b·h·L
    const bald = fund.beams.reduce((a, r) => a + 15 * 30 * r.L / 1e6, 0);
    expect(vol).toBeCloseTo(11 * 0.60 * 0.60 * 0.40 + bald, 9);
  });
  it('sapata corrida B = 60 cm sob VB1 (600 cm): h = max(25, ⌈(60 − 15)/3⌉₅) = 25 → 0,60 × 0,25 × 6,00 = 0,9 m³ a mais', () => {
    const sem = casaEstacas(false), com = casaEstacas(true);
    const vb1 = com.fund.beams.find(r => r.name === 'VB1')!;
    expect([vb1.L, vb1.Bc, vb1.hc]).toEqual([600, 60, 25]);
    expect(vb1.volC).toBeCloseTo(0.9, 9);
    // a VB1 sobre sapata corrida deixa de apoiar blocos; o resto da fundação muda pouco, então compara-se só a parcela
    const blocos = (r: typeof com) => r.fund.blocks.reduce((a, b) => a + b.a! * b.b! * b.h! / 1e6, 0), bald = (r: typeof com) => r.fund.beams.reduce((a, b) => a + b.vol, 0);
    expect(com.vol - blocos(com) - bald(com)).toBeCloseTo(0.9, 9);
    expect(sem.vol - blocos(sem) - bald(sem)).toBeCloseTo(0, 9);
  });
});
