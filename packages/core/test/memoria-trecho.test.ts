/**
 * Memória didática do trecho (pedido do dono, 23/11/2026). Confere que as contas exibidas reproduzem os valores do
 * motor em todos os trechos dos exemplos, e um trecho à mão (casa-29, P1·1, térreo):
 *  N_d = 1,4·14,54 + 1,4·1,81 = 22,89 kN/m; σ_d = 22,89/140 = 0,164 MPa; λ = 280/14 = 20; R = 1 − (20/40)³ = 0,875;
 *  f_pk ≥ 0,164·2,0/(0,7·0,875) = 0,534 MPa; M_k = 0,47·2,8²/8 = 0,461 kN·m/m; W = 0,14²/6 = 3,267·10⁻³ m³/m.
 */
import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {memoriaTrecho} from '../src';
import * as N from '../src/motor/index';

const rodar = (n: string): any => {
  const S: any = N.migrate(JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8')));
  const RES: any = {}; for (const f of S.floors) RES[f.id] = N.paginate(N.floorView(S, f));
  return (N as any).calcStructure(S, RES);
};
const passo = (m: any, sec: string, rot: RegExp) => m.secoes.find((s: any) => s.titulo === sec)?.passos.find((p: any) => rot.test(p.rotulo));

describe('memoriaTrecho', () => {
  it('todas as contas com fórmula reproduzem o motor (casa, sobrado, escada)', () => {
    for (const n of ['casa-29', 'sobrado-blc39', 'escada-patamar']) {
      const A = rodar(n);
      for (const L of A.levels) for (const r of L.rows) {
        const m = memoriaTrecho(r, L, A);
        expect(passo(m, 'Compressão simples', /^Carga de cálculo por metro$/)?.formula, `${n} ${r.p.name}`).toBeTruthy();
        if (r.fora) expect(passo(m, 'Vento fora do plano', /^Tração na face/)?.formula, `${n} ${r.p.name}`).toBeTruthy();
        // o prisma necessário adotado é o maior entre os listados
        const res = m.secoes.find(s => /^Resistência/.test(s.titulo))!;
        expect(res.passos.some(p => p.resultado === `f_pk,nec = ${String(Math.round(r.fpkReq * 1000) / 1000).replace('.', ',')} MPa`)).toBe(true);
        expect(m.resumo.estado).toBe(r.checks.some((c: any) => !c.ok) ? 'nok' : r.checks.some((c: any) => c.arm) ? 'arm' : 'ok');
      }
    }
  });
  it('casa-29, P1·1: valores à mão', () => {
    const A = rodar('casa-29'), L = A.levels[0], r = L.rows.find((x: any) => x.p.name === 'P1·1'), m = memoriaTrecho(r, L, A);
    expect(passo(m, 'Compressão simples', /^Carga de cálculo/)).toMatchObject({conta: '1,4·14,54 + 1,4·1,81', resultado: 'N_d = 22,89 kN/m'});
    expect(passo(m, 'Compressão simples', /^Tensão/).resultado).toBe('σ_d = 0,164 MPa');
    expect(passo(m, 'Esbeltez', /^Esbeltez/)).toMatchObject({conta: '280/14', resultado: 'λ = 20 (limite 24)'});
    expect(passo(m, 'Esbeltez', /^Redutor/).resultado).toBe('R = 0,875');
    expect(passo(m, 'Compressão simples', /^Prisma/).resultado).toBe('f_pk ≥ 0,534 MPa');
    expect(passo(m, 'Vento fora do plano', /^Momento/)).toMatchObject({conta: '0,47·2,8²/8', resultado: 'M_k = 0,461 kN·m/m'});
    expect(passo(m, 'Vento fora do plano', /^Módulo/).resultado).toBe('W = 3,267·10⁻³ m³/m');
    expect(m.resumo).toMatchObject({estado: 'arm'});
    expect(m.secoes.map(s => s.titulo)).toEqual(['Cargas na base do trecho', 'Esbeltez', 'Compressão simples', 'Vento fora do plano', 'Contraventamento (vento no plano da parede)', 'Resistência do bloco']);
  });
});
