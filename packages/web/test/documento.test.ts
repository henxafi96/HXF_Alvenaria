import {describe, expect, it} from 'vitest';
import {CALC_VERSION, SCHEMA_VERSION} from '@hxf/core';
import {atualizarRecentes, MAX_RECENTES, nomeDoCaminho, nomeSugerido, serializarProjeto, tituloJanela} from '../src/plataforma/documento';

describe('documento do projeto (app desktop)', () => {
  it('nome sugerido sem acentos e sem símbolos, com a extensão do projeto', () => {
    expect(nomeSugerido({meta: {descricao: 'Casa térrea 600×450, família 29'}})).toBe('Casa-terrea-600-450-familia-29.hxf.json');
    expect(nomeSugerido({})).toBe('projeto.hxf.json');
    expect(nomeSugerido({meta: {descricao: '×××'}})).toBe('projeto.hxf.json');
  });

  it('gravação com esquema, versão do cálculo e hora, sem mexer no projeto em edição', () => {
    const S = {config: {family: 'blc39'}, floors: [], meta: {descricao: 'A'}};
    const t = serializarProjeto(S, new Date('2026-11-22T17:00:00Z')), d = JSON.parse(t);
    expect(d.meta).toEqual({descricao: 'A', schema: SCHEMA_VERSION, calc: CALC_VERSION, salvo: '2026-11-22T17:00:00.000Z'});
    expect(d.config.family).toBe('blc39');
    expect(S.meta).toEqual({descricao: 'A'});
  });

  it('nome do arquivo em caminhos do Windows e do Unix', () => {
    expect(nomeDoCaminho('C:\\Users\\eng\\Obras\\casa.hxf.json')).toBe('casa.hxf.json');
    expect(nomeDoCaminho('/home/eng/obras/sobrado.hxf.json')).toBe('sobrado.hxf.json');
  });

  it('recentes: o último vai para o topo, sem repetir (Windows sem diferença de maiúsculas e barras), até o limite', () => {
    const l = atualizarRecentes(['C:\\a.json', 'C:\\b.json'], 'c:/A.json');
    expect(l).toEqual(['c:/A.json', 'C:\\b.json']);
    expect(atualizarRecentes(['/x/a.json'], '/x/A.json')).toEqual(['/x/A.json', '/x/a.json']);
    const muitos = Array.from({length: 20}, (_, i) => `/p/${i}.json`);
    expect(atualizarRecentes(muitos, '/p/novo.json')).toHaveLength(MAX_RECENTES);
    expect(atualizarRecentes(muitos, '/p/novo.json')[0]).toBe('/p/novo.json');
  });

  it('título da janela com "*" quando há alteração não salva', () => {
    expect(tituloJanela('casa.hxf.json', false)).toBe('casa.hxf.json — HXF Alvenaria');
    expect(tituloJanela('casa.hxf.json', true)).toBe('casa.hxf.json* — HXF Alvenaria');
  });
});
