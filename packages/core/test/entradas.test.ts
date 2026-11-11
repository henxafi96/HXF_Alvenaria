/* Conferência das entradas antes do cálculo (verificação geral de 11/11/2026, item 1). */
import {readFileSync, readdirSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {conferirEntradas, verificacoesInvalidas} from '../src';
import {migrate} from '../src/motor';

const dir = new URL('../../../prototipo/test/fixtures/', import.meta.url);
const casa = () => migrate(JSON.parse(readFileSync(new URL('casa-29.json', dir), 'utf8')));
const msgs = (S: any) => conferirEntradas(S).map(p => p.msg);

describe('conferência das entradas', () => {
  it('os projetos-exemplo passam sem problema', () => {
    for (const f of readdirSync(dir).filter(x => x.endsWith('.json'))) expect(msgs(migrate(JSON.parse(readFileSync(new URL(f, dir), 'utf8')))), f).toEqual([]);
  });
  it('parâmetro NaN, vazio ou fora da faixa', () => {
    const S = casa(); S.conc.fck = NaN; S.conc.cLaje = ''; S.fund.sigma = 5;
    expect(msgs(S)).toEqual(['concreto: fck = NaN não é um número válido', 'concreto: cLaje vazio', 'fundação: sigma = 5 fora da faixa aceita (20 a 2000)']);
  });
  it('parede de comprimento nulo e paredes sobrepostas', () => {
    const S = casa(), f = S.floors[0], w = f.walls[0];
    f.walls.push({...w, id: 'dup', name: 'P9', x1: 100, x2: 400});
    expect(msgs(S)).toEqual([`Térreo: paredes ${w.name} e P9 sobrepostas em 300 cm`]);
    w.x2 = w.x1; w.y2 = w.y1;
    expect(msgs(S)).toContain(`Térreo: parede ${w.name} com comprimento nulo`);
  });
  it('paredes que só se tocam na ponta ou em alinhamentos diferentes não acusam sobreposição', () => {
    const S = casa(), f = S.floors[0];
    f.walls.push({id: 'a', name: 'A', kind: 'estrutural', x1: 1000, y1: 0, x2: 1200, y2: 0}, {id: 'b', name: 'B', kind: 'estrutural', x1: 1200, y1: 0, x2: 1400, y2: 0}, {id: 'c', name: 'C', kind: 'estrutural', x1: 1000, y1: 50, x2: 1400, y2: 50});
    expect(msgs(S)).toEqual([]);
  });
  it('abertura sem parede e abertura que não cabe', () => {
    const S = casa(), f = S.floors[0], o = f.openings[0], w = f.walls.find((x: any) => x.id === o.wallId);
    f.openings.push({...o, id: 'orf', wallId: 'nao-existe'});
    o.w = 5000;
    expect(msgs(S)).toEqual([`Térreo: abertura de 5000 cm em ${o.pos} cm não cabe na parede ${w.name} (${Math.round(Math.hypot(w.x2 - w.x1, w.y2 - w.y1))} cm)`, 'Térreo: abertura orf sem parede (a parede foi apagada)']);
  });
  it('laje com espessura 0 (validarProjeto) e com área nula', () => {
    const S = casa(), s = S.floors[0].slabs[0]; s.esp = 0; s.x2 = s.x1;
    expect(msgs(S)).toEqual(['Térreo: laje L1 sem espessura válida', 'Térreo: laje L1 com área nula']);
  });
});

describe('resultado numérico inválido', () => {
  it('acusa NaN e Infinity nas verificações e memórias', () => {
    expect(verificacoesInvalidas([{nome: 'L1', checks: [{k: 'f', txt: 'w_k = NaN mm'}]}, {nome: 'V1', memo: ['ρ = Infinity%']}, {nome: 'V2', checks: [{k: 'f', txt: 'ok 1,2'}]}])).toEqual(['L1', 'V1']);
  });
});
