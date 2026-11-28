/**
 * Velocidade básica do vento V₀ pelas isopletas da NBR 6123:2023 (5.1 e Figura 1).
 *
 * O mapa da norma traz isopletas de 5 em 5 m/s. Entre duas isopletas, o V₀ é interpolado linearmente pela distância
 * do ponto a cada uma: V₀ = v_A + (v_B − v_A)·d_A/(d_A + d_B), onde A é a isopleta mais próxima e B a isopleta de
 * outro valor mais próxima que se alcança sem atravessar outra isopleta (o ponto fica entre A e B). Além da última
 * isopleta (ou dentro de uma curva fechada), vale o valor da própria curva. As curvas abertas terminam onde o desenho
 * termina (no mar ou fora do país); no teste de travessia elas são prolongadas em linha reta (PROLONGAMENTO) para o
 * caminho até B não contornar a ponta de uma curva.
 *
 * O resultado é uma SUGESTÃO para o projetista conferir no mapa da norma: a geometria das isopletas foi digitalizada
 * da figura, com precisão limitada (ver ISOPLETAS_ORIGEM). Por isso a sugestão é arredondada para cima, ao inteiro
 * (critério conservador), e o campo continua editável.
 * Unidades: graus decimais (latitude e longitude, WGS 84), km para distâncias, m/s para velocidades.
 */
import {ISOPLETAS, type Isopleta} from './isopletas';

export type {Isopleta} from './isopletas';
export {ISOPLETAS_ORIGEM} from './isopletas';

export interface Municipio {nome: string; uf: string; lat: number; lon: number}

export interface SugestaoV0 {
  /** V₀ interpolado (m/s), sem arredondar */ v: number;
  /** sugestão: interpolado arredondado para cima ao inteiro (m/s) */ V0: number;
  /** isopleta mais próxima: valor (m/s) e distância (km) */ A: {v: number; d: number};
  /** isopleta do outro lado, quando houver */ B: {v: number; d: number} | null;
}

const R_TERRA = 6371; // km
/** prolongamento das pontas das curvas abertas no teste de travessia (km) */
const PROLONGAMENTO = 300;
type P = {x: number; y: number}; // km, projeção equiretangular local

/** projeção equiretangular centrada no ponto de consulta: suficiente para distâncias até algumas centenas de km */
function projetor(lat0: number): (lat: number, lon: number, lon0: number) => P {
  const k = Math.PI / 180, c = Math.cos(lat0 * k);
  return (lat, lon, lon0) => ({x: (lon - lon0) * k * c * R_TERRA, y: (lat - lat0) * k * R_TERRA});
}

/** ponto mais próximo de Q no segmento ab */
function maisProximo(a: P, b: P, q: P): P {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L2)) : 0;
  return {x: a.x + t * dx, y: a.y + t * dy};
}

/** os segmentos pq e ab se cruzam (no interior de ambos) */
function cruzam(p: P, q: P, a: P, b: P): boolean {
  const o = (u: P, v: P, w: P) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x);
  const d1 = o(a, b, p), d2 = o(a, b, q), d3 = o(p, q, a), d4 = o(p, q, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/**
 * V₀ sugerido no ponto (lat, lon) pelas isopletas da NBR 6123:2023, Figura 1. Devolve null sem isopletas
 * carregadas ou com o ponto a mais de `alcance` km da isopleta mais próxima (fora do território coberto).
 */
export function v0PorCoordenada(lat: number, lon: number, isopletas: readonly Isopleta[] = ISOPLETAS, alcance = 1500): SugestaoV0 | null {
  if (!isopletas.length || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const proj = projetor(lat), Q: P = {x: 0, y: 0};
  const linhas = isopletas.map(I => ({v: I.v, pts: I.pts.map(([la, lo]) => proj(la, lo, lon))}));
  const ponta = (a: P, b: P): P => { const L = Math.hypot(a.x - b.x, a.y - b.y) || 1; return {x: a.x + (a.x - b.x) / L * PROLONGAMENTO, y: a.y + (a.y - b.y) / L * PROLONGAMENTO}; };
  const barreiras = linhas.map((L, i) => isopletas[i]!.fechada || L.pts.length < 2 ? L.pts
    : [ponta(L.pts[0]!, L.pts[1]!), ...L.pts, ponta(L.pts[L.pts.length - 1]!, L.pts[L.pts.length - 2]!)]);
  // ponto mais próximo de cada isopleta
  const proximos = linhas.map(L => {
    let melhor: P = L.pts[0]!, d = Infinity;
    for (let i = 0; i + 1 < L.pts.length; i++) {
      const c = maisProximo(L.pts[i]!, L.pts[i + 1]!, Q), dc = Math.hypot(c.x, c.y);
      if (dc < d) { d = dc; melhor = c; }
    }
    return {v: L.v, d, c: melhor};
  });
  const ordem = proximos.map((p, i) => ({...p, i})).sort((a, b) => a.d - b.d);
  const A = ordem[0]!;
  if (A.d > alcance) return null;
  // B: a mais próxima de outro valor cujo caminho reto até ela não atravessa nenhuma isopleta
  // o caminho para um milionésimo antes da isopleta alvo, para o arredondamento não contar a chegada nela como travessia
  const livre = (alvo: {c: P}) => {
    const fim: P = {x: alvo.c.x * (1 - 1e-6), y: alvo.c.y * (1 - 1e-6)};
    return barreiras.every(pts => {
      for (let k = 0; k + 1 < pts.length; k++) if (cruzam(Q, fim, pts[k]!, pts[k + 1]!)) return false;
      return true;
    });
  };
  const B = ordem.find(o => o.v !== A.v && livre(o)) ?? null;
  const v = B ? A.v + (B.v - A.v) * A.d / (A.d + B.d) : A.v;
  return {v, V0: Math.ceil(v - 1e-9), A: {v: A.v, d: A.d}, B: B ? {v: B.v, d: B.d} : null};
}

/** texto sem acento e em minúsculas, para a busca de municípios */
export const semAcento = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** lê a tabela compacta de municipios.ts */
export function lerMunicipios(bruto: string): Municipio[] {
  const out: Municipio[] = [];
  for (const linha of bruto.split('\n')) {
    const [uf, resto] = [linha.slice(0, 2), linha.slice(3)];
    for (const m of resto.split('|')) {
      const [nome, la, lo] = m.split(';');
      out.push({nome: nome!, uf, lat: Number(la), lon: Number(lo)});
    }
  }
  return out;
}

/** procura o município pelo nome (sem acento, sem caixa), opcionalmente numa UF; exato primeiro, depois prefixo */
export function buscarMunicipios(lista: readonly Municipio[], texto: string, uf?: string, limite = 12): Municipio[] {
  const t = semAcento(texto);
  if (!t) return [];
  const daUf = uf ? lista.filter(m => m.uf === uf) : lista;
  const exatos: Municipio[] = [], prefixo: Municipio[] = [], contem: Municipio[] = [];
  for (const m of daUf) {
    const n = semAcento(m.nome);
    if (n === t) exatos.push(m); else if (n.startsWith(t)) prefixo.push(m); else if (n.includes(t)) contem.push(m);
  }
  return [...exatos, ...prefixo, ...contem].slice(0, limite);
}

/** UFs brasileiras (sigla e nome) */
export const UFS: readonly [string, string][] = [
  ['AC', 'Acre'], ['AL', 'Alagoas'], ['AM', 'Amazonas'], ['AP', 'Amapá'], ['BA', 'Bahia'], ['CE', 'Ceará'], ['DF', 'Distrito Federal'],
  ['ES', 'Espírito Santo'], ['GO', 'Goiás'], ['MA', 'Maranhão'], ['MG', 'Minas Gerais'], ['MS', 'Mato Grosso do Sul'], ['MT', 'Mato Grosso'],
  ['PA', 'Pará'], ['PB', 'Paraíba'], ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['PR', 'Paraná'], ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'],
  ['RO', 'Rondônia'], ['RR', 'Roraima'], ['RS', 'Rio Grande do Sul'], ['SC', 'Santa Catarina'], ['SE', 'Sergipe'], ['SP', 'São Paulo'], ['TO', 'Tocantins']
];
