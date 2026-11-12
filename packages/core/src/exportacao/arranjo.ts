/**
 * Organização das pranchas em Prancha → Viewport → Desenho, no modelo do HXF_CAD (`src/sheets/SheetSet.js`):
 *  - os desenhos saem sempre do projeto (catálogo, com uma chave estável por desenho) e nunca são guardados;
 *  - o que se guarda no arquivo do projeto é só o arranjo: que desenho vai em que viewport e em que prancha, a
 *    posição de cada desenho na folha (mm, canto inferior esquerdo) e a escala de cada viewport;
 *  - a viewport tem um título (número, nome e escala) e uma escala só; plantas, modulações, escadas e detalhes
 *    têm uma viewport cada um; as vigas e as seções vão em viewports de grupo (vigas, seções das vigas, seções da
 *    canaleta de cada pavimento), com o nome de cada desenho acima dele (decisão do dono, 11/11/2026);
 *  - a distribuição automática gera o arranjo inicial; depois o usuário move desenhos e viewports, muda a escala,
 *    leva desenhos para outra prancha ou os tira das pranchas (lista "fora");
 *  - quando o projeto muda, o arranjo é conciliado: somem os desenhos que deixaram de existir e os novos entram
 *    sozinhos, na viewport do grupo deles ou no primeiro espaço livre (os que o usuário tirou continuam fora).
 */
import {areaDoModelo, areaUtil, escalaQueCabe, tamanho, tituloEmbaixo, type Formato, type Leiaute, type ModeloExportacao} from './prancha';
import type {Desenho, Limites} from './desenho';

/** desenho do catálogo: chave estável, grupo de prancha (família), escala padrão e o grupo de viewport, se tiver */
export interface ItemCatalogo { chave: string; desenho: Desenho; escala: number; familia: string; vp: {gid: string; nome: string} | null; }
export interface DesenhoArranjo { chave: string; /** canto inferior esquerdo do desenho na folha (mm) */ x: number; y: number; }
export interface ViewportArranjo { id: string; /** grupo (vigas, seções…); null: viewport de um desenho só */ gid: string | null; nome: string; escala: number; desenhos: DesenhoArranjo[]; }
export interface FolhaArranjo { id: string; viewports: ViewportArranjo[]; }
export interface ArranjoPranchas { versao: 1; formato: Formato; leiaute: Leiaute; /** área para desenhos (folha própria) */ area?: Limites; folhas: FolhaArranjo[]; /** desenhos que o usuário tirou das pranchas */ fora: string[]; }
type ModeloArr = Pick<ModeloExportacao, 'formato' | 'leiaute' | 'escalaAuto' | 'folhaPropria'>;
/** área para desenhos do arranjo */
const areaArr = (a: Pick<ArranjoPranchas, 'formato' | 'leiaute' | 'area'>) => a.area ?? areaUtil(a.formato, a.leiaute);

/** espaço entre viewports e entre desenhos de uma viewport (mm) */
export const ESPACO_VP = 10;
/** faixa do nome de cada desenho acima dele, nas viewports de grupo (mm) */
export const FAIXA_NOME = 7;
/** faixa do título da viewport: embaixo (coluna, 16 mm) ou em cima (NBR, 8 mm) */
export const faixaTitulo = (lei: Leiaute) => (tituloEmbaixo(lei) ? 16 : 8);
/** largura reservada para o título da viewport (mm) */
const larguraTitulo = (nome: string, lei: Leiaute) => (tituloEmbaixo(lei) ? nome.length * 4.6 * 0.56 + 16 : 0);

let seq = 0;
const novoId = (p: string) => `${p}${Date.now().toString(36).slice(-4)}${(seq++).toString(36)}`;

/** tamanho do desenho na folha (mm) */
export const tamanhoDesenho = (d: Desenho, escala: number) => tamanho(d.limites, escala);

/** retângulo dos desenhos de uma viewport na folha (sem título nem nomes) */
export function limitesDaViewport(vp: ViewportArranjo, cat: ReadonlyMap<string, ItemCatalogo>): Limites | null {
  let b: Limites | null = null;
  for (const d of vp.desenhos) {
    const it = cat.get(d.chave); if (!it) continue;
    const [w, h] = tamanhoDesenho(it.desenho, vp.escala);
    b = b ? {x0: Math.min(b.x0, d.x), y0: Math.min(b.y0, d.y), x1: Math.max(b.x1, d.x + w), y1: Math.max(b.y1, d.y + h)} : {x0: d.x, y0: d.y, x1: d.x + w, y1: d.y + h};
  }
  return b;
}
/** retângulo ocupado pela viewport: desenhos, nomes (grupo) e título */
export function moldura(vp: ViewportArranjo, cat: ReadonlyMap<string, ItemCatalogo>, lei: Leiaute): Limites | null {
  const b = limitesDaViewport(vp, cat); if (!b) return null;
  const tit = faixaTitulo(lei), nomes = vp.gid ? FAIXA_NOME : 0;
  return {x0: b.x0, x1: Math.max(b.x1, b.x0 + larguraTitulo(vp.nome, lei)), y0: b.y0 - (tituloEmbaixo(lei) ? tit : 0), y1: b.y1 + nomes + (tituloEmbaixo(lei) ? 0 : tit)};
}

/**
 * Desenhos de uma viewport em fileiras a partir do canto de cima à esquerda (x0, topo), até a largura lim:
 * devolve as posições e a altura usada. Nas de grupo, cada desenho deixa a faixa do nome acima dele.
 */
function fileiras(itens: {chave: string; w: number; h: number}[], x0: number, topo: number, lim: number, nomes: boolean): {pos: DesenhoArranjo[]; w: number; h: number} {
  const pos: DesenhoArranjo[] = [], fx = nomes ? FAIXA_NOME : 0;
  let x = x0, y = topo, alt = 0, larg = 0;
  for (const it of itens) {
    if (x > x0 + 0.1 && x + it.w > x0 + lim + 0.1) { y -= alt + ESPACO_VP; x = x0; alt = 0; }
    pos.push({chave: it.chave, x, y: y - fx - it.h});
    larg = Math.max(larg, x + it.w - x0); x += it.w + ESPACO_VP; alt = Math.max(alt, it.h + fx);
  }
  return {pos, w: larg, h: topo - (y - alt)};
}

/**
 * Distribuição automática: os desenhos na ordem do catálogo; os de um mesmo grupo seguidos formam uma viewport
 * (repartida se não couber na altura da folha); as viewports em fileiras, de cima para baixo e da esquerda para a
 * direita. Coluna (padrão do escritório): os grupos dividem as folhas. NBR: cada família começa uma folha.
 * A escala é a pedida ou, com o ajuste automático, a primeira maior em que o desenho cabe.
 */
export function arranjoAutomatico(cat: readonly ItemCatalogo[], M: ModeloArr): ArranjoPranchas {
  const lei = M.leiaute ?? 'nbr', A = areaDoModelo(M), TIT = faixaTitulo(lei), W = A.x1 - A.x0, H = A.y1 - A.y0;
  // blocos: um desenho só, ou os desenhos seguidos do mesmo grupo
  const blocos: {itens: ItemCatalogo[]; vp: ItemCatalogo['vp']; familia: string}[] = [];
  for (const it of cat) {
    const u = blocos[blocos.length - 1];
    if (it.vp && u?.vp?.gid === it.vp.gid) u.itens.push(it); else blocos.push({itens: [it], vp: it.vp, familia: it.familia});
  }
  const arr: ArranjoPranchas = {versao: 1, formato: M.formato, leiaute: lei, ...(lei === 'propria' ? {area: A} : {}), folhas: [], fora: []};
  let folha: FolhaArranjo | null = null, x = A.x0, topo = A.y1, altFila = 0, familia: string | null = null;
  const nova = () => { folha = {id: novoId('f'), viewports: []}; arr.folhas.push(folha); x = A.x0; topo = A.y1; altFila = 0; };
  for (const b of blocos) {
    if (!folha || (lei === 'nbr' && b.familia !== familia)) nova();
    familia = b.familia;
    // escala do bloco: a maior das escalas que cabem (todos os desenhos de uma viewport têm a mesma)
    const esc = Math.max(...b.itens.map(it => escalaQueCabe(it.desenho.limites, it.escala, M.formato, M.escalaAuto, lei, A).escala));
    const nome = b.vp ? b.vp.nome : b.itens[0]!.desenho.titulo;
    let resto = b.itens.map(it => { const [w, h] = tamanhoDesenho(it.desenho, esc); return {chave: it.chave, w, h}; });
    while (resto.length) {
      // quantos desenhos do grupo cabem numa viewport da altura da folha
      let n = resto.length, lay = fileiras(resto, 0, 0, W, !!b.vp);
      while (n > 1 && lay.h + TIT > H) { n--; lay = fileiras(resto.slice(0, n), 0, 0, W, !!b.vp); }
      const parte = resto.slice(0, n); resto = resto.slice(n);
      const w = Math.max(lay.w, larguraTitulo(nome, lei)), h = lay.h + TIT;
      if (x + w > A.x1 && x > A.x0 + 0.1) { x = A.x0; topo -= altFila + ESPACO_VP; altFila = 0; }
      if (topo - h < A.y0 && (folha as FolhaArranjo | null)?.viewports.length) nova();
      const y0 = tituloEmbaixo(lei) ? topo : topo - TIT;
      const pos = fileiras(parte, x, y0, W, !!b.vp).pos;
      (folha as unknown as FolhaArranjo).viewports.push({id: novoId('v'), gid: b.vp?.gid ?? null, nome, escala: esc, desenhos: pos});
      x += w + ESPACO_VP; altFila = Math.max(altFila, h);
    }
  }
  return arr;
}

/** retângulo livre de w × h (mm) numa folha, de cima para baixo e da esquerda para a direita, ou null */
export function espacoLivre(f: FolhaArranjo, w: number, h: number, cat: ReadonlyMap<string, ItemCatalogo>, arr: Pick<ArranjoPranchas, 'formato' | 'leiaute' | 'area'>, ignorar?: ViewportArranjo): Limites | null {
  const lei = arr.leiaute ?? 'nbr', A = areaArr(arr), g = ESPACO_VP / 2;
  const ocup = f.viewports.filter(v => v !== ignorar).map(v => moldura(v, cat, lei)).filter((r): r is Limites => !!r).map(r => ({x0: r.x0 - g, y0: r.y0 - g, x1: r.x1 + g, y1: r.y1 + g}));
  for (let y1 = A.y1; y1 - h >= A.y0 - 0.01; y1 -= 5) for (let x0 = A.x0; x0 + w <= A.x1 + 0.01; x0 += 5) {
    const r = {x0, y0: y1 - h, x1: x0 + w, y1};
    if (!ocup.some(o => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0)) return r;
  }
  return null;
}

/** põe um desenho novo: na viewport do grupo dele, se houver lugar ao lado; senão numa viewport nova no primeiro espaço livre */
export function colocar(arr: ArranjoPranchas, it: ItemCatalogo, cat: ReadonlyMap<string, ItemCatalogo>, M: ModeloArr): void {
  const lei = arr.leiaute, TIT = faixaTitulo(lei), fx = it.vp ? FAIXA_NOME : 0;
  if (it.vp) for (const f of [...arr.folhas].reverse()) {
    const vp = f.viewports.find(v => v.gid === it.vp!.gid); if (!vp) continue;
    const b = limitesDaViewport(vp, cat)!, [w, h] = tamanhoDesenho(it.desenho, vp.escala);
    // à direita dos desenhos, na fileira de cima, ou embaixo deles (a viewport cresce para lá)
    const tent = [{x: b.x1 + ESPACO_VP, y: b.y1 - h}, {x: b.x0, y: b.y0 - ESPACO_VP - fx - h}];
    for (const t of tent) {
      const A = areaArr(arr), r = {x0: t.x, y0: t.y - (tituloEmbaixo(lei) ? TIT : 0), x1: t.x + w, y1: t.y + h + fx};
      if (r.x0 < A.x0 || r.x1 > A.x1 || r.y0 < A.y0 || r.y1 > A.y1) continue;
      const g = ESPACO_VP / 2, outras = f.viewports.filter(v => v !== vp).map(v => moldura(v, cat, lei)).filter((q): q is Limites => !!q);
      if (outras.some(o => r.x0 < o.x1 + g && r.x1 > o.x0 - g && r.y0 < o.y1 + g && r.y1 > o.y0 - g)) continue;
      vp.desenhos.push({chave: it.chave, x: t.x, y: t.y}); return;
    }
  }
  const esc = escalaQueCabe(it.desenho.limites, it.escala, arr.formato, M.escalaAuto, lei, areaArr(arr)).escala, [w, h] = tamanhoDesenho(it.desenho, esc);
  const nome = it.vp ? it.vp.nome : it.desenho.titulo, ww = Math.max(w, larguraTitulo(nome, lei)), hh = h + TIT + fx;
  let f = arr.folhas[arr.folhas.length - 1], r = f ? espacoLivre(f, ww, hh, cat, arr) : null;
  if (!r) { f = {id: novoId('f'), viewports: []}; arr.folhas.push(f); const A = areaArr(arr); r = {x0: A.x0, y0: A.y1 - hh, x1: A.x0 + ww, y1: A.y1}; }
  f!.viewports.push({id: novoId('v'), gid: it.vp?.gid ?? null, nome, escala: esc, desenhos: [{chave: it.chave, x: r.x0, y: tituloEmbaixo(lei) ? r.y0 + TIT : r.y0}]});
}

/**
 * Concilia um arranjo guardado com o catálogo atual: tira o que deixou de existir (e as viewports e folhas que
 * ficarem vazias) e põe os desenhos novos. Formato ou leiaute diferentes do modelo: o arranjo não serve e a
 * distribuição automática é refeita.
 */
export function conciliarArranjo(salvo: ArranjoPranchas | null | undefined, catalogo: readonly ItemCatalogo[], M: ModeloArr): ArranjoPranchas {
  // outra folha própria (área diferente) também refaz a distribuição
  const A = (M.leiaute ?? 'nbr') === 'propria' ? areaDoModelo(M) : null, mesmaArea = !A || (!!salvo?.area && ['x0', 'y0', 'x1', 'y1'].every(k => Math.abs(salvo.area![k as 'x0'] - A[k as 'x0']) < 0.01));
  if (!salvo || salvo.versao !== 1 || salvo.formato !== M.formato || salvo.leiaute !== (M.leiaute ?? 'nbr') || !mesmaArea) return arranjoAutomatico(catalogo, M);
  const cat = new Map(catalogo.map(i => [i.chave, i]));
  const arr: ArranjoPranchas = JSON.parse(JSON.stringify(salvo));
  arr.fora = (arr.fora ?? []).filter(k => cat.has(k));
  for (const f of arr.folhas) {
    for (const v of f.viewports) v.desenhos = v.desenhos.filter(d => cat.has(d.chave));
    f.viewports = f.viewports.filter(v => v.desenhos.length);
  }
  arr.folhas = arr.folhas.filter(f => f.viewports.length);
  const conhecidos = new Set([...arr.fora, ...arr.folhas.flatMap(f => f.viewports.flatMap(v => v.desenhos.map(d => d.chave)))]);
  for (const it of catalogo) if (!conhecidos.has(it.chave)) colocar(arr, it, cat, M);
  return arr;
}

// ---------------------------------------------------------------------------------------------------------------
// Edição (a tela de pranchas chama estas funções e guarda o resultado no projeto)

const acharVp = (arr: ArranjoPranchas, id: string) => { for (const f of arr.folhas) { const v = f.viewports.find(x => x.id === id); if (v) return {f, v}; } return null; };
const acharDesenho = (arr: ArranjoPranchas, chave: string) => { for (const f of arr.folhas) for (const v of f.viewports) { const d = v.desenhos.find(x => x.chave === chave); if (d) return {f, v, d}; } return null; };
const limpar = (arr: ArranjoPranchas) => { for (const f of arr.folhas) f.viewports = f.viewports.filter(v => v.desenhos.length); };

/** move uma viewport inteira (dx, dy em mm) */
export function moverViewport(arr: ArranjoPranchas, id: string, dx: number, dy: number): void {
  const a = acharVp(arr, id); if (a) for (const d of a.v.desenhos) { d.x += dx; d.y += dy; }
}
/** move um desenho dentro da sua viewport */
export function moverDesenho(arr: ArranjoPranchas, chave: string, dx: number, dy: number): void {
  const a = acharDesenho(arr, chave); if (a) { a.d.x += dx; a.d.y += dy; }
}
/** escala nova da viewport: os desenhos dela são rearrumados a partir do canto de cima à esquerda */
export function mudarEscala(arr: ArranjoPranchas, id: string, escala: number, catalogo: readonly ItemCatalogo[]): void {
  const a = acharVp(arr, id); if (!a) return;
  const cat = new Map(catalogo.map(i => [i.chave, i])), b = limitesDaViewport(a.v, cat); if (!b) return;
  a.v.escala = escala;
  const lei = arr.leiaute, A = areaArr(arr);
  void lei;
  const itens = a.v.desenhos.map(d => { const [w, h] = tamanhoDesenho(cat.get(d.chave)!.desenho, escala); return {chave: d.chave, w, h}; });
  a.v.desenhos = fileiras(itens, b.x0, b.y1 + (a.v.gid ? FAIXA_NOME : 0), Math.max(b.x1 - b.x0, A.x1 - b.x0), !!a.v.gid).pos;
}
/** tira um desenho das pranchas (vai para a lista "fora") */
export function tirarDesenho(arr: ArranjoPranchas, chave: string): void {
  const a = acharDesenho(arr, chave); if (!a) return;
  a.v.desenhos = a.v.desenhos.filter(d => d !== a.d); if (!arr.fora.includes(chave)) arr.fora.push(chave); limpar(arr);
}
/** tira uma viewport inteira */
export function tirarViewport(arr: ArranjoPranchas, id: string): void {
  const a = acharVp(arr, id); if (!a) return;
  for (const d of a.v.desenhos) if (!arr.fora.includes(d.chave)) arr.fora.push(d.chave);
  a.f.viewports = a.f.viewports.filter(v => v !== a.v);
}
/** inclui de novo um desenho que estava fora: na viewport do grupo dele ou no primeiro espaço livre */
export function incluirDesenho(arr: ArranjoPranchas, chave: string, catalogo: readonly ItemCatalogo[], M: ModeloArr, folha?: string): void {
  const cat = new Map(catalogo.map(i => [i.chave, i])), it = cat.get(chave); if (!it) return;
  arr.fora = arr.fora.filter(k => k !== chave);
  if (folha) {
    // numa folha escolhida: espaço livre nela, ou no fim se não houver
    const f = arr.folhas.find(x => x.id === folha);
    if (f) {
      const lei = arr.leiaute, esc = escalaQueCabe(it.desenho.limites, it.escala, arr.formato, M.escalaAuto, lei, areaArr(arr)).escala, [w, h] = tamanhoDesenho(it.desenho, esc);
      const r = espacoLivre(f, w, h + faixaTitulo(lei), cat, arr);
      if (r) { f.viewports.push({id: novoId('v'), gid: null, nome: it.desenho.titulo, escala: esc, desenhos: [{chave, x: r.x0, y: tituloEmbaixo(lei) ? r.y0 + faixaTitulo(lei) : r.y0}]}); return; }
    }
  }
  colocar(arr, it, cat, M);
}
/** leva uma viewport para outra folha (nova se `folha` for null), no primeiro espaço livre */
export function levarViewport(arr: ArranjoPranchas, id: string, folha: string | null, catalogo: readonly ItemCatalogo[]): void {
  const a = acharVp(arr, id); if (!a) return;
  const cat = new Map(catalogo.map(i => [i.chave, i])), lei = arr.leiaute, m = moldura(a.v, cat, lei)!, b = limitesDaViewport(a.v, cat)!;
  let f = folha ? arr.folhas.find(x => x.id === folha) : undefined;
  if (!f) { f = {id: novoId('f'), viewports: []}; arr.folhas.push(f); }
  const r = espacoLivre(f, m.x1 - m.x0, m.y1 - m.y0, cat, arr) ?? (() => { const A = areaArr(arr); return {x0: A.x0, y0: A.y1 - (m.y1 - m.y0), x1: A.x0 + m.x1 - m.x0, y1: A.y1}; })();
  const dx = r.x0 - m.x0, dy = r.y0 - m.y0;
  a.f.viewports = a.f.viewports.filter(v => v !== a.v);
  for (const d of a.v.desenhos) { d.x += dx; d.y += dy; }
  void b;
  f.viewports.push(a.v);
  arr.folhas = arr.folhas.filter(x => x.viewports.length);
}
/** apaga uma folha: os desenhos dela vão para a lista "fora" */
export function apagarFolha(arr: ArranjoPranchas, id: string): void {
  const f = arr.folhas.find(x => x.id === id); if (!f) return;
  for (const v of f.viewports) for (const d of v.desenhos) if (!arr.fora.includes(d.chave)) arr.fora.push(d.chave);
  arr.folhas = arr.folhas.filter(x => x !== f);
}
/** troca a ordem das folhas */
export function moverFolha(arr: ArranjoPranchas, id: string, passo: -1 | 1): void {
  const i = arr.folhas.findIndex(x => x.id === id), j = i + passo;
  if (i < 0 || j < 0 || j >= arr.folhas.length) return;
  [arr.folhas[i], arr.folhas[j]] = [arr.folhas[j]!, arr.folhas[i]!];
}
/**
 * Problemas do arranjo: viewports fora da área de desenho ou sobrepostas (avisos de cada folha, por índice).
 */
export function problemasDoArranjo(arr: ArranjoPranchas, catalogo: readonly ItemCatalogo[]): string[][] {
  const cat = new Map(catalogo.map(i => [i.chave, i])), A = areaArr(arr);
  return arr.folhas.map(f => {
    const out: string[] = [], ms = f.viewports.map(v => ({v, m: moldura(v, cat, arr.leiaute)!}));
    for (const {v, m} of ms) if (m.x0 < A.x0 - 0.5 || m.x1 > A.x1 + 0.5 || m.y0 < A.y0 - 0.5 || m.y1 > A.y1 + 0.5) out.push(`${v.nome} sai da área de desenho.`);
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
      const a = ms[i]!.m, b = ms[j]!.m;
      if (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) out.push(`${ms[i]!.v.nome} e ${ms[j]!.v.nome} estão sobrepostas.`);
    }
    return out;
  });
}
