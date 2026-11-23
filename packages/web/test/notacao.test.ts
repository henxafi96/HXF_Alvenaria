// Notação dos textos do motor com índices em subscrito (decisão do dono no mockup de 23/11/2026).
import {describe, expect, it} from 'vitest';
import {notacaoHtml, partesNotacao} from '../src/componentes/ui';

describe('notação com subscrito', () => {
  it('índices simples, gregos, com vírgula e com asterisco', () => {
    expect(partesNotacao('M_d = 4,1 kN·m')).toEqual([{base: 'M', sub: 'd'}, ' = 4,1 kN·m']);
    expect(partesNotacao('τ_Rd2 e σ_d')).toEqual([{base: 'τ', sub: 'Rd2'}, ' e ', {base: 'σ', sub: 'd'}]);
    expect(partesNotacao('A_s,mín = 1,6')).toEqual([{base: 'A', sub: 's,mín'}, ' = 1,6']);
    expect(partesNotacao('f_pk* cheio')).toEqual([{base: 'f', sub: 'pk*'}, ' cheio']);
    expect(partesNotacao('ℓ_b ≥ 25φ')).toEqual([{base: 'ℓ', sub: 'b'}, ' ≥ 25φ']);
    expect(partesNotacao('σ_máx ≤ σ_adm')).toEqual([{base: 'σ', sub: 'máx'}, ' ≤ ', {base: 'σ', sub: 'adm'}]);
  });
  it('não mexe em nomes com traço nem em texto sem índice', () => {
    expect(partesNotacao('arquivo casa_29.json')).toEqual(['arquivo casa_29.json']);
    expect(partesNotacao('sem índice')).toEqual(['sem índice']);
  });
  it('HTML da memória: troca só fora das tags', () => {
    expect(notacaoHtml('T = N_d·(B − a)/(8d) → <b class="x_y">A_s</b>')).toBe('T = N<sub>d</sub>·(B − a)/(8d) → <b class="x_y">A<sub>s</sub></b>');
  });
});
