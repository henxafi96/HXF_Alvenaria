// ============================================================================
// HXF Alvenaria — parâmetros normativos comuns (NBR 6118:2023)
// classe de agressividade, fatores ψ, fissuração, ancoragem, emendas e quadro de ferros
// ============================================================================
// Tabela 7.2 (cobrimento nominal, Δc = 10 mm) e Tabela 13.4 (abertura máxima de fissuras, CA)
const CAA = {
  I:  {nome:'I – fraca (rural, submersa)', wk:0.4, cL:2.0, cV:2.5, cS:3.0},
  II: {nome:'II – moderada (urbana)', wk:0.3, cL:2.5, cV:3.0, cS:3.0},
  III:{nome:'III – forte (marinha, industrial)', wk:0.3, cL:3.5, cV:4.0, cS:4.0},
  IV: {nome:'IV – muito forte (industrial química, respingos de maré)', wk:0.2, cL:4.5, cV:5.0, cS:5.0}
};
// Tabela 11.2 — fatores de combinação e redução das ações variáveis
const PSI = {
  res:{nome:'Locais sem predominância de pesos fixos nem elevadas concentrações de pessoas (residencial)', p0:0.5, p1:0.4, p2:0.3},
  com:{nome:'Locais com predominância de pesos fixos ou elevada concentração de pessoas (comercial, escritórios, público)', p0:0.7, p1:0.6, p2:0.4},
  gar:{nome:'Bibliotecas, arquivos, oficinas e garagens', p0:0.8, p1:0.7, p2:0.6}
};
const PSI_VENTO = {p0:0.6, p1:0.3, p2:0};
// grupo de ψ do uso da laje (USOS de calc.js) ou do padrão do projeto
function psiOf(uso, Pc){ const g = uso === 'gar' ? 'gar' : (PSI[Pc.grupo] ? Pc.grupo : 'res'); return {g, ...PSI[g]}; }
const combTxt = ps => `ELU: F_d = 1,4·G + 1,4·Q · ELS-F: G + ${String(ps.p1).replace('.', ',')}·Q · ELS-QP: G + ${String(ps.p2).replace('.', ',')}·Q`;

// abertura de fissuras (17.3.3.2). φ em mm, σs em MPa, ρr adim., fctm em MPa → mm
function crackW(phi, sig, rhoR, fctm){
  const eta = 2.25, Es = 210000;
  if (sig <= 0) return {w1:0, w2:0, wk:0};
  const w1 = phi / (12.5 * eta) * sig / Es * 3 * sig / fctm, w2 = phi / (12.5 * eta) * sig / Es * (4 / Math.max(rhoR, 1e-4) + 45);
  return {w1, w2, wk:Math.min(w1, w2)};
}
// tensão na armadura no estádio II (αe = 15) para o momento de serviço Ms (kN·cm)
function sigmaII(Ms, b, d, As){
  if (Ms <= 0 || As <= 0) return 0;
  const ae = 15, A = ae * As, x = (-A + Math.sqrt(A * A + 2 * b * A * d)) / b, I = b * x ** 3 / 3 + A * (d - x) ** 2;
  return ae * Ms * (d - x) / I * 10; // MPa
}
// verificação completa de fissuração de uma face tracionada
// sec: {b, h, d, As, phi (mm), n (nº de barras na largura b, ou null para laje por metro), s (espaçamento cm, lajes)}
function crackCheck(Ms, sec, M, Pc){
  const lim = (CAA[Pc.caa] || CAA.II).wk, phi = sec.phi, sig = sigmaII(Ms, sec.b, sec.d, sec.As);
  const cg = sec.h - sec.d, wBar = sec.s ? Math.min(sec.s, 15 * phi / 10) : Math.min(sec.b / Math.max(1, sec.n), 15 * phi / 10);
  const hcr = Math.min(cg + 7.5 * phi / 10, sec.h / 2), Abar = Math.PI * (phi / 10) ** 2 / 4, rhoR = Abar / (wBar * hcr);
  const w = crackW(phi, sig, rhoR, M.fctm * 10);
  return {sig, rhoR, ...w, lim, ok:w.wk <= lim + 1e-9, txt:`σ_s = ${fmt(sig)} MPa, ρ_r = ${fmt(rhoR * 100)}% → w_k = ${fmt(w.wk)} mm ≤ ${fmt(lim)} mm (CAA ${Pc.caa || 'II'})`};
}
// armadura de pele (17.3.5.2.3): vigas com h > 60 cm
function skin(b, h){ if (h <= 60) return null; const A = 0.001 * b * h, per = Math.ceil((h - 10) / 20) - 1, n = Math.max(1, per), bb = BARR.find(x => x.A * n >= A) || BARR[3]; return {A, n, d:bb.d, txt:`${n}Ø${dstr(bb.d)} por face (${fmt(A)} cm²/face)`}; }

// ancoragem (9.4.2.4) e traspasse (9.5.2.2). φ em mm → cm
function lbBasic(phi, M, boa = true){ const fbd = 2.25 * (boa ? 1 : 0.7) * M.fctd; return Math.ceil(phi / 10 / 4 * M.fyd / fbd); }
function lbNec(phi, M, AsCalc, AsEf, hook, boa = true){
  const lb = lbBasic(phi, M, boa), a = hook ? 0.7 : 1, lmin = Math.max(0.3 * lb, 10 * phi / 10, 10);
  return {lb, lbn:Math.ceil(Math.max(a * lb * Math.min(1, AsCalc / Math.max(AsEf, 1e-9)), lmin)), lmin};
}
const A0T = p => p <= 20 ? 1.2 : p <= 25 ? 1.4 : p <= 33 ? 1.6 : p <= 50 ? 1.8 : 2.0;
function l0t(phi, M, AsCalc, AsEf, pct = 100, boa = true){ const {lb, lbn} = lbNec(phi, M, AsCalc, AsEf, false, boa), a = A0T(pct); return Math.ceil(Math.max(a * lbn, 0.3 * a * lb, 15 * phi / 10, 20)); }
const hook90 = phi => Math.ceil(Math.max(8 * phi / 10, 8) + 2 * phi / 10); // ponta reta 8φ + curva
const stirrupLen = (b, h, c, phi) => Math.ceil(2 * (b - 2 * c) + 2 * (h - 2 * c) + 2 * Math.max(5 * phi / 10, 5) + 3 * phi / 10 * 2);
// barras com mais de 12 m recebem emendas por traspasse
function withSplices(len, phi, M, boa = true){
  if (len <= 1200) return {len, n:0, l0:0};
  const l0 = l0t(phi, M, 1, 1, 50, boa), n = Math.ceil((len - 1200) / (1200 - l0));
  return {len:len + n * l0, n, l0};
}
// quadro de ferros
const KGM = {4.2:0.109, 5:0.154, 6:0.222, 6.3:0.245, 8:0.395, 10:0.617, 12.5:0.963, 16:1.578, 20:2.466, 25:3.853};
function barRow(el, pos, phi, n, comp, obs){ const n2 = Math.max(0, Math.round(n)); return {el, pos, phi, n:n2, comp:Math.ceil(comp), tot:n2 * Math.ceil(comp) / 100, aco: phi <= 5 ? 'CA-60' : 'CA-50', obs:obs || ''}; }
function steelSummary(rows, perda = 0){
  const m = new Map();
  rows.forEach(r => { const k = r.aco + '|' + r.phi; if (!m.has(k)) m.set(k, {aco:r.aco, phi:r.phi, m:0}); m.get(k).m += r.tot; });
  const out = [...m.values()].sort((a, b) => a.aco.localeCompare(b.aco) || a.phi - b.phi);
  out.forEach(x => { x.kg = x.m * (KGM[x.phi] || 0.00617 * x.phi * x.phi) * (1 + perda); });
  return out;
}
if (typeof module !== 'undefined') module.exports = {CAA, PSI, psiOf, crackW, crackCheck, sigmaII, skin, lbBasic, lbNec, l0t, steelSummary, barRow};
