/**
 * Zip mínimo, sem compressão (método 0, "stored"), para os formatos Office Open XML (.xlsx, .docx), que são pacotes
 * zip de partes XML. Sem dependências: roda no navegador e no Node. Especificação: PKWARE APPNOTE 6.3.x, seções 4.3
 * (estrutura) e 4.4 (campos); CRC-32 do polinômio 0xEDB88320.
 */

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

/** CRC-32 (ISO 3309), o mesmo do zip e do PNG; crc32("123456789") = 0xCBF43926 */
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** UTF-8 sem depender de TextEncoder (o core compila sem as bibliotecas do DOM) */
export function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

/** pacote zip com os arquivos na ordem dada (o [Content_Types].xml do OOXML vai primeiro por convenção) */
export function escreverZip(arquivos: readonly {nome: string; dados: Uint8Array | string}[]): Uint8Array {
  const partes: Uint8Array[] = [], central: Uint8Array[] = [];
  let off = 0;
  // data/hora DOS fixas (1/1/2026 00:00): o arquivo sai igual a cada geração, bom para testes e versionamento
  const hora = 0, data = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const a of arquivos) {
    const nome = utf8(a.nome), dados = typeof a.dados === 'string' ? utf8(a.dados) : a.dados, crc = crc32(dados);
    const loc = new Uint8Array(30 + nome.length), v = new DataView(loc.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
    v.setUint16(10, hora, true); v.setUint16(12, data, true); v.setUint32(14, crc, true); v.setUint32(18, dados.length, true); v.setUint32(22, dados.length, true);
    v.setUint16(26, nome.length, true); v.setUint16(28, 0, true); loc.set(nome, 30);
    const cen = new Uint8Array(46 + nome.length), w = new DataView(cen.buffer);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint16(10, 0, true);
    w.setUint16(12, hora, true); w.setUint16(14, data, true); w.setUint32(16, crc, true); w.setUint32(20, dados.length, true); w.setUint32(24, dados.length, true);
    w.setUint16(28, nome.length, true); w.setUint32(42, off, true); cen.set(nome, 46);
    partes.push(loc, dados); central.push(cen); off += loc.length + dados.length;
  }
  const tamCentral = central.reduce((s, c) => s + c.length, 0), fim = new Uint8Array(22), e = new DataView(fim.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, arquivos.length, true); e.setUint16(10, arquivos.length, true); e.setUint32(12, tamCentral, true); e.setUint32(16, off, true);
  const tudo = [...partes, ...central, fim], out = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0));
  let p = 0; for (const x of tudo) { out.set(x, p); p += x.length; }
  return out;
}
