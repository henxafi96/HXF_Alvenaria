// @ts-check
// Gerado a partir de prototipo/src/conc.js (scripts/modulariza-legado.mjs). A partir daqui este é o código-fonte.
import {fmt} from './paginacao.js';
import {slabDir, slabLoads, slabPP, supOK} from './alvenaria.js';
import {BARR, dstr} from '../concreto/barras';
import {CAA, barRow, combTxt, crackCheck, hook90, l0t, lbBasic, lbNec, psiOf, skin, steelSummary, stirrupLen, withSplices} from './norma';
// ============================================================================
// HXF Alvenaria — elementos de concreto armado (NBR 6118:2023)
// Unidades: cm, kN, kN/cm² (1 MPa = 0,1 kN/cm²)
// ============================================================================
export const CONC_DEF = {fck:25, fyk:500, caa:'II', grupo:'res', cLaje:2.5, cViga:3.0, alphaF:1.32, contMacica:true};
export const rhoMin = fck => (fck <= 30 ? 0.0015 : fck <= 35 ? 0.00164 : fck <= 40 ? 0.00179 : fck <= 45 ? 0.00194 : 0.00208);
export const TRS = [ // treliças eletrossoldadas (CA-60): nome, altura, Ø banzo inferior (2 fios)
  ['TR 08644', 8, 4.2], ['TR 08645', 8, 5.0], ['TR 12645', 12, 5.0], ['TR 12646', 12, 6.0], ['TR 16745', 16, 5.0],
  ['TR 16746', 16, 6.0], ['TR 20745', 20, 5.0], ['TR 20756', 20, 6.0], ['TR 25856', 25, 6.0]
].map(([nome, h, d]) => ({nome, h, d, A:2 * Math.PI * d * d / 400}));
export {BARR, dstr};

export function mat(P){
  const fck = P.fck, fcd = fck / 1.4 / 10, fyd = P.fyk / 1.15 / 10, fctm = 0.3 * Math.pow(fck, 2 / 3) / 10, fctd = 0.7 * fctm / 1.4;
  const Eci = 5600 * Math.sqrt(fck) / 10, ai = Math.min(1, 0.8 + 0.2 * fck / 80), Ecs = ai * Eci, Es = 21000;
  return {fck, fcd, fyd, fctm, fctd, Ecs, Es, ae:Es / Ecs, rmin:rhoMin(fck)};
}
// flexão simples, seção retangular (Md kN·cm; b, d cm)
export function flexRect(Md, b, d, M){
  const arg = 1 - Md / (0.425 * b * d * d * M.fcd);
  if (arg < 0) return {ok:false, why:'momento acima da capacidade da seção (aumentar altura)'};
  const x = 1.25 * d * (1 - Math.sqrt(arg)), xd = x / d, As = Md / (M.fyd * (d - 0.4 * x));
  return {ok: xd <= 0.45 + 1e-9, x, xd, As, why: xd > 0.45 ? `x/d = ${fmt(xd)} > 0,45 (aumentar altura)` : ''};
}
export function flexT(Md, bf, bw, h, hf, d, M){
  const r = flexRect(Md, bf, d, M);
  if (r.ok && 0.8 * r.x <= hf) return {...r, mesa:true};
  const Mf = 0.85 * M.fcd * (bf - bw) * hf * (d - hf / 2), As1 = Mf / (M.fyd * (d - hf / 2));
  const r2 = flexRect(Md - Mf, bw, d, M);
  return {...r2, As:As1 + (r2.As || 0), mesa:false};
}
export function crackedI(b, d, As, ae){
  const A = ae * As, x = (-A + Math.sqrt(A * A + 2 * b * A * d)) / b;
  return {x, I:b * x * x * x / 3 + A * (d - x) * (d - x)};
}
export function branson(Ma, Mr, Ic, III){ if (Ma <= Mr) return Ic; const r = Math.pow(Mr / Ma, 3); return Math.min(Ic, r * Ic + (1 - r) * III); }
export function mesh(As, h){ // barras por metro
  const smax = Math.min(20, 2 * h);
  for (const b of BARR.slice(0, 5)) { const s = Math.floor(b.A / As * 100); if (s >= 10) { const ss = Math.min(s, smax); return {txt:`Ø${dstr(b.d)} c/${ss}`, A:b.A * 100 / ss, d:b.d, s:ss}; } }
  const b = BARR[4]; const ss = Math.max(7, Math.floor(b.A / As * 100)); return {txt:`Ø${dstr(b.d)} c/${ss}`, A:b.A * 100 / ss, d:b.d, s:ss};
}
// viga biapoiada: forças pontuais + carga uniforme → diagramas
export function ssBeam(L, pts, w){ // L cm, pts [{a, F}] kN, w kN/cm
  const R0 = pts.reduce((s, p) => s + p.F * (L - p.a) / L, 0) + w * L / 2, R1 = pts.reduce((s, p) => s + p.F * p.a / L, 0) + w * L / 2;
  const N = 120, xs = [], M = [];
  for (let i = 0; i <= N; i++) { const x = L * i / N; let m = R0 * x - w * x * x / 2; for (const p of pts) if (p.a < x) m -= p.F * (x - p.a); xs.push(x); M.push(m); }
  return {R0, R1, xs, M};
}
export function deflect(xs, M, EI){ // y'' = M/EI, y(0) = y(L) = 0 → deslocamento máximo (cm)
  const n = xs.length, th = new Float64Array(n), y = new Float64Array(n);
  for (let i = 1; i < n; i++) { const dx = xs[i] - xs[i - 1]; th[i] = th[i - 1] + (M[i] + M[i - 1]) / 2 / EI * dx; y[i] = y[i - 1] + (th[i] + th[i - 1]) / 2 * dx; }
  const L = xs[n - 1]; let mx = 0;
  for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(y[i] - y[n - 1] * xs[i] / L));
  return mx;
}

// ----------------------------------------------------------------------------
// painéis de laje: divide cada laje pelos apoios internos (paredes estruturais e vigas)
export function panelize(f, F, P){
  const res = F.res, out = [];
  let sups = [];
  const supsFor = sl => F.sup.filter(s => supOK(s, sl)).map(s => ({o:s.o, x1:s.x1, y1:s.y1, x2:s.x2, y2:s.y2, name: s.type === 'beam' ? s.b.bm.name : s.l.label}));
  const cov = (o, c, a, b) => { // fração do segmento [a,b] na coordenada c coberta por apoios de orientação o
    const iv = sups.filter(s => s.o === o && Math.abs((o === 'V' ? s.x1 : s.y1) - c) <= 1).map(s => o === 'V' ? [s.y1, s.y2] : [s.x1, s.x2]).map(([u, v]) => [Math.max(a, u), Math.min(b, v)]).filter(([u, v]) => v > u).sort((p, q) => p[0] - q[0]);
    let tot = 0, cur = a; for (const [u, v] of iv) { if (v <= cur) continue; tot += v - Math.max(u, cur); cur = Math.max(cur, v); }
    return tot / Math.max(1e-9, b - a);
  };
  for (const sl0 of res.slabs) {
    const sl = f.slabs.find(x => x.id === sl0.id) || sl0, r = sl0; sups = supsFor(sl0);
    const xs = [...new Set([r.x1, r.x2, ...sups.filter(s => s.o === 'V' && s.x1 > r.x1 + 1 && s.x1 < r.x2 - 1 && s.y2 > r.y1 + 1 && s.y1 < r.y2 - 1).map(s => s.x1)])].sort((a, b) => a - b);
    const ys = [...new Set([r.y1, r.y2, ...sups.filter(s => s.o === 'H' && s.y1 > r.y1 + 1 && s.y1 < r.y2 - 1 && s.x2 > r.x1 + 1 && s.x1 < r.x2 - 1).map(s => s.y1)])].sort((a, b) => a - b);
    const nx = xs.length - 1, ny = ys.length - 1, par = new Map(), id = (i, j) => i * 1000 + j;
    const find = k => { while (par.get(k) !== k) k = par.get(k); return k; };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) par.set(id(i, j), id(i, j));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      if (i + 1 < nx && cov('V', xs[i + 1], ys[j], ys[j + 1]) < 0.9) par.set(find(id(i, j)), find(id(i + 1, j)));
      if (j + 1 < ny && cov('H', ys[j + 1], xs[i], xs[i + 1]) < 0.9) par.set(find(id(i, j)), find(id(i, j + 1)));
    }
    const reg = new Map();
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const k = find(id(i, j)); if (!reg.has(k)) reg.set(k, []); reg.get(k).push([i, j]); }
    let n = 0;
    for (const cells of reg.values()) {
      const x1 = Math.min(...cells.map(c => xs[c[0]])), x2 = Math.max(...cells.map(c => xs[c[0] + 1])), y1 = Math.min(...cells.map(c => ys[c[1]])), y2 = Math.max(...cells.map(c => ys[c[1] + 1]));
      const area = cells.reduce((a, c) => a + (xs[c[0] + 1] - xs[c[0]]) * (ys[c[1] + 1] - ys[c[1]]), 0);
      n++;
      out.push({f, sl, slabName:sl.name, name: reg.size > 1 ? `${sl.name}${String.fromCharCode(96 + n)}` : sl.name, x1, x2, y1, y2, Lx:x2 - x1, Ly:y2 - y1, level:sl0.level, irregular: area < (x2 - x1) * (y2 - y1) - 1});
    }
  }
  // bordas: apoio e continuidade
  for (const p of out) {
    sups = supsFor({level:p.level});
    const side = (o, c, a, b, dirOut) => {
      const sup = cov(o, c, a, b);
      const nb = out.find(q => q !== p && Math.abs(q.level - p.level) <= 1 && (o === 'V' ? Math.abs((dirOut > 0 ? q.x1 : q.x2) - c) <= 1 && Math.min(b, q.y2) - Math.max(a, q.y1) > 0.5 * (b - a) : Math.abs((dirOut > 0 ? q.y1 : q.y2) - c) <= 1 && Math.min(b, q.x2) - Math.max(a, q.x1) > 0.5 * (b - a)));
      return {sup, nb, t: sup < 0.5 ? 'L' : nb ? 'E' : 'A'};
    };
    p.edges = {L:side('V', p.x1, p.y1, p.y2, -1), R:side('V', p.x2, p.y1, p.y2, 1), B:side('H', p.y1, p.x1, p.x2, -1), T:side('H', p.y2, p.x1, p.x2, 1)};
  }
  return out;
}

export const C_DEF = n => [5 / 384, 2 / 384, 1 / 384][n], M_POS = n => [8, 14.22, 24][n], M_NEG = n => [Infinity, 8, 12][n];
export function designSlab(p, P, Pc, M){
  const sl = p.sl, tipo = sl.tipo || 'macica', ld = slabLoads(sl, P), h = sl.esp;
  const ps = psiOf(sl.uso, Pc), pk = ld.G + ld.Q, pd = 1.4 * pk, pqp = ld.G + ps.p2 * ld.Q, pfr = ld.G + ps.p1 * ld.Q;
  const r = {p, tipo, ld, pk, pd, pqp, pfr, ps, h, checks:[], memo:[], bars:[], trel:[]};
  const ok = (k, cond, txt) => r.checks.push({k, ok:cond, txt});
  const cont = (tipo === 'macica' || tipo === 'prelaje') && Pc.contMacica;
  const e = p.edges, edgeT = k => (e[k].t === 'E' && !cont ? 'A' : e[k].t);
  const nE = (a, b) => [a, b].filter(k => edgeT(k) === 'E').length;
  const free = (a, b) => [a, b].some(k => edgeT(k) === 'L');
  const Lx = p.Lx / 100, Ly = p.Ly / 100; // m
  // direção de cálculo
  let dir = slabDir(sl); // mesma direção usada na distribuição de cargas às paredes
  if (dir === 'bi' && (tipo === 'macica' || tipo === 'tre2') && Math.max(Lx, Ly) / Math.min(Lx, Ly) > 2) dir = Lx <= Ly ? 'x' : 'y';
  if (free('L', 'R') && free('B', 'T')) { ok('apoios', false, 'painel sem apoio em nenhuma direção'); r.ok = false; return r; }
  if (dir === 'bi' && free('L', 'R')) dir = 'y';
  if (dir === 'bi' && free('B', 'T')) dir = 'x';
  if (dir === 'x' && free('L', 'R')) { ok('apoios', false, 'borda livre na direção do vão (balanço não tratado)'); r.ok = false; return r; }
  if (dir === 'y' && free('B', 'T')) { ok('apoios', false, 'borda livre na direção do vão (balanço não tratado)'); r.ok = false; return r; }
  const nx = nE('L', 'R'), ny = nE('B', 'T');
  let kx = 1, ky = 0;
  if (dir === 'y') { kx = 0; ky = 1; }
  if (dir === 'bi') { const cx = C_DEF(nx), cy = C_DEF(ny); kx = cy * Ly ** 4 / (cx * Lx ** 4 + cy * Ly ** 4); ky = 1 - kx; }
  r.dir = dir; r.kx = kx; r.ky = ky; r.nx = nx; r.ny = ny;
  r.edgesTxt = `esq ${edgeT('L')} · dir ${edgeT('R')} · inf ${edgeT('B')} · sup ${edgeT('T')}`;
  const hmin = sl.uso === 'cob' ? 7 : 8;
  if (tipo === 'alveolar') {
    const L = dir === 'x' ? Lx : Ly, sob = ld.G - slabPP({...sl, capa:0}, P) + ld.Q;
    r.L = L; r.sob = sob;
    ok('esbeltez L/h', L * 100 / h <= 40, `L/h = ${fmt(L * 100 / h)} ≤ 40 (indicativo para painel alveolar)`);
    if (sl.capAdm != null && sl.capAdm !== '') ok('capacidade do fabricante', sob <= +sl.capAdm + 1e-9, `carga sobreposta ${fmt(sob)} kN/m² ≤ ${fmt(+sl.capAdm)} kN/m² (catálogo, vão ${fmt(L)} m)`);
    else ok('capacidade do fabricante', true, `informe a capacidade do catálogo para vão ${fmt(L)} m e carga sobreposta ${fmt(sob)} kN/m²`), r.pend = true;
    r.reac = pk * L / 2;
    r.memo.push(`Painel alveolar h = ${fmt(h)} cm${sl.capa ? ' + capa ' + fmt(sl.capa) + ' cm' : ''}, vão ${fmt(L)} m (${dir.toUpperCase()}), peso próprio ${fmt(slabPP(sl, P))} kN/m² (típico — conferir catálogo). Carga sobreposta característica = ${fmt(sob)} kN/m². Reação nos apoios ≈ ${fmt(r.reac)} kN/m.`);
    r.ok = r.checks.every(c => c.ok); return r;
  }
  if (tipo === 'tre1' || tipo === 'tre2') {
    const hf = sl.capa ?? 4, ie = sl.ie ?? 42, bw = sl.bw ?? 9, e_ = ie / 100, d = h - 2.0;
    ok('capa', hf >= 4, `capa ${fmt(hf)} cm ≥ 4 cm`);
    ok('intereixo', ie <= 65, `intereixo ${fmt(ie)} cm ≤ 65 cm (nervurada verificada como laje)`);
    const tr = TRS.filter(t => t.h <= h - hf + 0.1).pop() || TRS[0];
    r.dirs = [];
    for (const [dd, k, Ls] of [['x', kx, Lx], ['y', ky, Ly]]) {
      if (k <= 1e-6) continue;
      const qk = k * pk * e_, qd = 1.4 * qk, qqp = k * pqp * e_; // kN/m por nervura
      const Md = qd * Ls * Ls / 8 * 100, Vd = qd * Ls / 2; // kN·cm, kN
      const fl = flexT(Md, ie, bw, h, hf, d, M);
      const Atr = tr.A * 600 / Pc.fyk, need = Math.max(fl.As || 0, M.rmin * bw * h);
      let add = null; const falta = need - Atr;
      if (falta > 0) { outer: for (const n of [1, 2]) for (const b of BARR.slice(1, 5)) if (n * b.A >= falta) { add = {txt:`${n}Ø${dstr(b.d)}`, A:n * b.A}; break outer; } }
      const Atot = Atr + (add ? add.A : 0);
      const tRd = 0.25 * M.fctd, kk = Math.max(1, 1.6 - d / 100), rho = Math.min(Atot / (bw * d), 0.02), VRd1 = tRd * kk * (1.2 + 40 * rho) * bw * d;
      // flecha (seção T por nervura)
      const yc = (ie * hf * hf / 2 + bw * (h - hf) * (hf + (h - hf) / 2)) / (ie * hf + bw * (h - hf)), Ic = ie * hf ** 3 / 12 + ie * hf * (yc - hf / 2) ** 2 + bw * (h - hf) ** 3 / 12 + bw * (h - hf) * (hf + (h - hf) / 2 - yc) ** 2;
      const yt = h - yc, Mr = 1.2 * M.fctm * Ic / yt, /* α = 1,2 para seção T (NBR 6118, 17.3.1) */ Ma = qqp * Ls * Ls / 8 * 100;
      const cr = crackedI(ie, d, Atot, M.ae), Ieq = branson(Ma, Mr, Ic, cr.I);
      const a0 = 5 / 384 * (qqp / 100) * (Ls * 100) ** 4 / (M.Ecs * Ieq), ainf = a0 * (1 + Pc.alphaF), lim = Ls * 100 / 250;
      const res = {dd, k, Ls, qd, Md, Vd, fl, tr, add, Atot, VRd1, a0, ainf, lim, need};
      const Mfr = k * pfr * e_ * Ls * Ls / 8 * 100, phiM = Math.max(tr.d, add ? +add.txt.split('Ø')[1].replace(',', '.') : 0);
      res.fis = crackCheck(Mfr, {b:bw, bc:ie, h, d, As:Atot, phi:phiM, n:2 + (add ? +add.txt.split('Ø')[0] : 0)}, M, Pc);
      r.dirs.push(res);
      ok(`fissuração ${dd}`, res.fis.ok, res.fis.txt);
      ok(`flexão ${dd}`, fl.ok && !!(falta <= 0 || add), fl.ok ? `M_d = ${fmt(Md / 100)} kN·m/nervura → A_s = ${fmt(need)} cm²: ${tr.nome}${add ? ' + ' + add.txt : ''}` : fl.why);
      ok(`cisalhamento ${dd}`, Vd <= VRd1 + 1e-9, `V_d = ${fmt(Vd)} kN ≤ V_Rd1 = ${fmt(VRd1)} kN (nervura sem estribos)`);
      ok(`flecha ${dd}`, ainf <= lim + 1e-9, `a∞ = ${fmt(ainf * 10)} mm ≤ L/250 = ${fmt(lim * 10)} mm`);
      r.memo.push(`Direção ${dd.toUpperCase()}: vão ${fmt(Ls)} m, ${k < 1 ? `parcela k = ${fmt(k)} (Grashof), ` : ''}q_d = ${fmt(qd)} kN/m por nervura (intereixo ${fmt(ie)} cm); M_d = q_d·L²/8 = ${fmt(Md / 100)} kN·m; seção T b_f = ${fmt(ie)}, b_w = ${fmt(bw)}, h = ${fmt(h)}, h_f = ${fmt(hf)}, d = ${fmt(d)} cm → A_s = ${fmt(fl.As || 0)} cm² (mín. ${fmt(M.rmin * bw * h)}); treliça ${tr.nome} (2Ø${dstr(tr.d)} CA-60 ≈ ${fmt(Atr)} cm² equivalentes em CA-50)${add ? ` + ${add.txt} CA-50` : ''}. V_Rd1 = ${fmt(VRd1)} kN. Flecha: M_a = ${fmt(Ma / 100)} kN·m, M_r = ${fmt(Mr / 100)} kN·m, I_eq = ${fmt(Ieq)} cm⁴, a₀ = ${fmt(a0 * 10)} mm, a∞ = a₀(1 + ${fmt(Pc.alphaF)}) = ${fmt(ainf * 10)} mm.`);
    }
    ok('espessura mínima', h >= hmin, `h = ${fmt(h)} ≥ ${hmin} cm`);
    r.ok = r.checks.every(c => c.ok); return r;
  }
  // maciça e pré-laje: faixas de Grashof
  const c = Pc.cLaje, phi = 0.8, dS = h - c - phi / 2, dL = dS - phi;
  const shortX = (dir === 'x') || (dir === 'bi' && Lx <= Ly);
  r.dirs = [];
  for (const [dd, k, Ls, nn] of [['x', kx, Lx, nx], ['y', ky, Ly, ny]]) {
    if (k <= 1e-6) {
      if (dir !== 'bi') { // armadura de distribuição
        const main = r.dirs[0] || null; r.distr = true;
        r.dirs.push({dd, dist:true, As:0, nn:0});
      }
      continue;
    }
    const d = (dd === 'x') === shortX ? dS : dL;
    const Mp = k * pd * Ls * Ls / M_POS(nn) * 100, Mn = nn ? k * pd * Ls * Ls / M_NEG(nn) * 100 : 0; // kN·cm/m
    const fp = flexRect(Mp, 100, d, M), fn = nn ? flexRect(Mn, 100, d, M) : null;
    const minP = (dir === 'bi' ? 0.67 : 1) * M.rmin * 100 * h, minN = M.rmin * 100 * h;
    const AsP = Math.max(fp.As || 0, minP), AsN = nn ? Math.max(fn.As || 0, minN) : 0;
    const mp = mesh(AsP, h), mn = nn ? mesh(AsN, h) : null;
    const reac = k * pd * Ls * (nn ? 0.625 : 0.5);
    const tRd = 0.25 * M.fctd, kk = Math.max(1, 1.6 - d / 100), rho = Math.min(mp.A / (100 * d), 0.02), VRd1 = tRd * kk * (1.2 + 40 * rho) * 100 * d;
    const fisP = crackCheck(k * pfr * Ls * Ls / M_POS(nn) * 100, {b:100, h, d, As:mp.A, phi:mp.d, s:mp.s}, M, Pc), fisN = nn ? crackCheck(k * pfr * Ls * Ls / M_NEG(nn) * 100, {b:100, h, d, As:mn.A, phi:mn.d, s:mn.s}, M, Pc) : null;
    r.dirs.push({dd, k, Ls, nn, d, Mp, Mn, fp, fn, AsP, AsN, mp, mn, reac, VRd1, fisP, fisN});
    ok(`fissuração ${dd}`, fisP.ok && (!fisN || fisN.ok), `vão: ${fisP.txt}${fisN ? ' · apoio: ' + fisN.txt : ''}`);
    ok(`flexão ${dd}`, fp.ok && (!fn || fn.ok), fp.ok ? `M+ = ${fmt(Mp / 100)} kN·m/m → ${mp.txt}${mn ? ` · M− = ${fmt(Mn / 100)} → ${mn.txt}` : ''}` : fp.why);
    ok(`cisalhamento ${dd}`, reac <= VRd1 + 1e-9, `V_d = ${fmt(reac)} kN/m ≤ V_Rd1 = ${fmt(VRd1)} kN/m (sem estribos)`);
  }
  // distribuição (unidirecional)
  for (const x of r.dirs) if (x.dist) {
    const main = r.dirs.find(q => !q.dist), As = Math.max(0.2 * (main ? main.mp.A : 0), 0.9, 0.5 * M.rmin * 100 * h);
    x.AsP = As; x.mp = mesh(As, h);
  }
  // flecha na direção principal (menor vão ou a única)
  const md = r.dirs.filter(q => !q.dist).sort((a, b) => b.k - a.k)[0];
  if (md) {
    const nn = md.nn, qqp = md.k * pqp, Ic = 100 * h ** 3 / 12, Mr = 1.5 * M.fctm * Ic / (h / 2), Ma = qqp * md.Ls ** 2 / M_POS(nn) * 100;
    const cr = crackedI(100, md.d, md.mp.A, M.ae), Ieq = branson(Ma, Mr, Ic, cr.I);
    const a0 = C_DEF(nn) * (qqp / 100) * (md.Ls * 100) ** 4 / (M.Ecs * Ieq), ainf = a0 * (1 + Pc.alphaF), lim = Math.min(Lx, Ly) * 100 / 250;
    r.flecha = {a0, ainf, lim, Ma, Mr, Ieq};
    ok('flecha', ainf <= lim + 1e-9, `a∞ = ${fmt(ainf * 10)} mm ≤ ℓ/250 = ${fmt(lim * 10)} mm`);
  }
  ok('espessura mínima', h >= hmin, `h = ${fmt(h)} ≥ ${hmin} cm (NBR 6118, 13.2.4.1)`);
  r.memo.push(`Combinações (${ps.nome.split(' (')[0]}): ${combTxt(ps)}. p_d = 1,4·(${fmt(ld.G)} + ${fmt(ld.Q)}) = ${fmt(pd)} kN/m²; frequente ${fmt(pfr)} kN/m²; quase permanente ${fmt(pqp)} kN/m². Bordas: ${r.edgesTxt} (E = engastada/contínua, A = apoiada). ${dir === 'bi' ? `Armada em cruz: k_x = ${fmt(kx)}, k_y = ${fmt(ky)} (Grashof, flechas iguais nas faixas centrais).` : `Armada em uma direção (${dir.toUpperCase()}).`}`);
  for (const x of r.dirs) {
    if (x.dist) { r.memo.push(`Direção ${x.dd.toUpperCase()}: armadura de distribuição máx(0,2·A_s,princ; 0,9 cm²/m; 0,5·ρ_mín·b·h) = ${fmt(x.AsP)} cm²/m → ${x.mp.txt}.`); continue; }
    r.memo.push(`Direção ${x.dd.toUpperCase()}: ℓ = ${fmt(x.Ls)} m, ${x.nn} engaste(s); M+ = k·p_d·ℓ²/${fmt(M_POS(x.nn))} = ${fmt(x.Mp / 100)} kN·m/m, d = ${fmt(x.d)} cm → A_s = ${fmt(x.fp.As || 0)} (mín. ${fmt((dir === 'bi' ? 0.67 : 1) * M.rmin * 100 * h)}) cm²/m → <b>${x.mp.txt}</b>${x.nn ? `; M− = k·p_d·ℓ²/${fmt(M_NEG(x.nn))} = ${fmt(x.Mn / 100)} kN·m/m → A_s = ${fmt(x.AsN)} cm²/m → <b>${x.mn.txt}</b> (sobre o apoio)` : ''}; reação ${fmt(x.reac)} kN/m, V_Rd1 = ${fmt(x.VRd1)} kN/m.`);
  }
  if (r.flecha) r.memo.push(`Flecha: M_a = ${fmt(r.flecha.Ma / 100)} kN·m/m, M_r = ${fmt(r.flecha.Mr / 100)} kN·m/m, I_eq (Branson) = ${fmt(r.flecha.Ieq)} cm⁴/m, a₀ = ${fmt(r.flecha.a0 * 10)} mm, a∞ = ${fmt(r.flecha.ainf * 10)} mm.`);
  if (tipo === 'prelaje') {
    const md2 = r.dirs.find(q => !q.dist);
    if (md2) { const t = TRS.filter(t => t.h <= h - 4 + 0.1).pop() || TRS[0], s = 40, Atr = t.A * 600 / Pc.fyk * 100 / s, comp = Math.max(0, md2.mp.A - Atr), cb = comp > 0.05 ? mesh(comp, h) : null; r.prelaje = {tr:t.nome, s, comp, cb}; r.memo.push(`Pré-laje (painéis de ~1,25 m): treliças ${t.nome} a cada ${s} cm na direção ${md2.dd.toUpperCase()} (≈ ${fmt(Atr)} cm²/m equivalentes)${cb ? ` + complemento ${fmt(comp)} cm²/m na placa → ${cb.txt}` : ' — atende sem complemento'}; capa concretada na obra. Escoramento conforme fabricante.`); }
  }
  if (p.irregular) r.memo.push('Painel não retangular: calculado pelo retângulo envolvente (a favor da segurança).');
  r.ok = r.checks.every(c => c.ok);
  return r;
}

// ----------------------------------------------------------------------------
// vigas biapoiadas de concreto (vigas aéreas e vergas de concreto)
export function designRCBeam(spec, Pc, M){
  // spec: {name, L (cm), b, h, w_g, w_q (kN/cm uniforme), pts:[{a, G, Q}], hasWalls}
  const {L, b, h} = spec, c = Pc.cViga, d = h - c - 0.5 - 0.6;
  const r = {spec, checks:[], memo:[]}, ok = (k, cond, txt) => r.checks.push({k, ok:cond, txt});
  const g = ssBeam(L, spec.pts.map(p => ({a:p.a, F:p.G})), spec.wg), q = ssBeam(L, spec.pts.map(p => ({a:p.a, F:p.Q})), spec.wq);
  const Md = Math.max(...g.M.map((m, i) => 1.4 * (m + q.M[i]))), Vd = 1.4 * Math.max(g.R0 + q.R0, g.R1 + q.R1);
  r.Md = Md; r.Vd = Vd; r.R = [g.R0 + q.R0, g.R1 + q.R1]; r.d = d;
  ok('largura mínima', b >= 12 - 1e-9, `b_w = ${fmt(b)} ≥ 12 cm`);
  const fl = flexRect(Md, b, d, M), Asmin = M.rmin * b * h, As = Math.max(fl.As || 0, Asmin);
  r.fl = fl; r.As = As;
  let bars = null;
  for (const bb of BARR.slice(2)) {
    const n = Math.max(2, Math.ceil(As / bb.A - 1e-9)); if (n > 8) continue;
    const ah = Math.max(2, bb.d / 10, 1.2 * 1.9), per = Math.floor((b - 2 * (c + 0.5) + ah) / (bb.d / 10 + ah));
    if (per < 2) continue;
    bars = {txt:`${n}Ø${dstr(bb.d)}${n > per ? ` (${Math.ceil(n / per)} camadas)` : ''}`, A:n * bb.A, n, d:bb.d, camadas:Math.ceil(n / per)};
    if (n <= per) break;
  }
  r.bars = bars;
  ok('flexão', fl.ok && !!bars, fl.ok ? `M_d = ${fmt(Md / 100)} kN·m → A_s = ${fmt(As)} cm² (mín. ${fmt(Asmin)}) → ${bars ? bars.txt : '—'}` : fl.why);
  // cisalhamento (modelo I)
  const fcdk = M.fcd, VRd2 = 0.27 * (1 - M.fck / 250) * fcdk * b * d, Vc = 0.6 * M.fctd * b * d, fywd = 43.5;
  const aswMin = 0.2 * (M.fctm * 10) / 500 * b; // cm²/cm
  const asw = Math.max((Vd - Vc) / (0.9 * d * fywd), aswMin);
  const smax = Vd <= 0.67 * VRd2 ? Math.min(0.6 * d, 30) : Math.min(0.3 * d, 20);
  let est = null;
  for (const bb of [BARR[0], BARR[1], BARR[2]]) { const s = Math.floor(Math.min(smax, 2 * bb.A / asw)); if (s >= 7) { est = {txt:`Ø${dstr(bb.d)} c/${s}`, s, d:bb.d}; break; } }
  r.VRd2 = VRd2; r.Vc = Vc; r.asw = asw; r.est = est;
  ok('bielas', Vd <= VRd2 + 1e-9, `V_Sd = ${fmt(Vd)} kN ≤ V_Rd2 = ${fmt(VRd2)} kN`);
  ok('estribos', !!est, est ? `A_sw/s = ${fmt(asw * 100)} cm²/m → estribos ${est.txt} (2 ramos)` : 'estribos muito próximos — aumentar a seção');
  // flecha
  const ps = spec.ps || psiOf('', Pc);
  const qp = g.M.map((m, i) => m + ps.p2 * q.M[i]), Ma = Math.max(...qp), Ic = b * h ** 3 / 12, Mr = 1.5 * M.fctm * Ic / (h / 2);
  const cr = crackedI(b, d, bars ? bars.A : As, M.ae), Ieq = branson(Ma, Mr, Ic, cr.I);
  const a0 = deflect(g.xs, qp, M.Ecs * Ieq), ainf = a0 * (1 + Pc.alphaF), lim = L / 250;
  r.fle = {a0, ainf, lim, Ma, Mr, Ieq};
  ok('flecha total', ainf <= lim + 1e-9, `a∞ = ${fmt(ainf * 10)} mm ≤ L/250 = ${fmt(lim * 10)} mm`);
  if (spec.hasWalls) {
    const self = ssBeam(L, [], spec.wSelf || 0), aS = deflect(self.xs, self.M, M.Ecs * Ieq), inc = ainf - aS, lw = Math.min(L / 500, 1.0);
    r.fle.inc = inc; r.fle.lw = lw;
    ok('flecha após a parede', inc <= lw + 1e-9, `a (após a alvenaria) = ${fmt(inc * 10)} mm ≤ mín(L/500; 10 mm) = ${fmt(lw * 10)} mm`);
  }
  // fissuração (combinação frequente), armadura de pele e ancoragem no apoio
  const Mfr = Math.max(...g.M.map((m, i) => m + ps.p1 * q.M[i]));
  if (bars) { r.fis = crackCheck(Mfr, {b, h, d, As:bars.A, phi:bars.d, n:Math.ceil(bars.n / (bars.camadas || 1))}, M, Pc); ok('fissuração', r.fis.ok, r.fis.txt); }
  r.pele = skin(b, h);
  const al = Math.min(d, Math.max(0.5 * d, d * Vd / (2 * Math.max(1e-6, Vd - Vc)))), Rst = al / d * Vd, AsA = Math.max(Rst / M.fyd, (bars ? bars.A : As) / 3);
  if (bars) {
    const an = lbNec(bars.d, M, AsA, bars.A, true), avail = (spec.apoio || 14) - c, need = Math.max(an.lbn, 2.5 * bars.d / 10 + 5.5 * bars.d / 10, 6);
    r.anc = {...an, al, Rst, AsA, avail, need};
    ok('ancoragem no apoio', need <= avail + 1e-9, `a_l = ${fmt(al)} cm, R_st = ${fmt(Rst)} kN → A_s,apoio = ${fmt(AsA)} cm²; ℓ_b = ${fmt(an.lb)} cm, ℓ_b,nec (gancho 90°) = ${fmt(need)} cm ≤ ${fmt(avail)} cm disponíveis`);
  }
  r.top = Md > 0 ? {n:2, d:6.3} : {n:2, d:6.3};
  r.memo.push(`Combinações: ${combTxt(ps)}.`);
  r.memo.push(`Seção ${fmt(b)}×${fmt(h)} cm, d = ${fmt(d)} cm, vão ${fmt(L / 100)} m (biapoiada). Reações características: ${fmt(r.R[0])} e ${fmt(r.R[1])} kN.`);
  if (r.fis) r.memo.push(`Fissuração (ELS-W, 17.3.3.2, combinação frequente): M_freq = ${fmt(Mfr / 100)} kN·m; ${r.fis.txt}.`);
  if (r.anc) r.memo.push(`Ancoragem no apoio (18.3.2.4): decalagem a_l = ${fmt(al)} cm; R_st = (a_l/d)·V_d = ${fmt(Rst)} kN; ℓ_b = φ/4·f_yd/f_bd = ${fmt(r.anc.lb)} cm (boa aderência); ℓ_b,nec com gancho = ${fmt(r.anc.need)} cm.`);
  if (r.pele) r.memo.push(`Armadura de pele (h > 60 cm): ${r.pele.txt}.`);
  r.memo.push(`Flexão: M_d = ${fmt(Md / 100)} kN·m; x = ${fmt(fl.x || 0)} cm (x/d = ${fmt(fl.xd || 0)} ≤ 0,45); A_s = M_d/(f_yd·(d − 0,4x)) = ${fmt(fl.As || 0)} cm²; A_s,mín = ${fmt(M.rmin * 100)}%·b·h = ${fmt(Asmin)} cm² → <b>${bars ? bars.txt : '—'}</b> + 2Ø6,3 porta-estribos.`);
  r.memo.push(`Cisalhamento (modelo I): V_Sd = ${fmt(Vd)} kN; V_Rd2 = 0,27·α_v2·f_cd·b·d = ${fmt(VRd2)} kN; V_c = 0,6·f_ctd·b·d = ${fmt(Vc)} kN; A_sw/s = ${fmt(asw * 100)} cm²/m (mín. ${fmt(aswMin * 100)}) → <b>${est ? est.txt : '—'}</b>.`);
  r.memo.push(`Flecha (quase permanente, ψ₂ = ${fmt(ps.p2)}): M_a = ${fmt(Ma / 100)} kN·m, M_r = ${fmt(Mr / 100)} kN·m, I_eq = ${fmt(Ieq)} cm⁴, a₀ = ${fmt(a0 * 10)} mm, a∞ = ${fmt(ainf * 10)} mm${spec.hasWalls ? `; após a alvenaria ${fmt(r.fle.inc * 10)} mm` : ''}.`);
  r.ok = r.checks.every(c => c.ok);
  return r;
}

export const esc0 = t => String(t).replace(/[&<>]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;'}[c]));
export function concAll(S, RESALL, CALC){
  const Pc = {...CONC_DEF, ...(S.conc || {})}, P = CALC.P, M = mat(Pc);
  const out = {Pc, M, slabs:[], beams:[], vergas:[], warn:[], bars:[], trel:[]};
  const C = S.config, ca = CAA[Pc.caa] || CAA.II, multi = S.floors.length > 1;
  out.ps = psiOf('', Pc);
  if (!(Pc.fck >= 20 && Pc.fck <= 50)) out.warn.push(`f_ck = ${fmt(Pc.fck)} MPa fora da faixa do programa (C20 a C50, grupo I da NBR 6118): as fórmulas de flexão, f_ctm e ρ_mín usadas valem só nessa faixa.`);
  if (Pc.cLaje < ca.cL - 1e-9) out.warn.push(`Cobrimento de lajes ${fmt(Pc.cLaje)} cm menor que o mínimo da CAA ${Pc.caa} (${fmt(ca.cL)} cm, Tabela 7.2).`);
  if (Pc.cViga < ca.cV - 1e-9) out.warn.push(`Cobrimento de vigas ${fmt(Pc.cViga)} cm menor que o mínimo da CAA ${Pc.caa} (${fmt(ca.cV)} cm, Tabela 7.2).`);
  const pre = f => multi ? f.name + ' · ' : '';
  for (const f of S.floors) {
    const F = CALC.prep && CALC.prep[f.id]; if (!F) continue;
    for (const p of panelize(f, F, P)) { const r = designSlab(p, P, Pc, M); out.slabs.push(r); slabBars(r, pre(f) + p.name, C.t, Pc.cLaje, M, f.repeat || 1, out); }
  }
  for (const br of (CALC.beams || [])) {
    const bm = br.bm, BIN = br.BIN;
    const pts = [];
    for (let i = 0; i < br.G.length; i++) if (br.G[i] || br.Q[i]) pts.push({a:Math.min(br.Lc, (i + 0.5) * BIN), G:br.G[i], Q:br.Q[i]});
    for (const p of br.P) pts.push(p);
    const r = designRCBeam({name:bm.name, L:br.Lc, b:bm.b, h:bm.h, wg:br.self / 100, wq:0, wSelf:br.self / 100, pts, hasWalls:br.hasWalls, apoio:C.t, ps:out.ps}, Pc, M);
    out.beams.push({...r, br, floor:br.floor, name:bm.name});
    out.bars.push(...beamBars(pre(br.floor) + bm.name, r, br.Lc + C.t, bm.b, bm.h, Pc.cViga, M, br.floor.repeat || 1));
  }
  for (const v of (CALC.vergas || []).filter(v => v.concreto)) {
    const rec = v.rec, L = rec.lef * 100, b = v.l.t, h = rec.hv, wk = rec.qd / 1.4 / 100;
    const r = designRCBeam({name:v.name, L, b, h, wg:wk, wq:0, wSelf:Pc && P.gConc * b * h / 1e4 / 100, pts:[], hasWalls:true, apoio:C.apoio, ps:out.ps}, Pc, M);
    out.vergas.push({...r, v, floor:v.floor, name:v.name, canaleta:v.canaleta, viaViga:v.viaViga});
    if (!v.viaViga) out.bars.push(...beamBars(pre(v.floor) + 'Verga ' + v.name.split(' · ')[0] + ' ' + v.l.label, r, v.o.w + 2 * C.apoio, b, h, Pc.cViga, M, v.floor.repeat || 1));
  }
  // escadas: laje inclinada armada numa direção, biapoiada nas bordas de saída e chegada
  out.stairs = (CALC.stairs || []).map(rec => { const r = designStair(rec, Pc, M, out.ps); out.bars.push(...stairBars(pre(rec.f) + rec.st.name, r, rec, Pc.cLaje, M, rec.f.repeat || 1)); return r; });
  // vigas de respaldo e intermediárias (apoiadas continuamente na alvenaria)
  out.cintas = [];
  for (const f of S.floors) {
    const res = RESALL[f.id]; if (!res) continue;
    for (const l of res.lines) for (const cb of (l.cbeams || [])) {
      if (!cb.segs.length) continue;
      const b = l.t, h = cb.y1 - cb.y0, c = Pc.cViga, d = h - c - 0.5 - 0.5, len = cb.segs.reduce((a, [x, y]) => a + y - x, 0);
      const vs = out.vergas.filter(v => v.viaViga === cb.name && v.floor.id === f.id);
      const AsMin = M.rmin * b * h, need = Math.max(AsMin, ...vs.map(v => v.bars ? v.bars.A : 0));
      let inf = null; for (const bb of BARR.slice(2)) { const n = Math.max(2, Math.ceil(need / bb.A - 1e-9)); if (n <= 3) { inf = {n, d:bb.d, A:n * bb.A, txt:`${n}Ø${dstr(bb.d)}`}; break; } }
      if (!inf) { const bb = BARR[5], n = Math.ceil(need / bb.A); inf = {n, d:bb.d, A:n * bb.A, txt:`${n}Ø${dstr(bb.d)}`}; }
      const sup = {n:2, d:h >= 25 ? 8 : 6.3, txt:`2Ø${h >= 25 ? 8 : '6,3'}`};
      const smaxE = Math.floor(Math.min(30, 0.6 * Math.max(d, 5)));
      const ev = vs.reduce((m, v) => (v.est && (!m || v.est.s < m.s) ? v.est : m), null);
      const est = ev && ev.s < 15 ? {s:15, sv:ev.s, txt:`${ev.txt} nos vãos · Ø5 c/15 no resto`} : {s:15, txt:'Ø5 c/15'};
      const checks = [], memo = [];
      checks.push({k:'altura mínima', ok:h >= 10, txt:`h = ${fmt(h)} cm ${h >= 10 ? '≥' : '<'} 10 cm`});
      checks.push({k:'armadura mínima', ok:true, txt:`A_s,mín = ${fmt(M.rmin * 100)}%·b·h = ${fmt(AsMin)} cm² → ${inf.txt} (${fmt(inf.A)} cm²)`});
      vs.forEach(v => checks.push({k:'trecho sobre ' + v.v.o.type, ok:v.ok, txt:`${v.name.split(' · ')[0]}: M_d = ${fmt(v.Md / 100)} kN·m → ${v.bars ? v.bars.txt : '—'}, ${v.est ? v.est.txt : ''}, flecha ${fmt(v.fle.ainf * 10)} mm`}));
      memo.push(`${cb.tipo === 'resp' ? 'Viga de respaldo' : 'Viga intermediária'} ${esc0(cb.name)}: seção ${fmt(b)}×${fmt(h)} cm (fiadas ${cb.k0 + 1}${cb.k1 > cb.k0 ? '–' + (cb.k1 + 1) : ''}, ${fmt(cb.y0)} a ${fmt(cb.y1)} cm), comprimento ${fmt(len / 100)} m em ${cb.segs.length} trecho(s). Apoiada continuamente na alvenaria: fora dos vãos funciona como cinta (amarração, distribuição de cargas e travamento do topo), com armadura mínima.`);
      if (vs.length) memo.push(`Sobre ${vs.length} abertura(s) a viga funciona como verga (biapoiada, ℓ_ef = vão + apoios): a armadura inferior corrida é a maior entre a mínima e a exigida nesses trechos. Detalhes na tabela de vergas de concreto.`);
      memo.push(`Armadura: inferior ${inf.txt} corrida, superior ${sup.txt} (porta-estribos), estribos ${est.txt}. Concreto ${fmt(b * h * len / 1e6)} m³.`);
      const steelKg = (inf.n * BARR.find(x => x.d === inf.d).A + 2 * Math.PI * sup.d * sup.d / 400) * len * 0.785 / 100 + Math.ceil(len / est.s) * 2 * (b + h - 4 * c) * (est.sv ? 1.3 : 1) * 0.196 * 0.785 / 100;
      out.cintas.push({floor:f, l, cb, name:cb.name, tipo:cb.tipo, b, h, len, inf, sup, est, vs, vol:b * h * len / 1e6, kg:steelKg, ok:checks.every(c => c.ok), checks, memo});
      const rep_ = f.repeat || 1, nm = pre(f) + cb.name;
      cb.segs.forEach(([a0, b0], si) => {
        const Ls = b0 - a0, s1 = withSplices(Ls - 2 * c, inf.d, M), s2 = withSplices(Ls - 2 * c, sup.d, M), tag = cb.segs.length > 1 ? ` (trecho ${si + 1})` : '';
        out.bars.push(barRow(nm, 'N1', inf.d, inf.n * rep_, s1.len, 'inferior' + tag + (s1.n ? `, ${s1.n} emenda(s) de ${s1.l0} cm` : '')));
        out.bars.push(barRow(nm, 'N2', sup.d, sup.n * rep_, s2.len, 'superior' + tag + (s2.n ? `, ${s2.n} emenda(s) de ${s2.l0} cm` : '')));
        out.bars.push(barRow(nm, 'N3', 5, (Math.ceil((Ls - 2 * c) / 15) + 1) * rep_, stirrupLen(b, h, c, 5), 'estribo' + tag));
      });
    }
  }
  // comprimentos de ancoragem e traspasse por bitola usada
  const ds = [...new Set(out.bars.map(r => r.phi))].filter(d => d >= 6.3).sort((a, b) => a - b);
  out.anc = ds.map(d => ({d, lb:lbBasic(d, M, true), lbm:lbBasic(d, M, false), lbg:lbNec(d, M, 1, 1, true).lbn, l50:l0t(d, M, 1, 1, 50), l100:l0t(d, M, 1, 1, 100)}));
  out.resumo = steelSummary(out.bars);
  return out;
}
export function designStair(rec, Pc, M, ps){
  const {st, si, Lh, cosA, G, Q} = rec, h = st.esp, c = Pc.cLaje, phi = 0.8, d = h - c - phi / 2;
  const r = {rec, st, name:st.name, h, Lh, checks:[], memo:[]}, ok = (k, cond, txt) => r.checks.push({k, ok:cond, txt});
  const pd = 1.4 * (G + Q), pfr = G + ps.p1 * Q, pqp = G + ps.p2 * Q, L = Lh;
  const Md = pd * L * L / 8 * 100, Vd = pd * L / 2; // por metro de largura (projeção horizontal)
  const fl = flexRect(Md, 100, d, M), As = Math.max(fl.As || 0, M.rmin * 100 * h), mp = mesh(As, h);
  const dist = mesh(Math.max(0.2 * mp.A, 0.9, 0.5 * M.rmin * 100 * h), h);
  const tRd = 0.25 * M.fctd, kk = Math.max(1, 1.6 - d / 100), VRd1 = tRd * kk * (1.2 + 40 * Math.min(0.02, mp.A / (100 * d))) * 100 * d;
  const Ic = 100 * h ** 3 / 12, Mr = 1.5 * M.fctm * Ic / (h / 2), Ma = pqp * L * L / 8 * 100, cr = crackedI(100, d, mp.A, M.ae), Ieq = branson(Ma, Mr, Ic, cr.I);
  const Linc = L / cosA, a0 = 5 / 384 * (pqp * cosA / 100) * (Linc * 100) ** 4 / (M.Ecs * Ieq), ainf = a0 * (1 + Pc.alphaF), lim = Linc * 100 / 250;
  const fis = crackCheck(pfr * L * L / 8 * 100, {b:100, h, d, As:mp.A, phi:mp.d, s:mp.s}, M, Pc);
  Object.assign(r, {pd, Md, Vd, fl, As, mp, dist, VRd1, a0, ainf, lim, fis, Linc});
  ok('flexão', fl.ok, fl.ok ? `M_d = ${fmt(Md / 100)} kN·m/m → A_s = ${fmt(As)} cm²/m → ${mp.txt}` : fl.why);
  ok('cisalhamento', Vd <= VRd1 + 1e-9, `V_d = ${fmt(Vd)} kN/m ≤ V_Rd1 = ${fmt(VRd1)} kN/m (sem estribos)`);
  ok('fissuração', fis.ok, fis.txt);
  ok('flecha', ainf <= lim + 1e-9, `a∞ = ${fmt(ainf * 10)} mm ≤ ℓ_inclinado/250 = ${fmt(lim * 10)} mm`);
  ok('espessura', h >= 10, `h = ${fmt(h)} cm ${h >= 10 ? '≥' : '<'} 10 cm (laje de escada)`);
  ok('degraus', si.espelho >= 16 && si.espelho <= 19, `espelho ${fmt(si.espelho)} cm (16 a 19), piso ${fmt(si.piso)} cm, 2e + p = ${fmt(2 * si.espelho + si.piso)} cm`);
  for (const e of rec.edges) ok(`apoio na ${e.nm}`, !!e.apoio, e.apoio ? `${e.apoio}: R_k = ${fmt(e.Gk + e.Qk)} kN (${fmt((e.Gk + e.Qk) / rec.width)} kN/m)` : 'sem apoio — lance parede, viga ou laje de patamar');
  r.memo.push(`Combinações: ${combTxt(ps)}. Laje inclinada h = ${fmt(h)} cm, ${si.n} degraus (e = ${fmt(si.espelho)} cm, p = ${fmt(si.piso)} cm), largura ${fmt(rec.width)} m, vão horizontal ${fmt(L)} m (inclinado ${fmt(Linc)} m, cos α = ${fmt(cosA)}).`);
  r.memo.push(`Cargas por m² de projeção horizontal: peso próprio g_c·h/cos α + g_c·e/2 = ${fmt(rec.pp)}; revestimento ${fmt(G - rec.pp)}; q = ${fmt(Q)} kN/m² (NBR 6120, escada). p_d = ${fmt(pd)} kN/m². Biapoiada: M_d = p_d·ℓ²/8 = ${fmt(Md / 100)} kN·m/m, d = ${fmt(d)} cm → <b>${mp.txt}</b> longitudinal, distribuição <b>${dist.txt}</b>; V_d = ${fmt(Vd)} kN/m.`);
  r.memo.push(`Flecha (Branson, ELS-QP): a₀ = ${fmt(a0 * 10)} mm, a∞ = ${fmt(ainf * 10)} mm. Nas bordas apoiadas em laje de patamar a reação entra como carga distribuída nesse patamar; borda no piso do pavimento descarrega na laje ou fundação de baixo (não somada nas paredes).`);
  r.ok = r.checks.every(x => x.ok);
  return r;
}
export function stairBars(name, r, rec, c, M, rep){
  const w = rec.width * 100, Linc = r.Linc * 100, rows = [];
  rows.push(barRow(name, 'N1', r.mp.d, (Math.floor((w - 2 * c) / r.mp.s) + 1) * rep, Linc - 2 * c + 2 * Math.max(10, r.h - 2 * c), `longitudinal inferior (${r.mp.txt})`));
  rows.push(barRow(name, 'N2', r.dist.d, (Math.floor((Linc - 2 * c) / r.dist.s) + 1) * rep, w - 2 * c, `distribuição (${r.dist.txt})`));
  rows.push(barRow(name, 'N3', r.mp.d, 2 * (Math.floor((w - 2 * c) / r.mp.s) + 1) * rep, Math.ceil(0.25 * r.Lh * 100 + 2 * (r.h - 2 * c)), 'negativa construtiva nas bordas (¼ do vão)'));
  return rows;
}
// quadro de ferros de uma viga biapoiada
export function beamBars(name, r, Ltot, b, h, c, M, rep){
  const rows = [];
  if (r.bars) { const sp = withSplices(Ltot - 2 * c + 2 * hook90(r.bars.d), r.bars.d, M); rows.push(barRow(name, 'N1', r.bars.d, r.bars.n * rep, sp.len, 'inferior, ganchos 90°' + (sp.n ? `, ${sp.n} emenda(s) de ${sp.l0} cm` : ''))); }
  const top = r.top || {n:2, d:6.3}, s2 = withSplices(Ltot - 2 * c + 2 * hook90(top.d), top.d, M, false);
  rows.push(barRow(name, 'N2', top.d, top.n * rep, s2.len, 'superior (porta-estribos)'));
  if (r.est) rows.push(barRow(name, 'N3', r.est.d, (Math.ceil((Ltot - 2 * c) / r.est.s) + 1) * rep, stirrupLen(b, h, c, r.est.d), `estribo c/${r.est.s}`));
  if (r.pele) rows.push(barRow(name, 'N4', r.pele.d, 2 * r.pele.n * rep, Ltot - 2 * c, 'pele (2 faces)'));
  return rows;
}
// quadro de ferros de um painel de laje
export function slabBars(r, name, t, c, M, rep, out){
  const p = r.p, h = r.h; if (!r.dirs) return;
  const span = dd => dd === 'x' ? p.Lx : p.Ly, width = dd => dd === 'x' ? p.Ly : p.Lx;
  if (r.tipo === 'tre1' || r.tipo === 'tre2') {
    const ie = p.sl.ie ?? 42;
    for (const d of r.dirs) { const n = Math.max(1, Math.floor(width(d.dd) / ie)), L = span(d.dd) + 10; out.trel.push({el:name, nome:d.tr.nome, n:n * rep, comp:L, m:n * rep * L / 100});
      if (d.add) { const nb = +d.add.txt.split('Ø')[0], phi = +d.add.txt.split('Ø')[1].replace(',', '.'); out.bars.push(barRow(name, 'N' + (d.dd === 'x' ? 1 : 2), phi, nb * n * rep, L - 2 * c, `adicional por nervura (${d.dd})`)); } }
    out.bars.push(barRow(name, 'N3', 5, (Math.floor(p.Ly / 20) + 1) * rep, p.Lx + t - 2 * c, 'capa, distribuição x (Ø5 c/20)'));
    out.bars.push(barRow(name, 'N4', 5, (Math.floor(p.Lx / 20) + 1) * rep, p.Ly + t - 2 * c, 'capa, distribuição y (Ø5 c/20)'));
    return;
  }
  if (r.tipo === 'alveolar') return;
  let k = 1;
  for (const d of r.dirs) {
    if (!d.mp) continue;
    const L = span(d.dd) + t - 2 * c, n = Math.floor((width(d.dd) - t) / d.mp.s) + 1;
    if (r.tipo === 'prelaje' && !d.dist && r.prelaje) {
      const nt = Math.floor(width(d.dd) / r.prelaje.s); out.trel.push({el:name, nome:r.prelaje.tr, n:nt * rep, comp:span(d.dd) + 10, m:nt * rep * (span(d.dd) + 10) / 100});
      if (r.prelaje.cb) out.bars.push(barRow(name, 'N' + k++, r.prelaje.cb.d, (Math.floor((width(d.dd) - t) / r.prelaje.cb.s) + 1) * rep, L, `pré-laje, complemento ${d.dd}`));
    } else out.bars.push(barRow(name, 'N' + k++, d.mp.d, n * rep, L, `${d.dist ? 'distribuição' : 'positiva'} ${d.dd} (${d.mp.txt})`));
    if (d.mn) {
      const E = d.dd === 'x' ? ['L'] : ['B']; // conta só uma vez cada borda contínua
      E.filter(e => p.edges[e].t === 'E').forEach(() => { const Ln = Math.ceil(0.5 * span(d.dd) / 2 + t + 2 * (h - 2 * c)); out.bars.push(barRow(name, 'N' + k++, d.mn.d, (Math.floor(width(d.dd) / d.mn.s) + 1) * rep, Ln, `negativa ${d.dd} sobre a parede (${d.mn.txt})`)); });
    }
  }
}
