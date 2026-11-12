import {describe, expect, it} from 'vitest';
import * as N from '../src/motor/index';
import {ativarPeca, avisosPecas} from '../src/premissas';

/**
 * Ajustes finos por projeto e por parede (pedido do dono, 12/11/2026):
 *  · peças em uso: a paginação só usa as peças ligadas da família;
 *  · junta vertical própria da parede, sem limite (≥ 0), com alerta fora de 0,8 a 1,2 cm (junta nominal de 1 cm da
 *    NBR 16868-2). A junta horizontal (altura da fiada) continua a da configuração.
 * Conta à mão (família 39, parede de 14, eixos 600 × 450, P1 passa nos dois cantos na fiada 1): face 614 cm.
 */
const w = (id: string, x1: number, y1: number, x2: number, y2: number, extra: any = {}) => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind: 'estrutural', ...extra});
const projeto = (fam: string, p1: any = {}) => N.migrate({config: {family: fam}, floors: [{id: 'F1', name: 'T', repeat: 1,
  walls: [w('p1', 0, 0, 600, 0, p1), w('p2', 600, 0, 600, 450), w('p3', 0, 450, 600, 450), w('p4', 0, 0, 0, 450)],
  openings: [], slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: 600, y2: 450, esp: 10, level: 280}], beams: [], stairs: [], grout: [], pillars: [], niveis: []}]});
const pag = (S: any) => N.paginate(N.floorView(S, S.floors[0])) as any;
const linha = (R: any, n: string) => R.lines.find((l: any) => l.label === n);
const folgas = (pcs: any[]) => pcs.slice(1).map((p: any, i: number) => +(p.x0 - pcs[i].x1).toFixed(6));

describe('junta vertical da parede', () => {
  it('alerta só fora de 0,8 a 1,2 cm', () => {
    expect([0.8, 1, 1.2].map(N.avisoJunta)).toEqual([null, null, null]);
    expect(N.avisoJunta(0.7)).toMatch(/^Junta vertical de 0,7 cm, abaixo da faixa usual de 0,8 a 1,2 cm/);
    expect(N.avisoJunta(1.5)).toMatch(/acima da faixa usual/);
    expect([N.juntaDe(null), N.juntaDe(''), N.juntaDe(-1), N.juntaDe(0), N.juntaDe('1,5'), N.juntaDe(1.5)]).toEqual([null, null, null, 0, null, 1.5]);
  });
  it('junta de 1 cm lançada na parede dá o mesmo resultado que o padrão', () => {
    expect(JSON.stringify(pag(projeto('39', {junta: 1})).lines.map((l: any) => l.courses))).toBe(JSON.stringify(pag(projeto('39')).lines.map((l: any) => l.courses)));
  });
  it('junta de 1,5 cm só na P1: as peças da P1 ficam a 1,5 cm, as outras a 1 cm, e sai o alerta', () => {
    const R = pag(projeto('39', {junta: 1.5}));
    for (const c of linha(R, 'P1').courses) {
      const f = folgas(c.pieces);
      expect(f.every((x: number) => x === 1.5), `fiada ${c.k + 1}: ${f}`).toBe(true);
      // comprimento fechado com a junta nova: peças + juntas de 1,5 = trecho da fiada
      const L = c.pieces.reduce((a: number, p: any) => a + p.L, 0) + 1.5 * (c.pieces.length - 1);
      expect(L).toBeCloseTo(c.pieces[c.pieces.length - 1].x1 - c.pieces[0].x0, 6);
    }
    for (const c of linha(R, 'P2').courses) expect(folgas(c.pieces).every((x: number) => x === 1)).toBe(true);
    expect(R.warnings.filter((x: any) => x.line === 'P1' && /Junta vertical de 1,5 cm, acima/.test(x.msg))).toHaveLength(1);
    expect(R.ch).toBe(20); // fiada continua 19 + 1
  });
  it('paredes alinhadas com juntas diferentes não se juntam numa linha só', () => {
    const S: any = projeto('39');
    S.floors[0].walls.push(w('p5', 600, 0, 900, 0, {junta: 0.8}));
    const R = pag(S);
    expect(R.lines.filter((l: any) => l.o === 'H' && l.y1 === 0)).toHaveLength(2);
  });
});

describe('peças em uso no projeto', () => {
  it('peça desligada não entra na paginação', () => {
    let S: any = projeto('blb39');
    expect(pag(S).lines.flatMap((l: any) => l.courses.flatMap((c: any) => c.pieces)).some((p: any) => p.name === '14×34')).toBe(true);
    S = ativarPeca(S, null, '14×34', false);
    expect(S.config.blocks.find((b: any) => b.name === '14×34').active).toBe(false);
    const R = pag(S);
    expect(R.lines.flatMap((l: any) => l.courses.flatMap((c: any) => c.pieces)).some((p: any) => p.name === '14×34')).toBe(false);
    expect(R.lines[0].blockSet).not.toContain('14×34');
  });
  it('linha por espessura também liga e desliga; avisos sem bloco inteiro e sem peça', () => {
    let S: any = projeto('blb39');
    S = ativarPeca(S, '9', '9×39', false);
    expect(S.config.lines['9'].find((b: any) => b.name === '9×39').active).toBe(false);
    expect(avisosPecas(S.config)).toEqual(['Linha 9: nenhum bloco inteiro ativo — a modulação cai em meios blocos, especiais ou graute']);
    for (const b of S.config.blocks) S = ativarPeca(S, null, b.name, false);
    expect(avisosPecas(S.config)[0]).toBe('Linha 14 (principal): nenhuma peça ativa — a paginação não roda');
  });
});
