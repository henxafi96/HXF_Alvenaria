/**
 * Conferência das entradas antes do cálculo (verificação geral de 11/11/2026, item 1). O motor não barra dados
 * inconsistentes: com uma laje de espessura 0 ele calcula e escreve "σ_s = NaN" na memória, que iria para o memorial.
 * Aqui ficam as regras que impedem o cálculo; a interface roda isto antes do
 * motor e não calcula enquanto houver algum problema.
 *
 * Bloqueiam: estrutura do arquivo (validarProjeto); parâmetro numérico vazio, NaN ou infinito; parâmetro fora da faixa
 * da tabela FAIXAS; parede com comprimento nulo; duas paredes sobrepostas no mesmo alinhamento; abertura sem parede ou
 * que não cabe na parede; laje com área nula.
 */
import {FAIXAS, dentroDaFaixa, validarProjeto} from './validacao';

export interface ProblemaEntrada { msg: string; pavimento?: string; elemento?: string; }

type Obj = Record<string, any>;
const finito = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fmtN = (v: unknown) => (typeof v === 'number' ? String(v).replace('.', ',') : String(v));

/** grupos de parâmetros conferidos pela faixa: caminho no projeto → rótulo */
const GRUPOS: [string, string][] = [['config', 'configuração'], ['calc', 'premissas da alvenaria'], ['conc', 'concreto'], ['fund', 'fundação']];
/** campos que podem ficar vazios (o motor usa o padrão) */
const OPCIONAIS = new Set(['Es', 'kv', 'Padm', 'estPadm', 'cp']);

/** problemas que impedem o cálculo (lista vazia: pode calcular) */
export function conferirEntradas(S: Obj): ProblemaEntrada[] {
  const out = {bloqueia: [] as ProblemaEntrada[]};
  for (const e of validarProjeto(S)) out.bloqueia.push({msg: e});
  // parâmetros numéricos dos grupos
  for (const [g, rot] of GRUPOS) {
    const o = S[g]; if (!o || typeof o !== 'object') continue;
    for (const [k, v] of Object.entries(o)) {
      if (!FAIXAS[k]) continue;
      if (v == null || v === '') { if (!OPCIONAIS.has(k) && v === '') out.bloqueia.push({msg: `${rot}: ${k} vazio`}); continue; }
      if (typeof v !== 'number' || !Number.isFinite(v)) { out.bloqueia.push({msg: `${rot}: ${k} = ${fmtN(v)} não é um número válido`}); continue; }
      if (!dentroDaFaixa(k, v)) out.bloqueia.push({msg: `${rot}: ${k} = ${fmtN(v)} fora da faixa aceita (${fmtN(FAIXAS[k]![0])} a ${fmtN(FAIXAS[k]![1])})`});
    }
  }
  for (const f of (Array.isArray(S.floors) ? S.floors : []) as Obj[]) {
    const pv = String(f.name ?? 'pavimento'), walls = (f.walls ?? []) as Obj[];
    // altura das paredes do pavimento: opcional (vazio = pela laje); preenchida, na faixa do pé-direito
    if (f.h != null && f.h !== '' && !(finito(f.h) && dentroDaFaixa('wallH', f.h))) out.bloqueia.push({msg: `${pv}: altura das paredes = ${fmtN(f.h)} fora da faixa aceita (${fmtN(FAIXAS.wallH![0])} a ${fmtN(FAIXAS.wallH![1])} cm)`, pavimento: pv});
    const comp = (w: Obj) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    for (const w of walls) if ([w.x1, w.y1, w.x2, w.y2].every(finito) && comp(w) < 1) out.bloqueia.push({msg: `${pv}: parede ${w.name ?? w.id} com comprimento nulo`, pavimento: pv, elemento: w.id});
    // sobreposição: mesmo alinhamento (horizontal ou vertical, mesma coordenada) e trechos com interseção > 1 cm
    for (let i = 0; i < walls.length; i++) for (let j = i + 1; j < walls.length; j++) {
      const a = walls[i]!, b = walls[j]!;
      if (![a, b].every(w => [w.x1, w.y1, w.x2, w.y2].every(finito))) continue;
      const hz = (w: Obj) => w.y1 === w.y2, vt = (w: Obj) => w.x1 === w.x2;
      let sobre = 0;
      if (hz(a) && hz(b) && Math.abs(a.y1 - b.y1) < 1) sobre = Math.min(Math.max(a.x1, a.x2), Math.max(b.x1, b.x2)) - Math.max(Math.min(a.x1, a.x2), Math.min(b.x1, b.x2));
      else if (vt(a) && vt(b) && Math.abs(a.x1 - b.x1) < 1) sobre = Math.min(Math.max(a.y1, a.y2), Math.max(b.y1, b.y2)) - Math.max(Math.min(a.y1, a.y2), Math.min(b.y1, b.y2));
      if (sobre > 1) out.bloqueia.push({msg: `${pv}: paredes ${a.name ?? a.id} e ${b.name ?? b.id} sobrepostas em ${Math.round(sobre)} cm`, pavimento: pv, elemento: b.id});
    }
    const porId = new Map(walls.map(w => [w.id, w]));
    for (const o of (f.openings ?? []) as Obj[]) {
      const w = porId.get(o.wallId);
      if (!w) { out.bloqueia.push({msg: `${pv}: abertura ${o.id} sem parede (a parede foi apagada)`, pavimento: pv, elemento: o.id}); continue; }
      if (finito(o.pos) && finito(o.w) && (o.pos < -1 || o.pos + o.w > comp(w) + 1))
        out.bloqueia.push({msg: `${pv}: abertura de ${fmtN(o.w)} cm em ${fmtN(o.pos)} cm não cabe na parede ${w.name ?? w.id} (${Math.round(comp(w))} cm)`, pavimento: pv, elemento: o.id});
    }
    for (const s of (f.slabs ?? []) as Obj[])
      if ([s.x1, s.y1, s.x2, s.y2].every(finito) && (Math.abs(s.x2 - s.x1) < 1 || Math.abs(s.y2 - s.y1) < 1)) out.bloqueia.push({msg: `${pv}: laje ${s.name ?? s.id} com área nula`, pavimento: pv, elemento: s.id});
  }
  return out.bloqueia;
}

/** textos das verificações com resultado numérico inválido (NaN ou infinito), para nunca chegarem aos entregáveis */
export function verificacoesInvalidas(itens: readonly {nome: string; checks?: readonly {k: string; txt: string}[]; memo?: readonly string[]}[]): string[] {
  const ruim = /NaN|Infinity|undefined/;
  return itens.filter(x => (x.checks ?? []).some(c => ruim.test(c.txt)) || (x.memo ?? []).some(m => ruim.test(m))).map(x => x.nome);
}
