/**
 * Tijolo ecológico (solo-cimento prensado, NBR 8491): o programa faz a paginação e o detalhamento padronizado, sem
 * verificação estrutural (decisões do revisor de 22/11 e 23/11/2026). Aqui ficam só os avisos:
 * - casa de dois pavimentos com colunas a mais de 80 cm (Buson, Autoconstrução com tijolos prensados de solo
 *   estabilizado, 6.6: "no máximo a cada 80 centímetros quando a casa tiver dois pavimentos"). Só aviso: o
 *   espaçamento não muda sozinho, porque um pavimento a mais pode ser, por exemplo, um reservatório;
 * - sobrecarga elevada: a descida de cargas (calcStructure, sem as verificações) pede um f_pk acima do f_pk do prisma
 *   informado para o tijolo (premissa calc.fpkEco).
 */
import {fmt} from '../unidades';
import {calcStructure} from './alvenaria';
import {nPavs, type ResultadoPaginacao} from './paginacao';

/** espaçamento máximo das colunas em casa de dois pavimentos (Buson, 6.6), cm */
export const PIL_MAX_2PAV = 80;

export interface AvisoEcologico { id: string; titulo: string; detalhe?: string; }

export function avisosEcologico(S: any, pag: Record<string, ResultadoPaginacao>): AvisoEcologico[] {
  const out: AvisoEcologico[] = [];
  if (S?.config?.system !== 'ecologico') return out;
  const pil = +S.config.pilMax || 0;
  if (nPavs(S) > 1 && (pil === 0 || pil > PIL_MAX_2PAV + 1e-9))
    out.push({id: 'eco-2pav', titulo: `Projeto com ${nPavs(S)} pavimentos e colunas a cada ${pil ? fmt(pil) + ' cm' : 'espaçamento livre'}: em casa de dois pavimentos, o manual de referência pede colunas no máximo a cada ${PIL_MAX_2PAV} cm`,
      detalhe: 'Se for o caso (e não, por exemplo, um reservatório sobre a laje), ajuste a premissa "Espaçamento máximo entre pilaretes" para 80 cm (Buson, Autoconstrução com tijolos prensados, 6.6).'});
  let C: ReturnType<typeof calcStructure> | null = null;
  try { C = calcStructure(S, pag); } catch { return out; }
  const fpk = +(S.calc?.fpkEco ?? C.P.fpkEco) || C.P.fpkEco;
  for (const L of C.levels) {
    const ruins = L.rows.filter(r => r.fpkReq != null && r.fpkReq > fpk + 1e-9);
    if (!ruins.length) continue;
    const pior = ruins.reduce((a, r) => (r.fpkReq! > a.fpkReq! ? r : a));
    out.push({id: `eco-carga-${L.f?.id ?? L.name}`, titulo: `${L.name}: sobrecarga elevada para tijolo ecológico em ${ruins.length} trecho(s) (${ruins.map(r => r.p.name).slice(0, 6).join(', ')}${ruins.length > 6 ? '…' : ''})`,
      detalhe: `A descida de cargas pede f_pk de até ${fmt(pior.fpkReq!)} MPa (${pior.p.name}), acima do f_pk do prisma informado (${fmt(fpk)} MPa). O programa não verifica o tijolo ecológico: considere pilares e vigas de concreto, reduzir as cargas ou outro sistema.`});
  }
  return out;
}
