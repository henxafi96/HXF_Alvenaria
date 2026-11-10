// @ts-check
// Gerado a partir de prototipo/src/engine.js (scripts/modulariza-legado.mjs). A partir daqui este é o código-fonte.
import {defaultCalc} from './alvenaria.js';
import {CONC_DEF} from './concreto.js';
import {FUND_DEF, normFund} from './fundacoes.js';
// ============================================================================
// HXF Alvenaria — motor de paginação
// ============================================================================
export const SYSTEMS = {
  bloco:     { label:'Blocos estruturais (concreto/cerâmico) — NBR 16868', short:'paginação · NBR 16868', piece:'Bloco' },
  ecologico: { label:'Tijolo ecológico (solo-cimento) — NBR 8491', short:'tijolo ecológico · NBR 8491', piece:'Tijolo' }
};
export const FAMILIES = {
  '29': { sys:'bloco', label:'Família 29 (14×29)', grid:15, blocks:[
    {name:'14×29', L:29, kind:'inteiro'},
    {name:'14×14', L:14, kind:'meio'},
    {name:'14×44', L:44, kind:'especial', uso:'T'},
    {name:'14×4 (pastilha)', L:4, kind:'compensador'},
    {name:'14×9 (compensador)', L:9, kind:'compensador'} ]},
  '39': { sys:'bloco', label:'Família 39 (14×39)', grid:20, blocks:[
    {name:'14×39', L:39, kind:'inteiro'},
    {name:'14×19', L:19, kind:'meio'},
    {name:'14×34', L:34, kind:'especial', uso:'L'},
    {name:'14×54', L:54, kind:'especial', uso:'T'},
    {name:'14×4 (pastilha)', L:4, kind:'compensador'},
    {name:'14×9 (compensador)', L:9, kind:'compensador'} ]},
  // Catálogo BLB (2023): can = existe como canaleta U; soCan = só existe como canaleta; j = existe como bloco J
  'blb29': { sys:'bloco', label:'BLB · Linha 14, família 29', grid:15, cat:'BLB', blocks:[
    {name:'14×29', L:29, kind:'inteiro', can:true},
    {name:'14×14', L:14, kind:'meio'},
    {name:'14×44', L:44, kind:'especial', uso:'T'},
    {name:'14×9 (compensador)', L:9, kind:'compensador'} ],
    alt9:[{name:'14×39×9', L:39}, {name:'14×34×9', L:34}],
    lines:{'9':[{name:'9×29', L:29, kind:'inteiro'}, {name:'9×39', L:39, kind:'especial', can:true}, {name:'9×19', L:19, kind:'especial'}, {name:'9×9 (compensador)', L:9, kind:'compensador'}],
           '11.5':[{name:'11,5×31,5', L:31.5, kind:'inteiro'}, {name:'11,5×19', L:19, kind:'meio'}, {name:'11,5×39', L:39, kind:'especial'}],
           '19':[{name:'19×39', L:39, kind:'inteiro', can:true}, {name:'19×19', L:19, kind:'meio', can:true}]} },
  'blb39': { sys:'bloco', label:'BLB · Linha 14, família 39', grid:20, cat:'BLB', blocks:[
    {name:'14×39', L:39, kind:'inteiro', can:true},
    {name:'14×19', L:19, kind:'meio', can:true, j:true},
    {name:'14×54', L:54, kind:'especial', uso:'T'},
    {name:'14×34', L:34, kind:'especial', uso:'L', can:true, soCan:true},
    {name:'14×9 (compensador)', L:9, kind:'compensador'} ],
    alt9:[{name:'14×39×9', L:39}, {name:'14×34×9', L:34}],
    lines:{'9':[{name:'9×39', L:39, kind:'inteiro', can:true}, {name:'9×19', L:19, kind:'meio'}, {name:'9×29', L:29, kind:'especial'}, {name:'9×9 (compensador)', L:9, kind:'compensador'}],
           '11.5':[{name:'11,5×39', L:39, kind:'inteiro'}, {name:'11,5×19', L:19, kind:'meio', j:true}, {name:'11,5×31,5', L:31.5, kind:'especial'}],
           '19':[{name:'19×39', L:39, kind:'inteiro', can:true}, {name:'19×19', L:19, kind:'meio', can:true}]} },
  'blb19': { sys:'bloco', label:'BLB · Linha 19 (família 39)', grid:20, t:19, cat:'BLB', blocks:[
    {name:'19×39', L:39, kind:'inteiro', can:true},
    {name:'19×19', L:19, kind:'meio', can:true} ],
    lines:{'14':[{name:'14×39', L:39, kind:'inteiro', can:true}, {name:'14×19', L:19, kind:'meio', can:true, j:true}, {name:'14×54', L:54, kind:'especial', uso:'T'}, {name:'14×9 (compensador)', L:9, kind:'compensador'}],
           '9':[{name:'9×39', L:39, kind:'inteiro', can:true}, {name:'9×19', L:19, kind:'meio'}, {name:'9×9 (compensador)', L:9, kind:'compensador'}]} },
  'e125': { sys:'ecologico', label:'Tijolo 12,5×25 (h 7)', grid:12.5, t:12.5, bh:7, joint:0, blocks:[
    {name:'12,5×25', L:25, kind:'inteiro'},
    {name:'12,5×12,5', L:12.5, kind:'meio'} ]},
  'e15': { sys:'ecologico', label:'Tijolo 15×30 (h 7)', grid:15, t:15, bh:7, joint:0, blocks:[
    {name:'15×30', L:30, kind:'inteiro'},
    {name:'15×15', L:15, kind:'meio'} ]}
};
export const SYS_DEFAULTS = {
  bloco:     { respaldoL:true,  cintasCorridas:false, pilMax:0,   grampoEsp:0,  cola:0, canalCada:0 },
  ecologico: { respaldoL:false, cintasCorridas:true,  pilMax:100, grampoEsp:50, cola:0.53, canalCada:0 }
};
export const KCOST = { inteiro:1, meio:1.5, especial:3, compensador:8 };
// blocos de encontro: barato onde cumprem a função (T sobre o encontro, L no canto), caro fora dela
export const USO_COST = {ok:1.2, fora:4};
export const COMP_COST = 30; // + 3 por cm de preenchimento com graute
export const GROUT_PEN = 5;

export function defaultConfig(fam){
  fam = FAMILIES[fam] ? fam : '29';
  const F = FAMILIES[fam];
  return { system:F.sys, family:fam, joint:F.joint ?? 1, t:F.t ?? 14, bh:F.bh ?? 19, wallH:280, grid:F.grid,
           ...SYS_DEFAULTS[F.sys],
           respaldo:true, apoio:30, flip:false,
           folgaVed:1, apoioViga:20, coximL:45, coximF:1,
           autoGraute:true, barra:'1Ø10', espelho:17.5,
           blocks: FAMILIES[fam].blocks.map(b => ({...b, active:true})),
           lines: F.lines ? Object.fromEntries(Object.entries(F.lines).map(([t, bs]) => [t, bs.map(b => ({...b, active:true}))])) : null,
           alt9: F.alt9 ? F.alt9.map(b => ({...b})) : null };
}
// versões: esquema do arquivo e rotinas de cálculo (gravadas no projeto salvo e nos memoriais)
export const SCHEMA_VERSION = 2, CALC_VERSION = '0.11.0', CALC_DATE = '2026-11-10';
export const LIMITE_PAV = 3; // escopo comercial inicial: até 3 pavimentos (repetições incluídas)
// faixas válidas das entradas numéricas (campo → [mín, máx])
export const RANGES = {
  t:[5, 40], bh:[4, 40], joint:[0, 3], wallH:[60, 600], grid:[1, 100], apoio:[0, 100], folgaVed:[0, 20], apoioViga:[0, 100], coximL:[0, 200], coximF:[0, 5], espelho:[14, 20], pilMax:[0, 500], grampoEsp:[0, 200], cola:[0, 5], canalCada:[0, 50],
  fck:[20, 50], fyk:[250, 600], cLaje:[1.5, 6], cViga:[2, 6], alphaF:[0, 3],
  gRev:[0, 20], qUso:[0, 20], pPar:[0, 10], V0:[25, 55], S1:[0.5, 1.2], S3:[0.8, 1.2], Ca:[0.5, 2.5], cp:[0, 2], cob:[1, 6], gConc:[20, 30], gGraute:[18, 26], fpkEco:[0.5, 10], vergaMax:[1, 6], qEscada:[0, 10],
  esp:[5, 40], level:[20, 2000], b:[10, 100], h:[10, 300], top:[20, 2000], base:[0, 2000], L:[1, 120], w:[10, 1000], sill:[0, 300],
  sigma:[20, 2000], bB:[10, 60], hB:[20, 200], sapHmin:[20, 150], radH:[8, 80], radBb:[10, 80], radHb:[10, 200], radBal:[0, 200], estSmax:[60, 1000], sapSmax:[60, 1000],
  Es:[0.5, 500], nu:[0.1, 0.5], kv:[100, 500000], wlim:[5, 100], blim:[100, 1000], D:[15, 120], Padm:[1, 10000]
};
export function inRange(k, v){ const r = RANGES[k]; if (!r) return true; return isFinite(v) && v >= r[0] && v <= r[1]; }
// validação estrutural do projeto (arquivo importado ou entradas): devolve lista de erros
export function validateProject(d){
  const e = [], num = v => typeof v === 'number' && isFinite(v);
  if (!d || typeof d !== 'object') return ['arquivo vazio'];
  if (!d.config || typeof d.config !== 'object') e.push('falta a configuração');
  const floors = Array.isArray(d.floors) ? d.floors : [{name:'(único)', walls:d.walls, openings:d.openings, slabs:d.slabs}];
  if (!floors.length) e.push('nenhum pavimento');
  if (d.meta && d.meta.schema > SCHEMA_VERSION) e.push(`arquivo de versão mais nova (esquema ${d.meta.schema}; este programa lê até ${SCHEMA_VERSION})`);
  for (const f of floors) {
    if (!Array.isArray(f.walls)) { e.push(`${f.name || 'pavimento'}: lista de paredes ausente`); continue; }
    f.walls.forEach(w => { if (!num(w.x1) || !num(w.y1) || !num(w.x2) || !num(w.y2)) e.push(`${f.name}: parede ${w.name || '?'} com coordenada inválida`); else if (w.x1 !== w.x2 && w.y1 !== w.y2) e.push(`${f.name}: parede ${w.name} inclinada (só horizontais e verticais)`); });
    (f.slabs || []).forEach(s => { if (!num(s.esp) || s.esp <= 0) e.push(`${f.name}: laje ${s.name || '?'} sem espessura válida`); });
    (f.openings || []).forEach(o => { if (!num(o.w) || o.w <= 0 || !num(o.h) || o.h <= 0) e.push(`${f.name}: abertura com dimensão inválida`); });
  }
  const c = d.config || {};
  for (const k of ['t', 'bh', 'joint']) if (c[k] != null && !inRange(k, c[k])) e.push(`configuração: ${k} = ${c[k]} fora da faixa ${RANGES[k][0]}–${RANGES[k][1]}`);
  return e.slice(0, 20);
}
export const nPavs = S => (S.floors || []).reduce((a, f) => a + Math.max(1, f.repeat || 1), 0);
export const FLOOR_KEYS = ['walls', 'openings', 'slabs', 'beams', 'stairs', 'grout', 'pillars', 'niveis'];
// níveis intermediários: f.niveis = [{id, name, z}] (z = cm acima da base do pavimento, face inferior das lajes do nível);
// lajes, vigas, paredes e escadas lançadas no nível guardam nv = id do nível
export function normFloorData(f){
  f.walls = (f.walls || []).map(w => ({kind:'estrutural', t:null, h:null, ...w}));
  f.slabs = (f.slabs || []).map(s => { const o = {tipo:'macica', g:null, q:null, uso:'', dir:'bi', pp:null, ...s}; if (o.tipo === 'premoldada') o.tipo = 'tre1'; return o; });
  f.beams = (f.beams || []).map(b => ({cargas:[], ...b}));
  for (const k of ['openings', 'stairs', 'grout', 'pillars', 'niveis']) f[k] = f[k] || [];
  return f;
}
export function migrate(S){
  const c0 = S.config || {};
  const base = defaultConfig(FAMILIES[c0.family] ? c0.family : (c0.system === 'ecologico' ? 'e125' : '29'));
  S.config = {...base, ...c0};
  // projetos antigos: acrescenta função de encontro (T/L) e compensadores das famílias comerciais
  if (FAMILIES[S.config.family] && c0.lines === undefined) { S.config.lines = base.lines; S.config.alt9 = base.alt9; }
  if (FAMILIES[S.config.family] && Array.isArray(c0.blocks)) {
    const defs = FAMILIES[S.config.family].blocks;
    S.config.blocks = c0.blocks.map(b => { const d = defs.find(x => x.L === b.L && x.kind === b.kind); return d && d.uso && b.uso === undefined ? {...b, uso:d.uso} : b; });
    defs.forEach(d => { if (!S.config.blocks.some(b => b.L === d.L)) S.config.blocks.push({...d, active:true}); });
  }
  if (!S.config.system) S.config.system = base.system;
  if (!Array.isArray(S.floors) || !S.floors.length) S.floors = [{id:'F1', name:'Térreo', repeat:1}];
  const act = S.floors.find(f => f.id === S.active) || S.floors[0];
  S.active = act.id;
  // o pavimento ativo é espelhado no topo de S (fonte da verdade para ele)
  for (const k of FLOOR_KEYS) if (S[k]) act[k] = S[k];
  for (const f of S.floors) { normFloorData(f); f.repeat = Math.max(1, Math.round(f.repeat || 1)); f.name = f.name || 'Pavimento'; }
  for (const k of FLOOR_KEYS) S[k] = act[k];
  if (typeof defaultCalc === 'function') S.calc = {...defaultCalc(S.config.system), ...(S.calc || {})};
  if (typeof CONC_DEF === 'object') S.conc = {...CONC_DEF, ...(S.conc || {})};
  if (typeof FUND_DEF === 'object') { S.fund = {...FUND_DEF, ...(S.fund || {})}; S.fund.els = {blocos:[], sapatas:[], baldrames:[], radiers:[], ...(S.fund.els || {})}; if (typeof normFund === 'function') normFund(S.fund); }
  return S;
}
export const floorView = (S, f) => ({config:S.config, walls:f.walls, openings:f.openings, slabs:f.slabs, beams:f.beams, stairs:f.stairs, grout:f.grout, pillars:f.pillars, niveis:f.niveis || []});
export function floorHeight(res, C){
  if (!res.lines.length) return C.wallH + 10;
  const top = Math.max(...res.lines.map(l => l.top));
  const esp = Math.max(0, ...res.slabs.filter(s => Math.abs(s.level - top) <= 1).map(s => s.esp));
  return top + (esp || 10);
}
export const orient = w => (w.y1 === w.y2 ? 'H' : 'V');
export const wlen = w => Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1);
export function normWall(w){
  if (w.x1 > w.x2 || (w.x1 === w.x2 && w.y1 > w.y2)) { [w.x1, w.x2] = [w.x2, w.x1]; [w.y1, w.y2] = [w.y2, w.y1]; }
  return w;
}
export function normRect(r){
  if (r.x1 > r.x2) [r.x1, r.x2] = [r.x2, r.x1];
  if (r.y1 > r.y2) [r.y1, r.y2] = [r.y2, r.y1];
  return r;
}
export const inRect = (r, x, y) => x >= r.x1 - 1e-6 && x <= r.x2 + 1e-6 && y >= r.y1 - 1e-6 && y <= r.y2 + 1e-6;
export function onLine(l, px, py){
  if (l.o === 'H') { if (Math.abs(py - l.y1) > 1e-6 || px < l.x1 - 1e-6 || px > l.x2 + 1e-6) return null; return px - l.x1; }
  if (Math.abs(px - l.x1) > 1e-6 || py < l.y1 - 1e-6 || py > l.y2 + 1e-6) return null; return py - l.y1;
}
export const pillarRect = p => ({x1:p.x - p.bx / 2, x2:p.x + p.bx / 2, y1:p.y - p.by / 2, y2:p.y + p.by / 2});
export function pillarContact(l, r){
  const t = l.t;
  if (l.o === 'H') {
    if (Math.min(l.y1 + t / 2, r.y2) - Math.max(l.y1 - t / 2, r.y1) < 0.5) return null;
    if (r.x2 < l.x1 - t / 2 + 0.5 || r.x1 > l.x2 + t / 2 - 0.5) return null;
    return [r.x1 - l.x1, r.x2 - l.x1];
  }
  if (Math.min(l.x1 + t / 2, r.x2) - Math.max(l.x1 - t / 2, r.x1) < 0.5) return null;
  if (r.y2 < l.y1 - t / 2 + 0.5 || r.y1 > l.y2 + t / 2 - 0.5) return null;
  return [r.y1 - l.y1, r.y2 - l.y1];
}
export const lineAt = (l, a, off) => l.o === 'H' ? [l.x1 + a, l.y1 + off] : [l.x1 + off, l.y1 + a];
export const rank = l => (l.kind === 'vedacao' ? 1 : 2);
export const passO = (C, k) => (((k + (C.flip ? 1 : 0)) % 2) === 0 ? 'H' : 'V');
export const passesVs = (l, o, po) => rank(l) > rank(o) || (rank(l) === rank(o) && l.o === po);
export const cellsOf = L => (L >= 40 ? 3 : L >= 24 ? 2 : L >= 8 ? 1 : 0);
export const holeCenters = (x0, L) => { const n = cellsOf(L); return Array.from({length:n}, (_, i) => x0 + L * (2 * i + 1) / (2 * n)); };
export function moduleOf(C){
  const act = C.blocks.filter(b => b.active && b.L > 0 && b.kind !== 'compensador').map(b => b.L);
  return act.length ? Math.min(...act) + C.joint : C.grid;
}
export const snapMod = (v, m) => Math.round(v / m) * m;
export function fmt(n){ n = Math.round(n * 100) / 100; return String(n).replace('.', ','); }

// ---------------------------------------------------------------------------
// Alinhamentos (paredes colineares contíguas do mesmo tipo) e topologia
export function parseFiadas(v){ return [...new Set(String(v ?? '').split(/[^0-9]+/).map(x => parseInt(x, 10)).filter(n => n >= 1 && n < 200))].sort((a, b) => a - b); }
export function buildLines(S){
  const C = S.config;
  let lines = S.walls.filter(w => wlen(w) > 0 && (w.x1 === w.x2 || w.y1 === w.y2)).map(w => ({
    ids:[w.id], names:[w.name], o:orient(w), kind:w.kind || 'estrutural', t:w.t || C.t, hSet:(w.h ?? null), vr:(w.kind === 'vedacao' ? 0 : +w.vr || 0), vi:parseFiadas(w.vi), cf:parseFiadas(w.cf),
    x1:w.x1, y1:w.y1, x2:w.x2, y2:w.y2,
    ops: S.openings.filter(o => o.wallId === w.id).map(o => ({...o})),
    gr: S.grout.filter(g => g.wallId === w.id).map(g => ({...g}))
  }));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < lines.length; i++) for (let k = 0; k < lines.length; k++) {
      if (i === k) continue;
      const A = lines[i], B = lines[k];
      if (A.o === B.o && A.x2 === B.x1 && A.y2 === B.y1 && A.kind === B.kind && A.t === B.t && A.hSet === B.hSet && A.vr === B.vr && A.vi.join() === B.vi.join() && A.cf.join() === B.cf.join()) {
        const off = wlen(A);
        B.ops.forEach(o => o.pos += off); B.gr.forEach(g => g.pos += off);
        A.ops.push(...B.ops); A.gr.push(...B.gr); A.x2 = B.x2; A.y2 = B.y2;
        A.ids.push(...B.ids); A.names.push(...B.names);
        lines.splice(k, 1); merged = true; break outer;
      }
    }
  }
  lines.forEach(l => { l.L = wlen(l); l.label = l.names.join(' + '); l.key = l.ids.join('|'); l.startO = []; l.endO = []; l.nodes = []; });
  for (const a of lines) for (const b of lines) {
    if (a === b || a.o === b.o) continue;
    const P = a.o === 'H' ? {x:b.x1, y:a.y1} : {x:a.x1, y:b.y1};
    const da = onLine(a, P.x, P.y), db = onLine(b, P.x, P.y);
    if (da === null || db === null) continue;
    if (da === 0) a.startO.push(b);
    else if (da === a.L) a.endO.push(b);
    else { let n = a.nodes.find(n => n.d === da); if (!n) { n = {d:da, others:[]}; a.nodes.push(n); } n.others.push(b); }
  }
  lines.forEach(l => l.nodes.sort((p, q) => p.d - q.d));
  return lines;
}
export function slabContact(l, s){
  let a, b;
  if (l.o === 'H') { if (l.y1 < s.y1 - 1e-6 || l.y1 > s.y2 + 1e-6) return null; a = Math.max(l.x1, s.x1) - l.x1; b = Math.min(l.x2, s.x2) - l.x1; }
  else { if (l.x1 < s.x1 - 1e-6 || l.x1 > s.x2 + 1e-6) return null; a = Math.max(l.y1, s.y1) - l.y1; b = Math.min(l.y2, s.y2) - l.y1; }
  return b - a > 1 ? [a, b] : null;
}
// trecho da linha que coincide com um segmento ortogonal (borda de escada)
export function edgeContact(l, ex1, ey1, ex2, ey2){
  if (ex1 === ex2) { if (l.o !== 'V' || Math.abs(l.x1 - ex1) > 1e-6) return null; const a = Math.max(l.y1, Math.min(ey1, ey2)) - l.y1, b = Math.min(l.y2, Math.max(ey1, ey2)) - l.y1; return b - a > 1 ? [a, b] : null; }
  if (l.o !== 'H' || Math.abs(l.y1 - ey1) > 1e-6) return null;
  const a = Math.max(l.x1, Math.min(ex1, ex2)) - l.x1, b = Math.min(l.x2, Math.max(ex1, ex2)) - l.x1; return b - a > 1 ? [a, b] : null;
}
export function stairInfo(st, C){
  const r = normRect({...st});
  const along = (st.dir === '+x' || st.dir === '-x') ? r.x2 - r.x1 : r.y2 - r.y1;
  const rise = st.top - st.base;
  const n = Math.max(1, Math.round(rise / (C.espelho || 17.5)));
  let topEdge, botEdge;
  if (st.dir === '+x') { topEdge = [r.x2, r.y1, r.x2, r.y2]; botEdge = [r.x1, r.y1, r.x1, r.y2]; }
  else if (st.dir === '-x') { topEdge = [r.x1, r.y1, r.x1, r.y2]; botEdge = [r.x2, r.y1, r.x2, r.y2]; }
  else if (st.dir === '+y') { topEdge = [r.x1, r.y2, r.x2, r.y2]; botEdge = [r.x1, r.y1, r.x2, r.y1]; }
  else { topEdge = [r.x1, r.y1, r.x2, r.y1]; botEdge = [r.x1, r.y2, r.x2, r.y2]; }
  return {r, n, espelho:rise / n, piso:along / n, along, topEdge, botEdge};
}

// ---------------------------------------------------------------------------
// Programação dinâmica: melhor combinação de blocos num trecho de comprimento R
export function fill(R, blocks, j, below, pts, ends, spec){
  const eo = ends || [], sp = spec || {}, nodesU = (sp.nodes || []).map(g => g * 2), tU = (sp.t || 14) * 2;
  const U = 2, Ru = Math.round(R * U), ju = Math.round(j * U);
  if (Ru <= 0) return [];
  const gp = (pts || []).map(g => g * U);
  const cands = blocks.map(b => {
    const Lu = Math.round(b.L * U);
    return {Lu, b, c:(KCOST[b.kind] ?? 2), holes:holeCenters(0, b.L).map(h => h * U)};
  });
  const maxLu = Math.max(...cands.map(c => c.Lu), 20 * U);
  const cost = new Float64Array(Ru + 1).fill(Infinity), prev = new Int32Array(Ru + 1).fill(-1), via = new Array(Ru + 1);
  const jp = new Float64Array(Ru + 1);
  // penalidade de junta a prumo: só nas vizinhanças (±9 cm) das juntas das fiadas vizinhas
  for (const q of below) {
    const qp = Array.isArray(q) ? q[0] : q, w = Array.isArray(q) ? q[1] : 1;
    const e0 = Math.max(1, Math.floor((qp - 9) * U - ju / 2)), e1 = Math.min(Ru - 1, Math.ceil((qp + 9) * U - ju / 2));
    for (let e = e0; e <= e1; e++) { const d = Math.abs((e + ju / 2) / U - qp), v = (d < 2 ? 6 : d < 5 ? 2 : d < 9 ? 0.4 : 0) * w; if (v > jp[e]) jp[e] = v; }
  }
  for (const g of gp) { const e0 = Math.max(1, Math.floor(g - ju / 2 - 3 * U)), e1 = Math.min(Ru - 1, Math.ceil(g - ju / 2 + 3 * U)); for (let e = e0; e <= e1; e++) if (Math.abs(e + ju / 2 - g) < 3 * U) jp[e] += GROUT_PEN; }
  const gpen = (x, cd) => {
    let pen = 0;
    for (const g of gp) {
      if (g <= x + U || g >= x + cd.Lu - U) continue;
      let m = Infinity; for (const h of cd.holes) m = Math.min(m, Math.abs(x + h - g));
      if (m > 3.5 * U) pen += GROUT_PEN;
    }
    return pen;
  };
  cost[0] = 0;
  let best = Infinity, bx = -1, bv = null;
  const edge = (x, Lu, c, v) => {
    const e = x + Lu; if (e > Ru) return;
    const cc = cost[x] + c;
    if (e === Ru) { if (cc < best - 1e-9) { best = cc; bx = x; bv = v; } return; }
    const nx = e + ju; if (nx >= Ru) return;
    const c2 = cc + jp[e];
    if (c2 < cost[nx] - 1e-9) { cost[nx] = c2; prev[nx] = x; via[nx] = v; }
  };
  for (let x = 0; x < Ru; x++) {
    if (cost[x] === Infinity) continue;
    for (const cd of cands) {
      let bonus = 0, uc = 0;
      if (cd.b.uso === 'T') uc = (nodesU.some(g => g > x + tU / 2 + 1 && g < x + cd.Lu - tU / 2 - 1) ? USO_COST.ok : USO_COST.fora) - cd.c;
      else if (cd.b.uso === 'L') uc = ((x === 0 && eo[0] === 'canto') || (x + cd.Lu === Ru && eo[1] === 'canto') ? USO_COST.ok : USO_COST.fora) - cd.c;
      if (sp.canal) {
        const ov = sp.canal.some(([u, v]) => x < v * 2 && x + cd.Lu > u * 2);
        const cp = sp.canalFull ? 12 : 6; if (ov && sp.jreq && !cd.b.j) uc += cp; else if (ov && !cd.b.can && !(sp.jreq && cd.b.j)) uc += cp;
        if (!ov && cd.b.soCan) uc += 50;
      } else if (cd.b.soCan) uc += 50;
      if (cd.b.kind === 'meio') {
        if (x === 0) bonus = eo[0] === 'ab' ? 0.5 : 0.1;
        else if (x + cd.Lu === Ru) bonus = eo[1] === 'ab' ? 0.5 : 0.1;
      }
      edge(x, cd.Lu, cd.c + uc - bonus + (gp.length ? gpen(x, cd) : 0), cd);
    }
    // preenchimento com graute (nenhuma peça encaixa): só nas pontas do trecho, o menor possível
    if (x === 0) for (let Lu = 1; Lu <= Math.min(maxLu, Ru); Lu++) edge(0, Lu, COMP_COST + 3 * Lu / U, {Lu, comp:true});
    const rest = Ru - x; if (rest <= 2 * maxLu) edge(x, rest, COMP_COST + 3 * rest / U, {Lu:rest, comp:true});
  }
  const mk = (xu, v) => ({ x0:xu / U, x1:(xu + v.Lu) / U, L:v.Lu / U,
    kind: v.comp ? 'comp' : v.b.kind, name: v.comp ? 'graute' : v.b.name, uso: v.comp ? null : (v.b.uso || null) });
  if (bx < 0) return [{x0:0, x1:R, L:R, kind:'comp', name:'graute'}];
  const out = [mk(bx, bv)]; let x = bx;
  while (x > 0) { const v = via[x], x2 = prev[x]; out.push(mk(x2, v)); x = x2; }
  return out.reverse();
}

// ---------------------------------------------------------------------------
export function paginate(S){
  const C = S.config, j = C.joint, bh = C.bh, ch = bh + j;
  { const bad = ['t', 'bh', 'joint'].filter(k => !inRange(k, C[k])); if (bad.length) return {lines:[], maxC:1, ch:ch > 0 ? ch : 20, warnings:[{lvl:'err', line:null, msg:`Configuração inválida (${bad.map(k => `${k} = ${C[k]}`).join(', ')}): corrija em Configuração antes de paginar`}], beams:[], slabs:[], grampos:0, pillars:[], invalid:true}; }
  const blocks0 = C.blocks.filter(b => b.active && b.L > 0);
  const blocks = blocks0; // família principal (paredes da espessura padrão)
  // linha de blocos pela espessura da parede (catálogos com mais de uma linha, ex.: vedação de 9 ou 11,5 cm)
  const blocksFor = t => { if (C.lines) { const k = Object.keys(C.lines).find(x => Math.abs(+x - t) < 0.01); if (k) { const bs = C.lines[k].filter(b => b.active !== false && b.L > 0); if (bs.length) return bs; } } return blocks0; };
  const M = moduleOf(C), h0 = (M - j) / 2;
  const lines = buildLines(S);
  const slabs = S.slabs.map(s => normRect({...s}));
  const warnings = [];
  const W = (lvl, line, msg) => warnings.push({lvl, line, msg});
  if (!blocks.length) W('err', null, 'Nenhum bloco ativo. Ative ao menos um bloco em "Configuração".');

  // 1) respaldo e número de fiadas
  for (const l of lines) {
    const est = l.kind !== 'vedacao';
    l.sup = slabs.map(s => ({s, r:slabContact(l, s)})).filter(x => x.r);
    // lajes de nível intermediário (patamares) não definem o respaldo da parede
    const main = l.sup.filter(x => !x.s.nv);
    const slabTop = main.length ? Math.max(...main.map(x => x.s.level)) : null;
    l.topSrc = l.hSet != null ? 'manual' : slabTop != null ? 'laje ' + main.filter(x => x.s.level === slabTop).map(x => x.s.name).join(', ') : 'padrão';
    if (est) {
      l.top = l.hSet ?? slabTop ?? C.wallH;
      l.nC = Math.max(1, Math.floor(l.top / ch + 1e-9));
      const r = l.top - l.nC * ch;
      l.ajuste = r > 0.5 ? r : 0;
      if (l.ajuste && C.alt9 && C.alt9.length && Math.abs(l.ajuste - 10) <= 1.5 && !(l.vr > 0)) {
        const b9 = C.alt9[0], n9 = Math.ceil((l.L + l.t) / (b9.L + j));
        l.ajusteBlocos = {name:b9.name, n:n9};
        W('warn', l.label, `Respaldo a ${fmt(l.top)} cm: fiada de compensação de ${fmt(l.ajuste)} cm com blocos de altura 9 (${C.alt9.map(b => b.name).join(' / ')}), ≈ ${n9} peças`);
      } else if (l.ajuste && !(l.vr > 0)) W('warn', l.label, `Respaldo a ${fmt(l.top)} cm não é múltiplo da fiada (${fmt(ch)} cm): complemento de ${fmt(l.ajuste)} cm na cinta`);
      l.gap = 0;
    } else {
      const ref = l.hSet ?? slabTop ?? C.wallH;
      l.nC = Math.max(1, Math.floor((ref + j - C.folgaVed) / ch + 1e-9));
      l.top = l.nC * ch - j; l.ajuste = 0; l.gap = ref - l.top; l.ref = ref;
      if (l.gap > 5) W('warn', l.label, `Vedação: folga de ${fmt(l.gap)} cm até o respaldo — prever fiada de compensação ou encunhamento reforçado`);
    }
  }
  const maxC = Math.max(1, ...lines.map(l => l.nC));
  for (const nv of (S.niveis || [])) {
    if (Math.abs(nv.z / ch - Math.round(nv.z / ch)) > 0.01) W('warn', null, `Nível ${nv.name}: ${fmt(nv.z)} cm não é múltiplo da fiada (${fmt(ch)} cm)`);
    const hmax = Math.max(0, ...lines.filter(l => l.kind !== 'vedacao').map(l => l.top));
    if (lines.length && nv.z >= hmax - 1) W('warn', null, `Nível ${nv.name}: ${fmt(nv.z)} cm está na altura do respaldo ou acima dele (${fmt(hmax)} cm) — use o pavimento de cima`);
    slabs.filter(s => s.nv === nv.id).forEach(s => { const n = lines.filter(l => l.kind !== 'vedacao' && l.top >= s.level - 1.5 && slabContact(l, s)).length + S.beams.filter(b => b.nv === nv.id).length; if (n < 2) W('warn', null, `Laje ${s.name} do nível ${nv.name} com menos de 2 apoios (paredes que chegam ao nível ou vigas do nível)`); });
  }

  // 2) faixas de canaleta: vergas, contravergas, lajes intermediárias, apoio de escada
  for (const l of lines) {
    const est = l.kind !== 'vedacao';
    l.bands = []; l.cverga = []; l.cbeams = [];
    // vigas de concreto apoiadas na parede: respaldo e intermediárias (fiadas inteiras)
    const defs = [];
    if (l.vr > 0 && est) { const k0 = Math.max(0, l.nC - l.vr); defs.push({tipo:'resp', k0, k1:l.nC - 1, y0:k0 * ch, y1:l.top}); if (l.ajuste) { l.ajusteViga = l.ajuste; l.ajuste = 0; } }
    const kmax = l.nC - 1 - (defs.length ? l.vr : 0);
    let run = null;
    for (const f of l.vi) { const k = f - 1; if (k > kmax) { W('warn', l.label, `Viga intermediária na fiada ${f} acima ${defs.length ? 'da viga de respaldo' : 'do respaldo'} — ignorada`); continue; }
      if (run && k === run.k1 + 1) run.k1 = k; else { run = {tipo:'int', k0:k, k1:k}; defs.push(run); } }
    defs.forEach(d => { if (d.tipo === 'int') { d.y0 = d.k0 * ch; d.y1 = (d.k1 + 1) * ch - j; } });
    for (const d of defs) {
      let segs = [[-l.t / 2, l.L + l.t / 2]];
      for (const o of l.ops) {
        const ot = o.sill + o.h;
        if (!(o.sill < d.y1 - 1e-6 && ot > d.y0 + 1e-6)) continue;
        W('warn', l.label, `${o.type === 'porta' ? 'Porta' : 'Janela'} em ${fmt(o.pos)} cm invade a viga ${d.tipo === 'resp' ? 'de respaldo' : 'intermediária'} (${fmt(d.y0)}–${fmt(d.y1)} cm): a viga é interrompida no vão — ajuste a altura da abertura ou da viga`);
        segs = segs.flatMap(([a, b]) => { const r = []; if (o.pos > a) r.push([a, Math.min(b, o.pos)]); if (o.pos + o.w < b) r.push([Math.max(a, o.pos + o.w), b]); return r.filter(([x, y]) => y - x > 1); });
      }
      const name = (d.tipo === 'resp' ? 'VR ' : 'VI ') + l.label + (d.tipo === 'int' ? ` f${d.k0 + 1}${d.k1 > d.k0 ? '–' + (d.k1 + 1) : ''}` : '');
      l.cbeams.push({...d, segs, name, id:l.key + ':' + d.tipo + d.k0, ops:[]});
    }
    l.ops.forEach(o => {
      o.top = o.sill + o.h;
      o.kVerga = Math.ceil(o.top / ch - 1e-9);
      o.kContra = (o.type === 'janela' && o.sill > 0) ? Math.floor((o.sill - bh) / ch + 1e-9) : -1;
      o.issues = openingIssues(o, l, C, M);
      o.issues.forEach(msg => W('warn', l.label, `${o.type === 'porta' ? 'Porta' : 'Janela'} em ${fmt(o.pos)} cm: ${msg}`));
      o.vN = Math.max(1, Math.round(o.vergaN || 1));
      const vb = l.cbeams.find(d => o.kVerga >= d.k0 && o.kVerga <= d.k1 && o.sill + o.h <= d.y0 + 1e-6);
      o.vBeam = vb ? vb.name : null;
      if (vb) { vb.ops.push(o.id); o.vBeamH = vb.y1 - vb.y0; o.vBeamGap = vb.y0 - (o.sill + o.h); }
      const inBeam = k => l.cbeams.some(d => k >= d.k0 && k <= d.k1);
      if (vb) { /* a viga de concreto faz a verga */ }
      else if (o.verga === 'concreto') {
        const ap = Math.ceil(C.apoio / M - 1e-9) * M;
        l.cverga = l.cverga || [];
        if (o.kVerga < l.nC) l.cverga.push({a:o.pos - ap, b:o.pos + o.w + ap, a1:o.pos - ap + C.joint, b1:o.pos + o.w + ap - C.joint, k0:o.kVerga, k1:Math.min(l.nC - 1, o.kVerga + o.vN - 1), id:o.id});
      } else for (let i = 0; i < o.vN; i++) if (o.kVerga + i < l.nC) l.bands.push({k:o.kVerga + i, a:o.pos - C.apoio, b:o.pos + o.w + C.apoio, lab:'verga'});
      if (o.kContra >= 0) { if (inBeam(o.kContra)) o.cBeam = true; else l.bands.push({k:o.kContra, a:o.pos - C.apoio, b:o.pos + o.w + C.apoio, lab:'contraverga'}); }
    });
    if (!est) continue;
    for (const {s, r} of l.sup) {
      if (s.level >= l.top - 1) continue;
      const k = Math.round(s.level / ch) - 1;
      if (k >= 0 && k < l.nC) l.bands.push({k, a:r[0] - l.t / 2, b:r[1] + l.t / 2, lab:'cinta de apoio ' + s.name});
      if (Math.abs((k + 1) * ch - s.level) > 0.5) W('warn', l.label, `Laje ${s.name} a ${fmt(s.level)} cm fora da altura de fiada`);
    }
    for (const st of S.stairs) {
      const si = stairInfo(st, C);
      const sup = [[si.topEdge, st.top - st.esp], [si.botEdge, st.base - st.esp]];
      for (const [eg, lev] of sup) {
        if (lev <= 1 || lev >= l.top - 1) continue;
        const r = edgeContact(l, ...eg); if (!r) continue;
        const k = Math.floor(lev / ch + 1e-9) - 1;
        if (k >= 0) l.bands.push({k, a:r[0] - C.apoio, b:r[1] + C.apoio, lab:'apoio da escada ' + st.name});
      }
    }
  }

  // 2a) canaletas a cada X fiadas (detalhamento padronizado) e fiadas de canaleta lançadas na parede
  for (const l of lines) {
    if (l.kind === 'vedacao') continue;
    const lim = l.nC - (C.respaldo ? 1 : 0);
    if (C.canalCada > 0) for (let k = C.canalCada - 1; k < lim; k += C.canalCada) l.bands.push({k, a:-l.t, b:l.L + l.t, lab:`cinta a cada ${C.canalCada} fiadas`});
    for (const f of l.cf) { const k = f - 1; if (k >= 0 && k < l.nC) l.bands.push({k, a:-l.t, b:l.L + l.t, lab:'cinta lançada'}); else W('warn', l.label, `Canaleta lançada na fiada ${f}, fora da parede (${l.nC} fiadas)`); }
  }
  // 2b) cintas corridas (tijolo ecológico): verga e contraverga viram cintas em todas as paredes
  if (C.cintasCorridas) {
    const ks = new Set();
    lines.forEach(l => l.ops.forEach(o => { ks.add(o.kVerga); if (o.kContra >= 0) ks.add(o.kContra); }));
    for (const l of lines) {
      if (l.kind === 'vedacao') continue;
      ks.forEach(k => { if (k < l.nC - (C.respaldo ? 1 : 0)) l.bands.push({k, a:-l.t, b:l.L + l.t, lab:'cinta corrida'}); });
    }
  }

  // 3) vigas aéreas: nichos e coxins
  lines.forEach(l => { l.pockets = []; l.coxins = []; });
  const beams = S.beams.map(bm => {
    const bo = (bm.y1 === bm.y2) ? 'H' : 'V';
    const ends = [[bm.x1, bm.y1, -1], [bm.x2, bm.y2, 1]];
    const sup = [];
    ends.forEach(([x, y, sg], ei) => lines.forEach(l => { const d = onLine(l, x, y); if (d !== null) sup.push({l, d, ei, sg}); }));
    const top = bm.top ?? (sup.length ? Math.min(...sup.map(s => s.l.top)) : C.wallH);
    const bot = top - bm.h;
    const endsOk = [0, 1].map(ei => sup.some(s => s.ei === ei));
    if (!endsOk[0] || !endsOk[1]) W('warn', null, `Viga ${bm.name}: ${!endsOk[0] && !endsOk[1] ? 'as duas extremidades estão' : 'uma extremidade está'} sem apoio em parede`);
    if (Math.abs(bot / ch - Math.round(bot / ch)) * ch > 0.5) W('warn', null, `Viga ${bm.name}: fundo a ${fmt(bot)} cm não coincide com a base de uma fiada`);
    for (const s of sup) {
      const l = s.l; let a, b;
      const pk = Math.ceil((C.apoioViga + l.t / 2) / M - 1e-9) * M;
      if (bo !== l.o) { a = s.d - bm.b / 2 - j; b = s.d + bm.b / 2 + j; }
      else {
        // viga colinear: só quando chega pela ponta da parede
        const goesNeg = (bo === 'H' ? (s.ei === 0 ? bm.x2 < bm.x1 : bm.x1 < bm.x2) : (s.ei === 0 ? bm.y2 < bm.y1 : bm.y1 < bm.y2));
        if (s.d === l.L && !goesNeg) continue;
        if (s.d === 0 && goesNeg) continue;
        if (s.d === l.L) { a = l.L + l.t / 2 - pk; b = l.L + l.t / 2; }
        else if (s.d === 0) { a = -l.t / 2; b = -l.t / 2 + pk; }
        else continue;
      }
      l.pockets.push({a, b, bot, top, name:bm.name});
      const kmax = Math.floor((bot - bh) / ch + 1e-9), c = (a + b) / 2;
      if (kmax >= 0) l.coxins.push({k0:Math.max(0, kmax - C.coximF + 1), k1:kmax, a:c - C.coximL / 2, b:c + C.coximL / 2, name:bm.name});
    }
    return {bm, top, bot, bo, sup:sup.map(s => s.l.label)};
  });

  // 3b) pilares (concreto, metálico ou genérico): só interrompem a alvenaria, sem função no cálculo
  lines.forEach(l => { l.pils = []; });
  const pillars = S.pillars.map(pl => {
    const r = pillarRect(pl), contacts = [];
    for (const l of lines) { const c = pillarContact(l, r); if (c) contacts.push({l, a:c[0], b:c[1]}); }
    const top = pl.top ?? (contacts.length ? Math.max(...contacts.map(c => c.l.top)) : C.wallH);
    const bot = pl.base || 0;
    for (const c of contacts) {
      c.l.pils.push({a:c.a, b:c.b, bot, top, name:pl.name, id:pl.id});
      const t = c.l.t, rr = v => { const x = ((v % M) + M) % M; return Math.min(x, M - x); };
      const okA = c.a <= -t / 2 + 0.01 || rr(c.a + t / 2) < 0.01, okB = c.b >= c.l.L + t / 2 - 0.01 || rr(c.b - t / 2) < 0.01;
      for (const o of c.l.ops) if (c.a < o.pos + o.w && c.b > o.pos) W('warn', c.l.label, `Pilar ${pl.name} sobrepõe ${o.type === 'porta' ? 'a porta' : 'a janela'} em ${fmt(o.pos)} cm`);
      if (!okA || !okB) W('warn', c.l.label, `Pilar ${pl.name} fora da modulação desta parede: as faces devem cair na malha de ${fmt(M)} cm (dimensão ao longo da parede = ${fmt(t)} + n × ${fmt(M)} cm) — use "Ajustar à modulação"`);
    }
    if (!contacts.length) W('warn', null, `Pilar ${pl.name} não toca nenhuma parede`);
    return {pl, r, top, bot, sup:contacts.map(c => c.l.label)};
  });

  // 4) pontos de graute (manuais + automáticos) e faixas
  const physical = new Set();
  for (const l of lines) {
    const est = l.kind !== 'vedacao';
    l.pts = l.gr.filter(g => g.type === 'ponto').map(g => ({d:g.pos, manual:true, bar:g.bar || C.barra, id:g.id}));
    l.faixas = l.gr.filter(g => g.type === 'faixa').map(g => ({a:g.pos, b:g.pos + g.len, y0:g.y0, y1:g.y1, id:g.id, cada:g.cada || 1}));
    if (est && C.autoGraute) {
      const auto = [];
      auto.push({d:0, phys:true}, {d:l.L, phys:true});
      l.nodes.forEach(n => auto.push({d:n.d, phys:true}));
      l.ops.forEach(o => { auto.push({d:o.pos - h0}, {d:o.pos + o.w + h0}); });
      for (const a of auto) {
        if (a.d < -l.t / 2 || a.d > l.L + l.t / 2) continue;
        if (l.pils.some(p => a.d > p.a - 1 && a.d < p.b + 1)) continue;
        if (l.pts.some(p => Math.abs(p.d - a.d) < 5)) continue;
        let dup = false;
        if (a.phys) { const [x, y] = lineAt(l, a.d, 0), key = x + ',' + y; dup = physical.has(key); physical.add(key); }
        l.pts.push({d:a.d, manual:false, bar:C.barra, dup});
      }
    }
    l.pts.sort((p, q) => p.d - q.d);
    // espaçamento máximo entre pilaretes (graute + armadura)
    if (est && C.pilMax > 0) {
      const base = l.pts.map(p => p.d).concat(l.pils.flatMap(p => [p.a, p.b])).filter(d => d >= 0 && d <= l.L).sort((a, b) => a - b);
      if (!base.length || base[0] > 0.5) base.unshift(0);
      if (base[base.length - 1] < l.L - 0.5) base.push(l.L);
      const extra = [];
      for (let i = 1; i < base.length; i++) {
        const a = base[i - 1], b = base[i];
        if (b - a <= C.pilMax + 0.5) continue;
        if (l.ops.some(o => o.pos < b && o.pos + o.w > a)) continue;
        const n = Math.ceil((b - a) / C.pilMax) - 1;
        for (let m = 1; m <= n; m++) {
          let d = snapMod(a + (b - a) * m / (n + 1), M);
          if (d <= a + M / 2 || d >= b - M / 2) continue;
          if (l.nodes.some(nd => Math.abs(nd.d - d) < l.t)) continue;
          if (l.pils.some(p => d > p.a - 1 && d < p.b + 1)) continue;
          extra.push({d, manual:false, bar:C.barra, pil:true});
        }
      }
      l.pts.push(...extra); l.pts.sort((p, q) => p.d - q.d);
    }
  }

  // 5) paginação fiada a fiada
  for (const l of lines) {
    const blocks = blocksFor(l.t), catFlags = blocks.some(b => b.can !== undefined || b.j !== undefined), hasJ = blocks.some(b => b.j);
    l.blockSet = blocks.map(b => b.name);
    const est = l.kind !== 'vedacao';
    l.courses = []; l.prumo = [];
    const topSlabs = slabs.filter(s => Math.abs(s.level - l.top) <= 1);
    const beamAt = (o, k) => (o.kind !== 'vedacao' || l.kind === 'vedacao') && (o.cbeams || []).some(b => k >= b.k0 && k <= b.k1 && b.segs.length);
    const endInfo = others => {
      if (!others.length) return null;
      return (po, k) => others.every(o => passesVs(l, o, po) && !beamAt(o, k)) ? null : Math.max(...others.map(o => o.t)) / 2 + j;
    };
    const sInfo = endInfo(l.startO), eInfo = endInfo(l.endO);
    // vedação que encosta em estrutural: ligação por tela, junta a prumo por concepção (não é erro)
    const indirect = others => l.kind === 'vedacao' && others.some(o => o.kind !== 'vedacao');
    // geometria de todas as fiadas antes da paginação: permite enxergar as juntas forçadas da fiada de cima
    const geo = [];
    for (let k = 0; k < l.nC; k++) {
      const po = passO(C, k);
      const so = sInfo ? sInfo(po, k) : null, eo = eInfo ? eInfo(po, k) : null;
      const s = so == null ? -l.t / 2 : so;
      const e = eo == null ? l.L + l.t / 2 : l.L - eo;
      const yb = k * ch, yt = yb + bh;
      const cuts = [];
      for (const n of l.nodes) {
        const blk = n.others.filter(o => !passesVs(l, o, po) || beamAt(o, k));
        if (blk.length) { const hw = Math.max(...blk.map(o => o.t)) / 2 + j; cuts.push([n.d - hw, n.d + hw, indirect(blk) ? 'tela' : 'no']); }
      }
      l.ops.forEach(o => { if (yb < o.top - 1e-9 && yt > o.sill + 1e-9) cuts.push([o.pos, o.pos + o.w, 'ab']); });
      l.pockets.forEach(p => { if (yb < p.top - 1e-9 && yt > p.bot + 1e-9) cuts.push([p.a, p.b, 'vg']); });
      l.pils.forEach(p => { if (yb < p.top - 1e-9 && yt > p.bot + 1e-9) cuts.push([p.a - j, p.b + j, 'pl']); });
      l.cverga.forEach(v => { if (k >= v.k0 && k <= v.k1) cuts.push([v.a, v.b, 'ab']); });
      l.cbeams.forEach(v => { if (k >= v.k0 && k <= v.k1) v.segs.forEach(([a, b]) => cuts.push([a, b, 'ab'])); });
      cuts.sort((a, b) => a[0] - b[0]);
      const sT = so != null ? (indirect(l.startO) ? 'tela' : 'enc') : l.startO.length ? 'canto' : 'fim', eT = eo != null ? (indirect(l.endO) ? 'tela' : 'enc') : l.endO.length ? 'canto' : 'fim';
      const segs = [], segEnds = []; let cur = s, curT = sT;
      for (const c of cuts) {
        if (c[1] <= cur) continue;
        if (c[0] > cur) { segs.push([cur, Math.min(c[0], e)]); segEnds.push([curT, c[0] < e ? c[2] : eT]); }
        if (c[1] > cur) { cur = c[1]; curT = c[2]; }
        if (cur >= e) break;
      }
      if (cur < e) { segs.push([cur, e]); segEnds.push([curT, eT]); }
      // juntas verticais impostas pela geometria: faces de encontros (parede que passa ou que encosta), nichos e pilares
      const forced = [];
      segs.forEach(([a, b], i) => {
        const [ta, tb] = segEnds[i];
        if (ta === 'no' || ta === 'enc' || ta === 'vg' || ta === 'pl') forced.push([a - j / 2, 1, ta]); else if (ta === 'ab') forced.push([a - j / 2, 0.15, 'ab']);
        if (tb === 'no' || tb === 'enc' || tb === 'vg' || tb === 'pl') forced.push([b + j / 2, 1, tb]); else if (tb === 'ab') forced.push([b + j / 2, 0.15, 'ab']);
      });
      // juntas esperadas dos blocos de encontro (T centrado no encontro que a parede atravessa; L no canto): as fiadas vizinhas evitam essas posições
      const bT = blocks.find(b => b.uso === 'T'), bL = blocks.find(b => b.uso === 'L');
      if (bT) for (const n of l.nodes) if (segs.some(([a, b]) => n.d - bT.L / 2 > a + 0.5 && n.d + bT.L / 2 < b - 0.5)) { forced.push([n.d - bT.L / 2 - j / 2, 0.6, 'tx']); forced.push([n.d + bT.L / 2 + j / 2, 0.6, 'tx']); }
      if (bL) { if (sT === 'canto' && segs.length) forced.push([segs[0][0] + bL.L + j / 2, 0.6, 'tx']); if (eT === 'canto' && segs.length) forced.push([segs[segs.length - 1][1] - bL.L - j / 2, 0.6, 'tx']); }
      geo.push({po, s, e, yb, yt, segs, segEnds, forced});
    }
    // monta uma fiada dadas as juntas das fiadas vizinhas (penalidade de junta a prumo)
    const build = (k, nbJ) => {
      const {s, e, yb, yt, segs, segEnds, forced} = geo[k];
      const respaldo = est && C.respaldo && k === l.nC - 1;
      const bands = l.bands.filter(b => b.k === k);
      const pieces = [];
      for (let si = 0; si < segs.length; si++) {
        const [a, b] = segs[si];
        if (b - a <= 0.01 || !blocks.length) continue;
        const pts = l.pts.map(p => p.d - a).filter(g => g > 0.5 && g < b - a - 0.5);
        const nodesRel = l.nodes.map(n => n.d - a).filter(g => g > 0 && g < b - a);
        // trechos que precisam de canaleta (vergas, cintas, respaldo) e de bloco J (respaldo com laje de um lado só)
        const canal = respaldo ? [[0, b - a]] : bands.map(r => [Math.max(0, r.a - a), Math.min(b - a, r.b - a)]).filter(([u, v]) => v > u);
        let jreq = false;
        if (respaldo && hasJ && C.respaldoL) { const mid = (a + b) / 2, off = l.t / 2 + 2; const plus = topSlabs.some(sl => inRect(sl, ...lineAt(l, mid, off))), minus = topSlabs.some(sl => inRect(sl, ...lineAt(l, mid, -off))); jreq = plus !== minus; }
        const sol = fill(b - a, blocks, j, nbJ.map(([p, w]) => [p - a, w]), pts, segEnds[si], {nodes:nodesRel, t:l.t, canal: catFlags ? canal : null, canalFull: respaldo, jreq});
        for (const p of sol) {
          const x0 = a + p.x0, x1 = a + p.x1;
          const pc = {x0, x1, L:p.L, kind:p.kind, name:p.name, uso:p.uso, can:false, lb:false, flange:0, cells:p.kind === 'comp' ? 0 : cellsOf(p.L), gc:[], gall:false, cox:false,
                      endA: Math.abs(p.x0) < 1e-6 ? segEnds[si][0] : null, endB: Math.abs(p.x1 - (b - a)) < 1e-6 ? segEnds[si][1] : null};
          if (p.kind !== 'comp') {
            if (respaldo) {
              pc.can = true;
              const mid = (x0 + x1) / 2, off = l.t / 2 + 2;
              const plus = topSlabs.some(sl => inRect(sl, ...lineAt(l, mid, off))), minus = topSlabs.some(sl => inRect(sl, ...lineAt(l, mid, -off)));
              if (C.respaldoL && plus !== minus) { if (!catFlags || hasJ) { pc.lb = true; pc.flange = plus ? -1 : 1; } else pc.semJ = true; }
            }
            if (bands.some(r => x1 > r.a && x0 < r.b)) pc.can = true;
          } else pc.grf = true;
          // graute
          if (!pc.can && pc.cells) {
            const hc = holeCenters(x0, pc.L);
            const fx = l.faixas.filter(f => x1 > f.a && x0 < f.b && yt > f.y0 && yb < f.y1), full = fx.some(f => f.cada === 1);
            if (!full && fx.length) { // graute a cada dois furos: furos de posição modular par (mantém o alinhamento vertical)
              hc.forEach((h, i) => { if (fx.some(f => h >= f.a && h <= f.b) && Math.round(h / M) % 2 === 0 && !pc.gc.includes(i)) pc.gc.push(i); });
            }
            const cox = l.coxins.some(c => k >= c.k0 && k <= c.k1 && x1 > c.a && x0 < c.b);
            if (full || cox) { pc.gall = true; pc.cox = cox; pc.gc = hc.map((_, i) => i); }
            else for (const g of l.pts) {
              if (g.d < x0 - 0.5 || g.d > x1 + 0.5) continue;
              let bi = 0, bd = Infinity; hc.forEach((h, i) => { const d = Math.abs(h - g.d); if (d < bd) { bd = d; bi = i; } });
              if (bd <= 6 && !pc.gc.includes(bi)) pc.gc.push(bi);
            }
          }
          pieces.push(pc);
        }
      }
      const joints = [];
      for (let i = 1; i < pieces.length; i++) if (Math.abs(pieces[i].x0 - pieces[i - 1].x1 - j) < 1e-6) joints.push(pieces[i].x0 - j / 2);
      return {pieces, joints, allJ:[...joints.map(p => [p, 1, 'j']), ...forced.filter(f => f[2] !== 'tx')], tx:forced.filter(f => f[2] === 'tx')};
    };
    const nb = (R, k, up) => [...(k > 0 ? (R[k - 1] ? R[k - 1].allJ : []) : []), ...(k > 0 ? geo[k - 1].forced.filter(f => f[2] === 'tx') : []), ...(k + 1 < l.nC ? (up && R[k + 1] ? R[k + 1].allJ : geo[k + 1].forced) : []), ...(k + 1 < l.nC && up ? geo[k + 1].forced.filter(f => f[2] === 'tx') : [])].map(([p, w]) => [p, w]);
    const R = [];
    for (let k = 0; k < l.nC; k++) R[k] = build(k, nb(R, k, false));
    // refino: cada fiada é refeita olhando as juntas reais das duas vizinhas (resolve a escolha gulosa fiada a fiada)
    const nPr = () => { let n = 0; for (let k = 1; k < l.nC; k++) for (const [p, , t] of R[k].allJ) { if (t === 'ab' || t === 'pl') continue; if (R[k - 1].allJ.some(q => Math.abs(q[0] - p) < 2 && q[2] !== 'ab' && q[2] !== 'pl')) n++; } return n; };
    let np = nPr();
    for (let sweep = 0; sweep < 3 && np > 0; sweep++) {
      const ks = [...Array(l.nC).keys()]; if (sweep % 2) ks.reverse();
      const old = R.slice();
      for (const k of ks) R[k] = build(k, nb(R, k, true));
      const n2 = nPr(); if (n2 > np) { R.splice(0, R.length, ...old); break; } np = n2;
    }
    for (let k = 0; k < l.nC; k++) {
      const {po, s, e, segs} = geo[k], {pieces, joints, allJ} = R[k];
      if (catFlags) {
        const sem = pieces.filter(p => !p.grf && (p.lb ? (hasJ ? !blocks.find(b => b.name === p.name && b.j) : true) : p.can && !blocks.find(b => b.name === p.name && b.can)));
        const semJ = sem.filter(p => p.lb), semU = sem.filter(p => !p.lb);
        if (pieces.some(p => p.semJ) && !l.avisoSemJ) { l.avisoSemJ = true; W('warn', l.label, `A linha ${fmt(l.t)} cm do catálogo não tem bloco J neste módulo: respaldo com laje de um lado só em canaleta U com fôrma lateral`); }
        if (semJ.length) W('warn', l.label, hasJ ? `Fiada ${k + 1}: ${semJ.length} bloco(s) J sem equivalente no catálogo (${[...new Set(semJ.map(p => p.name))].join(', ')}) — completar com J comercial e recorte, ou canaleta U com fôrma lateral` : `Fiada ${k + 1}: a linha não tem bloco J no catálogo — respaldo com laje de um lado só em canaleta U com fôrma lateral (${semJ.length} peça(s)${semJ.some(p => !blocks.find(b => b.name === p.name && b.can)) ? `; ${[...new Set(semJ.filter(p => !blocks.find(b => b.name === p.name && b.can)).map(p => p.name))].join(', ')} também sem canaleta` : ''})`);
        if (semU.length) W('warn', l.label, `Fiada ${k + 1}: ${semU.length} canaleta(s) sem equivalente no catálogo (${[...new Set(semU.map(p => p.name))].join(', ')}) — usar canaleta comercial com recorte ou bloco comum com fôrma`);
        pieces.filter(p => !p.grf && !p.can && !p.lb && blocks.find(b => b.name === p.name && b.soCan)).forEach(p => W('warn', l.label, `Fiada ${k + 1}: ${p.name} só existe como canaleta no catálogo (x = ${fmt(p.x0)} cm)`));
      }
      pieces.filter(p => p.grf).forEach(p => { l.grfL = (l.grfL || 0) + p.L * Math.max(0, l.t - 2) * bh / 1000;
        W('warn', l.label, p.L <= 3 ? `Fiada ${k + 1}: folga de ${fmt(p.L)} cm em x = ${fmt(p.x0)} cm — absorver nas juntas vizinhas ou preencher com graute; confira a modulação da parede` : `Fiada ${k + 1}: nenhuma peça encaixa em ${fmt(p.L)} cm (x = ${fmt(p.x0)} a ${fmt(p.x1)} cm) — preencher com graute (com fôrma) e verificar a modulação`); });
      // juntas a prumo em relação à fiada de baixo (ignora alinhamentos com batentes de vãos)
      if (k > 0) {
        const prevJ = R[k - 1].allJ;
        for (const [p, , t] of allJ) {
          const m = prevJ.find(q => Math.abs(q[0] - p) < 2);
          if (!m || t === 'ab' || m[2] === 'ab' || t === 'pl' || m[2] === 'pl' || t === 'vg' || m[2] === 'vg') continue;
          const semT = !blocks.some(b => b.uso === 'T') && l.nodes.some(nd => Math.abs(p - nd.d) <= l.t / 2 + j + 1);
          if (!l.prumo.some(q => q.k === k && Math.abs(q.x - p) < 1)) l.prumo.push({k, x:p, tipo: semT ? 'semT' : t === 'j' && m[2] === 'j' ? 'corrido' : 'encontro'});
        }
      }
      l.courses.push({k, po, s, e, segs, pieces, joints, allJ});
    }
    const prErr = l.prumo.filter(p => p.tipo !== 'semT'), prT = l.prumo.length - prErr.length;
    if (prErr.length) { const ne = prErr.filter(p => p.tipo === 'encontro').length; W('warn', l.label, `${prErr.length} junta(s) a prumo${ne ? ` (${ne} em encontro de paredes)` : ''} nas fiadas ${[...new Set(prErr.map(p => p.k + 1))].join(', ')} — revise posição/largura dos vãos, comprimentos de parede ou ative os blocos especiais/compensadores`); }
    if (prT && C.system !== 'ecologico') W('warn', l.label, `${prT} junta(s) alinhada(s) na face do encontro em T — encontro fora da modulação ou sem bloco de encontro T na linha (${fmt(l.t)} cm); ajuste a posição da parede, ative um bloco T ou preveja grauteamento e armadura no encontro`);
    l.prumoT = prT;
    // ligações vedação × estrutural (tela a cada 2 fiadas)
    l.telas = 0;
    if (!est) {
      const conns = [...l.startO, ...l.endO, ...l.nodes.flatMap(n => n.others)].filter(o => o.kind !== 'vedacao').length;
      l.telas = conns * Math.ceil(l.nC / 2);
    }
    for (const p of l.pils) {
      const faces = (p.a > -l.t / 2 + 0.5 ? 1 : 0) + (p.b < l.L + l.t / 2 - 0.5 ? 1 : 0);
      const nc = Math.ceil(Math.max(0, Math.min(p.top, l.top) - p.bot) / ch / 2);
      l.telas += faces * nc;
    }
    // consumo de graute e aço
    let liters = 0;
    for (const c of l.courses) for (const p of c.pieces) if (p.gc.length) {
      const cellArea = Math.max(0, l.t - 5) * Math.max(0, p.L / p.cells - 4);
      liters += p.gc.length * cellArea * bh / 1000;
    }
    l.grautL = liters + (l.grfL || 0);
    l.acoM = l.pts.filter(p => !p.dup).length * l.top / 100;
  }
  // grampos de amarração (tijolo ecológico): por encontro físico de paredes, a cada grampoEsp de altura
  let grampos = 0;
  if (C.grampoEsp > 0) {
    const nodes = new Map();
    for (const l of lines) {
      const add = (d, others) => { if (!others.length) return; const [x, y] = lineAt(l, d, 0), key = x + ',' + y; const h = Math.min(l.top, ...others.map(o => o.top)); nodes.set(key, Math.max(nodes.get(key) || 0, h)); };
      add(0, l.startO); add(l.L, l.endO); l.nodes.forEach(n => add(n.d, n.others));
    }
    nodes.forEach(h => { grampos += Math.max(1, Math.floor(h / C.grampoEsp)); });
  }
  return {lines, maxC, ch, warnings, beams, slabs, grampos, pillars};
}

export function openingIssues(o, l, C, M){
  const out = [], t = l.t, j = C.joint, ch = C.bh + C.joint;
  if (o.pos < 0 || o.pos + o.w > l.L) out.push('fora dos limites da parede');
  const r = (v, m) => ((v % m) + m) % m;
  if (r(o.pos - t / 2, M) > 0.01) out.push(`início fora da modulação (sugestão: ${fmt(snapMod(o.pos - t / 2, M) + t / 2)} cm)`);
  if (r(o.w - j, M) > 0.01) out.push(`largura fora da modulação (sugestão: ${fmt(Math.max(M, snapMod(o.w - j, M)) + j)} cm)`);
  else if (!C.blocks.some(b => b.active && b.kind === 'especial') && Math.round((o.w - j) / M) % 2 === 1)
    out.push(`largura com número ímpar de meios-${C.system === 'ecologico' ? 'tijolos' : 'blocos'}: gera junta a prumo sobre o vão (sugestão: ${fmt(snapMod(o.w - j + M / 2, 2 * M) + j)} cm)`);
  if (r(o.sill, ch) > 0.01) out.push(`peitoril fora da altura de fiada (${fmt(ch)} cm)`);
  if (r(o.sill + o.h, ch) > 0.01) out.push('topo do vão fora da altura de fiada');
  for (const n of l.nodes) if (o.pos < n.d + t / 2 + j && o.pos + o.w > n.d - t / 2 - j) out.push(`sobrepõe o encontro com ${n.others.map(x => x.label).join(', ')}`);
  if (o.sill + o.h > l.top + 0.5) out.push('mais alta que a parede');
  return out;
}
