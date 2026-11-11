// Resumo estável dos resultados do protótipo para um projeto: usado nos testes de caracterização.
// Arredonda para evitar ruído numérico; ordena chaves para o diff ficar legível.
// @ts-ignore — motor em JS (packages/core/src/motor), migrando para TypeScript
import * as motor from '../../packages/core/src/motor/index.js';
export const E: any = motor;
const r2 = (v: number) => Math.round(v * 100) / 100;

export function rodar(S0: any, fund?: 'estaca' | 'sapata' | 'radier') {
  const S = E.migrate(JSON.parse(JSON.stringify(S0)));
  const RES: Record<string, any> = {};
  for (const f of S.floors) RES[f.id] = E.paginate(E.floorView(S, f));
  const eco = S.config.system === 'ecologico';
  const C = eco ? null : E.calcStructure(S, RES);
  const K = eco ? null : E.concAll(S, RES, C);
  let F: any = null;
  if (!eco && fund) { S.fund.els = E.fundAutoEls(S, RES, C, fund); F = E.fundAll(S, RES, C); }
  return {S, RES, C, K, F};
}

export function resumo(S0: any, fund?: 'estaca' | 'sapata' | 'radier') {
  const {S, RES, C, K, F} = rodar(S0, fund);
  const pag: any = {};
  for (const f of S.floors) {
    const res = RES[f.id], pecas: Record<string, number> = {};
    for (const l of res.lines) for (const c of l.courses) for (const p of c.pieces) { const k = (p.lb ? 'J ' : p.can ? 'U ' : '') + p.name + (p.grf ? ' (graute)' : ''); pecas[k] = (pecas[k] || 0) + 1; }
    pag[f.name] = {
      paredes: res.lines.length, fiadas: res.maxC,
      pecas: Object.fromEntries(Object.entries(pecas).sort()),
      juntasAPrumo: res.lines.reduce((a: number, l: any) => a + l.prumo.filter((p: any) => p.tipo !== 'semT').length, 0),
      grauteL: r2(res.lines.reduce((a: number, l: any) => a + l.grautL, 0)),
      avisos: res.warnings.length
    };
  }
  const out: any = {paginacao: pag};
  if (C) {
    out.alvenaria = {
      niveis: C.levels.map((L: any) => ({nivel: L.name, fbk: L.fbkReq, governa: L.gov, grauteTrechos: L.nGraute,
        sigmaMax: r2(Math.max(0, ...L.rows.map((r: any) => r.sd))), naoAtende: L.rows.filter((r: any) => !r.ok).map((r: any) => r.p.name)})),
      cargaBase_kN: r2(C.levels[0].rows.reduce((a: number, r: any) => a + (r.nG + r.nQ) * r.p.L, 0)),
      vergas: C.vergas.map((v: any) => `${v.name}: ${v.rec.n} fiada(s), M_d ${r2(v.rec.Md / 100)}, ${v.ok ? 'ok' : 'concreto'}`),
      avisos: C.warnings
    };
  }
  if (K) {
    out.concreto = {
      lajes: K.slabs.map((s: any) => `${s.p.name} ${s.tipo} ${s.p.Lx}x${s.p.Ly}: ${(s.dirs || []).map((d: any) => d.mp ? d.dd + ' ' + d.mp.txt + (d.mn ? ' / ' + d.mn.txt : '') : d.tr ? d.dd + ' ' + d.tr.nome : '').join('; ')} ${s.ok ? 'ok' : 'NÃO ATENDE'}`),
      vigas: K.beams.map((b: any) => `${b.name}: M_d ${r2(b.Md / 100)} kN·m, ${b.bars ? b.bars.txt : '—'}, ${b.est ? b.est.txt : '—'} ${b.ok ? 'ok' : 'NÃO ATENDE'}`),
      escadas: (K.stairs || []).map((e: any) => `${e.name}: M_d ${r2(e.Md / 100)}, ${e.mp.txt}, apoios ${e.rec.edges.map((x: any) => x.apoio).join(' / ')} ${e.ok ? 'ok' : 'NÃO ATENDE'}`),
      acoKg: r2(K.resumo.reduce((a: number, x: any) => a + x.kg, 0))
    };
  }
  if (F) {
    out.fundacao = {
      tipo: fund, cargaParedes_kN: r2(F.Nwalls), semFundacao: F.free.length,
      blocos: F.blocks.map((b: any) => `${b.name}: ${r2(b.Rk)} kN, ${b.n} estaca(s) ${b.ok ? 'ok' : 'NÃO ATENDE'}`),
      sapatas: F.sapatas.map((s: any) => `${s.name}: ${r2(s.Rk)} kN, B ${s.B}`),
      baldrames: F.beams.map((b: any) => `${b.name}: ${b.inf.txt} / ${b.sup.txt} ${b.ok ? 'ok' : 'NÃO ATENDE'}`),
      radiers: F.radiers.map((R: any) => `${R.name}: h ${R.h}, σ_méd ${r2(R.smed ?? R.pmax)} ${R.ok ? 'ok' : 'NÃO ATENDE'}`),
      acoKg: r2(F.resumo.reduce((a: number, x: any) => a + x.kg, 0))
    };
  }
  return out;
}
