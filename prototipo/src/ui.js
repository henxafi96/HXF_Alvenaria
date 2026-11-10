// ============================================================================
// HXF Alvenaria — interface
// ============================================================================
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
// entrada fora da faixa válida: avisa e não aplica
function badRange(k, v){ if (inRange(k, v)) return false; const r = RANGES[k]; toast(`Valor ${fmt(v)} fora da faixa aceita (${fmt(r[0])} a ${fmt(r[1])})`); return true; }
// cálculo bloqueado: tijolo ecológico (só paginação) ou acima do escopo de pavimentos
function calcBlock(){
  if (S.config.system === 'ecologico') return {k:'eco', t:'Tijolo ecológico: o programa faz só a paginação e o detalhamento padronizado (pilaretes grauteados, canaletas a cada X fiadas, cintas e grampos). Não há norma brasileira para o uso estrutural do tijolo de solo-cimento (a NBR 8491 o trata como alvenaria sem função estrutural), por isso o dimensionamento fica desativado neste modo.'};
  const n = nPavs(S); if (n > LIMITE_PAV) return {k:'pav', t:`O projeto tem ${n} pavimentos (repetições incluídas). Nesta versão o dimensionamento atende edificações de até ${LIMITE_PAV} pavimentos; prédios maiores exigem verificações que ainda não estão no programa (estabilidade global, dano acidental, abas e torção). A paginação continua disponível.`};
  return null;
}
const blockCard = b => `<div class="card"><div class="ch"><h3>Dimensionamento indisponível</h3></div><div class="chk warn">${esc(b.t)}</div></div>`;
let S, RES, sel = null, tool = 'select', planMode = 'walls', draw = null, hover = null;
/* níveis intermediários do pavimento ativo */
let nivel = null;
const nvAt = () => (S.niveis || []).find(n => n.id === nivel) || null;
const nvOf = o => (S.niveis || []).find(n => n.id === o.nv) || null;
const chOf = () => S.config.bh + S.config.joint;
// altura de cada tipo de elemento ligada ao nível: laje.level, viga.top, parede.h (sobe só até o nível)
const NVF = {slab:'level', beam:'top', wall:'h'};
function nvApply(o, type, id){ const n = (S.niveis || []).find(x => x.id === id); if (n) { o.nv = n.id; o[NVF[type]] = n.z; } else { delete o.nv; o[NVF[type]] = type === 'slab' ? S.config.wallH : null; } }
function nvSetZ(n, z){ const ch = chOf(); n.z = Math.max(ch, Math.round(z / ch) * ch); S.slabs.forEach(o => { if (o.nv === n.id) o.level = n.z; }); S.beams.forEach(o => { if (o.nv === n.id) o.top = n.z; }); S.walls.forEach(o => { if (o.nv === n.id) o.h = n.z; }); }
function addNivel(){
  const ch = chOf(), used = new Set(S.niveis.map(n => n.z)); let z = Math.round(S.config.wallH / 2 / ch) * ch; while (used.has(z) && z > ch) z -= ch;
  const n = {id:uid(), name:nextName(S.niveis, 'Patamar '), z};
  commit(() => { S.niveis.push(n); }); nivel = n.id; sel = null; renderAll();
  toast(`${n.name} criado a +${fmt(z)} cm — lajes, vigas e paredes lançadas agora ficam nesse nível`);
}
function delNivel(id){ commit(() => { S.niveis = S.niveis.filter(n => n.id !== id); [S.slabs, S.beams, S.walls, S.stairs].forEach(a => a.forEach(o => { if (o.nv === id) delete o.nv; })); }); if (nivel === id) nivel = null; renderAll(); toast('Nível excluído — os elementos dele continuam na mesma altura, sem vínculo'); }
const nvSelect = (o, type) => S.niveis.length ? `<label>Nível<select data-nvsel="${type}"><option value="">Pavimento (principal)</option>${S.niveis.map(n => `<option value="${n.id}" ${o.nv === n.id ? 'selected' : ''}>${esc(n.name)} · +${fmt(n.z)} cm</option>`).join('')}</select></label>` : '';
let view = {s:1, ox:80, oy:80};
const undo = [];
const KEY = 'hxf-alvenaria-v1';
const GR = '#065148', AR = '#7c1614';

function sample(sys){
  if (sys === 'ecologico') return sampleEco();
  const W = (name, x1, y1, x2, y2, kind) => ({id:uid(), name, x1, y1, x2, y2, kind:kind || 'estrutural', t:null, h:null});
  const walls = [W('P1',0,0,600,0), W('P2',600,0,600,450), W('P3',0,450,600,450), W('P4',0,0,0,450), W('P5',300,0,300,450), W('P6',300,240,600,240), W('P7',375,240,375,450,'vedacao')];
  const O = (i, type, pos, w, sill, h) => ({id:uid(), wallId:walls[i].id, type, pos, w, sill, h});
  return migrate({ config: defaultConfig('29'), walls,
    openings: [ O(2,'porta',97,91,0,220), O(2,'janela',397,121,100,120), O(0,'janela',97,121,100,120), O(0,'janela',412,106,100,120),
                O(4,'porta',52,91,0,220), O(5,'porta',157,76,0,220), O(1,'janela',82,91,100,120), O(3,'janela',142,121,100,120) ],
    slabs: [{id:uid(), name:'L1', x1:0, y1:0, x2:600, y2:450, esp:10, level:280}],
    beams: [{id:uid(), name:'V1', x1:0, y1:360, x2:300, y2:360, b:14, h:40, top:null}],
    stairs: [],
    grout: [{id:uid(), wallId:walls[0].id, type:'ponto', pos:450, bar:'1Ø12,5'}] });
}
function sampleEco(){
  const g = 12.5;
  const W = (name, x1, y1, x2, y2, kind) => ({id:uid(), name, x1:x1 * g, y1:y1 * g, x2:x2 * g, y2:y2 * g, kind:kind || 'estrutural', t:null, h:null});
  const walls = [W('P1',0,0,51,0), W('P2',51,0,51,37), W('P3',0,37,51,37), W('P4',0,0,0,37), W('P5',26,0,26,37), W('P6',26,19,51,19)];
  const O = (i, type, m, mw, sill, h) => ({id:uid(), wallId:walls[i].id, type, pos:m * g + g / 2, w:mw * g, sill, h});
  return migrate({ config: defaultConfig('e125'), walls,
    openings: [ O(2,'porta',7,8,0,210), O(2,'janela',33,10,98,112), O(0,'janela',7,10,98,112), O(0,'janela',34,8,98,112),
                O(4,'porta',4,6,0,210), O(5,'porta',9,6,0,210), O(1,'janela',5,8,98,112), O(3,'janela',11,10,98,112) ],
    slabs: [{id:uid(), name:'L1', x1:0, y1:0, x2:51 * g, y2:37 * g, esp:10, level:280}],
    beams: [], stairs: [], grout: [] });
}
function load(){
  try { const t = localStorage.getItem(KEY); if (t) { const d = JSON.parse(t); if (d && d.walls && d.config) return migrate(d); } } catch (e) {}
  return sample();
}
function stamp(){ S.meta = {...(S.meta || {}), schema:SCHEMA_VERSION, calc:CALC_VERSION, salvo:new Date().toISOString()}; }
function save(){ try { syncFloor(); stamp(); localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { if (!save.warned) { save.warned = true; toast('Não foi possível salvar no navegador — use "Salvar / abrir" para guardar o projeto'); } } }
let RESALL = {};
const resCache = new Map();
const actFloor = () => S.floors.find(f => f.id === S.active) || S.floors[0];
const floorIdx = () => S.floors.indexOf(actFloor());
function syncFloor(){ const f = actFloor(); FLOOR_KEYS.forEach(k => { f[k] = S[k]; }); }
function paginateAll(){
  RESALL = {};
  for (const f of S.floors) {
    if (f.id === S.active) { RESALL[f.id] = RES; continue; }
    const key = JSON.stringify([S.config, FLOOR_KEYS.map(k => f[k])]);
    let c = resCache.get(f.id);
    if (!c || c.key !== key) { c = {key, res:paginate(floorView(S, f))}; resCache.set(f.id, c); }
    RESALL[f.id] = c.res;
  }
}
function setFloor(id){
  if (id === S.active) return;
  syncFloor(); S.active = id;
  const f = actFloor(); FLOOR_KEYS.forEach(k => { S[k] = f[k]; });
  sel = null; draw = null; nivel = null; changed();
}
const findOp = id => { for (const f of S.floors) { const o = f.openings.find(x => x.id === id); if (o) return o; } return null; };
function commit(fn){ syncFloor(); undo.push(JSON.stringify(S)); if (undo.length > 100) undo.shift(); fn(); changed(); }
function changed(){
  S.walls.forEach(normWall); S.slabs.forEach(normRect); S.stairs.forEach(normRect);
  const ids = new Set(S.walls.map(w => w.id));
  S.openings = S.openings.filter(o => ids.has(o.wallId)); S.grout = S.grout.filter(g => ids.has(g.wallId));
  syncFloor();
  RES = paginate(S); paginateAll(); V3.dirty = true; calcDirty = true; concDirty = true; fundDirty = true; save(); renderAll();
}
function cloneFloor(f, name){
  const idm = new Map(), nf = {id:uid(), name, repeat:1};
  nf.walls = f.walls.map(w => { const id = uid(); idm.set(w.id, id); return {...w, id}; });
  nf.openings = f.openings.map(o => ({...o, id:uid(), wallId:idm.get(o.wallId)}));
  nf.grout = f.grout.map(g => ({...g, id:uid(), wallId:idm.get(g.wallId)}));
  const nm = new Map(); nf.niveis = (f.niveis || []).map(n => { const id = uid(); nm.set(n.id, id); return {...n, id}; });
  for (const k of ['slabs', 'beams', 'stairs', 'pillars']) nf[k] = f[k].map(x => ({...x, id:uid()}));
  for (const k of ['slabs', 'beams', 'stairs', 'walls']) nf[k].forEach(x => { if (x.nv) x.nv = nm.get(x.nv); });
  return nf;
}
function addFloor(copy, below){
  syncFloor();
  const cur = actFloor(), i = S.floors.indexOf(cur);
  const n = S.floors.length;
  const name = below ? 'Subsolo' : (i === n - 1 ? (n === 1 ? '1º pavimento' : `${n}º pavimento`) : 'Pavimento');
  const nf = copy ? cloneFloor(cur, name) : normFloorData({id:uid(), name, repeat:1});
  commit(() => { S.floors.splice(below ? i : i + 1, 0, nf); });
  setFloor(nf.id);
  toast(copy ? `${nf.name} criado como cópia de ${cur.name}` : `${nf.name} criado vazio — o pavimento de baixo aparece tracejado como referência`);
}
const byId = (arr, id) => arr.find(x => x.id === id);
const wallById = id => byId(S.walls, id), opById = id => byId(S.openings, id);
const coll = t => ({wall:S.walls, op:S.openings, slab:S.slabs, stair:S.stairs, beam:S.beams, grout:S.grout, pillar:S.pillars})[t];
function toast(m){ const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2400); }
function nextName(arr, p){ let n = 0; arr.forEach(w => { const m = new RegExp('^' + p + '(\\d+)$').exec(w.name); if (m) n = Math.max(n, +m[1]); }); return p + (n + 1); }
const lineOfWall = id => RES.lines.find(l => l.ids.includes(id));
const offInLine = w => { const l = lineOfWall(w.id); return l ? wlen({x1:l.x1, y1:l.y1, x2:w.x1, y2:w.y1}) : 0; };

/* ------------------------------ cores ------------------------------ */
const COLORS = {inteiro:'var(--b-inteiro)', meio:'var(--b-meio)', especial:'var(--b-esp)', compensador:'var(--b-cp)', comp:'var(--b-comp)'};
const pieceFill = p => p.kind === 'comp' ? COLORS.comp : p.lb ? 'var(--b-l)' : p.can ? 'var(--b-can)' : (COLORS[p.kind] || '#ddd');
function legendHTML(extra){
  const it = [['inteiro','Inteiro'],['meio','Meio'],['esp','Especial'],['cp','Compensador'],['can','Canaleta U'],['l','Bloco J'],['comp','Graute (sem peça)']];
  let h = it.map(([k, l]) => `<span><i style="background:var(--b-${k})"></i>${l}</span>`).join('');
  h += `<span><i style="background:${GR}"></i>Graute</span>`;
  if (extra) h += `<span><i style="background:${AR};width:3px"></i>Armadura</span><span><i style="background:#a5ad9f"></i>Laje / viga / transversal</span>`;
  return h;
}

/* ------------------------------ planta ------------------------------ */
const planEl = $('#plan');
const S2W = (px, py) => [(px - view.ox) / view.s, (py - view.oy) / view.s];

function renderPlan(){
  const C = S.config, s = view.s;
  const X = x => x * s + view.ox, Y = y => y * s + view.oy;
  const isSel = (t, id) => sel && sel.type === t && sel.id === id;
  let h = '';
  const g = C.grid * s, m = 100 * s;
  h += `<defs>`;
  if (g >= 5) h += `<pattern id="pg" width="${g}" height="${g}" patternUnits="userSpaceOnUse" x="${view.ox}" y="${view.oy}"><path d="M${g} 0H0V${g}" fill="none" stroke="#d9ddcf" stroke-width="1"/></pattern>`;
  h += `<pattern id="pm" width="${m}" height="${m}" patternUnits="userSpaceOnUse" x="${view.ox}" y="${view.oy}"><path d="M${m} 0H0V${m}" fill="none" stroke="#c3c9b5" stroke-width="1"/></pattern>`;
  h += `<pattern id="pved" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#eef0e8"/><line x1="0" y1="0" x2="0" y2="6" stroke="#b5bca8" stroke-width="1.2"/></pattern></defs>`;
  if (g >= 5) h += `<rect width="100%" height="100%" fill="url(#pg)"/>`;
  h += `<rect width="100%" height="100%" fill="url(#pm)"/>`;
  h += `<path d="M${X(0) - 8} ${Y(0)}h16M${X(0)} ${Y(0) - 8}v16" stroke="#f1662e" stroke-width="1"/>`;
  const walls = !/^f\d+$/.test(planMode);

  // pavimento de baixo (referência)
  const fb = S.floors[floorIdx() - 1];
  if (fb) for (const w of fb.walls) {
    const t = w.t || C.t, hz = orient(w) === 'H';
    const [rx, ry, rw, rh] = hz ? [w.x1 - t / 2, w.y1 - t / 2, w.x2 - w.x1 + t, t] : [w.x1 - t / 2, w.y1 - t / 2, t, w.y2 - w.y1 + t];
    h += `<rect x="${X(rx)}" y="${Y(ry)}" width="${rw * s}" height="${rh * s}" fill="none" stroke="#8fb5a8" stroke-width="1" stroke-dasharray="3 3"/>`;
  }
  // lajes
  for (const sl of S.slabs) {
    const on = isSel('slab', sl.id), x = X(sl.x1), y = Y(sl.y1), w = (sl.x2 - sl.x1) * s, hh = (sl.y2 - sl.y1) * s;
    h += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${!walls ? 'none' : sl.nv ? (nivel === sl.nv ? 'rgba(241,102,46,.20)' : 'rgba(241,102,46,.08)') : nivel ? 'rgba(103,174,134,.04)' : 'rgba(103,174,134,.10)'}" stroke="${on ? '#f1662e' : sl.nv ? '#b8461a' : '#67ae86'}" stroke-width="${on ? 2 : nivel && sl.nv === nivel ? 1.6 : 1}" stroke-dasharray="${walls && !(nivel && sl.nv !== nivel) ? '' : '6 4'}"/>`;
    if (walls) h += `<path d="M${x} ${y}L${x + w} ${y + hh}M${x + w} ${y}L${x} ${y + hh}" stroke="#67ae86" stroke-width=".7" stroke-dasharray="4 4" opacity=".7"/>`;
    const lx = x + Math.min(w * 0.25, 40 + C.t * s), ly = y + Math.min(hh * 0.18, 34 + C.t * s);
    h += `<text x="${lx}" y="${ly}" font-size="12" font-weight="700" fill="${GR}" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(sl.name)} <tspan font-weight="400" font-size="10.5">h=${fmt(sl.esp)} · ${nvOf(sl) ? esc(nvOf(sl).name) + ' +' + fmt(sl.level) : 'resp. ' + fmt(sl.level)}</tspan></text>`;
  }
  // escadas
  for (const st of S.stairs) {
    const si = stairInfo(st, C), r = si.r, on = isSel('stair', st.id);
    h += `<rect x="${X(r.x1)}" y="${Y(r.y1)}" width="${(r.x2 - r.x1) * s}" height="${(r.y2 - r.y1) * s}" fill="#f6f7f2" stroke="${on ? '#f1662e' : '#3f4d49'}" stroke-width="${on ? 2 : 1}"/>`;
    const hz = st.dir === '+x' || st.dir === '-x';
    for (let i = 1; i < si.n; i++) {
      const v = (st.dir === '+x' || st.dir === '+y') ? i * si.piso : si.along - i * si.piso;
      h += hz ? `<line x1="${X(r.x1 + v)}" y1="${Y(r.y1)}" x2="${X(r.x1 + v)}" y2="${Y(r.y2)}" stroke="#7e8a80" stroke-width=".7"/>`
              : `<line x1="${X(r.x1)}" y1="${Y(r.y1 + v)}" x2="${X(r.x2)}" y2="${Y(r.y1 + v)}" stroke="#7e8a80" stroke-width=".7"/>`;
    }
    const cx = (r.x1 + r.x2) / 2, cy = (r.y1 + r.y2) / 2;
    const [ax, ay, bx, by] = st.dir === '+x' ? [r.x1 + 5, cy, r.x2 - 5, cy] : st.dir === '-x' ? [r.x2 - 5, cy, r.x1 + 5, cy] : st.dir === '+y' ? [cx, r.y1 + 5, cx, r.y2 - 5] : [cx, r.y2 - 5, cx, r.y1 + 5];
    h += `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="${AR}" stroke-width="1.2" marker-end="url(#arr)"/>`;
    h += `<circle cx="${X(ax)}" cy="${Y(ay)}" r="2.5" fill="${AR}"/>`;
    h += `<text x="${X(cx)}" y="${Y(cy)}" dy="${hz ? -6 : 0}" dx="${hz ? 0 : 8}" font-size="10.5" font-weight="700" text-anchor="${hz ? 'middle' : 'start'}" fill="${AR}" stroke="#f6f7f2" stroke-width="3" paint-order="stroke">${esc(st.name)} SOBE · ${si.n} degr.</text>`;
  }
  h += `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${AR}"/></marker></defs>`;

  const selWall = sel && sel.type === 'wall' ? sel.id : sel && (sel.type === 'op' || sel.type === 'grout') ? ((byId(coll(sel.type), sel.id) || {}).wallId) : null;
  const wallRect = w => { const t = w.t || C.t; return orient(w) === 'H' ? [w.x1 - t / 2, w.y1 - t / 2, w.x2 - w.x1 + t, t] : [w.x1 - t / 2, w.y1 - t / 2, t, w.y2 - w.y1 + t]; };
  if (walls) {
    for (const w of S.walls) {
      const [rx, ry, rw, rh] = wallRect(w);
      const on = w.id === selWall, hv = hover && hover.id === w.id, ved = w.kind === 'vedacao';
      h += `<rect x="${X(rx)}" y="${Y(ry)}" width="${rw * s}" height="${rh * s}" fill="${on ? '#f9c7b1' : ved ? 'url(#pved)' : hv ? '#d6dbc9' : '#c9cebb'}" stroke="${on ? '#f1662e' : ved ? '#7e8a80' : '#4f5f58'}" stroke-width="${on ? 1.6 : 1}" ${ved ? 'stroke-dasharray="4 2"' : ''}/>`;
    }
    for (const w of S.walls) h += `<line x1="${X(w.x1)}" y1="${Y(w.y1)}" x2="${X(w.x2)}" y2="${Y(w.y2)}" stroke="#4f5f58" stroke-width=".6" stroke-dasharray="6 3 1 3"/>`;
    if (planMode === 'pan') {
      const K = getConc();
      for (const r of K.slabs.filter(r => r.p.f.id === S.active)) {
        const p = r.p, x = X(p.x1), y = Y(p.y1), w = p.Lx * s, hh = p.Ly * s;
        h += `<rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${hh - 6}" fill="${r.ok ? (r.pend ? 'rgba(241,102,46,.12)' : 'rgba(103,174,134,.18)') : 'rgba(124,22,20,.18)'}" stroke="${r.ok ? '#67ae86' : '#7c1614'}" stroke-width="1"/>`;
        const ed = (k, x1, y1, x2, y2) => { const t = p.edges[k].t; if (t === 'E') h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#065148" stroke-width="3"/>`; else if (t === 'L') h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#7c1614" stroke-width="2" stroke-dasharray="4 3"/>`; };
        ed('L', x + 3, y + 3, x + 3, y + hh - 3); ed('R', x + w - 3, y + 3, x + w - 3, y + hh - 3); ed('B', x + 3, y + 3, x + w - 3, y + 3); ed('T', x + 3, y + hh - 3, x + w - 3, y + hh - 3);
        const lines = [`${p.name} · ${r.tipo === 'macica' ? 'maciça' : r.tipo === 'tre1' ? 'treliçada 1D' : r.tipo === 'tre2' ? 'treliçada 2D' : r.tipo === 'prelaje' ? 'pré-laje' : 'alveolar'} h${fmt(r.h)}`];
        (r.dirs || []).forEach(d => { if (d.mp) lines.push(`${d.dd}: ${d.mp.txt}${d.mn ? ' · neg ' + d.mn.txt : ''}`); else if (d.tr) lines.push(`${d.dd}: ${d.tr.nome}${d.add ? ' + ' + d.add.txt : ''}`); });
        if (r.tipo === 'alveolar') lines.push(r.pend ? 'conferir catálogo' : 'catálogo ok');
        lines.forEach((t, i) => { h += `<text x="${x + w / 2}" y="${y + hh / 2 + (i - (lines.length - 1) / 2) * 13}" font-size="${i ? 10 : 11}" font-weight="${i ? 400 : 700}" text-anchor="middle" fill="#152826" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(t)}</text>`; });
      }
    }
    if (planMode === 'infl' || planMode === 'util') {
      const R = getCalc();
      if (planMode === 'infl') {
        const pal = ['#67ae86', '#f1662e', '#065148', '#e9b24c', '#7c1614', '#8fb5a8', '#b8461a', '#4a7fa8', '#a3a86b', '#c27ba0'];
        for (const inf of [R.infl[S.active]].filter(Boolean)) { const c = inf.cell * s; for (const [x, y, si] of inf.cells) h += `<rect x="${X(x) - c / 2}" y="${Y(y) - c / 2}" width="${c + .4}" height="${c + .4}" fill="${pal[si % pal.length]}" opacity=".32"/>`; }
      } else {
        const fl = (R.levels || []).find(L => L.f.id === S.active);
        if (fl) for (const r of fl.rows) {
          const p = r.p, l = p.l, ratio = r.fpkReq / (r.fpkEf || R.fpkAt(fl.i));
          const col = !r.ok ? '#7c1614' : ratio > 0.9 ? '#f1662e' : ratio > 0.6 ? '#e9b24c' : '#67ae86';
          const [ax, ay] = lineAt(l, p.a, 0), [bx, by] = lineAt(l, p.b, 0);
          h += `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="${col}" stroke-width="${Math.max(5, l.t * s * 1.1)}" stroke-linecap="butt" opacity=".9"/>`;
          const [mx, my] = lineAt(l, (p.a + p.b) / 2, 0);
          h += `<text x="${X(mx)}" y="${Y(my)}" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#fff" ${l.o === 'V' ? `transform="rotate(-90 ${X(mx)} ${Y(my)})"` : ''}>${Math.round(ratio * 100)}%${r.checks.some(c => c.arm) ? ' ◐' : ''}</text>`;
        }
      }
    }
  } else {
    const k = +planMode.slice(1);
    for (const l of RES.lines) {
      const c = l.courses[k]; if (!c) continue;
      const t = l.t;
      for (const p of c.pieces) {
        let rx, ry, rw, rh;
        if (l.o === 'H') { rx = l.x1 + p.x0; ry = l.y1 - t / 2; rw = p.x1 - p.x0; rh = t; }
        else { rx = l.x1 - t / 2; ry = l.y1 + p.x0; rw = t; rh = p.x1 - p.x0; }
        h += `<rect x="${X(rx)}" y="${Y(ry)}" width="${rw * s}" height="${rh * s}" fill="${pieceFill(p)}" stroke="#4a5650" stroke-width=".7"/>`;
        if (p.gc.length) holeCenters(p.x0, p.L).forEach((hc, i) => {
          if (!p.gc.includes(i)) return;
          const cw = Math.max(2, (p.L / p.cells - 5)) * s, ct = Math.max(2, t - 6) * s;
          const [px, py] = l.o === 'H' ? [X(l.x1 + hc) - cw / 2, Y(l.y1) - ct / 2] : [X(l.x1) - ct / 2, Y(l.y1 + hc) - cw / 2];
          h += `<rect x="${px}" y="${py}" width="${l.o === 'H' ? cw : ct}" height="${l.o === 'H' ? ct : cw}" fill="${GR}" opacity=".8"/>`;
        });
        const big = (p.x1 - p.x0) * s;
        if (big > 22 && t * s > 9 && !p.gc.length) {
          const cx = X(rx + rw / 2), cy = Y(ry + rh / 2), fs = Math.min(11, t * s * 0.62);
          h += `<text x="${cx}" y="${cy}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="${p.kind === 'comp' ? '#fff' : '#1f2d2a'}" ${l.o === 'V' ? `transform="rotate(-90 ${cx} ${cy})"` : ''}>${fmt(p.L)}</text>`;
        }
      }
    }
    if (selWall) { const w = wallById(selWall); if (w) { const [rx, ry, rw, rh] = wallRect(w); h += `<rect x="${X(rx) - 3}" y="${Y(ry) - 3}" width="${rw * s + 6}" height="${rh * s + 6}" fill="none" stroke="#f1662e" stroke-width="1.5" stroke-dasharray="5 3"/>`; } }
  }
  // aberturas
  for (const o of S.openings) {
    const w = wallById(o.wallId); if (!w) continue;
    const t = w.t || C.t, on = isSel('op', o.id), hz = orient(w) === 'H';
    const a0 = (hz ? w.x1 : w.y1) + o.pos, a1 = a0 + o.w;
    const sc = on ? '#f1662e' : null;
    if (walls) {
      if (hz) {
        h += `<rect x="${X(a0)}" y="${Y(w.y1 - t / 2)}" width="${o.w * s}" height="${t * s}" fill="#eef0e8" stroke="${sc || '#4f5f58'}" stroke-width="${on ? 1.8 : .8}"/>`;
        h += o.type === 'porta' ? `<path d="M${X(a0)} ${Y(w.y1 + t / 2)}v${o.w * s}A${o.w * s} ${o.w * s} 0 0 0 ${X(a1)} ${Y(w.y1 + t / 2)}" fill="none" stroke="${sc || '#3f4d49'}" stroke-width=".9"/>`
                                : `<path d="M${X(a0)} ${Y(w.y1 - t / 6)}H${X(a1)}M${X(a0)} ${Y(w.y1 + t / 6)}H${X(a1)}" stroke="${sc || GR}" stroke-width="1"/>`;
      } else {
        h += `<rect x="${X(w.x1 - t / 2)}" y="${Y(a0)}" width="${t * s}" height="${o.w * s}" fill="#eef0e8" stroke="${sc || '#4f5f58'}" stroke-width="${on ? 1.8 : .8}"/>`;
        h += o.type === 'porta' ? `<path d="M${X(w.x1 - t / 2)} ${Y(a0)}h${-o.w * s}A${o.w * s} ${o.w * s} 0 0 0 ${X(w.x1 - t / 2)} ${Y(a1)}" fill="none" stroke="${sc || '#3f4d49'}" stroke-width=".9"/>`
                                : `<path d="M${X(w.x1 - t / 6)} ${Y(a0)}V${Y(a1)}M${X(w.x1 + t / 6)} ${Y(a0)}V${Y(a1)}" stroke="${sc || GR}" stroke-width="1"/>`;
      }
    } else if (on) {
      h += hz ? `<rect x="${X(a0)}" y="${Y(w.y1 - t / 2) - 4}" width="${o.w * s}" height="${t * s + 8}" fill="none" stroke="#f1662e" stroke-width="1.5"/>`
              : `<rect x="${X(w.x1 - t / 2) - 4}" y="${Y(a0)}" width="${t * s + 8}" height="${o.w * s}" fill="none" stroke="#f1662e" stroke-width="1.5"/>`;
    }
  }
  // vigas aéreas
  for (const bm of S.beams) {
    const on = isSel('beam', bm.id), hz = bm.y1 === bm.y2, b2 = bm.b / 2;
    const col = on ? '#f1662e' : AR;
    if (hz) h += `<path d="M${X(Math.min(bm.x1, bm.x2))} ${Y(bm.y1 - b2)}H${X(Math.max(bm.x1, bm.x2))}M${X(Math.min(bm.x1, bm.x2))} ${Y(bm.y1 + b2)}H${X(Math.max(bm.x1, bm.x2))}" stroke="${col}" stroke-width="${on ? 1.8 : 1.2}" stroke-dasharray="8 4"/>`;
    else h += `<path d="M${X(bm.x1 - b2)} ${Y(Math.min(bm.y1, bm.y2))}V${Y(Math.max(bm.y1, bm.y2))}M${X(bm.x1 + b2)} ${Y(Math.min(bm.y1, bm.y2))}V${Y(Math.max(bm.y1, bm.y2))}" stroke="${col}" stroke-width="${on ? 1.8 : 1.2}" stroke-dasharray="8 4"/>`;
    const cx = X((bm.x1 + bm.x2) / 2), cy = Y((bm.y1 + bm.y2) / 2);
    h += `<text x="${cx + (hz ? 0 : 10)}" y="${cy + (hz ? -b2 * s - 6 : 0)}" font-size="10.5" font-weight="700" text-anchor="${hz ? 'middle' : 'start'}" dominant-baseline="central" fill="${col}" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(bm.name)} ${fmt(bm.b)}×${fmt(bm.h)}</text>`;
  }
  // graute: pontos e faixas
  for (const l of RES.lines) {
    for (const f of l.faixas) {
      const [ax, ay] = lineAt(l, Math.max(f.a, -l.t / 2), 0), [bx, by] = lineAt(l, Math.min(f.b, l.L + l.t / 2), 0);
      const on = isSel('grout', f.id);
      h += `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="${on ? '#f1662e' : GR}" stroke-opacity=".45" stroke-width="${Math.max(4, l.t * s * .7)}"/>`;
    }
    for (const p of l.pts) {
      const [px, py] = lineAt(l, p.d, 0), on = p.manual && isSel('grout', p.id);
      if (p.manual) h += `<circle cx="${X(px)}" cy="${Y(py)}" r="${on ? 6 : 4.5}" fill="${on ? '#f1662e' : GR}" stroke="#fff" stroke-width="1.2"/><circle cx="${X(px)}" cy="${Y(py)}" r="1.4" fill="${AR}"/>`;
      else if (!p.dup) h += `<circle cx="${X(px)}" cy="${Y(py)}" r="3.2" fill="#fff" stroke="${GR}" stroke-width="1.4"/>`;
    }
  }
  // pilares
  const PCOL = {concreto:'#4a5650', metalico:'#2a3a4a', generico:'#7e8a80', bloco:'#9aa394'};
  for (const pl of S.pillars) {
    const r = pillarRect(pl), on = isSel('pillar', pl.id), x = X(r.x1), y = Y(r.y1), w = pl.bx * s, hh = pl.by * s;
    h += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${PCOL[pl.mat] || PCOL.generico}" stroke="${on ? '#f1662e' : '#152826'}" stroke-width="${on ? 2.2 : 1}"/>`;
    if (pl.mat === 'generico') h += `<path d="M${x} ${y}L${x + w} ${y + hh}M${x + w} ${y}L${x} ${y + hh}" stroke="#fff" stroke-width=".8"/>`;
    if (pl.mat === 'metalico') h += `<path d="M${x + w * .2} ${y + hh * .2}H${x + w * .8}M${x + w / 2} ${y + hh * .2}V${y + hh * .8}M${x + w * .2} ${y + hh * .8}H${x + w * .8}" stroke="#fff" stroke-width="1"/>`;
    h += `<text x="${x + w + 4}" y="${y - 3}" font-size="10.5" font-weight="700" fill="${on ? '#f1662e' : '#152826'}" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(pl.name)} ${fmt(pl.bx)}×${fmt(pl.by)}</text>`;
  }
  // nomes de paredes
  for (const w of S.walls) {
    const hz = orient(w) === 'H', t = w.t || C.t;
    const cx = X((w.x1 + w.x2) / 2) + (hz ? 0 : -(t / 2) * s - 10), cy = Y((w.y1 + w.y2) / 2) + (hz ? -(t / 2) * s - 8 : 0);
    h += `<text x="${cx}" y="${cy}" font-size="11" font-weight="700" text-anchor="${hz ? 'middle' : 'end'}" dominant-baseline="central" fill="${w.kind === 'vedacao' ? AR : '#1f2d2a'}" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(w.name)}${w.kind === 'vedacao' ? ' (ved.)' : ''}</text>`;
  }
  if (fundMode) h += planFund(X, Y, s);
  // nós e pré-visualização
  if (tool === 'wall' || tool === 'ved' || tool === 'viga') {
    const pts = new Set(); S.walls.forEach(w => { pts.add(w.x1 + ',' + w.y1); pts.add(w.x2 + ',' + w.y2); });
    pts.forEach(p => { const [x, y] = p.split(',').map(Number); h += `<circle cx="${X(x)}" cy="${Y(y)}" r="3" fill="#fff" stroke="#f1662e"/>`; });
  }
  if (draw && draw.cur) {
    const a = draw, b = draw.cur;
    if (tool === 'laje' || tool === 'escada' || tool === 'fradier') {
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), hh = Math.abs(b.y - a.y);
      h += `<rect x="${X(x0)}" y="${Y(y0)}" width="${w * s}" height="${hh * s}" fill="rgba(241,102,46,.12)" stroke="#f1662e" stroke-width="1.2" stroke-dasharray="5 3"/>`;
      h += `<text x="${X(x0 + w / 2)}" y="${Y(y0 + hh / 2)}" font-size="12" text-anchor="middle" fill="#f1662e" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${fmt(w)} × ${fmt(hh)} cm</text>`;
    } else {
      const tw = tool === 'viga' ? 14 : tool === 'fbald' ? S.fund.bB : C.t;
      h += `<line x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(b.x)}" y2="${Y(b.y)}" stroke="#f1662e" stroke-width="${Math.max(2, tw * s)}" stroke-opacity=".3"/>`;
      h += `<line x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(b.x)}" y2="${Y(b.y)}" stroke="#f1662e" stroke-width="1.2" ${tool === 'viga' ? 'stroke-dasharray="8 4"' : ''}/>`;
      const L = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      h += `<text x="${X((a.x + b.x) / 2) + 8}" y="${Y((a.y + b.y) / 2) - 10}" font-size="12" fill="#f1662e" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${fmt(L)} cm</text>`;
    }
    h += `<circle cx="${X(a.x)}" cy="${Y(a.y)}" r="3.5" fill="#f1662e"/>`;
  }
  if (hover && hover.snap && ['wall','ved','viga','laje','escada','fbald','fradier','fbloco','fsapata'].includes(tool)) h += `<circle cx="${X(hover.snap.x)}" cy="${Y(hover.snap.y)}" r="4.5" fill="none" stroke="#f1662e" stroke-width="1.4"/>`;
  planEl.innerHTML = h;
  planEl.classList.toggle('sel', tool === 'select');
}

function fitView(){
  const r = planEl.getBoundingClientRect(); if (!r.width) return;
  const xs = [], ys = [];
  S.walls.forEach(w => { xs.push(w.x1, w.x2); ys.push(w.y1, w.y2); });
  S.slabs.concat(S.stairs).forEach(w => { xs.push(w.x1, w.x2); ys.push(w.y1, w.y2); });
  S.pillars.forEach(p => { xs.push(p.x); ys.push(p.y); });
  if (!xs.length) { view = {s:1, ox:80, oy:80}; renderPlan(); return; }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = 70, bottom = 40;
  const s = Math.min((r.width - 2 * pad) / Math.max(50, x1 - x0), (r.height - 2 * pad - bottom) / Math.max(50, y1 - y0));
  view.s = Math.max(0.15, Math.min(6, s));
  view.ox = (r.width - (x1 - x0) * view.s) / 2 - x0 * view.s;
  view.oy = (r.height - bottom - (y1 - y0) * view.s) / 2 - y0 * view.s;
  renderPlan();
}
function snapPoint(wx, wy){
  const tol = 12 / view.s; let best = null, bd = tol;
  const fb = S.floors[floorIdx() - 1];
  S.walls.concat(fb ? fb.walls : []).forEach(w => [[w.x1, w.y1], [w.x2, w.y2]].forEach(([x, y]) => { const d = Math.hypot(x - wx, y - wy); if (d < bd) { bd = d; best = {x, y}; } }));
  if (best) return best;
  const g = S.config.grid || 5;
  return {x:Math.round(wx / g) * g, y:Math.round(wy / g) * g};
}
const ortho = (a, p) => Math.abs(p.x - a.x) >= Math.abs(p.y - a.y) ? {x:p.x, y:a.y} : {x:a.x, y:p.y};
function nearestWall(wx, wy, extra){
  let best = null, bd = Infinity;
  for (const w of S.walls) {
    const t = w.t || S.config.t, hz = orient(w) === 'H';
    const u = hz ? Math.max(w.x1, Math.min(w.x2, wx)) : w.x1, v = hz ? w.y1 : Math.max(w.y1, Math.min(w.y2, wy));
    const d = Math.hypot(wx - u, wy - v);
    if (d <= t / 2 + (extra ?? 6) / view.s && d < bd) { bd = d; best = w; }
  }
  return best;
}
const along = (w, wx, wy) => orient(w) === 'H' ? wx - w.x1 : wy - w.y1;
function hitTest(wx, wy){
  if (fundMode) return fundHit(wx, wy);
  const tol = 7 / view.s, C = S.config;
  for (const pl of S.pillars) { const r = pillarRect(pl); if (wx >= r.x1 - tol && wx <= r.x2 + tol && wy >= r.y1 - tol && wy <= r.y2 + tol) return {type:'pillar', id:pl.id}; }
  for (const g of S.grout) {
    const w = wallById(g.wallId); if (!w) continue;
    const hz = orient(w) === 'H';
    if (g.type === 'ponto') { const px = hz ? w.x1 + g.pos : w.x1, py = hz ? w.y1 : w.y1 + g.pos; if (Math.hypot(px - wx, py - wy) < tol) return {type:'grout', id:g.id}; }
  }
  for (const o of S.openings) {
    const w = wallById(o.wallId); if (!w) continue;
    const t = w.t || C.t, a = along(w, wx, wy), b = orient(w) === 'H' ? Math.abs(wy - w.y1) : Math.abs(wx - w.x1);
    if (a >= o.pos && a <= o.pos + o.w && b <= t / 2 + 4 / view.s) return {type:'op', id:o.id};
  }
  for (const bm of S.beams) {
    const hz = bm.y1 === bm.y2, a0 = hz ? Math.min(bm.x1, bm.x2) : Math.min(bm.y1, bm.y2), a1 = hz ? Math.max(bm.x1, bm.x2) : Math.max(bm.y1, bm.y2);
    const a = hz ? wx : wy, b = hz ? Math.abs(wy - bm.y1) : Math.abs(wx - bm.x1);
    if (a >= a0 && a <= a1 && b <= bm.b / 2 + tol) return {type:'beam', id:bm.id};
  }
  for (const g of S.grout) if (g.type === 'faixa') {
    const w = wallById(g.wallId); if (!w) continue;
    const a = along(w, wx, wy), b = orient(w) === 'H' ? Math.abs(wy - w.y1) : Math.abs(wx - w.x1);
    if (a >= g.pos && a <= g.pos + g.len && b <= (w.t || C.t) / 2) { const ww = nearestWall(wx, wy); if (ww && ww.id === w.id) return {type:'grout', id:g.id}; }
  }
  const w = nearestWall(wx, wy); if (w) return {type:'wall', id:w.id};
  for (const st of S.stairs) if (inRect(normRect({...st}), wx, wy)) return {type:'stair', id:st.id};
  const sl = S.slabs.filter(s => inRect(s, wx, wy)).sort((a, b) => (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1))[0];
  return sl ? {type:'slab', id:sl.id} : null;
}

let ptr = null;
planEl.addEventListener('contextmenu', e => { e.preventDefault(); if (draw) { draw = null; renderPlan(); } });
planEl.addEventListener('pointerdown', e => {
  planEl.setPointerCapture(e.pointerId);
  ptr = {x:e.clientX, y:e.clientY, ox:view.ox, oy:view.oy, moved:false, btn:e.button,
         pan: e.button === 1 || (e.button === 0 && tool === 'select' && !hitTest(...S2W(e.offsetX, e.offsetY)))};
});
planEl.addEventListener('pointermove', e => {
  const [wx, wy] = S2W(e.offsetX, e.offsetY);
  $('#xy').textContent = `x ${fmt(wx)} · y ${fmt(wy)} cm`;
  if (ptr) {
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) ptr.moved = true;
    if (ptr.pan && ptr.moved) { view.ox = ptr.ox + dx; view.oy = ptr.oy + dy; renderPlan(); return; }
  }
  if (['wall','ved','viga','laje','escada','fbald','fradier','fbloco','fsapata'].includes(tool)) {
    const p = snapPoint(wx, wy);
    const rect = tool === 'laje' || tool === 'escada' || tool === 'fradier' || tool === 'fbloco' || tool === 'fsapata';
    hover = {snap: draw && !rect ? ortho(draw, p) : p};
    if (draw) draw.cur = hover.snap;
    renderPlan();
  } else {
    const w = nearestWall(wx, wy), id = w ? w.id : null;
    if ((hover && hover.id) !== id) { hover = {id}; if (planMode === 'walls') renderPlan(); }
  }
});
planEl.addEventListener('pointerup', e => {
  const p = ptr; ptr = null;
  if (!p || p.moved || p.btn !== 0) return;
  clickPlan(...S2W(e.offsetX, e.offsetY));
});
planEl.addEventListener('dblclick', () => { if (draw) { draw = null; renderPlan(); } });
planEl.addEventListener('wheel', e => {
  e.preventDefault();
  const s2 = Math.max(0.1, Math.min(8, view.s * Math.exp(-e.deltaY * 0.0015)));
  const [wx, wy] = S2W(e.offsetX, e.offsetY);
  view.s = s2; view.ox = e.offsetX - wx * s2; view.oy = e.offsetY - wy * s2; renderPlan();
}, {passive:false});

function clickPlan(wx, wy){
  const C = S.config;
  if (tool === 'select') { sel = hitTest(wx, wy); renderPlan(); renderSide(); return; }
  if (fundMode) { fundClick(wx, wy); return; }
  if (tool === 'wall' || tool === 'ved') {
    const p = snapPoint(wx, wy);
    if (!draw) { draw = {x:p.x, y:p.y, cur:p}; renderPlan(); return; }
    const q = ortho(draw, p); if (q.x === draw.x && q.y === draw.y) return;
    const nw = normWall({id:uid(), name:nextName(S.walls, 'P'), x1:draw.x, y1:draw.y, x2:q.x, y2:q.y, kind: tool === 'ved' ? 'vedacao' : 'estrutural', t:null, h:null, ...(nvAt() ? {h:nvAt().z, nv:nivel} : {})});
    commit(() => { S.walls.push(nw); sel = {type:'wall', id:nw.id}; });
    draw = {x:q.x, y:q.y, cur:q}; renderPlan(); return;
  }
  if (tool === 'viga') {
    const p = snapPoint(wx, wy);
    if (!draw) { draw = {x:p.x, y:p.y, cur:p}; renderPlan(); return; }
    const q = ortho(draw, p); if (q.x === draw.x && q.y === draw.y) return;
    const bm = {id:uid(), name:nextName(S.beams, 'V'), x1:draw.x, y1:draw.y, x2:q.x, y2:q.y, b:C.t, h:snapMod(40, C.bh + C.joint), top:null, cargas:[], ...(nvAt() ? {top:nvAt().z, nv:nivel} : {})};
    commit(() => { S.beams.push(bm); sel = {type:'beam', id:bm.id}; });
    draw = null; setTool('select'); return;
  }
  if (tool === 'laje' || tool === 'escada') {
    const p = snapPoint(wx, wy);
    if (!draw) { draw = {x:p.x, y:p.y, cur:p}; renderPlan(); return; }
    if (p.x === draw.x || p.y === draw.y) { toast('Clique no canto oposto do retângulo'); return; }
    const r = normRect({x1:draw.x, y1:draw.y, x2:p.x, y2:p.y});
    if (tool === 'laje') {
      const sl = nvAt() ? {id:uid(), name:nextName(S.slabs, 'LP'), ...r, esp:10, level:nvAt().z, nv:nivel, uso:'corr'} : {id:uid(), name:nextName(S.slabs, 'L'), ...r, esp:10, level:C.wallH};
      commit(() => { S.slabs.push(sl); sel = {type:'slab', id:sl.id}; });
    } else {
      const dir = (r.x2 - r.x1) >= (r.y2 - r.y1) ? '+x' : '+y';
      const st = {id:uid(), name:nextName(S.stairs, 'E'), ...r, dir, base:0, top:C.wallH + 10, esp:12, ...(nvAt() ? {top:nvAt().z + 10, nv:nivel} : {})};
      commit(() => { S.stairs.push(st); sel = {type:'stair', id:st.id}; });
    }
    draw = null; setTool('select'); return;
  }
  if (tool === 'pilar') {
    let p = snapPoint(wx, wy);
    const w = nearestWall(wx, wy, 10), t = (w && w.t) || C.t, M = moduleOf(C);
    let bx = t, by = t;
    const atEnd = w && ((p.x === w.x1 && p.y === w.y1) || (p.x === w.x2 && p.y === w.y2));
    if (w && !atEnd) {
      // no meio de uma parede: pilar t × (t + M), faces na malha de juntas
      const hz = orient(w) === 'H', L = t + M, a = along(w, wx, wy);
      const c = snapMod(a - M / 2, M) + M / 2;
      p = hz ? {x:w.x1 + c, y:w.y1} : {x:w.x1, y:w.y1 + c};
      if (hz) bx = L; else by = L;
    }
    const pl = {id:uid(), name:nextName(S.pillars, 'PL'), x:p.x, y:p.y, bx, by, mat:'concreto', base:0, top:null};
    commit(() => { S.pillars.push(pl); sel = {type:'pillar', id:pl.id}; });
    return;
  }
  if (tool === 'porta' || tool === 'janela' || tool === 'graute') {
    const w = nearestWall(wx, wy, 10);
    if (!w) { toast('Clique sobre uma parede'); return; }
    if (tool === 'graute') addGrout(w, 'ponto', along(w, wx, wy));
    else addOpening(w, tool, along(w, wx, wy));
  }
}
function addOpening(w, type, at){
  const C = S.config, M = moduleOf(C), ch = C.bh + C.joint, t = w.t || C.t;
  const even = !C.blocks.some(b => b.active && b.kind === 'especial');
  const wv = snapMod(type === 'porta' ? 90 : 120, even ? 2 * M : M) + C.joint;
  let pos = snapMod((at ?? wlen(w) / 2) - wv / 2 - t / 2, M) + t / 2;
  pos = Math.max(t / 2, Math.min(pos, wlen(w) - wv - t / 2));
  const o = {id:uid(), wallId:w.id, type, pos, w:wv, sill: type === 'porta' ? 0 : snapMod(100, ch), h: type === 'porta' ? snapMod(212, ch) : snapMod(212, ch) - snapMod(100, ch)};
  commit(() => { S.openings.push(o); sel = {type:'op', id:o.id}; });
}
function addGrout(w, type, at){
  const C = S.config, M = moduleOf(C), L = wlen(w);
  const g = type === 'ponto'
    ? {id:uid(), wallId:w.id, type, pos:Math.max(0, Math.min(L, snapMod(at ?? L / 2, M))), bar:C.barra}
    : {id:uid(), wallId:w.id, type, pos:Math.max(0, snapMod((at ?? L / 2) - M * 2, M)), len:M * 4, y0:0, y1:3 * (C.bh + C.joint)};
  commit(() => { S.grout.push(g); sel = {type:'grout', id:g.id}; });
}

/* ------------------------------ painel lateral ------------------------------ */
const inp = (lab, attr, val, type, ph) => `<label>${lab}<input ${type ? `type="${type}" step="any"` : ''} ${attr} value="${val ?? ''}" ${ph != null ? `placeholder="${esc(ph)}"` : ''}></label>`;
const kv = rows => `<div class="kv">${rows.map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('')}</div>`;
const coordsForm = (o, f) => `<div class="row2">${inp('X inicial (cm)', `data-${f}="x1"`, o.x1, 'number')}${inp('Y inicial (cm)', `data-${f}="y1"`, o.y1, 'number')}</div><div class="row2">${inp('X final (cm)', `data-${f}="x2"`, o.x2, 'number')}${inp('Y final (cm)', `data-${f}="y2"`, o.y2, 'number')}</div>`;

function renderSide(){
  const el = $('#side'); let h = '';
  if (fundMode) { renderSideFund(el); return; }
  const C = S.config, ch = C.bh + C.joint;
  if (sel && !byId(coll(sel.type) || [], sel.id)) sel = null;
  const T = sel && sel.type, obj = sel && byId(coll(sel.type), sel.id);
  if (T === 'wall') {
    const w = obj, ops = S.openings.filter(o => o.wallId === w.id).sort((a, b) => a.pos - b.pos);
    const grs = S.grout.filter(g => g.wallId === w.id).sort((a, b) => a.pos - b.pos);
    const l = lineOfWall(w.id), ved = w.kind === 'vedacao';
    h += `<span class="tag">Parede ${ved ? 'de vedação' : 'estrutural'}</span><h3>${esc(w.name)}</h3>
    <div class="form">
      <div class="row2">${inp('Nome', 'data-w="name"', esc(w.name))}<label>Tipo<select data-w="kind"><option value="estrutural" ${!ved ? 'selected' : ''}>Estrutural</option><option value="vedacao" ${ved ? 'selected' : ''}>Vedação</option></select></label></div>
      <div class="row2">${inp('Espessura (cm)', 'data-w="t"', w.t, 'number', fmt(C.t) + ' (padrão)')}${inp(ved ? 'Topo de referência (cm)' : 'Respaldo (cm)', 'data-w="h"', w.h, 'number', l ? fmt(ved ? l.ref : l.top) + ' (auto)' : 'auto')}</div>
      ${coordsForm(w, 'w')}
      ${nvSelect(w, 'wall')}
      <div class="row2">${ved ? '<span></span>' : `<label>Viga de concreto no respaldo<select data-wc="vr"><option value="0" ${!+w.vr ? 'selected' : ''}>Não (cinta de blocos)</option><option value="1" ${+w.vr === 1 ? 'selected' : ''}>Sim · 1 fiada</option><option value="2" ${+w.vr === 2 ? 'selected' : ''}>Sim · 2 fiadas</option></select></label>`}
      <label>Vigas intermediárias (fiadas)<input data-wc="vi" value="${esc(w.vi || '')}" placeholder="ex.: 12 ou 6, 12"></label></div>
      ${ved ? '' : `<label>Fiadas de canaleta (cinta) lançadas<input data-wc="cf" value="${esc(w.cf || '')}" placeholder="ex.: 7 ou 4, 10${C.canalCada ? ` — além das a cada ${C.canalCada}` : ''}"></label>`}
      <div class="btns" style="margin-top:0">${l && l.ops.length ? `<button class="btn" data-wcv>Viga na fiada das vergas (${Math.max(...l.ops.map(o => o.kVerga)) + 1})</button>` : ''}${ved ? '' : `<button class="btn" data-wcall>Respaldo de concreto em todas as estruturais</button>`}</div>
    </div>`;
    if (l && l.cbeams.length) h += `<div class="chk ok" style="margin:8px 0">${l.cbeams.map(b => `<b>${esc(b.name)}</b> ${fmt(l.t)}×${fmt(b.y1 - b.y0)} cm, de ${fmt(b.y0)} a ${fmt(b.y1)} cm${b.ops.length ? ` · verga de ${b.ops.length} vão(s)` : ''}`).join('<br>')}</div>`;
    if (l) h += kv([
      ['Eixo', `${fmt(wlen(w))} cm · ${orient(w) === 'H' ? 'horizontal' : 'vertical'}`],
      [ved ? 'Topo da alvenaria' : 'Respaldo', `${fmt(l.top)} cm (${esc(l.topSrc)})`],
      ['Fiadas', `${l.nC}${l.ajuste ? (l.ajusteBlocos ? ` + fiada de compensação com ${esc(l.ajusteBlocos.name)}` : ` + complemento ${fmt(l.ajuste)} cm`) : ''}${l.ajusteViga ? ` (complemento de ${fmt(l.ajusteViga)} cm absorvido pela viga)` : ''}`],
      ...(ved ? [['Encunhamento', `${fmt(l.gap)} cm`], ['Telas de ligação', l.telas]] : [['Última fiada', +w.vr ? 'viga de concreto' : C.respaldo ? 'cinta (bloco J / canaleta U)' : 'bloco comum'], ['Graute', `${fmt(l.grautL)} L`], ['Armadura vertical', `${fmt(l.acoM)} m`]]),
      ...(l.ids.length > 1 ? [['Paginada com', esc(l.label)]] : [])
    ]);
    h += `<h4>Aberturas (${ops.length})</h4><div class="list">`;
    ops.forEach(o => { const lo = l && l.ops.find(x => x.id === o.id); h += `<div class="li" data-sel="op:${o.id}"><span>${o.type === 'porta' ? 'Porta' : 'Janela'} ${fmt(o.w)}×${fmt(o.h)}</span><span class="m">x ${fmt(o.pos)} · peit. ${fmt(o.sill)}${lo && lo.issues.length ? ' ⚠' : ''}</span></div>`; });
    if (!ops.length) h += `<div class="ro">Nenhuma abertura.</div>`;
    h += `</div><div class="btns"><button class="btn" data-add="porta">+ Porta</button><button class="btn" data-add="janela">+ Janela</button></div>`;
    h += `<h4>Graute (${grs.length} lançados${l && !ved && C.autoGraute ? ` + ${l.pts.filter(p => !p.manual).length} automáticos` : ''})</h4><div class="list">`;
    grs.forEach(g => { h += `<div class="li" data-sel="grout:${g.id}"><span>${g.type === 'ponto' ? 'Ponto · ' + esc(g.bar || '') : 'Faixa'}</span><span class="m">${g.type === 'ponto' ? 'x ' + fmt(g.pos) : `x ${fmt(g.pos)}–${fmt(g.pos + g.len)} · h ${fmt(g.y0)}–${fmt(g.y1)}`}</span></div>`; });
    h += `</div><div class="btns"><button class="btn" data-addg="ponto">+ Ponto de graute</button><button class="btn" data-addg="faixa">+ Faixa de graute</button></div>
    <div class="btns"><button class="btn" data-goelev="${w.id}">Ver elevação</button><button class="btn danger" data-del>Excluir parede</button></div>`;
  } else if (T === 'op') {
    const o = obj, w = wallById(o.wallId), l = lineOfWall(w.id), lo = l && l.ops.find(x => x.id === o.id);
    const iss = lo ? lo.issues : [];
    const k0 = Math.floor(o.sill / ch + 1e-9) + 1, k1 = Math.ceil((o.sill + o.h) / ch - 1e-9);
    h += `<span class="tag">${o.type === 'porta' ? 'Porta' : 'Janela'} · ${esc(w.name)}</span><h3>${fmt(o.w)} × ${fmt(o.h)} cm</h3>
    <div class="form">
      <label>Tipo<select data-o="type"><option value="porta" ${o.type === 'porta' ? 'selected' : ''}>Porta</option><option value="janela" ${o.type === 'janela' ? 'selected' : ''}>Janela</option></select></label>
      <div class="row2">${inp('Início no eixo (cm)', 'data-o="pos"', o.pos, 'number')}${inp('Largura do vão (cm)', 'data-o="w"', o.w, 'number')}</div>
      <div class="row2">${inp('Peitoril (cm)', 'data-o="sill"', o.sill, 'number')}${inp('Altura do vão (cm)', 'data-o="h"', o.h, 'number')}</div>
      <div class="ro">Início medido a partir do eixo do nó inicial da parede (${orient(w) === 'H' ? 'esquerda' : 'topo'}). Corta as fiadas ${k0} a ${k1}; verga na fiada ${lo ? lo.kVerga + 1 : '—'}${lo && lo.kContra >= 0 ? `; contraverga na fiada ${lo.kContra + 1}` : ''}.</div>
    </div>
    ${iss.length ? `<div class="chk warn">${iss.map(esc).join('<br>')}</div>` : `<div class="chk ok">Vão modular: fecha com blocos inteiros, sem cortes.</div>`}
    <h4>Verga</h4><div class="form"><div class="row2">
      <label>Tipo<select data-ov="verga"><option value="auto" ${!o.verga || o.verga === 'auto' ? 'selected' : ''}>Automático</option><option value="alvenaria" ${o.verga === 'alvenaria' ? 'selected' : ''}>Alvenaria (canaleta)</option><option value="concreto" ${o.verga === 'concreto' ? 'selected' : ''}>Concreto pré-moldado</option></select></label>
      <label>Fiadas<select data-ov="vergaN">${[1, 2, 3, 4].map(n => `<option value="${n}" ${(o.vergaN || 1) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div></div>
    ${(() => { try { const v = getCalc().vergas.find(x => x.o.id === o.id); if (!v) return ''; const r = v.rec, b = r.r.ok ? r.r : r.alt.ok ? r.alt : null;
      return v.o.verga === 'concreto' ? `<div class="ro">Verga de concreto: M_d = ${fmt(r.Md / 100)} kN·m, V_d = ${fmt(r.Vd)} kN (dimensionamento na etapa de concreto).</div>`
        : b ? `<div class="chk ${(o.vergaN || 1) < v.nSug ? 'warn' : 'ok'}">Cálculo: ${r.n} fiada(s) com ${esc(b.sol.txt)} (M_d = ${fmt(r.Md / 100)} kN·m).${(o.vergaN || 1) < v.nSug ? ' Ajuste a paginação para ' + v.nSug + ' fiadas.' : ''}</div>`
        : `<div class="chk warn">A verga em alvenaria não atende: use concreto.</div>`; } catch (e) { return ''; } })()}
    <div class="btns">${iss.length ? `<button class="btn pri" data-snapop>Ajustar à modulação</button>` : ''}<button class="btn" data-sel="wall:${w.id}">← ${esc(w.name)}</button><button class="btn danger" data-del>Excluir</button></div>`;
  } else if (T === 'slab') {
    const sl = obj, sup = RES.lines.filter(l => l.sup.some(x => x.s.id === sl.id));
    h += `<span class="tag">Laje</span><h3>${esc(sl.name)}</h3><div class="form">
      ${inp('Nome', 'data-s="name"', esc(sl.name))}
      <div class="row2">${inp('Espessura (cm)', 'data-s="esp"', sl.esp, 'number')}${inp('Nível do respaldo (cm)', 'data-s="level"', sl.level, 'number')}</div>
      ${nvSelect(sl, 'slab')}
      ${coordsForm(sl, 's')}</div>
      <h4>Cargas da laje</h4><div class="form">
      <div class="row2"><label>Tipo<select data-s="tipo">${[['macica', 'Maciça de concreto armado'], ['tre1', 'Treliçada unidirecional (1D)'], ['tre2', 'Treliçada bidirecional (2D)'], ['prelaje', 'Pré-laje (painel treliçado)'], ['alveolar', 'Painel alveolar protendido']].map(([v, l]) => `<option value="${v}" ${(sl.tipo || 'macica') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Armação<select data-s="dir"><option value="bi" ${!sl.dir || sl.dir === 'bi' ? 'selected' : ''}>Em cruz (4 bordas)</option><option value="x" ${sl.dir === 'x' ? 'selected' : ''}>Unidirecional — vence em X</option><option value="y" ${sl.dir === 'y' ? 'selected' : ''}>Unidirecional — vence em Y</option></select></label></div>
      ${sl.tipo === 'tre1' || sl.tipo === 'tre2' ? `<div class="row2">${inp('Capa (cm)', 'data-s="capa"', sl.capa ?? 4, 'number')}${inp('Intereixo (cm)', 'data-s="ie"', sl.ie ?? 42, 'number')}</div><div class="row2">${inp('Nervura b_w (cm)', 'data-s="bw"', sl.bw ?? 9, 'number')}<label>Enchimento<select data-s="ench"><option value="eps" ${sl.ench !== 'ceramica' ? 'selected' : ''}>EPS</option><option value="ceramica" ${sl.ench === 'ceramica' ? 'selected' : ''}>Lajota cerâmica</option></select></label></div>${inp('Peso próprio (kN/m²)', 'data-s="pp"', sl.pp, 'number', fmt(slabPP({...sl, pp:null}, S.calc)) + ' (calculado)')}` : ''}
      ${sl.tipo === 'alveolar' ? `<div class="row2">${inp('Capa (cm)', 'data-s="capa"', sl.capa ?? 0, 'number')}${inp('Peso próprio do painel (kN/m²)', 'data-s="pp"', sl.pp, 'number', fmt(ALV_PP[sl.esp] ?? 0.155 * sl.esp) + ' (típico)')}</div>${inp('Capacidade do fabricante para o vão (kN/m² sobrepostos)', 'data-s="capAdm"', sl.capAdm, 'number', 'consultar catálogo')}` : ''}
      <label>Uso (sobrecarga NBR 6120)<select data-s="uso">${USOS.map(u => `<option value="${u.k}" ${(sl.uso || '') === u.k ? 'selected' : ''}>${u.lab}</option>`).join('')}</select></label>
      <div class="row2">${inp('Permanente adicional (kN/m²)', 'data-s="g"', sl.g, 'number', fmt(S.calc.gRev) + ' (padrão)')}${inp('Sobrecarga (kN/m²)', 'data-s="q"', sl.q, 'number', fmt(slabLoads({...sl, q:null}, S.calc).Q) + ' (pelo uso)')}</div>
      ${(() => { const ld = slabLoads(sl, S.calc); return kv([['Peso próprio', fmt(ld.pp) + ' kN/m²'], ['Permanente total g', fmt(ld.G) + ' kN/m²'], ['Variável q', fmt(ld.Q) + ' kN/m²'], ['Total p', fmt(ld.G + ld.Q) + ' kN/m²']]); })()}
      </div>
      ${kv([['Dimensões', `${fmt(sl.x2 - sl.x1)} × ${fmt(sl.y2 - sl.y1)} cm (eixos)`], ['Área', `${fmt((sl.x2 - sl.x1) * (sl.y2 - sl.y1) / 1e4)} m²`], ['Concreto', `${fmt((sl.x2 - sl.x1) * (sl.y2 - sl.y1) * sl.esp / 1e6)} m³`],
           ['Apoios', sup.filter(l => l.kind !== 'vedacao').map(l => esc(l.label)).join(', ') || '—']])}
      ${(() => { try { const K = getConc(); const ps = K.slabs.filter(r => r.p.sl.id === sl.id); if (!ps.length) return ''; return `<h4>Dimensionamento (NBR 6118)</h4><div class="list">${ps.map(r => `<div class="li" data-gotab="conc"><span>${esc(r.p.name)} · ${fmt(r.p.Lx / 100)}×${fmt(r.p.Ly / 100)} m</span><span class="m">${r.ok ? (r.pend ? '◐ conferir' : '✓') : '✗'} ${r.dirs && r.dirs[0] && r.dirs[0].mp ? esc(r.dirs[0].mp.txt) : r.dirs && r.dirs[0] && r.dirs[0].tr ? esc(r.dirs[0].tr.nome) : ''}</span></div>`).join('')}</div>`; } catch (e) { return ''; } })()}
      <div class="ro" style="margin-top:8px">O nível do respaldo é a face inferior da laje. As paredes estruturais sob a laje sobem até esse nível; a última fiada recebe bloco J onde a laje fica de um lado só e canaleta U onde há laje dos dois lados. Lajes mais baixas que o respaldo da parede (patamares, rebaixos) geram cinta intermediária.</div>
      <div class="btns"><button class="btn danger" data-del>Excluir laje</button></div>`;
  } else if (T === 'stair') {
    const st = obj, si = stairInfo(st, C), bl = 2 * si.espelho + si.piso;
    h += `<span class="tag">Escada</span><h3>${esc(st.name)}</h3><div class="form">
      <div class="row2">${inp('Nome', 'data-e="name"', esc(st.name))}<label>Sobe para<select data-e="dir">${[['+x','→ direita'],['-x','← esquerda'],['+y','↓ baixo (planta)'],['-y','↑ cima (planta)']].map(([v, l]) => `<option value="${v}" ${st.dir === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="row2">${inp('Nível de saída (cm)', 'data-e="base"', st.base, 'number')}${inp('Nível de chegada (cm)', 'data-e="top"', st.top, 'number')}</div>
      ${(() => { const Hf = RES.lines.length ? floorHeight(RES, C) : C.wallH + 10, lv = [[0, 'Piso do pavimento'], ...S.niveis.slice().sort((a, b) => a.z - b.z).map(n => [n.z + 10, n.name]), [Hf, 'Piso de cima']]; const sl = (k, v) => `<label>${k === 'base' ? 'Sai de' : 'Chega em'}<select data-elv="${k}"><option value="">— (valor digitado)</option>${lv.map(([z, nm]) => `<option value="${z}" ${Math.abs(v - z) < 0.5 ? 'selected' : ''}>${esc(nm)} (${fmt(z)})</option>`).join('')}</select></label>`; return `<div class="row2">${sl('base', st.base)}${sl('top', st.top)}</div>`; })()}
      ${inp('Espessura da laje da escada (cm)', 'data-e="esp"', st.esp, 'number')}
      ${coordsForm(st, 'e')}</div>
      ${kv([['Degraus', si.n], ['Espelho', `${fmt(si.espelho)} cm`], ['Piso', `${fmt(si.piso)} cm`], ['2e + p', `${fmt(bl)} cm`]])}
      ${bl < 63 || bl > 64.5 ? `<div class="chk warn">Fórmula de Blondel: 2e + p deveria ficar entre 63 e 64 cm. Ajuste o comprimento do lance ou os níveis.</div>` : `<div class="chk ok">Degraus confortáveis (Blondel).</div>`}
      <div class="ro" style="margin-top:8px">Paredes estruturais que coincidem com a borda de chegada ou de saída recebem fiada de canaleta no nível de apoio (nível − espessura).</div>
      <div class="btns"><button class="btn danger" data-del>Excluir escada</button></div>`;
  } else if (T === 'beam') {
    const bm = obj, info = RES.beams.find(b => b.bm.id === bm.id);
    h += `<span class="tag">Viga aérea</span><h3>${esc(bm.name)} ${fmt(bm.b)}×${fmt(bm.h)}</h3><div class="form">
      ${inp('Nome', 'data-b="name"', esc(bm.name))}
      <div class="row2">${inp('Largura b (cm)', 'data-b="b"', bm.b, 'number')}${inp('Altura h (cm)', 'data-b="h"', bm.h, 'number')}</div>
      ${inp('Topo da viga (cm)', 'data-b="top"', bm.top, 'number', info ? fmt(info.top) + ' (auto = respaldo dos apoios)' : '')}
      ${nvSelect(bm, 'beam')}
      ${coordsForm(bm, 'b')}</div>
      ${info ? kv([['Vão', `${fmt(wlen(bm))} cm`], ['Topo / fundo', `${fmt(info.top)} / ${fmt(info.bot)} cm`], ['Apoios', info.sup.map(esc).join(', ') || '<span style="color:#7c1614">nenhum</span>'], ['Coxim', `${C.coximF} fiada(s) × ${fmt(C.coximL)} cm grauteados`]]) : ''}
      <h4>Cargas manuais (características)</h4>
      <div class="ro">Posição medida a partir da extremidade ${bm.y1 === bm.y2 ? 'esquerda' : 'superior'} da viga. Somam-se à laje, ao peso próprio e às paredes de cima.</div>
      <table class="ct bct" style="margin-top:6px"><thead><tr><th>Tipo</th><th>g</th><th>q</th><th>de (cm)</th><th>até</th><th></th></tr></thead><tbody>
      ${(bm.cargas || []).map((c, i) => `<tr><td><select data-bc="${i}:tipo"><option value="dist" ${c.tipo !== 'conc' ? 'selected' : ''}>kN/m</option><option value="conc" ${c.tipo === 'conc' ? 'selected' : ''}>kN</option></select></td>
        <td><input data-bc="${i}:g" value="${c.g ?? 0}" ></td><td><input data-bc="${i}:q" value="${c.q ?? 0}" ></td>
        <td><input data-bc="${i}:a" value="${c.a ?? 0}" ></td><td>${c.tipo === 'conc' ? '—' : `<input data-bc="${i}:b" value="${c.b ?? ''}" placeholder="fim" >`}</td><td><button class="btn danger" data-bcdel="${i}">×</button></td></tr>`).join('') || '<tr><td colspan="6">nenhuma</td></tr>'}
      </tbody></table>
      <div class="btns"><button class="btn" data-bcadd="dist">+ Distribuída</button><button class="btn" data-bcadd="conc">+ Concentrada</button></div>
      ${(() => { try { const r = getConc().beams.find(x => x.br.bm.id === bm.id); if (!r) return ''; return `<h4>Dimensionamento (NBR 6118)</h4>${kv([['M_d / V_d', `${fmt(r.Md / 100)} kN·m / ${fmt(r.Vd)} kN`], ['Armadura', r.bars ? esc(r.bars.txt) : '—'], ['Estribos', r.est ? esc(r.est.txt) : '—'], ['Flecha', `${fmt(r.fle.ainf * 10)} mm`], ['Paredes em cima', r.br.walls.length ? esc(r.br.walls.join(', ')) : '—']])}<div class="chk ${r.ok ? 'ok' : 'warn'}">${r.ok ? 'Atende' : esc(r.checks.filter(c => !c.ok).map(c => c.k + ': ' + c.txt).join(' · '))}</div>`; } catch (e) { return ''; } })()}
      <div class="ro" style="margin-top:8px">As extremidades devem cair sobre o eixo de uma parede. Em cada apoio a parede recebe um nicho do tamanho da viga e, abaixo dele, um coxim de blocos grauteados.</div>
      <div class="btns"><button class="btn danger" data-del>Excluir viga</button></div>`;
  } else if (T === 'pillar') {
    const pl = obj, info = RES.pillars.find(x => x.pl.id === pl.id);
    const iss = RES.warnings.filter(w => w.msg.startsWith('Pilar ' + pl.name + ' '));
    h += `<span class="tag">Pilar · ${{concreto:'concreto', metalico:'metálico', generico:'genérico', bloco:'bloco pilar'}[pl.mat]}</span><h3>${esc(pl.name)} ${fmt(pl.bx)}×${fmt(pl.by)}</h3><div class="form">
      <div class="row2">${inp('Nome', 'data-p="name"', esc(pl.name))}<label>Material<select data-p="mat">${[['concreto','Concreto armado'],['bloco','Bloco pilar (29×29 / 39×39, grauteado)'],['metalico','Metálico'],['generico','Genérico']].map(([v, l]) => `<option value="${v}" ${pl.mat === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="row2">${inp('Dimensão em X (cm)', 'data-p="bx"', pl.bx, 'number')}${inp('Dimensão em Y (cm)', 'data-p="by"', pl.by, 'number')}</div>
      <div class="row2">${inp('Centro X (cm)', 'data-p="x"', pl.x, 'number')}${inp('Centro Y (cm)', 'data-p="y"', pl.y, 'number')}</div>
      <div class="row2">${inp('Base (cm)', 'data-p="base"', pl.base, 'number')}${inp('Topo (cm)', 'data-p="top"', pl.top, 'number', info ? fmt(info.top) + ' (auto)' : '')}</div></div>
      ${info ? kv([['Paredes interrompidas', info.sup.map(esc).join(', ') || '<span style="color:#7c1614">nenhuma</span>'], ['Altura', `${fmt(info.bot)} a ${fmt(info.top)} cm`], ['Volume', `${fmt(pl.bx * pl.by * (info.top - info.bot) / 1e6)} m³`]]) : ''}
      ${iss.length ? `<div class="chk warn">${iss.map(w => `<b>${esc(w.line || '')}</b> — ${esc(w.msg.replace('Pilar ' + pl.name + ' ', ''))}`).join('<br>')}</div>` : `<div class="chk ok">Faces na malha de juntas: a alvenaria encosta no pilar sem cortes.</div>`}
      <div class="ro" style="margin-top:8px">Elemento só de modulação: o programa não dimensiona o pilar nem conta com ele no cálculo da alvenaria. As fiadas param nas faces do pilar (com junta), e o quantitativo prevê tela de ligação a cada 2 fiadas em cada face de contato.</div>
      <div class="btns">${iss.length ? `<button class="btn pri" data-snappl>Ajustar à modulação</button>` : ''}<button class="btn danger" data-del>Excluir pilar</button></div>`;
  } else if (T === 'grout') {
    const g = obj, w = wallById(g.wallId);
    h += `<span class="tag">${g.type === 'ponto' ? 'Ponto de graute' : 'Faixa de graute'} · ${esc(w.name)}</span><h3>${g.type === 'ponto' ? 'x = ' + fmt(g.pos) + ' cm' : fmt(g.len) + ' × ' + fmt(g.y1 - g.y0) + ' cm'}</h3><div class="form">`;
    if (g.type === 'ponto') h += `<div class="row2">${inp('Posição no eixo (cm)', 'data-g="pos"', g.pos, 'number')}${inp('Armadura', 'data-g="bar"', esc(g.bar || ''))}</div><div class="ro">Graute em toda a altura da parede, com a armadura indicada. O otimizador alinha um furo de bloco com este ponto em todas as fiadas.</div>`;
    else h += `<div class="row2">${inp('Início no eixo (cm)', 'data-g="pos"', g.pos, 'number')}${inp('Comprimento (cm)', 'data-g="len"', g.len, 'number')}</div><div class="row2">${inp('Altura inicial (cm)', 'data-g="y0"', g.y0, 'number')}${inp('Altura final (cm)', 'data-g="y1"', g.y1, 'number')}</div><label>Furos grauteados<select data-gcada><option value="1" ${(g.cada || 1) === 1 ? 'selected' : ''}>Todos os furos</option><option value="2" ${g.cada === 2 ? 'selected' : ''}>A cada dois furos</option></select></label><div class="ro">Furos dos blocos dentro da faixa grauteados${g.auto === 'comp' ? ' — faixa criada pelo cálculo para aumentar a resistência à compressão (prisma cheio, Tabela 20.1 do manual)' : ' (cargas concentradas, reforços locais, aumento de resistência)'}.</div>`;
    h += `</div><div class="btns"><button class="btn" data-sel="wall:${w.id}">← ${esc(w.name)}</button><button class="btn danger" data-del>Excluir</button></div>`;
  } else {
    const nEst = S.walls.filter(w => w.kind !== 'vedacao').length, af = actFloor();
    let zc = 0; const zs = S.floors.map(f => { const z0 = zc, Hf = RESALL[f.id] ? floorHeight(RESALL[f.id], C) : C.wallH + 10; zc += Hf * f.repeat; return [z0, zc]; });
    h += `<span class="tag">Pavimentos</span><h3>${esc(af.name)}${af.repeat > 1 ? ' ×' + af.repeat : ''}</h3>
    <div class="list" style="margin-top:10px">${S.floors.map((f, i) => [f, i]).reverse().map(([f, i]) => `<div class="li" data-floor="${f.id}" style="${f.id === S.active ? 'border-color:#f1662e;background:#fde3d6' : ''}"><span>${esc(f.name)}${f.repeat > 1 ? `<span class="pill">tipo ×${f.repeat}</span>` : ''}</span><span class="m">${fmt(zs[i][0] / 100)} a ${fmt(zs[i][1] / 100)} m</span></div>`).join('')}</div>
    <div class="form"><div class="row2"><label>Nome do pavimento<input data-fl="name" value="${esc(af.name)}"></label><label>Repetições (tipo)<input type="number" min="1" step="1" data-fl="repeat" value="${af.repeat}"></label></div></div>
    <div class="btns"><button class="btn" data-addfl="copy">+ Acima (cópia deste)</button><button class="btn" data-addfl="empty">+ Acima (vazio)</button><button class="btn" data-addfl="below">+ Abaixo (vazio)</button>
    ${S.floors.length > 1 ? `<button class="btn" data-mvfl="-1" title="Descer">↓</button><button class="btn" data-mvfl="1" title="Subir">↑</button><button class="btn danger" data-delfl>Excluir pavimento</button>` : ''}</div>
    <div class="ro" style="margin-top:6px">Cada pavimento tem paredes, lajes e vigas próprias. "Repetições" transforma o pavimento em tipo. As lajes do pavimento são as do teto dele. O pavimento de baixo aparece tracejado para alinhar as paredes.</div>
    <h4>Níveis intermediários de ${esc(af.name)}</h4>
    <div class="list">${S.niveis.slice().sort((a, b) => b.z - a.z).map(n => { const cnt = S.slabs.filter(o => o.nv === n.id).length + S.beams.filter(o => o.nv === n.id).length + S.walls.filter(o => o.nv === n.id).length + S.stairs.filter(o => o.nv === n.id).length; return `<div class="li" data-nv="${n.id}" style="${n.id === nivel ? 'border-color:#f1662e;background:#fde3d6' : ''}"><span>↳ ${esc(n.name)}</span><span class="m">+${fmt(n.z)} cm · fiada ${Math.round(n.z / ch)} · ${cnt} elem.</span></div>`; }).join('') || '<div class="ro">Nenhum. Use para patamares de escada, lajes rebaixadas e vigas a meia altura.</div>'}</div>
    ${nvAt() ? `<div class="form"><div class="row2"><label>Nome do nível<input data-nvf="name" value="${esc(nvAt().name)}"></label><label>Altura acima do piso (cm)<input type="number" step="${ch}" data-nvf="z" value="${nvAt().z}"></label></div></div>
      <div class="ro">Nível ativo: lajes entram com a face inferior em +${fmt(nvAt().z)} cm, vigas com o topo nessa altura, paredes sobem só até ela e escadas chegam ao piso do patamar. As paredes do pavimento que passam pelo nível recebem cinta de canaleta sob a laje e nicho com coxim sob as vigas.</div>` : ''}
    <div class="btns"><button class="btn" data-nvadd>+ Nível intermediário</button>${nvAt() ? `<button class="btn" data-nvoff>Voltar ao pavimento</button><button class="btn danger" data-nvdel>Excluir nível</button>` : ''}</div>
    <h4 style="margin-top:20px">Projeto — ${esc(af.name)}</h4><h3 style="font-size:15px">${S.walls.length} paredes · ${S.openings.length} aberturas</h3>
    <div class="help" style="margin-top:10px">
      <p><b>W</b> parede estrutural · <b>Q</b> vedação · <b>D</b> porta · <b>J</b> janela · <b>L</b> laje · <b>B</b> viga aérea · <b>E</b> escada · <b>G</b> ponto de graute · <b>P</b> pilar.</p>
      <p>Paredes e vigas: clique no início e no fim. Lajes e escadas: clique em dois cantos opostos. Tudo se prende à malha de ${fmt(C.grid)} cm e às pontas das paredes. Esc encerra.</p>
    </div>
    <h4>Paredes (${nEst} estruturais, ${S.walls.length - nEst} vedação)</h4><div class="list">`;
    S.walls.forEach(w => { const l = lineOfWall(w.id); h += `<div class="li" data-sel="wall:${w.id}"><span>${esc(w.name)}${w.kind === 'vedacao' ? '<span class="pill ved">ved.</span>' : ''}</span><span class="m">${fmt(wlen(w))} cm · resp. ${l ? fmt(l.top) : '—'}</span></div>`; });
    h += `</div><div class="btns"><button class="btn" data-addw>+ Parede por coordenadas</button></div>`;
    const other = [...S.slabs.map(x => ['slab', x, `Laje · h ${fmt(x.esp)} · resp. ${fmt(x.level)}`]), ...S.beams.map(x => ['beam', x, `Viga ${fmt(x.b)}×${fmt(x.h)}`]), ...S.stairs.map(x => ['stair', x, `Escada · ${fmt(x.base)}→${fmt(x.top)}`]), ...S.pillars.map(x => ['pillar', x, `Pilar ${fmt(x.bx)}×${fmt(x.by)}`])];
    if (other.length) { h += `<h4>Lajes, vigas, escadas e pilares</h4><div class="list">`; other.forEach(([t, x, d]) => { h += `<div class="li" data-sel="${t}:${x.id}"><span>${esc(x.name)}</span><span class="m">${d}</span></div>`; }); h += `</div>`; }
    if (C.system === 'ecologico') h += `<div class="chk warn" style="margin-top:12px">Modo tijolo ecológico (solo-cimento). A NBR 8491 cobre alvenaria sem função estrutural: paredes "estruturais" aqui são autoportantes com pilaretes e cintas.</div>`;
    const nWarn = RES.warnings.length;
    h += `<h4>Verificação da modulação</h4>` + (nWarn ? `<div class="chk warn">${nWarn} aviso(s). Detalhes em <b>Quantitativo</b>.</div>` : `<div class="chk ok">Tudo fecha sem cortes, sem juntas a prumo e todos os vãos estão modulados.</div>`);
  }
  el.innerHTML = h;
  const num = v => { if (String(v).trim() === '') return null; const n = +String(v).replace(',', '.'); return isFinite(n) ? Math.round(n * 100) / 100 : undefined; };
  const bindCoords = (attr, o, check) => el.querySelectorAll(`[data-${attr}]`).forEach(i => i.addEventListener('change', () => {
    const f = i.dataset[attr];
    if (f === 'name' || f === 'bar' || f === 'kind' || f === 'dir' || f === 'type' || f === 'mat' || f === 'tipo' || f === 'uso' || f === 'ench') { commit(() => { o[f] = (f === 'uso' ? i.value : (i.value.trim() || o[f])); }); return; }
    const v = num(i.value);
    if (v === undefined) { renderSide(); return; }
    if (v === null && !['t', 'h', 'top', 'g', 'q', 'pp', 'capAdm'].includes(f)) { renderSide(); return; }
    if (v !== null && badRange(attr === 'w' && f === 'h' ? 'wallH' : f, v)) { renderSide(); return; }
    const t = {...o, [f]: v};
    if (check && !check(t)) { renderSide(); return; }
    commit(() => { o[f] = v; });
  }));
  const orth = t => { if (t.x1 !== t.x2 && t.y1 !== t.y2) { toast('Precisa ser horizontal ou vertical'); return false; } return true; };
  if (T === 'wall') {
    bindCoords('w', obj, orth);
    el.querySelectorAll('[data-wc]').forEach(i => i.addEventListener('change', () => commit(() => { const k = i.dataset.wc; if (k === 'vr') obj.vr = +i.value || 0; else obj[k] = parseFiadas(i.value).join(', '); })));
    const bv = el.querySelector('[data-wcv]'); if (bv) bv.onclick = () => { const l = lineOfWall(obj.id); const k = Math.max(...l.ops.map(o => o.kVerga)) + 1; commit(() => { obj.vi = parseFiadas((obj.vi || '') + ',' + k).join(', '); }); };
    const ba = el.querySelector('[data-wcall]'); if (ba) ba.onclick = () => commit(() => { const n = +obj.vr || 1; S.walls.forEach(w => { if (w.kind !== 'vedacao') w.vr = n; }); });
  }
  if (T === 'slab') bindCoords('s', obj);
  if (T === 'stair') bindCoords('e', obj);
  { const gc = el.querySelector('[data-gcada]'); if (gc) gc.onchange = () => commit(() => { obj.cada = +gc.value; }); }
  if (T === 'beam') {
    bindCoords('b', obj, orth);
    el.querySelectorAll('[data-bc]').forEach(i => i.addEventListener('change', () => {
      const [k, f] = i.dataset.bc.split(':'), c = obj.cargas[+k];
      commit(() => { if (f === 'tipo') c.tipo = i.value; else { const v = String(i.value).trim() === '' ? null : +String(i.value).replace(',', '.'); c[f] = (v === null || isFinite(v)) ? v : c[f]; } });
    }));
    el.querySelectorAll('[data-bcdel]').forEach(b => b.onclick = () => commit(() => { obj.cargas.splice(+b.dataset.bcdel, 1); }));
    el.querySelectorAll('[data-bcadd]').forEach(b => b.onclick = () => commit(() => { obj.cargas = obj.cargas || []; obj.cargas.push(b.dataset.bcadd === 'conc' ? {tipo:'conc', g:10, q:0, a:Math.round(wlen(obj) / 2)} : {tipo:'dist', g:5, q:0, a:0, b:null}); }));
  }
  el.querySelectorAll('[data-gotab]').forEach(b => b.onclick = () => setTab(b.dataset.gotab));
  if (T === 'grout') bindCoords('g', obj);
  if (T === 'pillar') bindCoords('p', obj);
  if (T === 'op') el.querySelectorAll('[data-ov]').forEach(i => i.addEventListener('change', () => { const o = obj, f = i.dataset.ov; commit(() => { o[f] = f === 'vergaN' ? +i.value : i.value; }); }));
  if (T === 'op') el.querySelectorAll('[data-o]').forEach(i => i.addEventListener('change', () => {
    const o = obj, f = i.dataset.o;
    commit(() => { if (f === 'type') { o.type = i.value; if (o.type === 'porta') { o.h = o.sill + o.h; o.sill = 0; } } else { const v = num(i.value); if (v != null && v >= 0) o[f] = v; } });
  }));
  el.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => { const [t, id] = b.dataset.sel.split(':'); sel = {type:t, id}; renderPlan(); renderSide(); });
  el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addOpening(obj, b.dataset.add));
  el.querySelectorAll('[data-addg]').forEach(b => b.onclick = () => addGrout(obj, b.dataset.addg));
  el.querySelectorAll('[data-goelev]').forEach(b => b.onclick = () => { const l = lineOfWall(b.dataset.goelev); setTab('elev'); $('#elevSel').value = l ? l.key : ''; renderElev(); });
  const q = s => el.querySelector(s);
  if (q('[data-del]')) q('[data-del]').onclick = deleteSel;
  el.querySelectorAll('[data-floor]').forEach(b => b.onclick = () => setFloor(b.dataset.floor));
  el.querySelectorAll('[data-fl]').forEach(i => i.addEventListener('change', () => {
    const f = actFloor(), k = i.dataset.fl;
    commit(() => { if (k === 'repeat') f.repeat = Math.max(1, Math.round(+i.value || 1)); else f.name = i.value.trim() || f.name; });
  }));
  el.querySelectorAll('[data-nv]').forEach(b => b.onclick = () => { nivel = nivel === b.dataset.nv ? null : b.dataset.nv; renderAll(); });
  el.querySelectorAll('[data-nvf]').forEach(i => i.addEventListener('change', () => { const n = nvAt(); if (!n) return; commit(() => { if (i.dataset.nvf === 'name') n.name = i.value.trim() || n.name; else { const z = +String(i.value).replace(',', '.'); if (isFinite(z) && z > 0) nvSetZ(n, z); } }); }));
  if (el.querySelector('[data-nvadd]')) el.querySelector('[data-nvadd]').onclick = addNivel;
  if (el.querySelector('[data-nvoff]')) el.querySelector('[data-nvoff]').onclick = () => { nivel = null; renderAll(); };
  if (el.querySelector('[data-nvdel]')) el.querySelector('[data-nvdel]').onclick = () => delNivel(nivel);
  el.querySelectorAll('[data-nvsel]').forEach(i => i.addEventListener('change', () => commit(() => nvApply(obj, i.dataset.nvsel, i.value))));
  el.querySelectorAll('[data-elv]').forEach(i => i.addEventListener('change', () => { if (i.value === '') return; commit(() => { obj[i.dataset.elv] = +i.value; }); }));
  el.querySelectorAll('[data-addfl]').forEach(b => b.onclick = () => addFloor(b.dataset.addfl === 'copy', b.dataset.addfl === 'below'));
  el.querySelectorAll('[data-mvfl]').forEach(b => b.onclick = () => {
    const i = floorIdx(), j = i + (+b.dataset.mvfl); if (j < 0 || j >= S.floors.length) return;
    commit(() => { const a = S.floors; [a[i], a[j]] = [a[j], a[i]]; });
  });
  if (q('[data-delfl]')) q('[data-delfl]').onclick = () => {
    const f = actFloor(), i = floorIdx();
    commit(() => { S.floors.splice(i, 1); const nf = S.floors[Math.max(0, i - 1)]; S.active = nf.id; FLOOR_KEYS.forEach(k => { S[k] = nf[k]; }); sel = null; });
    toast(`${f.name} excluído — Ctrl+Z desfaz`);
  };
  if (q('[data-addw]')) q('[data-addw]').onclick = () => {
    const y = S.walls.length ? Math.max(...S.walls.map(w => Math.max(w.y1, w.y2))) + 150 : 0;
    const nw = {id:uid(), name:nextName(S.walls, 'P'), x1:0, y1:y, x2:300, y2:y, kind:'estrutural', t:null, h:null};
    commit(() => { S.walls.push(nw); sel = {type:'wall', id:nw.id}; });
  };
  if (q('[data-snappl]')) q('[data-snappl]').onclick = () => {
    const pl = obj, M = moduleOf(C), r = pillarRect(pl);
    const hit = o => RES.lines.find(l => l.o === o && l.pils.some(p => p.id === pl.id));
    commit(() => {
      const lh = hit('H'), lv = hit('V');
      if (lh) { pl.bx = lh.t + Math.max(0, Math.round((pl.bx - lh.t) / M)) * M; const off = (pl.bx - lh.t) / 2; pl.x = lh.x1 + snapMod(pl.x - lh.x1 - off, M) + off; }
      if (lv) { pl.by = lv.t + Math.max(0, Math.round((pl.by - lv.t) / M)) * M; const off = (pl.by - lv.t) / 2; pl.y = lv.y1 + snapMod(pl.y - lv.y1 - off, M) + off; }
    });
  };
  if (q('[data-snapop]')) q('[data-snapop]').onclick = () => {
    const o = obj, M = moduleOf(C), t = wallById(o.wallId).t || C.t;
    commit(() => {
      o.pos = snapMod(o.pos - t / 2, M) + t / 2;
      const even = !C.blocks.some(b => b.active && b.kind === 'especial');
      o.w = (even ? Math.max(2 * M, Math.round((o.w - C.joint) / (2 * M)) * 2 * M) : Math.max(M, snapMod(o.w - C.joint, M))) + C.joint;
      const top = Math.max(ch, snapMod(o.sill + o.h, ch));
      o.sill = snapMod(o.sill, ch); o.h = Math.max(ch, top - o.sill);
    });
  };
}
function deleteSel(){
  if (!sel) return;
  if (FT[sel.type]) { deleteFund(); return; }
  const T = sel.type, id = sel.id, o = byId(coll(T), id);
  if (!o) return;
  const back = (T === 'op' || T === 'grout') ? {type:'wall', id:o.wallId} : null;
  const key = {wall:'walls', op:'openings', slab:'slabs', stair:'stairs', beam:'beams', grout:'grout', pillar:'pillars'}[T];
  commit(() => { S[key] = S[key].filter(x => x.id !== id); sel = back; });
}

/* ------------------------------ elevações ------------------------------ */
function elevSVG(l, avail, labels){
  const C = S.config, t = l.t, j = C.joint, bh = C.bh, ch = bh + j;
  const topSlab = RES.slabs.filter(s => l.sup.some(x => x.s.id === s.id));
  const slabTop = Math.max(l.top, ...topSlab.map(s => s.level + s.esp), ...l.pockets.map(p => p.top), ...l.pils.map(p => p.top));
  const H = slabTop + 4;
  const xa = -t / 2 - 2, xb = l.L + t / 2 + 2, wcm = xb - xa;
  const padL = 44, padR = 14, padT = 30, padB = 70;
  const sc = Math.max(0.45, Math.min(2.6, (avail - padL - padR) / wcm));
  const W = padL + padR + wcm * sc, Hp = padT + padB + H * sc;
  const X = x => padL + (x - xa) * sc, Y = y => padT + (H - y) * sc;
  let h = `<svg viewBox="0 0 ${W} ${Hp}" width="${W}" height="${Hp}" style="display:block">`;
  // lajes em corte
  for (const {s, r} of l.sup) {
    const a = Math.max(r[0] - (r[0] <= 0.01 ? t / 2 : 0), -t / 2), b = Math.min(r[1] + (r[1] >= l.L - 0.01 ? t / 2 : 0), l.L + t / 2);
    h += `<rect x="${X(a)}" y="${Y(s.level + s.esp)}" width="${(b - a) * sc}" height="${s.esp * sc}" fill="#b7bdab" stroke="#7e8a80" stroke-width=".6"/>`;
    if ((b - a) * sc > 60) h += `<text x="${X((a + b) / 2)}" y="${Y(s.level + s.esp / 2)}" font-size="9.5" text-anchor="middle" dominant-baseline="central" fill="#1f2d2a">${esc(s.name)} · h ${fmt(s.esp)}</text>`;
  }
  // complemento de cinta
  if (l.ajuste) h += `<rect x="${X(-t / 2)}" y="${Y(l.top)}" width="${(l.L + t) * sc}" height="${l.ajuste * sc}" fill="#c4cabb" stroke="#7e8a80" stroke-width=".5"/>`;
  for (const c of l.courses) {
    const y0 = c.k * ch, yy = Y(y0 + bh), hh = bh * sc;
    const sec = [];
    if (c.s > 0) sec.push(-t / 2);
    if (c.e < l.L) sec.push(l.L - t / 2);
    l.nodes.forEach(n => { if (c.segs.every(([a, b]) => !(a < n.d && b > n.d))) sec.push(n.d - t / 2); });
    sec.forEach(x => { h += `<rect x="${X(x)}" y="${yy}" width="${t * sc}" height="${hh}" fill="url(#hatch)" stroke="#7e8a80" stroke-width=".6"/>`; });
    for (const p of c.pieces) {
      const pw = (p.x1 - p.x0) * sc;
      if (p.lb) h += `<rect x="${X(p.x0)}" y="${Y(l.top + (topSlab[0] ? topSlab[0].esp : 10))}" width="${pw}" height="${(l.top + (topSlab[0] ? topSlab[0].esp : 10) - y0 - bh) * sc}" fill="var(--b-l)" opacity=".55" stroke="#4a5650" stroke-width=".5"/>`;
      h += `<rect x="${X(p.x0)}" y="${yy}" width="${pw}" height="${hh}" fill="${pieceFill(p)}" stroke="#4a5650" stroke-width=".7"/>`;
      if (p.can && !p.lb) h += `<path d="M${X(p.x0) + 2} ${yy + 3}v${hh * 0.55}h${pw - 4}v${-hh * 0.55}" fill="none" stroke="#b8461a" stroke-width=".7"/>`;
      if (p.gc.length) holeCenters(p.x0, p.L).forEach((hc, i) => { if (p.gc.includes(i)) { const cw = Math.max(2, p.L / p.cells - 5) * sc; h += `<rect x="${X(hc) - cw / 2}" y="${yy + 2}" width="${cw}" height="${hh - 4}" fill="${GR}" opacity="${p.cox ? .9 : .7}"/>`; } });
      if (labels && pw > 20 && hh > 9 && !p.gc.length) h += `<text x="${X((p.x0 + p.x1) / 2)}" y="${yy + hh / 2}" font-size="${Math.min(11, hh * .55)}" text-anchor="middle" dominant-baseline="central" fill="${p.kind === 'comp' ? '#fff' : '#1f2d2a'}">${p.lb ? 'J' : ''}${fmt(p.L)}</text>`;
    }
    h += `<text x="${padL - 8}" y="${yy + hh / 2}" font-size="${Math.min(10.5, hh * .6)}" text-anchor="end" dominant-baseline="central" fill="#5a6a65">${c.k + 1}</text>`;
  }
  // nichos de vigas
  for (const p of l.pockets) {
    h += `<rect x="${X(p.a)}" y="${Y(p.top)}" width="${(p.b - p.a) * sc}" height="${(p.top - p.bot) * sc}" fill="#a5ad9f" stroke="#4a5650" stroke-width=".8"/>`;
    h += `<text x="${X((p.a + p.b) / 2)}" y="${Y((p.top + p.bot) / 2)}" font-size="9.5" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#1f2d2a">${esc(p.name)}</text>`;
  }
  for (const p of l.pils) {
    const a = Math.max(p.a, -t / 2), b = Math.min(p.b, l.L + t / 2), top = Math.min(p.top, H);
    h += `<rect x="${X(a)}" y="${Y(top)}" width="${(b - a) * sc}" height="${(top - p.bot) * sc}" fill="#7e8a80" stroke="#152826" stroke-width=".9"/>`;
    h += `<text x="${X((a + b) / 2)}" y="${Y((top + p.bot) / 2)}" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#fff" transform="rotate(-90 ${X((a + b) / 2)} ${Y((top + p.bot) / 2)})">${esc(p.name)}</text>`;
  }
  for (const v of l.cverga) {
    const y0 = v.k0 * C.bh + v.k0 * C.joint, y1 = (v.k1 + 1) * (C.bh + C.joint) - C.joint;
    h += `<rect x="${X(v.a1)}" y="${Y(y1)}" width="${(v.b1 - v.a1) * sc}" height="${(y1 - y0) * sc}" fill="#9aa394" stroke="#152826" stroke-width=".9"/>`;
    h += `<text x="${X((v.a + v.b) / 2)}" y="${Y((y0 + y1) / 2)}" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#152826">verga de concreto ${fmt(v.b1 - v.a1)}×${fmt(y1 - y0)}</text>`;
  }
  for (const v of (l.cbeams || [])) for (const [a, b] of v.segs) {
    const aa = Math.max(a, -t / 2), bb = Math.min(b, l.L + t / 2);
    h += `<rect x="${X(aa)}" y="${Y(v.y1)}" width="${(bb - aa) * sc}" height="${(v.y1 - v.y0) * sc}" fill="#9aa394" stroke="#152826" stroke-width=".9"/>`;
    if ((bb - aa) * sc > 60) h += `<text x="${X((aa + bb) / 2)}" y="${Y((v.y0 + v.y1) / 2)}" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#152826">${esc(v.name)} · ${fmt(t)}×${fmt(v.y1 - v.y0)}</text>`;
  }
  for (const c of l.coxins) h += `<rect x="${X(Math.max(c.a, -t / 2))}" y="${Y((c.k1 + 1) * ch - j)}" width="${(Math.min(c.b, l.L + t / 2) - Math.max(c.a, -t / 2)) * sc}" height="${((c.k1 - c.k0 + 1) * ch - j) * sc}" fill="none" stroke="${GR}" stroke-width="1.4" stroke-dasharray="3 2"/>`;
  // faixas de graute
  for (const f of l.faixas) h += `<rect x="${X(f.a)}" y="${Y(Math.min(f.y1, l.top))}" width="${(f.b - f.a) * sc}" height="${(Math.min(f.y1, l.top) - f.y0) * sc}" fill="none" stroke="${GR}" stroke-width="1.4" stroke-dasharray="3 2"/>`;
  // armaduras
  for (const p of l.pts) {
    h += `<line x1="${X(p.d)}" y1="${Y(0)}" x2="${X(p.d)}" y2="${Y(l.top)}" stroke="${AR}" stroke-width="${p.manual ? 1.6 : 1}" ${p.manual ? '' : 'stroke-dasharray="6 3"'}/>`;
    if (p.manual) h += `<text x="${X(p.d)}" y="${Y(l.top) - 4}" font-size="9.5" text-anchor="middle" fill="${AR}">${esc(p.bar)}</text>`;
  }
  // aberturas
  for (const o of l.ops) {
    const top = Math.min(o.sill + o.h, l.top);
    h += `<rect x="${X(o.pos)}" y="${Y(top)}" width="${o.w * sc}" height="${(top - o.sill) * sc}" fill="none" stroke="${GR}" stroke-width="1" stroke-dasharray="5 3"/>`;
    h += `<text x="${X(o.pos + o.w / 2)}" y="${Y((o.sill + top) / 2)}" font-size="10.5" text-anchor="middle" dominant-baseline="central" fill="${GR}">${o.type === 'porta' ? 'P' : 'J'} ${fmt(o.w)}×${fmt(o.h)}${o.sill > 0 ? ` · peit. ${fmt(o.sill)}` : ''}</text>`;
  }
  for (const n of l.nodes) {
    h += `<line x1="${X(n.d)}" y1="${padT - 6}" x2="${X(n.d)}" y2="${Y(0) + 6}" stroke="#f1662e" stroke-width=".7" stroke-dasharray="7 3 1 3"/>`;
    h += `<text x="${X(n.d)}" y="${padT - 10}" font-size="10" text-anchor="middle" fill="#f1662e">${esc(n.others.map(o => o.label).join('/'))}</text>`;
  }
  // cotas
  const base = Y(0) + 22;
  const marks = [-t / 2, l.L + t / 2]; l.ops.forEach(o => marks.push(o.pos, o.pos + o.w));
  const mk = [...new Set(marks.map(v => Math.round(v * 10) / 10))].sort((a, b) => a - b);
  const tick = (x, y) => `<line x1="${x}" y1="${y - 5}" x2="${x}" y2="${y + 5}" stroke="#3f4d49" stroke-width=".7"/><line x1="${x - 3}" y1="${y + 3}" x2="${x + 3}" y2="${y - 3}" stroke="#3f4d49" stroke-width="1"/>`;
  h += `<line x1="${X(mk[0])}" y1="${base}" x2="${X(mk[mk.length - 1])}" y2="${base}" stroke="#3f4d49" stroke-width=".7"/>`;
  mk.forEach((v, i) => { h += tick(X(v), base); if (i) { const a = mk[i - 1], d = v - a; if (d * sc > 18) h += `<text x="${X((a + v) / 2)}" y="${base - 5}" font-size="10" text-anchor="middle" fill="#1f2d2a">${fmt(d)}</text>`; } });
  const b2 = base + 24;
  h += `<line x1="${X(-t / 2)}" y1="${b2}" x2="${X(l.L + t / 2)}" y2="${b2}" stroke="#3f4d49" stroke-width=".7"/>` + tick(X(-t / 2), b2) + tick(X(l.L + t / 2), b2);
  h += `<text x="${X(l.L / 2)}" y="${b2 - 5}" font-size="10.5" text-anchor="middle" fill="#1f2d2a">${fmt(l.L + t)} (face a face)</text>`;
  // cota de altura
  const xr = W - 6;
  h += `<text x="${xr}" y="${Y(l.top) + 4}" font-size="10" text-anchor="end" fill="${GR}">${l.kind === 'vedacao' ? 'topo' : 'resp.'} ${fmt(l.top)}</text>`;
  return h + `</svg>`;
}
function renderElev(){
  const s = $('#elevSel'), cur = s.value;
  s.innerHTML = `<option value="">Todas</option>` + RES.lines.map(l => `<option value="${esc(l.key)}">${esc(l.label)}</option>`).join('');
  if ([...s.options].some(o => o.value === cur)) s.value = cur;
  const lbl = $('#elevLbl').checked;
  const list = RES.lines.filter(l => !s.value || l.key === s.value);
  const avail = Math.max(500, $('#elevCards').clientWidth - 70);
  $('#elevCards').innerHTML = list.map(l => {
    let total = 0, comp = 0; l.courses.forEach(c => c.pieces.forEach(p => { total++; if (p.kind === 'comp') comp++; }));
    const ved = l.kind === 'vedacao';
    return `<div class="card"><div class="ch"><h3>${esc(l.label)}${ved ? '<span class="pill ved">vedação</span>' : '<span class="pill">estrutural</span>'}</h3><span class="m">eixo ${fmt(l.L)} cm · ${l.nC} fiadas · ${ved ? 'topo' : 'respaldo'} ${fmt(l.top)} cm · ${total} peças${comp ? ` · <span style="color:#7c1614">${comp} preenchimento(s) com graute</span>` : ''}${!ved ? ` · graute ${fmt(l.grautL)} L · aço ${fmt(l.acoM)} m` : ` · encunhamento ${fmt(l.gap)} cm · ${l.telas} telas`}</span></div>${elevSVG(l, avail, lbl)}</div>`;
  }).join('') || `<div class="note">Nenhuma parede lançada.</div>`;
}

/* ------------------------------ quantitativo ------------------------------ */
function pieceName(p){ const pc = (SYSTEMS[S.config.system] || SYSTEMS.bloco).piece; return p.kind === 'comp' ? `Preenchimento com graute ${fmt(p.L)} cm` : (p.lb ? 'Bloco J ' : p.can ? 'Canaleta U ' : pc + ' ') + p.name; }
function quantData(){
  const cols = new Map(), multi = S.floors.length > 1;
  const order = p => (p.kind === 'comp' ? 20 : 0) + (p.lb ? 10 : p.can ? 5 : 0) + ({inteiro:0, meio:1, especial:2, compensador:3}[p.kind] ?? 4);
  const rows = [];
  for (const f of S.floors) {
    const res = RESALL[f.id]; if (!res) continue;
    for (const l of res.lines) {
      const m = {};
      l.courses.forEach(c => c.pieces.forEach(p => { const n = pieceName(p); m[n] = (m[n] || 0) + f.repeat; if (!cols.has(n)) cols.set(n, {o:order(p), L:p.L}); }));
      if (l.ajusteBlocos) { const n = 'Bloco ' + l.ajusteBlocos.name + ' (compensação)'; m[n] = (m[n] || 0) + l.ajusteBlocos.n * f.repeat; if (!cols.has(n)) cols.set(n, {o:15, L:0}); }
      const H = l.top;
      const area = ((l.L + l.t) * H / 1e4 - l.ops.reduce((a, o) => a + o.w * Math.max(0, Math.min(o.h, H - o.sill)) / 1e4, 0)) * f.repeat;
      rows.push({l, f, m, area, label:(multi ? f.name + ' · ' : '') + l.label + (f.repeat > 1 ? ' (×' + f.repeat + ')' : ''), grautL:l.grautL * f.repeat, acoM:l.acoM * f.repeat, telas:l.telas * f.repeat, pil:l.pts.filter(p => !p.dup).length * f.repeat});
    }
  }
  const names = [...cols.keys()].sort((a, b) => cols.get(a).o - cols.get(b).o || cols.get(b).L - cols.get(a).L);
  return {rows, names};
}
function renderQuant(){
  const {rows, names} = quantData();
  const tot = {}; let all = 0, area = 0, gl = 0, ac = 0, tel = 0, nPil = 0;
  rows.forEach(r => { names.forEach(n => { tot[n] = (tot[n] || 0) + (r.m[n] || 0); }); area += r.area; gl += r.grautL; ac += r.acoM; tel += r.telas; nPil += r.pil; });
  names.forEach(n => all += tot[n]);
  const sum = pre => names.filter(n => n.startsWith(pre)).reduce((a, n) => a + tot[n], 0);
  const C = S.config, eco = C.system === 'ecologico', pc = (SYSTEMS[C.system] || SYSTEMS.bloco).piece;
  const ncut = sum('Preenchimento com graute'), nL = sum('Bloco J');
  const gramp = S.floors.reduce((a, f) => a + ((RESALL[f.id] || {}).grampos || 0) * f.repeat, 0);
  const K = (v, l, red) => `<div class="kpi"><div class="v" ${red ? 'style="color:#7c1614"' : ''}>${v}</div><div class="l">${l}</div></div>`;
  const nfl = S.floors.reduce((a, f) => a + f.repeat, 0);
  let h = `<div class="kpis">` + [
    K(all, `peças no total${nfl > 1 ? ` (${nfl} pavimentos)` : ''}`), K(sum(pc + ' ') - nL, eco ? 'tijolos' : 'blocos'),
    K(eco ? sum('Canaleta') : `${sum('Canaleta')} / ${nL}`, eco ? 'canaletas' : 'canaletas U / blocos J'), K(ncut, 'preenchimentos com graute (sem peça)', ncut > 0),
    K(fmt(gl), 'litros de graute (furos)'), K(fmt(ac), 'm de armadura vertical'),
    ...(eco ? [K(nPil, 'pilaretes (furos armados)'), K(gramp, 'grampos de amarração'), K(fmt(area * C.cola), 'kg de cola PVA (estim.)')] : []),
    K(tel, 'telas de ligação (vedação e pilares)'),
    K(fmt(area), 'm² de alvenaria') ].join('') + `</div>
  <div class="card"><div class="ch"><h3>Quantitativo por parede</h3><span class="m">pavimentos tipo já multiplicados pelas repetições</span><span class="spacer"></span><button class="btn" id="qCsv">Copiar tabela (CSV)</button></div>
  <div style="overflow-x:auto"><table><thead><tr><th>Parede</th>${names.map(n => `<th>${esc(n)}</th>`).join('')}<th>Total</th><th>Graute (L)</th><th>Aço (m)</th><th>m²</th></tr></thead><tbody>`;
  rows.forEach(r => { const s = names.reduce((a, n) => a + (r.m[n] || 0), 0); h += `<tr><td>${esc(r.label)}${r.l.kind === 'vedacao' ? ' <span class="pill ved">ved.</span>' : ''}</td>${names.map(n => `<td>${r.m[n] || '—'}</td>`).join('')}<td>${s}</td><td>${fmt(r.grautL)}</td><td>${fmt(r.acoM)}</td><td>${fmt(r.area)}</td></tr>`; });
  h += `<tr class="tot"><td>Total</td>${names.map(n => `<td>${tot[n]}</td>`).join('')}<td>${all}</td><td>${fmt(gl)}</td><td>${fmt(ac)}</td><td>${fmt(area)}</td></tr></tbody></table></div>
  ${eco ? `<p class="note"><b>Tijolo ecológico:</b> 1ª fiada assentada com argamassa sobre a impermeabilização do baldrame/radier; demais fiadas com cola PVA. Cintas corridas de canaleta nas alturas de contraverga, verga e respaldo${C.cintasCorridas ? '' : ' (desativadas)'}. Pilaretes grauteados nos cantos, encontros, bordas de vãos e a cada ${fmt(C.pilMax)} cm no máximo; grautear em etapas, conforme a parede sobe. Grampos de 4 mm nos cantos e encontros a cada ${fmt(C.grampoEsp)} cm de altura. Cola: ${fmt(C.cola)} kg/m² (referência SINAPI 101160).</p>` : ''}
  <p class="note">Contagem sem perdas. Bloco J: última fiada de paredes com laje de um lado só. Canaleta U: vergas, contravergas, cintas de respaldo internas, cintas de apoio de patamares e escadas. Graute: furos grauteados por pontos verticais, faixas e coxins de vigas; não inclui o concreto das canaletas. Armadura: comprimento dos pontos na altura da parede, sem traspasses.</p></div>`;
  const el = [];
  for (const f of S.floors) {
    const res = RESALL[f.id]; if (!res) continue;
    const pre = (S.floors.length > 1 ? f.name + ' · ' : ''), rep = f.repeat, x = rep > 1 ? ` (×${rep})` : '';
    f.slabs.forEach(sl => { const ld = slabLoads(sl, S.calc); const sup = res.lines.filter(l => l.kind !== 'vedacao' && l.sup.some(q => q.s.id === sl.id)).map(l => l.label); el.push(`<tr><td>${esc(pre + sl.name + x)}</td><td>${fmt(Math.abs(sl.x2 - sl.x1))}×${fmt(Math.abs(sl.y2 - sl.y1))} · h ${fmt(sl.esp)} · ${sl.tipo === 'premoldada' ? 'pré-moldada' : 'maciça'} · g ${fmt(ld.G)} + q ${fmt(ld.Q)} kN/m²</td><td>${esc(sup.join(', ') || '—')}</td><td>${sl.tipo === 'premoldada' ? '—' : fmt(Math.abs(sl.x2 - sl.x1) * Math.abs(sl.y2 - sl.y1) * sl.esp / 1e6 * rep)}</td></tr>`); });
    res.beams.forEach(b => el.push(`<tr><td>${esc(pre + b.bm.name + x)}</td><td>${fmt(b.bm.b)}×${fmt(b.bm.h)} · vão ${fmt(wlen(b.bm))} · topo ${fmt(b.top)}</td><td>${esc(b.sup.join(', ') || '—')}</td><td>${fmt(b.bm.b * b.bm.h * wlen(b.bm) / 1e6 * rep)}</td></tr>`));
    res.lines.forEach(l => l.cverga.forEach(v => { const hh = (v.k1 - v.k0 + 1) * (C.bh + C.joint) - C.joint; el.push(`<tr><td>${esc(pre)}Verga pré-moldada${x}</td><td>${esc(l.label)} · ${fmt(v.b1 - v.a1)}×${fmt(l.t)}×${fmt(hh)} cm</td><td>—</td><td>${fmt((v.b1 - v.a1) * l.t * hh / 1e6 * rep)}</td></tr>`); }));
    res.lines.forEach(l => (l.cbeams || []).forEach(v => { const len = v.segs.reduce((a, [x, y]) => a + y - x, 0), hh = v.y1 - v.y0; if (len > 0) el.push(`<tr><td>${esc(pre + v.name + x)}</td><td>${v.tipo === 'resp' ? 'viga de respaldo' : 'viga intermediária'} ${fmt(l.t)}×${fmt(hh)} · ${fmt(len / 100)} m</td><td>${esc(l.label)}</td><td>${fmt(len * l.t * hh / 1e6 * rep)}</td></tr>`); }));
    res.pillars.forEach(pi => el.push(`<tr><td>${esc(pre + pi.pl.name + x)}</td><td>pilar ${{concreto:'de concreto', metalico:'metálico', generico:'genérico', bloco:'em bloco pilar'}[pi.pl.mat]} ${fmt(pi.pl.bx)}×${fmt(pi.pl.by)} · ${fmt(pi.bot)} a ${fmt(pi.top)}${pi.pl.mat === 'bloco' ? ` · ${Math.ceil((pi.top - pi.bot) / (S.config.bh + S.config.joint)) * rep} blocos pilar` : ''}</td><td>${esc(pi.sup.join(', ') || '—')}</td><td>${pi.pl.mat === 'concreto' || pi.pl.mat === 'bloco' ? fmt(pi.pl.bx * pi.pl.by * (pi.top - pi.bot) / 1e6 * rep) : '—'}</td></tr>`));
    f.stairs.forEach(st => { const si = stairInfo(st, C); el.push(`<tr><td>${esc(pre + st.name + x)}</td><td>${si.n} degraus · e ${fmt(si.espelho)} · p ${fmt(si.piso)}</td><td>—</td><td>${fmt((si.r.x2 - si.r.x1) * (si.r.y2 - si.r.y1) * (st.esp + si.espelho / 2) / 1e6 * rep)}</td></tr>`); });
  }
  if (el.length) h += `<div class="card"><div class="ch"><h3>Lajes, vigas, escadas e pilares</h3></div><table><thead><tr><th>Elemento</th><th>Dados</th><th>Apoios</th><th>Concreto (m³)</th></tr></thead><tbody>${el.join('')}</tbody></table></div>`;
  const W = S.floors.flatMap(f => ((RESALL[f.id] || {}).warnings || []).map(w => ({...w, line:(S.floors.length > 1 ? f.name + ' · ' : '') + (w.line || '')})));
  h += `<div class="card"><div class="ch"><h3>Avisos de modulação</h3><span class="m">${W.length ? W.length + ' aviso(s)' : 'nenhum'}</span></div><div class="warnlist">`;
  h += W.length ? W.slice(0, 200).map(w => `<div class="chk warn">${w.line ? `<b>${esc(w.line)}</b> — ` : ''}${esc(w.msg)}</div>`).join('') : `<div class="chk ok">Todas as paredes fecham com blocos inteiros, vãos modulados e vigas apoiadas.</div>`;
  h += `</div></div>`;
  try {
    const Kc = getConc(), Kf = getFund(), all = steelSummary([...Kc.bars, ...Kf.bars]), tot = all.reduce((a, r) => a + r.kg, 0), tm = Kc.trel.reduce((a, t) => a + t.m, 0);
    if (all.length) h += `<div class="card"><div class="ch"><h3>Resumo de aço</h3><span class="m">concreto (lajes, vigas, vergas, cintas) + fundação · quadros de ferros completos nas abas Concreto e Fundações</span></div><table class="ct" style="max-width:640px"><thead><tr><th>Aço</th><th>Bitola</th><th>Comprimento (m)</th><th>Peso (kg)</th></tr></thead><tbody>${all.map(r => `<tr><td>${r.aco}</td><td>Ø${dstr(r.phi)}</td><td>${fmt(r.m)}</td><td>${fmt(r.kg)}</td></tr>`).join('')}<tr class="tot"><td colspan="3">Total (sem perdas)</td><td>${fmt(tot)}</td></tr></tbody></table>${tm ? `<p class="note">Treliças: ${[...new Set(Kc.trel.map(t => t.nome))].map(n => `${n} ${fmt(Kc.trel.filter(t => t.nome === n).reduce((a, t) => a + t.m, 0))} m`).join(' · ')}.</p>` : ''}</div>`;
  } catch (e) {}
  $('#quant').innerHTML = h;
  $('#qCsv').onclick = () => {
    const out = [['Parede', ...names, 'Total', 'Graute (L)', 'Aco (m)', 'm2'].join(';')];
    rows.forEach(r => out.push([r.label, ...names.map(n => r.m[n] || 0), names.reduce((a, n) => a + (r.m[n] || 0), 0), fmt(r.grautL), fmt(r.acoM), fmt(r.area)].join(';')));
    out.push(['Total', ...names.map(n => tot[n]), all, fmt(gl), fmt(ac), fmt(area)].join(';'));
    copyText(out.join('\n'), 'Tabela copiada — cole no Excel ou Google Planilhas');
  };
}
function copyText(txt, msg){ try { navigator.clipboard.writeText(txt).then(() => toast(msg), () => toast('Não foi possível copiar')); } catch (e) { toast('Não foi possível copiar'); } }

/* ------------------------------ configuração ------------------------------ */
function renderCfg(){
  const C = S.config, ch = C.bh + C.joint, M = moduleOf(C);
  const f = (lab, key, step) => `<label>${lab}<input type="number" step="${step || 1}" data-c="${key}" value="${C[key]}"></label>`;
  const sys = C.system || 'bloco', eco = sys === 'ecologico';
  const fams = Object.entries(FAMILIES).filter(([, F]) => F.sys === sys);
  let h = `<div class="card"><div class="ch"><h3>Sistema construtivo</h3></div>
  <div class="cfg" style="grid-template-columns:minmax(260px,420px) minmax(220px,320px)">
    <label>Sistema<select id="cSys">${Object.entries(SYSTEMS).map(([k, v]) => `<option value="${k}" ${sys === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
    <label>Família<select id="cFam">${fams.map(([k, F]) => `<option value="${k}" ${C.family === k ? 'selected' : ''}>${F.label}</option>`).join('')}<option value="custom" ${C.family === 'custom' ? 'selected' : ''}>Personalizada</option></select></label>
  </div>
  ${eco ? `<div class="chk warn" style="margin-top:10px">A NBR 8491 trata o tijolo de solo-cimento como componente de alvenaria <b>sem função estrutural</b>. Paredes "estruturais" neste modo são paredes autoportantes com pilaretes grauteados e cintas; o uso como alvenaria estrutural de fato exige ensaios de prisma e responsabilidade técnica do projetista. O módulo de dimensionamento pela NBR 16868 não se aplica diretamente.</div>` : ''}
  <h4 style="margin:16px 0 0;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)">Peças da família</h4>
  <table class="bt" style="margin-top:12px"><thead><tr><th>Ativo</th><th>Nome</th><th>Comprimento (cm)</th><th>Tipo</th><th>Função</th><th title="Existe como canaleta U no catálogo">Canaleta</th><th title="Existe como bloco J no catálogo">J</th><th></th></tr></thead><tbody>`;
  C.blocks.forEach((b, i) => {
    h += `<tr><td style="width:60px"><input type="checkbox" data-b="active" data-i="${i}" ${b.active ? 'checked' : ''} style="width:auto"></td>
      <td><input data-b="name" data-i="${i}" value="${esc(b.name)}"></td>
      <td style="width:150px"><input type="number" step="0.5" data-b="L" data-i="${i}" value="${b.L}"></td>
      <td style="width:170px"><select data-b="kind" data-i="${i}">${['inteiro','meio','especial','compensador'].map(k => `<option ${b.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></td>
      <td style="width:170px"><select data-b="uso" data-i="${i}"><option value="" ${!b.uso ? 'selected' : ''}>—</option><option value="T" ${b.uso === 'T' ? 'selected' : ''}>Encontro em T</option><option value="L" ${b.uso === 'L' ? 'selected' : ''}>Encontro em L (canto)</option></select></td>
      <td style="width:70px"><input type="checkbox" data-b="can" data-i="${i}" ${b.can !== false && b.can !== undefined ? 'checked' : ''} ${b.can === undefined ? 'title="sem restrição (catálogo não informado)"' : ''} style="width:auto">${b.soCan ? ' <span class="pill">só canaleta</span>' : ''}</td>
      <td style="width:50px"><input type="checkbox" data-b="j" data-i="${i}" ${b.j ? 'checked' : ''} style="width:auto"></td>
      <td style="width:50px"><button class="btn danger" data-bdel="${i}" title="Remover">×</button></td></tr>`;
  });
  h += `</tbody></table><div class="btns"><button class="btn" id="cAdd">+ Bloco</button></div>
  ${C.lines ? `<p class="note"><b>Outras linhas do catálogo</b> (usadas automaticamente nas paredes com essa espessura): ${Object.entries(C.lines).map(([t, bs]) => `${fmt(+t)} cm — ${bs.map(b => esc(b.name) + (b.uso ? ` (encontro ${b.uso})` : '') + (b.can ? ' [U]' : '') + (b.j ? ' [J]' : '')).join(', ')}`).join(' · ')}.</p>` : ''}
  ${C.alt9 ? `<p class="note"><b>Blocos de altura 9</b> para fiada de compensação do respaldo (quando sobra ~10 cm): ${C.alt9.map(b => esc(b.name)).join(', ')}.</p>` : ''}
  ${FAMILIES[C.family] && FAMILIES[C.family].cat ? `<p class="note">Peças conforme o catálogo ${esc(FAMILIES[C.family].cat)}: as marcadas como canaleta/J são as únicas usadas em vergas, cintas e respaldo; peças sem equivalente geram aviso. O catálogo traz também bloco pilar 29×29 e 39×39 (ver Pilares).</p>` : ''}
  <p class="note">O otimizador escolhe, em cada trecho de cada fiada, a combinação de menor custo: inteiro = 1, meio = 1,5, especial = 3, compensador = 8; bloco de encontro T sobre um encontro em T e bloco de encontro L no canto custam 1,2 (fora dessas posições, 4). Onde nenhuma peça encaixa, o trecho é preenchido com graute (custo 30 + 3 por cm, com aviso). Junta a prumo — inclusive nas faces dos encontros — e ponto de graute fora de um furo são penalizados, e cada fiada é refeita olhando a de baixo e a de cima. Canaletas U e blocos J usam os comprimentos dos blocos da família; com catálogo, só os marcados nas colunas Canaleta e J (outros geram custo e aviso).</p></div>
  <div class="card"><div class="ch"><h3>Blocos e paredes</h3></div><div class="cfg">
    ${f('Espessura padrão (cm)', 't', .5)}${f('Altura do bloco (cm)', 'bh', .5)}${f('Junta (cm)', 'joint', .1)}${f('Respaldo padrão sem laje (cm)', 'wallH')}${f('Malha do desenho (cm)', 'grid')}
    ${f('Apoio de verga/contraverga (cm)', 'apoio')}${f('Folga mínima vedação × laje (cm)', 'folgaVed', .5)}
    <label class="cb"><input type="checkbox" data-c="respaldo" ${C.respaldo ? 'checked' : ''}> Cinta de respaldo (bloco J / canaleta U) na última fiada</label>
    <label class="cb"><input type="checkbox" data-c="flip" ${C.flip ? 'checked' : ''}> Inverter amarração (1ª fiada passa nas verticais)</label>
  </div>
  <p class="note">Altura de fiada = ${fmt(ch)} cm; respaldo modular em múltiplos de ${fmt(ch)} cm. Módulo horizontal = ${fmt(M)} cm: vão modular começa em n × ${fmt(M)} + t/2 a partir do eixo e tem largura n × ${fmt(M)} + ${fmt(C.joint)} cm. Paredes de vedação não se amarram às estruturais (junta a prumo com tela a cada 2 fiadas), não recebem cinta e param abaixo da laje com encunhamento.</p></div>
  <div class="card"><div class="ch"><h3>Regras do sistema</h3></div><div class="cfg">
    <label class="cb"><input type="checkbox" data-c="respaldoL" ${C.respaldoL ? 'checked' : ''}> Bloco J na última fiada do perímetro (senão, canaleta U)</label>
    <label class="cb"><input type="checkbox" data-c="cintasCorridas" ${C.cintasCorridas ? 'checked' : ''}> Cintas corridas nas alturas de verga e contraverga (todas as paredes)</label>
    ${f('Canaleta (cinta) a cada X fiadas em todas as paredes estruturais (0 = não)', 'canalCada')}
    ${f('Espaçamento máx. entre pilaretes (cm, 0 = livre)', 'pilMax')}${f('Grampos nos encontros a cada (cm, 0 = não)', 'grampoEsp')}${f('Consumo de cola PVA (kg/m², 0 = não)', 'cola', .01)}
  </div>
  <p class="note">${eco ? 'Padrões do tijolo ecológico: assentamento com cola PVA (junta ≈ 0), cintas de canaleta na contraverga, verga e respaldo percorrendo todas as paredes, pilaretes grauteados com no máximo ~1 m de espaçamento e grampos de 4 mm nos cantos e encontros. Com só tijolo inteiro e meio tijolo: prefira vãos com número par de meios-tijolos (múltiplos de ' + fmt(2 * M) + ' cm) e paredes de canto a canto com eixo em número ímpar de meios-tijolos (ex.: ' + fmt(25 * M) + ' ou ' + fmt(51 * M) + ' cm), para fechar sem meio tijolo e sem junta a prumo. O programa avisa as juntas a prumo que a geometria obrigar.' : 'Padrões de blocos estruturais: cinta de respaldo com bloco J no perímetro, vergas e contravergas locais, graute nos pontos definidos pelo projeto.'}</p></div>
  <div class="card"><div class="ch"><h3>Vigas, escadas e graute</h3></div><div class="cfg">
    ${f('Embutimento de viga colinear (cm)', 'apoioViga')}${f('Comprimento do coxim (cm)', 'coximL')}${f('Fiadas de coxim', 'coximF')}${f('Espelho alvo da escada (cm)', 'espelho', .5)}
    <label>Armadura padrão<input data-c="barra" value="${esc(C.barra)}"></label>
    <label class="cb"><input type="checkbox" data-c="autoGraute" ${C.autoGraute ? 'checked' : ''}> Graute automático em cantos, encontros, bordas de vãos e extremidades</label>
  </div></div>`;
  $('#cfg').innerHTML = h;
  $('#cSys').onchange = e => {
    const v = e.target.value, fam = Object.keys(FAMILIES).find(k => FAMILIES[k].sys === v);
    commit(() => { S.config = {...defaultConfig(fam), wallH:S.config.wallH}; });
    toast(v === 'ecologico' ? 'Tijolo ecológico ativado — use "Exemplo" para ver uma planta modulada para ele' : 'Blocos estruturais ativados');
  };
  $('#cFam').onchange = e => {
    const v = e.target.value;
    commit(() => {
      if (v === 'custom') { S.config.family = 'custom'; return; }
      const d = defaultConfig(v), F = FAMILIES[v];
      S.config = {...S.config, family:v, grid:F.grid, blocks:d.blocks, lines:d.lines, alt9:d.alt9, t:d.t, bh:d.bh, joint:d.joint};
    });
  };
  document.querySelectorAll('[data-b]').forEach(i => i.addEventListener('change', () => {
    const b = S.config.blocks[+i.dataset.i], fl = i.dataset.b;
    commit(() => { S.config.family = 'custom'; if (fl === 'active') b.active = i.checked; else if (fl === 'L') { const v = +i.value; if (v > 0) b.L = v; } else if (fl === 'uso') b.uso = i.value || undefined; else if (fl === 'can' || fl === 'j') b[fl] = i.checked; else b[fl] = i.value; });
  }));
  document.querySelectorAll('[data-bdel]').forEach(b => b.onclick = () => commit(() => { S.config.family = 'custom'; S.config.blocks.splice(+b.dataset.bdel, 1); }));
  $('#cAdd').onclick = () => commit(() => { S.config.family = 'custom'; S.config.blocks.push({name:'novo', L:29, kind:'especial', active:true}); });
  document.querySelectorAll('[data-c]').forEach(i => i.addEventListener('change', () => {
    const k = i.dataset.c;
    if (i.type !== 'checkbox' && k !== 'barra' && badRange(k, +String(i.value).replace(',', '.'))) { renderCfg(); return; }
    commit(() => { if (i.type === 'checkbox') S.config[k] = i.checked; else if (k === 'barra') S.config[k] = i.value; else { const v = +String(i.value).replace(',', '.'); if (isFinite(v) && v >= 0) S.config[k] = v; } });
  }));
}

/* ------------------------------ 3D ------------------------------ */
const V3 = {ok:false, dirty:true, kMax:null};
const HEX = {inteiro:0xcfd4bf, meio:0xa8d3ba, especial:0x6f9c94, compensador:0xd9b44a, can:0xf7a37f, l:0xe9875c, comp:0x065148};
function init3(){
  if (V3.ok) return true;
  const el = $('#c3');
  if (!window.THREE) { el.innerHTML = '<div class="err3">Não foi possível carregar a biblioteca 3D (three.js). Verifique a conexão e recarregue a página.</div>'; return false; }
  let r;
  try { r = new THREE.WebGLRenderer({antialias:true}); } catch (e) { el.innerHTML = '<div class="err3">Este navegador não oferece WebGL, necessário para a vista 3D.</div>'; return false; }
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  el.prepend(r.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe3e6d9);
  const cam = new THREE.PerspectiveCamera(38, 1, 5, 100000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7a70, 0.62));
  const sun = new THREE.DirectionalLight(0xfff6ea, 0.78);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004;
  scene.add(sun); scene.add(sun.target);
  const group = new THREE.Group(); scene.add(group);
  Object.assign(V3, {ok:true, r, scene, cam, sun, group, el, orb:{tx:0, ty:0, tz:0, rad:1500, th:-0.75, ph:0.95}, meshes:[]});
  const cv = r.domElement; let d = null;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); d = {x:e.clientX, y:e.clientY, pan: e.button === 2 || e.button === 1 || e.shiftKey, moved:false}; });
  cv.addEventListener('pointermove', e => {
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 1) d.moved = true;
    const o = V3.orb;
    if (d.pan) {
      const k = o.rad * 0.0012, c = Math.cos(o.th), s = Math.sin(o.th);
      o.tx += (-dx * c - dy * s * Math.cos(o.ph)) * k; o.tz += (dx * s - dy * c * Math.cos(o.ph)) * k; o.ty += dy * Math.sin(o.ph) * k * 0.6;
    } else { o.th -= dx * 0.008; o.ph = Math.max(0.05, Math.min(Math.PI / 2 - 0.02, o.ph - dy * 0.008)); }
    draw3();
  });
  cv.addEventListener('pointerup', e => { const dd = d; d = null; if (dd && !dd.moved && e.button === 0) pick3(e); });
  cv.addEventListener('wheel', e => { e.preventDefault(); V3.orb.rad = Math.max(80, Math.min(40000, V3.orb.rad * Math.exp(e.deltaY * 0.0012))); draw3(); }, {passive:false});
  return true;
}
function clear3(){
  V3.group.children.slice().forEach(m => { V3.group.remove(m); m.geometry && m.geometry.dispose(); m.material && m.material.dispose(); });
  V3.meshes = [];
}
function levels3(){
  const out = []; let zb = 0, kb = 0;
  const vis = $('#flr3') ? $('#flr3').value : 'all';
  for (const f of S.floors) {
    const res = RESALL[f.id]; if (!res) continue;
    const Hf = floorHeight(res, S.config);
    for (let r = 0; r < f.repeat; r++) {
      if (vis === 'all' || (vis === 'act' && f.id === S.active && r === 0)) out.push({res, f, zb: vis === 'act' ? 0 : zb, kb: vis === 'act' ? 0 : kb});
      zb += Hf; kb += res.maxC;
    }
    if (vis === 'act' && f.id === S.active) break;
  }
  return out;
}
function build3(){
  clear3();
  const C = S.config, j = C.joint, bh = C.bh, ch = bh + j;
  const LV = levels3();
  const maxC = Math.max(1, LV.reduce((a, L) => Math.max(a, L.kb + L.res.maxC), 0));
  if (V3.kMax === null || V3.kMax > maxC || V3.kMax === V3.maxC) V3.kMax = maxC;
  V3.maxC = maxC;
  const kMax = V3.kMax, concreto = $('#col3').value === 'concreto', xray = $('#gr3').checked;
  const groups = {}, grout = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, ZB = 0;
  const box = (l, a, len, y, sy, off, th) => l.o === 'H' ? {x:l.x1 + a, z:l.y1 + off, sx:len, sz:th, y:y + ZB, sy} : {x:l.x1 + off, z:l.y1 + a, sx:th, sz:len, y:y + ZB, sy};
  for (const Lv of LV) {
    const RS = Lv.res; ZB = Lv.zb;
    const full = kMax >= Lv.kb + RS.maxC;
    for (const l of RS.lines) {
      const t = l.t, slabAbove = RS.slabs.find(s => Math.abs(s.level - l.top) <= 1 && l.sup.some(x => x.s.id === s.id));
      for (const c of l.courses) {
        if (c.k + Lv.kb >= kMax) continue;
        for (const p of c.pieces) {
          const key = p.kind === 'comp' ? 'comp' : p.lb ? 'l' : p.can ? 'can' : p.kind;
          const len = p.x1 - p.x0, a = p.x0 + len / 2;
          const b = box(l, a, len, c.k * ch + bh / 2, bh, 0, t);
          b.info = {line:(S.floors.length > 1 ? Lv.f.name + ' · ' : '') + l.label, k:c.k + 1, name:pieceName(p), L:p.L, x0:p.x0, g:p.gc.length, cox:p.cox};
          (groups[key] = groups[key] || []).push(b);
          if (p.lb && full) { const fh = (slabAbove ? slabAbove.esp : 10) + (l.top - (c.k * ch + bh)); const fb = box(l, a, len, c.k * ch + bh + fh / 2, fh, p.flange * (t / 2 - 1.5), 3); fb.info = b.info; (groups.l = groups.l || []).push(fb); }
          if (xray && p.gc.length) holeCenters(p.x0, p.L).forEach((hc, i) => { if (p.gc.includes(i)) grout.push(box(l, hc, Math.max(2, p.L / p.cells - 5), c.k * ch + bh / 2, bh, 0, Math.max(2, t - 6))); });
          x0 = Math.min(x0, b.x - b.sx / 2); x1 = Math.max(x1, b.x + b.sx / 2); z0 = Math.min(z0, b.z - b.sz / 2); z1 = Math.max(z1, b.z + b.sz / 2);
        }
      }
    }
  }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const addInst = (arr, mat, items, shade) => {
    const mesh = new THREE.InstancedMesh(geo, mat, arr.length);
    arr.forEach((b, i) => {
      m4.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz)); mesh.setMatrixAt(i, m4);
      if (shade != null) { col.setHex(shade); const v = 0.93 + rnd() * 0.12; col.r *= v; col.g *= v; col.b *= v; mesh.setColorAt(i, col); }
    });
    mesh.castShadow = !xray; mesh.receiveShadow = true;
    if (items) { mesh.userData.items = arr; V3.meshes.push(mesh); }
    V3.group.add(mesh); return mesh;
  };
  for (const [key, arr] of Object.entries(groups)) {
    const base = concreto ? (key === 'can' || key === 'l' ? 0xc5c9bc : key === 'comp' ? 0xa8423a : 0xb3b6ac) : HEX[key];
    const mat = new THREE.MeshStandardMaterial({color:0xffffff, roughness:0.92, metalness:0, transparent:xray, opacity:xray ? 0.16 : 1, depthWrite:!xray});
    addInst(arr, mat, true, base);
  }
  if (xray && grout.length) addInst(grout, new THREE.MeshStandardMaterial({color:0x065148, roughness:.8}), false, null);
  const solid = (color, op) => new THREE.MeshStandardMaterial({color, roughness:0.85, transparent:op < 1, opacity:op});
  const put = (mat, x, y, z, sx, sy, sz, cast) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y + ZB, z); m.castShadow = cast !== false; m.receiveShadow = true; V3.group.add(m); return m; };
  const rm = new THREE.MeshStandardMaterial({color:0x7c1614, roughness:.5});
  const glass = new THREE.MeshStandardMaterial({color:0x9cc9c0, transparent:true, opacity:0.42, roughness:0.15, metalness:0.1});
  const frame = solid(0x4f5f58, 1), leaf = solid(0x8a6a4c, 1);
  const PHEX = {concreto:0x8f978a, metalico:0x4f5d6b, generico:0xb3b6ac, bloco:0xb3b6ac};
  for (const Lv of LV) {
    const RS = Lv.res; ZB = Lv.zb;
    const visK = kMax - Lv.kb; if (visK <= 0) continue;
    const hTop = visK * ch, full = visK >= RS.maxC;
    if (xray) for (const l of RS.lines) for (const p of l.pts) {
      if (p.dup) continue;
      const hh = Math.min(l.top, hTop), [x, z] = lineAt(l, p.d, 0);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, hh + 10, 8), rm); cyl.position.set(x, ZB + hh / 2 + 5, z); V3.group.add(cyl);
    }
    if (full) for (const l of RS.lines) if (l.ajuste) { const c = l.courses[l.courses.length - 1]; const b = box(l, (c.s + c.e) / 2, c.e - c.s, l.nC * ch + l.ajuste / 2, l.ajuste, 0, l.t); put(solid(0xc4cabb, 1), b.x, b.y - ZB, b.z, b.sx, b.sy, b.sz); }
    if ($('#esq3').checked) for (const l of RS.lines) for (const o of l.ops) {
      if (o.sill >= hTop) continue;
      const top = Math.min(o.sill + o.h, hTop), hh = top - o.sill, a = o.pos + o.w / 2;
      const pl = (mat, w, h, th, yc) => { const b = box(l, a, w, yc, h, 0, th); put(mat, b.x, b.y - ZB, b.z, b.sx, b.sy, b.sz, mat !== glass); };
      if (o.type === 'janela') { pl(glass, o.w - 4, hh - 4, 1, o.sill + hh / 2); pl(frame, o.w, 3, l.t * 0.6, o.sill + 1.5); if (top === o.sill + o.h) pl(frame, o.w, 3, l.t * 0.6, top - 1.5); }
      else { pl(leaf, o.w - 6, hh - 3, 3.5, o.sill + (hh - 3) / 2); if (top === o.sill + o.h) pl(frame, o.w, 3, l.t * 0.7, top - 1.5); }
    }
    for (const b of RS.beams) {
      if (b.bot >= hTop) continue;
      const bm = b.bm, hz = bm.y1 === bm.y2, len = wlen(bm) + C.t, top = Math.min(b.top, hTop), hh = top - b.bot;
      put(solid(0x9aa394, 1), (bm.x1 + bm.x2) / 2, b.bot + hh / 2, (bm.y1 + bm.y2) / 2, hz ? len : bm.b, hh, hz ? bm.b : len);
    }
    for (const l of RS.lines) for (const v of l.cverga) {
      if (v.k0 >= visK) continue;
      const y0 = v.k0 * ch, y1 = (Math.min(v.k1, visK - 1) + 1) * ch - j, bb = box(l, (v.a + v.b) / 2, v.b1 - v.a1, (y0 + y1) / 2, y1 - y0, 0, l.t);
      put(solid(0x9aa394, 1), bb.x, bb.y - ZB, bb.z, bb.sx, bb.sy, bb.sz);
    }
    for (const l of RS.lines) for (const v of (l.cbeams || [])) {
      if (v.k0 >= visK) continue;
      const y1 = Math.min(v.y1, v.k1 < visK ? v.y1 : visK * ch - j);
      for (const [a, b] of v.segs) { const bb = box(l, (a + b) / 2, b - a, (v.y0 + y1) / 2, y1 - v.y0, 0, l.t); put(solid(0x9aa394, 1), bb.x, bb.y - ZB, bb.z, bb.sx, bb.sy, bb.sz); }
    }
    for (const pi of RS.pillars) {
      const pl = pi.pl, top = Math.min(pi.top, hTop); if (top <= pi.bot) continue;
      put(solid(PHEX[pl.mat] || PHEX.generico, 1), pl.x, pi.bot + (top - pi.bot) / 2, pl.y, pl.bx, top - pi.bot, pl.by);
    }
    if ($('#laj3').checked) {
      const ext = C.t / 2 - 3;
      for (const sl of RS.slabs) {
        if (sl.level > hTop + 0.5) continue;
        put(solid(0xb7bdab, 1), (sl.x1 + sl.x2) / 2, sl.level + sl.esp / 2, (sl.y1 + sl.y2) / 2, sl.x2 - sl.x1 + 2 * ext, sl.esp, sl.y2 - sl.y1 + 2 * ext);
        x0 = Math.min(x0, sl.x1 - ext); x1 = Math.max(x1, sl.x2 + ext); z0 = Math.min(z0, sl.y1 - ext); z1 = Math.max(z1, sl.y2 + ext);
      }
      for (const st of Lv.f.stairs) {
        const si = stairInfo(st, C), r = si.r, mat = solid(0xc5c9bc, 1);
        for (let i = 0; i < si.n; i++) {
          const y1 = st.base + (i + 1) * si.espelho; if (y1 - si.espelho > hTop) break;
          const yb = Math.max(0, y1 - si.espelho - st.esp), hh = y1 - yb, p0 = i * si.piso;
          if (st.dir === '+x' || st.dir === '-x') { const xc = st.dir === '+x' ? r.x1 + p0 + si.piso / 2 : r.x2 - p0 - si.piso / 2; put(mat, xc, yb + hh / 2, (r.y1 + r.y2) / 2, si.piso, hh, r.y2 - r.y1); }
          else { const zc = st.dir === '+y' ? r.y1 + p0 + si.piso / 2 : r.y2 - p0 - si.piso / 2; put(mat, (r.x1 + r.x2) / 2, yb + hh / 2, zc, r.x2 - r.x1, hh, si.piso); }
        }
      }
    }
  }
  ZB = 0;
  if (!isFinite(x0)) { x0 = z0 = 0; x1 = z1 = 500; }
  const Htot = LV.length ? LV[LV.length - 1].zb + floorHeight(LV[LV.length - 1].res, C) : 300;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, span = Math.max(x1 - x0, z1 - z0, Htot * 0.8, 200);
  const gnd = new THREE.Mesh(new THREE.PlaneGeometry(span * 4, span * 4), new THREE.MeshStandardMaterial({color:0xc9cebb, roughness:1}));
  gnd.rotation.x = -Math.PI / 2; gnd.position.set(cx, -0.5, cz); gnd.receiveShadow = true; V3.group.add(gnd);
  const div = Math.min(200, Math.ceil(span * 3 / 100));
  const grid = new THREE.GridHelper(div * 100, div, 0xaab29e, 0xb7bdab); grid.position.set(cx, 0, cz); V3.group.add(grid);
  const sh = V3.sun.shadow.camera, R = Math.max(span, Htot) * 0.9;
  sh.left = -R; sh.right = R; sh.top = R; sh.bottom = -R; sh.near = 1; sh.far = (span + Htot) * 6; sh.updateProjectionMatrix();
  V3.sun.position.set(cx + span * 0.9, Htot + span * 1.6, cz + span * 1.2); V3.sun.target.position.set(cx, 0, cz);
  V3.bounds = {cx, cz, span, h:Htot};
  V3.dirty = false;
}
function view3(kind){
  const b = V3.bounds; if (!b) return;
  Object.assign(V3.orb, {tx:b.cx, ty:b.h * 0.35, tz:b.cz, rad:b.span * 1.9}, kind === 'top' ? {th:0, ph:Math.PI / 2 - 0.03} : {th:-0.75, ph:0.62});
  draw3();
}
function size3(){ const w = V3.el.clientWidth, h = V3.el.clientHeight; if (!w || !h) return; V3.r.setSize(w, h, false); V3.cam.aspect = w / h; V3.cam.updateProjectionMatrix(); }
function draw3(){
  if (!V3.ok) return;
  const o = V3.orb, c = V3.cam;
  c.position.set(o.tx + o.rad * Math.cos(o.ph) * Math.sin(o.th), o.ty + o.rad * Math.sin(o.ph), o.tz + o.rad * Math.cos(o.ph) * Math.cos(o.th));
  c.lookAt(o.tx, o.ty, o.tz);
  V3.r.render(V3.scene, c);
}
function pick3(e){
  const rc = new THREE.Raycaster(), r = V3.r.domElement.getBoundingClientRect();
  rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), V3.cam);
  const hit = rc.intersectObjects(V3.meshes)[0], bx = $('#info3');
  if (!hit) { bx.style.display = 'none'; return; }
  const it = hit.object.userData.items[hit.instanceId].info;
  bx.innerHTML = `<div class="tag">${esc(it.line)} · fiada ${it.k}</div><div style="font-size:14px;font-weight:700;margin:2px 0 4px;font-family:var(--mono)">${esc(it.name)}</div>Comprimento <b>${fmt(it.L)} cm</b><br>Início a <b>${fmt(it.x0)} cm</b> do eixo inicial${it.g ? `<br>${it.cox ? 'Coxim grauteado' : it.g + ' furo(s) grauteado(s)'}` : ''}`;
  bx.style.display = 'block';
}
function show3d(){
  if (!init3()) return;
  size3();
  const first = !V3.bounds;
  if (V3.dirty) build3();
  const k = $('#k3'); k.max = V3.maxC; k.value = V3.kMax; $('#k3v').textContent = `${V3.kMax}/${V3.maxC}`;
  if (first) view3('iso'); else draw3();
}
$('#leg3').innerHTML = legendHTML(false);
$('#k3').oninput = e => { V3.kMax = +e.target.value; $('#k3v').textContent = `${V3.kMax}/${V3.maxC}`; $('#info3').style.display = 'none'; build3(); draw3(); };
['#col3', '#esq3', '#laj3', '#gr3'].forEach(s => $(s).onchange = () => { build3(); draw3(); });
$('#flr3').onchange = () => { V3.kMax = null; build3(); const k = $('#k3'); k.max = V3.maxC; k.value = V3.kMax; $('#k3v').textContent = `${V3.kMax}/${V3.maxC}`; view3('iso'); };
$('#iso3').onclick = () => view3('iso');
$('#top3').onclick = () => view3('top');

/* ------------------------------ geral ------------------------------ */
let tab = 'plan';
function setTab(t){
  tab = t;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + t));
  renderAll();
}
const HINTS = {
  select:'Clique para selecionar · arraste o fundo para mover · roda do mouse para zoom',
  wall:'Parede estrutural: clique no início e no fim (encadeia). Esc, duplo clique ou botão direito encerra.',
  ved:'Parede de vedação: clique no início e no fim (encadeia). Esc encerra.',
  porta:'Clique sobre uma parede para inserir uma porta modulada',
  janela:'Clique sobre uma parede para inserir uma janela modulada',
  laje:'Laje: clique em dois cantos opostos (de eixo a eixo das paredes de apoio)',
  viga:'Viga aérea: clique nos dois apoios, sobre o eixo das paredes',
  escada:'Escada: clique em dois cantos opostos do lance; ajuste o sentido e os níveis no painel',
  graute:'Clique sobre uma parede para lançar um ponto de graute com armadura',
  fbloco:'Bloco sobre estacas: clique no ponto (encontros das paredes atraem o clique). Número de estacas e alinhamento no painel.',
  fsapata:'Sapata isolada: clique no ponto. Dimensões automáticas ou informadas no painel.',
  fbald:'Viga baldrame: clique no início e no fim, sobre os blocos/sapatas (encadeia). Esc encerra.',
  fradier:'Radier: clique em dois cantos opostos (contorno do concreto, já com o balanço).',
  pilar:'Pilar: clique num encontro de paredes ou sobre uma parede. Ele só interrompe a alvenaria; não é dimensionado nem entra no cálculo.'
};
function setTool(t){
  tool = t; draw = null; hover = null;
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('#hint').textContent = HINTS[t];
  renderPlan();
}
function renderFloorSel(){
  const opts = S.floors.slice().reverse().map(f => `<option value="${f.id}" ${f.id === S.active ? 'selected' : ''}>${esc(f.name)}${f.repeat > 1 ? ' ×' + f.repeat : ''}</option>`).join('');
  ['#floorSel', '#elevFloor'].forEach(q => { const e = $(q); if (e) e.innerHTML = opts; });
  if (nivel && !nvAt()) nivel = null;
  const fs = $('#floorSel'); if (fs) {
    fs.innerHTML = S.floors.slice().reverse().map(f => `<option value="${f.id}" ${!fundMode && !nivel && f.id === S.active ? 'selected' : ''}>${esc(f.name)}${f.repeat > 1 ? ' ×' + f.repeat : ''}</option>` + (f.id === S.active ? S.niveis.slice().sort((a, b) => b.z - a.z).map(n => `<option value="nv:${n.id}" ${!fundMode && nivel === n.id ? 'selected' : ''}>&nbsp;&nbsp;↳ ${esc(n.name)} · +${fmt(n.z)}</option>`).join('') : '')).join('') + `<option value="__fund" ${fundMode ? 'selected' : ''}>Fundação</option>`; }
}
function renderModeSel(){
  renderFloorSel();
  const s = $('#planMode');
  const blk = calcBlock();
  if (blk && ['util', 'infl', 'pan'].includes(planMode)) planMode = 'walls';
  let h = `<option value="walls">Paredes e elementos</option>` + (blk ? '' : `<option value="util">Dimensionamento: f_bk / utilização</option><option value="infl">Áreas de influência das lajes</option><option value="pan">Lajes: painéis e armaduras</option>`);
  for (let k = 0; k < RES.maxC; k++) h += `<option value="f${k}">${k + 1}ª fiada${k === 0 ? ' (marcação)' : ''}</option>`;
  s.innerHTML = h;
  if (/^f\d+$/.test(planMode) && +planMode.slice(1) >= RES.maxC) planMode = 'walls';
  s.value = planMode;
  $('#planLegend').style.display = /^f\d+$/.test(planMode) ? 'flex' : 'none';
}
function renderAll(){
  let n = 0; RES.lines.forEach(l => l.courses.forEach(c => n += c.pieces.length));
  $('.brand span').textContent = (SYSTEMS[S.config.system] || SYSTEMS.bloco).short;
  const nf = S.floors.reduce((a, f) => a + f.repeat, 0);
  $('#hsum').textContent = `${esc(actFloor().name)} · ${S.walls.length} paredes · ${n} peças · ${nf} pavimento${nf > 1 ? 's' : ''}`;
  if (tab === 'plan') { renderModeSel(); renderPlan(); renderSide(); }
  if (tab === 'elev') { renderFloorSel(); renderElev(); }
  if (tab === '3d') show3d();
  if (tab === 'quant') renderQuant();
  if (tab === 'calc') renderCalc();
  if (tab === 'conc') renderConc();
  if (tab === 'fund') renderFund();
  if (tab === 'cfg') renderCfg();
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('#planMode').onchange = e => { planMode = e.target.value; renderModeSel(); renderPlan(); };
$('#floorSel').onchange = e => { const v = e.target.value; if (v === '__fund') enterFund(true); else if (v.startsWith('nv:')) { if (fundMode) { fundMode = false; $('#tools').classList.remove('fund'); } nivel = v.slice(3); sel = null; setTool('select'); renderAll(); } else if (v === S.active) { nivel = null; if (fundMode) { fundMode = false; $('#tools').classList.remove('fund'); setTool('select'); } renderAll(); } else { if (fundMode) { fundMode = false; $('#tools').classList.remove('fund'); setTool('select'); } setFloor(v); renderAll(); } };
$('#elevFloor').onchange = e => setFloor(e.target.value);
$('#planLegend').innerHTML = legendHTML(false);
$('#elevLegend').innerHTML = legendHTML(true);
$('#elevSel').onchange = renderElev;
$('#elevLbl').onchange = renderElev;
$('#bFit').onclick = fitView;
$('#bDel').onclick = deleteSel;
$('#bUndo').onclick = doUndo;
$('#bNew').onclick = () => { commit(() => { S = migrate({config:S.config, walls:[], openings:[]}); sel = null; }); toast('Projeto limpo — Ctrl+Z desfaz'); setTool('wall'); };
$('#bSample').onclick = () => { commit(() => { S = sample(S.config.system); sel = null; }); setTimeout(fitView, 0); };
function doUndo(){ if (!undo.length) { toast('Nada para desfazer'); return; } S = migrate(JSON.parse(undo.pop())); sel = null; draw = null; RES = paginate(S); paginateAll(); V3.dirty = true; calcDirty = true; concDirty = true; fundDirty = true; save(); renderAll(); }
$('#bData').onclick = () => { syncFloor(); stamp(); $('#mText').value = JSON.stringify(S, null, 1); $('#modal').classList.add('on'); };
$('#mClose').onclick = () => $('#modal').classList.remove('on');
$('#mCopy').onclick = () => copyText($('#mText').value, 'Projeto copiado');
$('#mFile').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { $('#mText').value = t; }); };
$('#mApply').onclick = () => {
  try {
    const d = JSON.parse($('#mText').value);
    const errs = validateProject(d);
    if (errs.length) { toast('Projeto com problemas: ' + errs.slice(0, 2).join('; ')); console.warn(errs); return; }
    if (d.meta && d.meta.calc && d.meta.calc !== CALC_VERSION) setTimeout(() => toast(`Projeto salvo com a versão de cálculo ${d.meta.calc}; recalculado com a ${CALC_VERSION}`), 2600);
    commit(() => { S = migrate(d); sel = null; }); $('#modal').classList.remove('on'); setTimeout(fitView, 0); toast('Projeto carregado');
  } catch (e) { toast('Texto inválido: não é um projeto do HXF Alvenaria'); }
};
const FKEYS = {v:'select', k:'fbloco', s:'fsapata', b:'fbald', r:'fradier'};
const KEYS = {v:'select', w:'wall', q:'ved', d:'porta', j:'janela', l:'laje', b:'viga', e:'escada', g:'graute', p:'pilar'};
document.addEventListener('keydown', e => {
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); doUndo(); return; }
  if (typing || tab !== 'plan' || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === 'Escape') { if (draw) { draw = null; renderPlan(); } else { sel = null; renderPlan(); renderSide(); } }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSel(); }
  else if ((fundMode ? FKEYS : KEYS)[k]) setTool((fundMode ? FKEYS : KEYS)[k]);
  else if (k === 'f') fitView();
});
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (tab === 'plan') renderPlan(); if (tab === 'elev') renderElev(); if (tab === '3d' && V3.ok) { size3(); draw3(); } }, 120); });

S = load(); RES = paginate(S); paginateAll();
setTool('select'); renderAll(); requestAnimationFrame(fitView);
