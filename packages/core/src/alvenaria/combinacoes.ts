/**
 * Coeficientes das combinações últimas normais (NBR 16868-1:2020, 8.8.3, 8.9.8 e Tabelas 6 e 7; NBR 8681:2003).
 *
 * - Tabela 7: edificações tipo 1 (cargas acidentais acima de 5 kN/m²): γ_g = 1,35 e γ_q = 1,50; tipo 2: γ_g = γ_q = 1,40;
 *   efeito favorável das permanentes: 0,9;
 * - Tabela 6: ψ0 das cargas acidentais 0,5 (residencial), 0,7 (comercial), 0,8 (bibliotecas, arquivos, oficinas e
 *   garagens); vento 0,6;
 * - 8.9.8 e 8.9.9: F_d = γ_g·G + γ_q·(Q1 + Σψ0·Qj), alternando a ação variável principal.
 */
import type {GrupoUso} from '../norma/nbr6118';
import {PSI, PSI_VENTO} from '../norma/nbr6118';

export interface Coeficientes {
  tipo: 1 | 2;
  /** permanentes desfavoráveis e favoráveis */ gG: number; gGfav: number;
  /** variáveis (cargas acidentais e vento) */ gQ: number;
  /** ψ0 das cargas acidentais e do vento */ psiQ: number; psiW: number;
}

/** limite de carga acidental entre edificações tipo 2 e tipo 1 (kN/m², Tabela 7) */
export const CARGA_LIMITE_TIPO_1 = 5;

/** tipo da edificação pela maior carga acidental (kN/m²), ou o informado */
export const tipoDeEdificacao = (qMax: number, informado?: 1 | 2 | 'auto' | null): 1 | 2 =>
  informado === 1 || informado === 2 ? informado : qMax > CARGA_LIMITE_TIPO_1 + 1e-9 ? 1 : 2;

export function coeficientes(tipo: 1 | 2, grupo: GrupoUso | string = 'res'): Coeficientes {
  const psiQ = (PSI as Record<string, {psi0: number}>)[grupo]?.psi0 ?? PSI.res.psi0;
  return tipo === 1
    ? {tipo, gG: 1.35, gGfav: 0.9, gQ: 1.5, psiQ, psiW: PSI_VENTO.psi0}
    : {tipo, gG: 1.4, gGfav: 0.9, gQ: 1.4, psiQ, psiW: PSI_VENTO.psi0};
}
