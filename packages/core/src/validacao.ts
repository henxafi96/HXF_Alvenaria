/**
 * Faixas válidas das entradas numéricas e validação de arquivos de projeto.
 */
export const FAIXAS: Readonly<Record<string, readonly [number, number]>> = {
  t: [5, 40], bh: [4, 40], joint: [0, 3], wallH: [60, 600], grid: [1, 100], apoio: [0, 100], paredeBloco: [0.5, 5], folgaVed: [0, 20], apoioViga: [0, 100],
  coximL: [0, 200], coximF: [0, 5], espelho: [14, 20], pilMax: [0, 500], grampoEsp: [0, 200], pilEncontro: [0, 4], vergaVao2: [0, 500], cola: [0, 5], canalCada: [0, 50], esperaPhi: [20, 100],
  fck: [20, 50], fyk: [250, 600], cLaje: [1.5, 6], cViga: [2, 6], alphaF: [0, 3],
  gRev: [0, 20], qUso: [0, 20], pPar: [0, 10], V0: [25, 55], S1: [0.5, 1.2], S3: [0.8, 1.2], Ca: [0.5, 2.5], cp: [0, 2], cob: [1, 6],
  gConc: [20, 30], gGraute: [18, 26], fpkEco: [0.5, 10], vergaMax: [1, 6], qEscada: [0, 10], aliq: [0.3, 1], rodadasPorticoMax: [2, 10], taxaInteracao: [0, 1],
  esp: [5, 40], level: [20, 2000], b: [10, 100], h: [10, 300], top: [20, 2000], base: [0, 2000], L: [1, 120], w: [10, 1000], sill: [0, 300],
  sigma: [20, 2000], bB: [10, 60], hB: [20, 200], sapHmin: [20, 150], radH: [8, 80], radBb: [10, 80], radHb: [10, 200], radBal: [0, 200],
  estSmax: [60, 1000], sapSmax: [60, 1000], Es: [0.5, 500], nu: [0.1, 0.5], kv: [100, 500000], wlim: [5, 100], blim: [100, 1000], D: [15, 120], Padm: [1, 10000]
};
export function dentroDaFaixa(campo: string, v: number): boolean {
  const r = FAIXAS[campo];
  return !r || (Number.isFinite(v) && v >= r[0] && v <= r[1]);
}

import {SCHEMA_VERSION} from './versao';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
type Obj = Record<string, unknown>;
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v as Obj[] : []);

/** Validação estrutural de um arquivo de projeto (importado ou montado pela interface). Devolve até 20 erros. */
export function validarProjeto(d: unknown): string[] {
  if (!d || typeof d !== 'object') return ['arquivo vazio'];
  const p = d as Obj, e: string[] = [];
  if (!p.config || typeof p.config !== 'object') e.push('falta a configuração');
  const floors = Array.isArray(p.floors) ? p.floors as Obj[] : [{name: '(único)', walls: p.walls, openings: p.openings, slabs: p.slabs}];
  if (!floors.length) e.push('nenhum pavimento');
  const meta = p.meta as Obj | undefined;
  if (meta && num(meta.schema) && meta.schema > SCHEMA_VERSION) e.push(`arquivo de versão mais nova (esquema ${meta.schema}; este programa lê até ${SCHEMA_VERSION})`);
  for (const f of floors) {
    if (!Array.isArray(f.walls)) { e.push(`${f.name || 'pavimento'}: lista de paredes ausente`); continue; }
    for (const w of arr(f.walls)) {
      if (!num(w.x1) || !num(w.y1) || !num(w.x2) || !num(w.y2)) e.push(`${f.name}: parede ${w.name || '?'} com coordenada inválida`);
      else if (w.x1 !== w.x2 && w.y1 !== w.y2) e.push(`${f.name}: parede ${w.name} inclinada (só horizontais e verticais)`);
    }
    for (const s of arr(f.slabs)) if (!num(s.esp) || s.esp <= 0) e.push(`${f.name}: laje ${s.name || '?'} sem espessura válida`);
    for (const o of arr(f.openings)) if (!num(o.w) || o.w <= 0 || !num(o.h) || o.h <= 0) e.push(`${f.name}: abertura com dimensão inválida`);
  }
  const c = (p.config || {}) as Obj;
  for (const k of ['t', 'bh', 'joint']) {
    const v = c[k];
    if (v != null && !dentroDaFaixa(k, v as number)) e.push(`configuração: ${k} = ${v} fora da faixa ${FAIXAS[k]![0]}–${FAIXAS[k]![1]}`);
  }
  return e.slice(0, 20);
}
