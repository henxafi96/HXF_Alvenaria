/* Cálculo em segundo plano: a análise atravessa o structured clone do Worker sem perder dados. */
import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {analisar, prepararProjeto, semFuncoes} from '../src/estado/analise';

/** igualdade estrutural com referências circulares, Map e arrays tipados; também confere que os ciclos se repetem */
function iguais(a: unknown, b: unknown, vistos = new Map<object, object>()): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (vistos.has(a)) return vistos.get(a) === b;
  vistos.set(a, b);
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Map) { const bb = b as Map<unknown, unknown>; if (a.size !== bb.size) return false; const ka = [...a.entries()], kb = [...bb.entries()]; return ka.every(([k, v], i) => iguais(k, kb[i]![0], vistos) && iguais(v, kb[i]![1], vistos)); }
  if (ArrayBuffer.isView(a)) return String(a) === String(b);
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => iguais((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], vistos));
}
const ler = (n: string) => prepararProjeto(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8')));

describe('análise enviada pelo worker do cálculo', () => {
  for (const n of ['casa-29', 'sobrado-blc39', 'escada-patamar', 'eco-125']) {
    it(`${n}: sem funções, a análise passa pelo structured clone e chega igual (exceto o projeto, que a tela já tem)`, () => {
      const S = ler(n), A = analisar(S), env = semFuncoes(A);
      if (A.alv) expect(() => structuredClone(A)).toThrow(); // as funções de ResultadoAlvenaria não atravessam
      const B = structuredClone(env);
      expect('S' in B).toBe(false);
      expect(iguais(B, env)).toBe(true); // comparação profunda com ciclos (JSON e toEqual não servem)
      expect(B.pendencias).toEqual(A.pendencias); expect(B.etapas).toEqual(A.etapas);
      const C = structuredClone(env); C.etapas[0]!.nome = 'outro'; expect(iguais(C, env)).toBe(false); // a comparação enxerga diferenças
    });
  }
  it('o valor que a tela lê nos dados é o mesmo das funções: fbkAt(i) = levels[i − 1].fbkReq', () => {
    for (const n of ['casa-29', 'sobrado-blc39']) {
      const {alv} = analisar(ler(n));
      for (const L of alv!.levels) expect(alv!.levels[L.i - 1]!.fbkReq).toBe(alv!.fbkAt!(L.i));
    }
  });
  it('a análise não altera o projeto (o worker recebe uma cópia, então efeitos colaterais se perderiam)', () => {
    for (const n of ['casa-29', 'sobrado-blc39', 'escada-patamar', 'eco-125']) {
      const S = ler(n), antes = JSON.stringify(S); analisar(S);
      expect(JSON.stringify(S)).toBe(antes);
    }
  });
});
