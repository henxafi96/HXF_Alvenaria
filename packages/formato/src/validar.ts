/**
 * Validador do formato HXF Desenhos (.hxfd), versão 1, sem dependências. Confere as regras de FORMATO.md: o que é
 * obrigatório, os vocabulários fechados, os números finitos, as referências entre listas (pavimento, elemento) e os
 * ids únicos. Campos desconhecidos são aceitos (§1). Devolve a lista de problemas, com o caminho de cada um.
 */
import {FORMATO_HXFD, FUNCOES, TIPOS_ARMADURA, TIPOS_DESENHO, VERSAO_HXFD, type ArquivoHxfd} from './tipos';

export interface ResultadoValidacao { ok: boolean; erros: string[]; }

const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const txt = (x: unknown): x is string => typeof x === 'string';
const COR = /^#[0-9a-f]{6}$/i;

export function validarHxfd(dado: unknown): ResultadoValidacao {
  const e: string[] = [];
  const erro = (c: string, m: string) => { if (e.length < 200) e.push(`${c}: ${m}`); };
  if (!obj(dado)) return {ok: false, erros: ['raiz: o arquivo não é um objeto JSON']};
  const A = dado;
  if (A.formato !== FORMATO_HXFD) erro('formato', `esperado "${FORMATO_HXFD}"`);
  if (!Number.isInteger(A.versao)) erro('versao', 'esperado um inteiro');
  else if ((A.versao as number) > VERSAO_HXFD) erro('versao', `arquivo de versão mais nova (${A.versao}); este leitor conhece até a ${VERSAO_HXFD}`);
  if (!obj(A.gerador) || !txt(A.gerador.programa) || !txt(A.gerador.versao)) erro('gerador', 'precisa de programa e versao (texto)');
  if (!txt(A.criado) || Number.isNaN(Date.parse(A.criado))) erro('criado', 'data ISO 8601');
  if (!obj(A.projeto)) erro('projeto', 'esperado um objeto');
  else for (const [k, v] of Object.entries(A.projeto)) if (!txt(v)) erro(`projeto.${k}`, 'esperado texto');
  if (!obj(A.situacao) || typeof A.situacao.preliminar !== 'boolean' || !Array.isArray(A.situacao.pendencias)) erro('situacao', 'precisa de preliminar (booleano) e pendencias (lista)');

  const lista = (k: string, obrig: boolean): unknown[] => {
    const v = A[k];
    if (v === undefined && !obrig) return [];
    if (!Array.isArray(v)) { erro(k, 'esperada uma lista'); return []; }
    return v;
  };
  const unico = (c: string, ids: Set<string>, id: unknown) => {
    if (!txt(id) || !id) { erro(`${c}.id`, 'texto não vazio'); return; }
    if (ids.has(id)) erro(`${c}.id`, `repetido ("${id}")`);
    ids.add(id);
  };

  const pavs = new Set<string>();
  lista('pavimentos', true).forEach((p, i) => {
    const c = `pavimentos[${i}]`;
    if (!obj(p)) { erro(c, 'esperado um objeto'); return; }
    unico(c, pavs, p.id);
    if (!txt(p.nome)) erro(`${c}.nome`, 'texto');
    if (!Number.isInteger(p.ordem)) erro(`${c}.ordem`, 'inteiro');
    if (p.repeticoes !== undefined && !(Number.isInteger(p.repeticoes) && (p.repeticoes as number) >= 1)) erro(`${c}.repeticoes`, 'inteiro ≥ 1');
    if (p.cota !== undefined && !num(p.cota)) erro(`${c}.cota`, 'número');
  });
  const refPav = (c: string, v: unknown) => { if (v !== null && v !== undefined && !(txt(v) && pavs.has(v))) erro(c, `pavimento inexistente (${JSON.stringify(v)})`); };

  const els = new Set<string>();
  lista('elementos', false).forEach((x, i) => {
    const c = `elementos[${i}]`;
    if (!obj(x)) { erro(c, 'esperado um objeto'); return; }
    unico(c, els, x.id);
    if (!txt(x.tipo) || !x.tipo) erro(`${c}.tipo`, 'texto');
    if (!txt(x.nome)) erro(`${c}.nome`, 'texto');
    if (!('pavimento' in x)) erro(`${c}.pavimento`, 'obrigatório (id ou null)'); else refPav(`${c}.pavimento`, x.pavimento);
    if (!Array.isArray(x.propriedades)) erro(`${c}.propriedades`, 'lista');
    else x.propriedades.forEach((p, j) => {
      const cp = `${c}.propriedades[${j}]`;
      if (!obj(p) || !txt(p.chave) || !txt(p.rotulo)) { erro(cp, 'precisa de chave e rotulo (texto)'); return; }
      if (!(txt(p.valor) || num(p.valor) || typeof p.valor === 'boolean')) erro(`${cp}.valor`, 'número, texto ou booleano');
      if (p.unidade !== undefined && !txt(p.unidade)) erro(`${cp}.unidade`, 'texto');
    });
  });
  const refEl = (c: string, v: unknown) => { if (v !== undefined && v !== null && !(txt(v) && els.has(v))) erro(c, `elemento inexistente (${JSON.stringify(v)})`); };

  const pt = (c: string, p: unknown) => { if (!(Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1]))) erro(c, 'ponto [x, y] com números'); };
  const pts = (c: string, ps: unknown, min: number) => {
    if (!Array.isArray(ps) || ps.length < min) { erro(c, `lista de pelo menos ${min} pontos`); return; }
    ps.forEach((p, j) => pt(`${c}[${j}]`, p));
  };
  const des = new Set<string>();
  lista('desenhos', true).forEach((d, i) => {
    const c = `desenhos[${i}]`;
    if (!obj(d)) { erro(c, 'esperado um objeto'); return; }
    unico(c, des, d.id);
    if (!txt(d.titulo)) erro(`${c}.titulo`, 'texto');
    if (!txt(d.familia) || !d.familia) erro(`${c}.familia`, 'texto');
    if (!TIPOS_DESENHO.includes(d.tipo as never)) erro(`${c}.tipo`, `um de ${TIPOS_DESENHO.join(', ')}`);
    if (!('pavimento' in d)) erro(`${c}.pavimento`, 'obrigatório (id ou null)'); else refPav(`${c}.pavimento`, d.pavimento);
    if (d.grupo !== undefined && d.grupo !== null && !txt(d.grupo)) erro(`${c}.grupo`, 'texto ou null');
    if (!(d.escala === null || (num(d.escala) && d.escala > 0))) erro(`${c}.escala`, 'número positivo ou null');
    const L = d.limites;
    if (!obj(L) || ![L.x0, L.y0, L.x1, L.y1].every(num) || (L.x1 as number) < (L.x0 as number) || (L.y1 as number) < (L.y0 as number)) erro(`${c}.limites`, 'x0 ≤ x1 e y0 ≤ y1, números');
    if (d.elementos !== undefined) {
      if (!Array.isArray(d.elementos)) erro(`${c}.elementos`, 'lista'); else d.elementos.forEach((x, j) => refEl(`${c}.elementos[${j}]`, x));
    }
    if (!Array.isArray(d.entidades)) { erro(`${c}.entidades`, 'lista'); return; }
    d.entidades.forEach((x, j) => {
      const ce = `${c}.entidades[${j}]`;
      if (!obj(x)) { erro(ce, 'esperado um objeto'); return; }
      if (x.k === 'pl') pts(`${ce}.pts`, x.pts, 2);
      else if (x.k === 'fill') { pts(`${ce}.pts`, x.pts, 3); if (x.rings !== undefined) (Array.isArray(x.rings) ? x.rings : [null]).forEach((r, m) => pts(`${ce}.rings[${m}]`, r, 3)); if (x.alpha !== undefined && !(num(x.alpha) && x.alpha >= 0 && x.alpha <= 1)) erro(`${ce}.alpha`, 'entre 0 e 1'); }
      else if (x.k === 'circle') { pt(`${ce}.c`, x.c); if (!(num(x.r) && x.r > 0)) erro(`${ce}.r`, 'número positivo'); }
      else if (x.k === 'text') {
        pt(`${ce}.p`, x.p);
        if (!txt(x.s)) erro(`${ce}.s`, 'texto'); else if (x.s.includes('\n')) erro(`${ce}.s`, 'uma linha por entidade');
        if (!(num(x.h) && x.h > 0)) erro(`${ce}.h`, 'número positivo');
        if (x.align !== undefined && !['left', 'center', 'right'].includes(x.align as string)) erro(`${ce}.align`, 'left, center ou right');
        if (x.rot !== undefined && !num(x.rot)) erro(`${ce}.rot`, 'número');
      } else { erro(`${ce}.k`, 'pl, fill, circle ou text'); return; }
      if (x.funcao === undefined) { if (x.k !== 'fill') erro(`${ce}.funcao`, 'obrigatória em pl, circle e text'); }
      else if (!FUNCOES.includes(x.funcao as never)) erro(`${ce}.funcao`, `uma de ${FUNCOES.join(', ')}`);
      if (x.kind !== undefined && !TIPOS_ARMADURA.includes(x.kind as never)) erro(`${ce}.kind`, `um de ${TIPOS_ARMADURA.join(', ')}`);
      if (x.funcao === 'armadura' && x.kind === undefined) erro(`${ce}.kind`, 'obrigatório quando a função é armadura');
      if (x.color !== undefined && !(txt(x.color) && COR.test(x.color))) erro(`${ce}.color`, '#rrggbb');
      if (x.w !== undefined && !(num(x.w) && x.w >= 0)) erro(`${ce}.w`, 'número ≥ 0');
      if (x.dash !== undefined && x.dash !== null && !(Array.isArray(x.dash) && x.dash.length === 2 && x.dash.every(v => num(v) && v >= 0))) erro(`${ce}.dash`, '[traço, espaço] ou null');
      refEl(`${ce}.elemento`, x.elemento);
    });
  });

  lista('barras', false).forEach((b, i) => {
    const c = `barras[${i}]`;
    if (!obj(b)) { erro(c, 'esperado um objeto'); return; }
    if (!('elemento' in b)) erro(`${c}.elemento`, 'obrigatório (id ou null)'); else refEl(`${c}.elemento`, b.elemento);
    if (!txt(b.nomeElemento)) erro(`${c}.nomeElemento`, 'texto');
    if (!txt(b.posicao)) erro(`${c}.posicao`, 'texto');
    if (b.aco !== 'CA-50' && b.aco !== 'CA-60') erro(`${c}.aco`, 'CA-50 ou CA-60');
    if (!(num(b.diametro) && b.diametro > 0)) erro(`${c}.diametro`, 'mm, positivo');
    if (!(Number.isInteger(b.quantidade) && (b.quantidade as number) >= 0)) erro(`${c}.quantidade`, 'inteiro ≥ 0');
    if (!(num(b.comprimento) && b.comprimento >= 0)) erro(`${c}.comprimento`, 'cm, ≥ 0');
    if (!(num(b.total) && b.total >= 0)) erro(`${c}.total`, 'm, ≥ 0');
    else if (num(b.comprimento) && Number.isInteger(b.quantidade) && Math.abs((b.quantidade as number) * b.comprimento / 100 - b.total) > 0.011) erro(`${c}.total`, 'diferente de quantidade × comprimento / 100');
  });

  const tabs = new Set<string>();
  lista('tabelas', false).forEach((t, i) => {
    const c = `tabelas[${i}]`;
    if (!obj(t)) { erro(c, 'esperado um objeto'); return; }
    unico(c, tabs, t.id);
    if (!txt(t.titulo)) erro(`${c}.titulo`, 'texto');
    refPav(`${c}.pavimento`, t.pavimento);
    if (!Array.isArray(t.colunas) || !t.colunas.length) { erro(`${c}.colunas`, 'lista não vazia'); return; }
    const cols = t.colunas as unknown[];
    cols.forEach((k, j) => { if (!obj(k) || !txt(k.titulo) || !['texto', 'numero', 'cor'].includes(k.tipo as string)) erro(`${c}.colunas[${j}]`, 'precisa de titulo e tipo (texto, numero ou cor)'); });
    const linha = (cl: string, L: unknown) => {
      if (!Array.isArray(L) || L.length !== cols.length) { erro(cl, `${cols.length} valores, um por coluna`); return; }
      L.forEach((v, j) => {
        const tipo = obj(cols[j]) ? (cols[j] as Record<string, unknown>).tipo : 'texto';
        if (v === null) return;
        if (tipo === 'numero' && !num(v) && !txt(v)) erro(`${cl}[${j}]`, 'número (ou texto de rótulo)');
        else if (tipo === 'cor' && !(txt(v) && COR.test(v))) erro(`${cl}[${j}]`, '#rrggbb');
        else if (tipo === 'texto' && !txt(v) && !num(v)) erro(`${cl}[${j}]`, 'texto');
      });
    };
    if (!Array.isArray(t.linhas)) erro(`${c}.linhas`, 'lista'); else t.linhas.forEach((L, j) => linha(`${c}.linhas[${j}]`, L));
    if (t.total !== undefined) linha(`${c}.total`, t.total);
  });
  if (A.notas !== undefined && !(Array.isArray(A.notas) && A.notas.every(txt))) erro('notas', 'lista de textos');
  return {ok: e.length === 0, erros: e};
}

/** lê o texto de um .hxfd: JSON + validação. Lança erro com as primeiras mensagens se não for válido */
export function lerHxfd(texto: string): ArquivoHxfd {
  let dado: unknown;
  try { dado = JSON.parse(texto.replace(/^﻿/, '')); } catch (e) { throw new Error('o arquivo não é JSON: ' + (e as Error).message); }
  const r = validarHxfd(dado);
  if (!r.ok) throw new Error('arquivo .hxfd inválido:\n' + r.erros.slice(0, 10).join('\n') + (r.erros.length > 10 ? `\n… e mais ${r.erros.length - 10}` : ''));
  return dado as ArquivoHxfd;
}

/** texto do arquivo: JSON compacto, com números arredondados a 0,01 (cm) para o arquivo não crescer à toa */
export function gravarHxfd(A: ArquivoHxfd): string {
  return JSON.stringify(A, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v));
}
