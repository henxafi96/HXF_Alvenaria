/**
 * Armadura vertical pedida pelo cálculo levada ao projeto como pontos de graute (pedido do dono, 28/11/2026: botão
 * "Aplicar armaduras" na página de Alvenaria). O cálculo diz quanto aço cada trecho pede; o detalhamento só tem as
 * barras dos pontos de graute (os lançados e os automáticos nos encontros e nas bordas dos vãos). Este módulo propõe
 * os pontos que faltam e as barras a trocar:
 * - armadura distribuída (tração pelo vento fora do plano, NBR 16868-1 11.5.3/11.5.4; mínima do 12.2 no trecho com
 *   24 < λ ≤ 30; platibanda em balanço): barra Ø a cada s cm. Entre dois pontos do trecho (ou a ponta do trecho)
 *   mais distantes que s, entram pontos na malha de juntas, cada um o mais longe possível do anterior sem passar de s;
 *   os pontos do trecho com barra menor que a pedida trocam de barra, menos os dos encontros, que são de duas paredes;
 * - tração no plano, A_s por borda (11.5.3): o ponto da borda precisa ter A_s. Ponto lançado: troca a barra; ponto
 *   automático na borda de um vão: ganha um ponto lançado no lugar, com a barra; ponto de encontro (das duas paredes)
 *   ou borda sem ponto: o complemento vai no furo seguinte, um módulo para dentro do trecho.
 * Unidades: cm (posições), cm² (áreas), mm (diâmetros).
 */
import type {Cm, Cm2, Mm} from '../unidades';
import {BARS_ALVENARIA} from '../motor/alvenaria';

/** ponto de armadura da linha paginada (motor) */
interface PontoLinha { d: Cm; bar?: string; manual?: boolean; id?: string; dup?: boolean; }
/** linha paginada: só o que este módulo usa */
export interface LinhaArmadura {
  key: string; ids: string[]; o: 'H' | 'V' | string; x1: Cm; y1: Cm; L: Cm; t: Cm;
  pts: PontoLinha[]; nodes: {d: Cm}[]; ops: {pos: Cm; w: Cm}[]; pils?: {a: Cm; b: Cm}[];
}
/** trecho verificado (motor: LinhaVerif) com o que pede de armadura vertical */
export interface TrechoArmadura {
  p: {key: string; name: string; a: Cm; b: Cm; l: {key: string}};
  fora?: {sp: number | null} | null; foraBar?: string;
  armEsbeltez?: {sp: number; barra: string};
  plat?: {sp: number | null} | null; platBar?: string;
  plano?: {As: Cm2} | null;
}
export interface ParedeArmadura { id: string; x1: Cm; y1: Cm; x2: Cm; y2: Cm; }

/** o que aplicar: um ponto novo (sem `id`) ou a troca da barra de um ponto lançado (`id`) */
export interface AcaoArmadura {
  pavimento: string; wallId: string; pos: Cm; bar: string; id?: string;
  /** trecho (nome) e motivo, para a confirmação */ trecho: string; motivo: string;
}

/** área de uma especificação "nØd" (cm²); sem número na frente, uma barra */
export function areaEspec(txt: string | undefined): Cm2 {
  const m = /^\s*(\d*)\s*[ØøΦφ]\s*([\d.,]+)/.exec(txt ?? '');
  if (!m) return 0;
  const n = m[1] ? +m[1] : 1, d = parseFloat(m[2]!.replace(',', '.'));
  return n * Math.PI * d * d / 400;
}
const txtBarra = (n: number, d: Mm): string => `${n}Ø${String(d).replace('.', ',')}`;
/** a menor especificação com área ≥ `As`: uma barra; se nenhuma basta, duas (até 2Ø16) */
export function barraParaArea(As: Cm2): string {
  const um = BARS_ALVENARIA.find(b => b.A >= As - 1e-9);
  if (um) return txtBarra(1, um.d);
  const dois = BARS_ALVENARIA.find(b => 2 * b.A >= As - 1e-9) ?? BARS_ALVENARIA[BARS_ALVENARIA.length - 1]!;
  return txtBarra(2, dois.d);
}
const phiDe = (txt: string | undefined): Mm | null => { const m = /Ø\s*([\d.,]+)/.exec(txt ?? ''); return m ? parseFloat(m[1]!.replace(',', '.')) : null; };

/** armadura distribuída pedida pelo trecho: a de maior área por metro entre vento, esbeltez e platibanda */
export function distribuidaDoTrecho(r: TrechoArmadura): {phi: Mm; sp: Cm; motivo: string} | null {
  const cand: {phi: Mm; sp: Cm; motivo: string}[] = [];
  const push = (phi: Mm | null, sp: number | null | undefined, motivo: string) => { if (phi && sp && sp > 0) cand.push({phi, sp, motivo}); };
  if (r.foraBar) push(phiDe(r.foraBar), r.fora?.sp, 'vento fora do plano');
  if (r.armEsbeltez) push(phiDe(r.armEsbeltez.barra), r.armEsbeltez.sp, 'esbeltez entre 24 e 30 (mínima do 12.2)');
  if (r.platBar) push(phiDe(r.platBar), r.plat?.sp, 'platibanda (balanço)');
  const porM = (c: {phi: Mm; sp: Cm}) => Math.PI * c.phi * c.phi / 400 / c.sp;
  return cand.sort((a, b) => porM(b) - porM(a) || b.phi - a.phi)[0] ?? null;
}

/** parede da linha que contém a posição `d` e a posição nela (a partir de x1/y1, como posicaoNaParede) */
function naParede(l: LinhaArmadura, paredes: ParedeArmadura[], d: Cm): {wallId: string; pos: Cm} | null {
  const hz = l.o === 'H', v = (hz ? l.x1 : l.y1) + d;
  for (const id of l.ids) {
    const w = paredes.find(x => x.id === id); if (!w) continue;
    const a = hz ? w.x1 : w.y1, b = hz ? w.x2 : w.y2;
    if (v >= Math.min(a, b) - 1e-6 && v <= Math.max(a, b) + 1e-6) return {wallId: w.id, pos: Math.round((v - a) * 100) / 100};
  }
  return null;
}

/**
 * Ações para levar ao projeto a armadura vertical que os trechos pedem. `trechos` traz os de todos os níveis (um
 * pavimento tipo aparece uma vez por repetição: vale a maior exigência); `linhas` e `paredes` são do pavimento.
 */
export function armadurasParaAplicar(pavimento: string, trechos: TrechoArmadura[], linhas: LinhaArmadura[], paredes: ParedeArmadura[], M: Cm): AcaoArmadura[] {
  // novas por posição na linha (chave linha|d) e trocas de barra por ponto lançado: fica a maior barra
  const novas = new Map<string, {l: LinhaArmadura; d: Cm; bar: string; trecho: string; motivo: string}>();
  const trocas = new Map<string, {l: LinhaArmadura; d: Cm; id: string; bar: string; trecho: string; motivo: string}>();
  const maior = (a: string, b: string) => areaEspec(b) > areaEspec(a) + 1e-9 ? b : a;
  const pedir = (l: LinhaArmadura, d: Cm, bar: string, trecho: string, motivo: string, id?: string) => {
    if (id) { const k = id, x = trocas.get(k); trocas.set(k, x ? {...x, bar: maior(x.bar, bar)} : {l, d, id, bar, trecho, motivo}); return; }
    const k = `${l.key}|${Math.round(d * 10)}`, x = novas.get(k); novas.set(k, x ? {...x, bar: maior(x.bar, bar)} : {l, d, bar, trecho, motivo});
  };
  const fisico = (l: LinhaArmadura, d: Cm) => Math.abs(d) < 1 || Math.abs(d - l.L) < 1 || l.nodes.some(n => Math.abs(n.d - d) < 1);
  /** ponto que já existe a até 5 cm (o motor descarta o automático a menos de 5 cm de um lançado) */
  const pontoEm = (l: LinhaArmadura, d: Cm) => l.pts.find(p => Math.abs(p.d - d) < 5);
  /** troca a barra do ponto (lançado) ou põe um lançado no lugar do automático na borda de vão */
  const reforcar = (l: LinhaArmadura, p: PontoLinha, bar: string, trecho: string, motivo: string): boolean => {
    if (p.manual && p.id) { pedir(l, p.d, bar, trecho, motivo, p.id); return true; }
    if (!p.dup && !fisico(l, p.d)) { pedir(l, p.d, bar, trecho, motivo); return true; }
    return false;
  };
  const livre = (l: LinhaArmadura, d: Cm) => d > 0 && d < l.L && !l.ops.some(o => d > o.pos - M / 2 && d < o.pos + o.w + M / 2) && !(l.pils ?? []).some(p => d > p.a - 1 && d < p.b + 1);

  // o mesmo trecho em vários níveis (pavimento tipo): vale a envoltória, a distribuída de maior área por metro e o
  // maior A_s de borda, para não somar pontos de exigências diferentes
  const envoltoria = new Map<string, {r: TrechoArmadura; dist: ReturnType<typeof distribuidaDoTrecho>; As: Cm2}>();
  for (const r of trechos) {
    const d = distribuidaDoTrecho(r), As = r.plano?.As ?? 0, e = envoltoria.get(r.p.key);
    if (!e) { envoltoria.set(r.p.key, {r, dist: d, As}); continue; }
    const porM = (x: {phi: Mm; sp: Cm} | null) => x ? x.phi * x.phi / x.sp : 0;
    if (porM(d) > porM(e.dist)) e.dist = d;
    e.As = Math.max(e.As, As);
  }
  for (const {r, dist, As} of envoltoria.values()) {
    const l = linhas.find(x => x.key === r.p.l.key); if (!l) continue;
    const {a, b, name} = r.p;
    if (dist) {
      const bar = txtBarra(1, dist.phi), Areq = areaEspec(bar);
      const dentro = l.pts.filter(p => p.d >= a - l.t && p.d <= b + l.t).sort((p, q) => p.d - q.d);
      for (const p of dentro) if (areaEspec(p.bar) < Areq - 1e-9) reforcar(l, p, bar, name, dist.motivo);
      // vãos maiores que s entre os pontos (e as pontas do trecho): pontos na malha de juntas, sem passar de s
      const marcos = [a, ...dentro.map(p => p.d).filter(d => d > a && d < b), b];
      for (let i = 1; i < marcos.length; i++) {
        let p = marcos[i - 1]!; const fim = marcos[i]!;
        while (fim - p > dist.sp + 1e-6) {
          let q = Math.floor((p + dist.sp + 1e-6) / M) * M;
          if (q <= p + 1e-6) q = p + M;
          if (livre(l, q) && !pontoEm(l, q)) pedir(l, q, bar, name, dist.motivo);
          p = q;
        }
      }
    }
    if (As > 0) {
      for (const [borda, dentroSinal] of [[a, 1], [b, -1]] as const) {
        const p = l.pts.filter(x => Math.abs(x.d - borda) <= M && x.d >= a - l.t && x.d <= b + l.t).sort((x, y) => Math.abs(x.d - borda) - Math.abs(y.d - borda))[0];
        const tem = p ? areaEspec(p.bar) : 0;
        if (tem >= As - 1e-9) continue;
        const motivo = `tração no plano: A_s = ${String(Math.round(As * 100) / 100).replace('.', ',')} cm² na borda`;
        if (p && reforcar(l, p, barraParaArea(As), name, motivo)) continue;
        // encontro (barra das duas paredes) ou sem ponto: o que falta vai no furo seguinte, para dentro do trecho
        const base = p?.d ?? borda, q = Math.round((base + dentroSinal * M) / M) * M;
        const ja = pontoEm(l, q);
        if (ja) { if (areaEspec(ja.bar) < As - tem - 1e-9) reforcar(l, ja, barraParaArea(As - tem), name, motivo); }
        else if (livre(l, q) && q > a && q < b) pedir(l, q, barraParaArea(As - tem), name, motivo);
      }
    }
  }
  // em ordem de trecho e de posição ao longo da linha
  const todas = [...trocas.values(), ...novas.values()].sort((p, q) => p.trecho.localeCompare(q.trecho) || p.d - q.d);
  const out: AcaoArmadura[] = [];
  for (const x of todas) { const w = naParede(x.l, paredes, x.d); if (w) out.push({pavimento, ...w, bar: x.bar, ...('id' in x ? {id: x.id as string} : {}), trecho: x.trecho, motivo: x.motivo}); }
  return out;
}

/** grava as ações no projeto: troca a barra dos pontos lançados e acrescenta os pontos novos (tipo "ponto") */
export function gravarArmaduras(S: {floors: {id: string; grout?: unknown[]}[]}, acoes: AcaoArmadura[], novoId: () => string): void {
  for (const a of acoes) {
    const f = S.floors.find(x => x.id === a.pavimento); if (!f) continue;
    const grout = (f.grout ??= []) as {id: string; wallId: string; type: string; pos: Cm; bar?: string}[];
    if (a.id) { const g = grout.find(x => x.id === a.id); if (g) g.bar = a.bar; continue; }
    grout.push({id: novoId(), wallId: a.wallId, type: 'ponto', pos: a.pos, bar: a.bar});
  }
}

/** todas as ações do projeto, a partir do resultado do cálculo (levels) e da paginação de cada pavimento */
export function armadurasDoProjeto(
  S: {floors: {id: string; walls: ParedeArmadura[]}[]; config: {system?: string}},
  levels: {f?: {id: string} | null; rows: TrechoArmadura[]}[],
  pag: Record<string, {lines: LinhaArmadura[]} | undefined>, M: Cm
): AcaoArmadura[] {
  if (S.config.system === 'ecologico') return [];
  const out: AcaoArmadura[] = [];
  for (const f of S.floors) {
    const rows = levels.filter(L => L?.f?.id === f.id).flatMap(L => L.rows);
    const P = pag[f.id];
    if (rows.length && P) out.push(...armadurasParaAplicar(f.id, rows, P.lines, f.walls, M));
  }
  return out;
}
