/**
 * Documento do projeto (app desktop, decisão do dono de 22/11/2026): nome do arquivo, gravação, lista de recentes e
 * título da janela. Funções puras, iguais no navegador e no desktop.
 */
import {CALC_VERSION, SCHEMA_VERSION} from '@hxf/core';

/** extensão dos arquivos de projeto (JSON) */
export const EXTENSAO_PROJETO = '.hxf.json';
/** quantos arquivos recentes a lista guarda */
export const MAX_RECENTES = 8;

/** nome de arquivo a partir da descrição do projeto: sem acentos, só letras, números e hífen */
export function nomeSugerido(S: {meta?: {descricao?: string}}): string {
  const base = (S.meta?.descricao || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'projeto';
  return base + EXTENSAO_PROJETO;
}

/** texto gravado: o projeto com o esquema, a versão do cálculo e a hora da gravação em `meta` */
export function serializarProjeto(S: any, agora: Date = new Date()): string {
  const dado = {...S, meta: {...(S.meta || {}), schema: SCHEMA_VERSION, calc: CALC_VERSION, salvo: agora.toISOString()}};
  return JSON.stringify(dado, null, 1);
}

/** nome do arquivo num caminho do Windows ou do Unix */
export function nomeDoCaminho(caminho: string): string {
  return caminho.split(/[\\/]/).filter(Boolean).pop() ?? caminho;
}

/** recentes: o caminho aberto ou salvo vai para o topo, sem repetir (no Windows, sem diferença de maiúsculas) */
export function atualizarRecentes(lista: readonly string[], caminho: string, max = MAX_RECENTES): string[] {
  const chave = (c: string) => /^[a-z]:[\\/]|^\\\\/i.test(c) ? c.toLowerCase().replace(/\//g, '\\') : c;
  return [caminho, ...lista.filter(c => chave(c) !== chave(caminho))].slice(0, max);
}

/** título da janela: "nome.hxf.json* — HXF Alvenaria", com "*" quando há alteração não salva */
export function tituloJanela(nome: string, alterado: boolean): string {
  return `${nome}${alterado ? '*' : ''} — HXF Alvenaria`;
}
