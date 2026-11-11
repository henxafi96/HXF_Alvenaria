/* ------------------------------ dimensionamento ------------------------------ */
let CALC = null, calcDirty = true, calcFloor = 1;
const openMemo = new Set();
function getCalc(){ if (calcDirty || !CALC) { syncFloor(); CALC = calcStructure(S, RESALL); calcDirty = false; } return CALC; }
const ST = (cls, txt) => `<span class="st ${cls}">${txt}</span>`;
function renderCalc(){
  { const b = calcBlock(); if (b) { $('#calc').innerHTML = blockCard(b); return; } }
  const R = getCalc(), P = R.P, C = S.config, eco = C.system === 'ecologico';
  const el = $('#calc');
  const num = (lab, k, step, unit) => `<label>${lab}${unit ? ` <span style="color:var(--muted)">(${unit})</span>` : ''}<input type="number" step="${step || 'any'}" data-k="${k}" value="${P[k]}"></label>`;
  const chk = (lab, k) => `<label class="cb"><input type="checkbox" data-k="${k}" ${P[k] ? 'checked' : ''}> ${lab}</label>`;
  const sel = (lab, k, opts) => `<label>${lab}<select data-k="${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(P[k]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  let h = '';
  if (eco) h += `<div class="chk warn">Tijolo ecológico (solo-cimento): a NBR 16868-1 não cobre este material. As verificações abaixo usam as expressões da NBR 16868-1 com a resistência de prisma informada (f_pk = ${fmt(P.fpkEco)} MPa), que deve vir de ensaio. Resultado indicativo, sob responsabilidade do projetista.</div>`;
  // parâmetros
  h += `<details class="cardd" ${R.panels.length ? '' : 'open'}><summary>Parâmetros de cálculo</summary>
  <h4>Edifício e materiais</h4><div class="cfg">
    ${eco ? num('f_pk do prisma (ensaio)', 'fpkEco', 0.1, 'MPa') : sel('f_bk mínimo', 'fbkMin', FBK_LIST.map(f => [f, f + ' MPa']))}
    ${sel('Faixa da argamassa (f_vk, f_tk)', 'arg', [['auto', 'Automática, pela f_a especificada'], ...ARG.map((a, i) => [i, a.lab])])}
    ${chk('Argamassa só em cordões laterais (−20% na resistência)', 'argLateral')}
    ${chk('Permitir graute para aumentar a resistência à compressão', 'grautComp')}
    ${num('Área líquida / área bruta do bloco', 'aliq', 0.05)}
    ${sel('Armadura de vergas', 'armPref', [['barras', 'Barras CA-50 em canaleta'], ['trelica', 'Treliça plana CA-60 na junta']])}
    ${num('Máx. fiadas de verga', 'vergaMax', 1)}${num('Cobrimento + Ø/2', 'cob', 0.5, 'cm')}
    ${chk('Homogeneizar cargas em grupos de paredes', 'grupos')}
  </div>
  <h4>Cargas padrão (NBR 6120) — cada laje pode ter as suas no painel da laje</h4><div class="cfg">
    ${num('Revestimento e piso (padrão)', 'gRev', 0.1, 'kN/m²')}${num('Sobrecarga de uso (padrão)', 'qUso', 0.1, 'kN/m²')}
    ${num('Sobrecarga de escada', 'qEscada', 0.5, 'kN/m²')}${num('Peso da parede (com revest.)', 'pPar', 0.1, 'kN/m²')}${num('Concreto armado', 'gConc', 1, 'kN/m³')}
  </div>
  <h4>Vento (NBR 6123) e desaprumo</h4><div class="cfg">
    ${chk('Considerar vento', 'vento')}${num('V₀', 'V0', 1, 'm/s')}${num('S₁', 'S1', 0.05)}${num('S₃', 'S3', 0.05)}
    ${sel('Categoria (S₂)', 'cat', ['I', 'II', 'III', 'IV', 'V'].map(c => [c, 'Categoria ' + c]))}${sel('Classe (S₂)', 'classe', [['A', 'Classe A'], ['B', 'Classe B'], ['C', 'Classe C']])}
    ${num('Coef. de arrasto Cₐ', 'Ca', 0.05)}${num('Coef. de pressão na parede', 'cp', 0.05)}${chk('Desaprumo θ = 1/(100√H)', 'desaprumo')}
  </div>
  <h4>Hipóteses fora da norma (opcionais)</h4><div class="cfg">
    ${chk('Efeito arco nas vergas (triângulo a 60°)', 'arco')}
    ${sel('Contraverga', 'contraMode', [['minima', 'Armadura mínima construtiva'], ['invertida', 'Carga invertida (reação da parede)']])}
  </div></details>`;
  if (!R.panels.length) { el.innerHTML = h + `<div class="note">Lance paredes estruturais e lajes para dimensionar.</div>`; bindCalc(); return; }
  // resumo
  const allRows = R.levels.flatMap(f => f.rows);
  const nNok = allRows.filter(r => !r.ok).length, nArm = allRows.filter(r => r.checks.some(c => c.arm)).length;
  const vOk = R.vergas.filter(v => v.ok && !v.concreto).length, vC = R.vergas.filter(v => v.concreto).length;
  h += `<div class="card"><div class="ch"><h3>Resultado</h3><span class="m">${R.levels.length} nível(is) · altura ${fmt(R.wind.Htot)} m · descida de cargas pela posição das paredes</span></div>
  <div class="fbk">${R.levels.slice().reverse().map(f => `<div><span>${f.name}</span><b>${eco ? `f_pk ≥ ${fmt3(f.fbkReq)}` : `f_bk ${R.fbkAt(f.i)}`}</b><span>${eco ? 'MPa (necessário)' : 'MPa'} · governa ${esc(f.gov || '—')}</span></div>`).join('')}</div>
  <div class="btns" style="margin-top:12px">${nNok ? ST('nok', nNok + ' verificação(ões) não atendida(s)') : ST('ok', 'paredes atendem')} ${nArm ? ST('arm', nArm + ' trecho(s) pedem armadura') : ''} ${ST('ok', vOk + ' verga(s) de alvenaria')} ${vC ? ST('cc', vC + ' verga(s) de concreto') : ''} ${R.coxins.some(c => !c.ok) ? ST('nok', 'coxim não atende') : R.coxins.length ? ST('ok', 'coxins atendem') : ''}
  ${R.vergas.some(v => !v.canaleta && (v.sugereConcreto && v.o.verga !== 'concreto') || (!v.sugereConcreto && v.nSug > (v.o.vergaN || 1))) ? `<button class="btn pri" id="cApply">Aplicar sugestões de vergas na paginação</button>` : ''}</div>
  ${R.warnings.length ? `<div class="warnlist" style="margin-top:10px">${R.warnings.map(w => `<div class="chk warn">${esc(w)}</div>`).join('')}</div>` : ''}</div>`;
  // especificação de materiais por nível
  if (!eco) {
    const inpM = (L, k, tab) => `<input type="number" step="0.1" data-mat="${L.lkey}:${k}" value="${L.spec['ov_' + k] ? L.spec[k] : ''}" placeholder="${fmt(tab)}" style="width:78px">`;
    h += `<div class="card"><div class="ch"><h3>Especificação de materiais</h3><span class="m">resistências características (MPa) por nível · padrão pela tabela de referência da NBR 16868-1 (Parsekian &amp; Medeiros, Tabela 3.2) · campos vazios usam a tabela</span></div>
    <div style="overflow-x:auto"><table class="ct"><thead><tr><th>Nível</th><th>f_bk bloco</th><th>f_a argamassa</th><th>f_gk graute</th><th>f_pk prisma oco</th><th>f_pk* prisma cheio</th><th>f_pk nec. máx.</th><th>Graute p/ compressão</th><th>Conferência</th></tr></thead><tbody>
    ${R.levels.slice().reverse().map(L => { const T = matSpec(L.fbkReq), bad = (L.matChecks || []).filter(c => !c.ok); return `<tr>
      <td>${esc(L.name)}</td>
      <td><select data-mat="${L.lkey}:fbk"><option value="">auto (${L.fbkAuto})</option>${FBK_LIST.map(f => `<option value="${f}" ${L.override && L.fbkReq === f ? 'selected' : ''}>${f}</option>`).join('')}</select></td>
      <td>${inpM(L, 'fa', T.fa)}</td><td>${inpM(L, 'fgk', T.fgk)}</td><td>${inpM(L, 'fpk', T.fpk)}</td><td>${inpM(L, 'fpks', T.fpks)}</td>
      <td>${fmt3(Math.max(0, ...L.rows.map(r => r.fpkReq)))} <span style="color:var(--muted)">(${esc(L.gov || '—')})</span></td>
      <td>${L.nGraute ? ST('arm', L.nGraute + ' trecho(s)') : '—'}${L.fbkGraute ? ` <button class="btn" data-matfbk="${L.lkey}:${L.fbkGraute}" title="Reduz o bloco e grauteia os trechos que precisarem">usar f_bk ${L.fbkGraute} + graute</button>` : ''}</td>
      <td>${bad.length ? bad.map(c => ST(c.warnOnly ? 'arm' : 'nok', esc(c.k))).join(' ') : ST('ok', 'OK')}</td></tr>` + (bad.length ? `<tr class="memo"><td colspan="9">${bad.map(c => '✗ ' + esc(c.k) + ': ' + esc(c.txt)).join('<br>')}</td></tr>` : ''); }).join('')}
    </tbody></table></div>
    <div class="btns">${R.levels.some(L => L.nGraute) ? `<button class="btn pri" id="cGraute">Aplicar graute de compressão na paginação</button>` : ''}${Object.keys(S.calc.matLv || {}).length ? `<button class="btn" id="cMatReset">Voltar tudo ao automático</button>` : ''}</div>
    <p class="note">f_k = 0,7·f_pk${R.kArg < 1 ? ' (× 0,8 pela argamassa em cordões laterais, no prisma oco)' : ''}. Trecho grauteado: resistência interpolada entre prisma oco e cheio (graute a cada dois furos ou em todos). Limites conferidos: f_a ≥ 4 MPa e ≤ 1,5·f_bk (norma) e ≤ 0,7·f_bk na área líquida (sugestão); f_gk ≥ 15 MPa e ≤ 1,5·f_bk na área líquida (sugestão). Os valores são indicativos e devem ser confirmados na caracterização prévia e no controle da obra (NBR 16868-2 e -3): prismas ocos por lote e, havendo graute para compressão, também prismas cheios.</p></div>`;
  }
  // paredes
  const fl = R.levels[Math.min(calcFloor, R.levels.length) - 1];
  h += `<div class="card"><div class="ch"><h3>Paredes</h3>${R.levels.length > 1 ? `<select id="cFloor">${R.levels.slice().reverse().map(f => `<option value="${f.i}" ${f.i === fl.i ? 'selected' : ''}>${f.name}</option>`).join('')}</select>` : `<span class="m">${fl.name}</span>`}<span class="m">base do nível · clique numa linha para ver o memorial</span></div>
  <div style="overflow-x:auto"><table class="ct"><thead><tr><th>Trecho</th><th>Grupo</th><th>L (m)</th><th>n_k (kN/m)</th><th>σ_d (MPa)</th><th>λ / R</th><th>${eco ? 'f_pk nec.' : 'f_bk mín.'}</th><th>Vento fora do plano</th><th>Cisalhamento</th><th>Flexão no plano</th><th>Situação</th></tr></thead><tbody>`;
  for (const r of fl.rows) {
    const key = 'w' + fl.i + r.p.key, on = openMemo.has(key);
    const st = !r.ok ? ST('nok', 'não atende') : r.checks.some(c => c.arm) ? ST('arm', 'armar') : ST('ok', 'OK');
    const fo = r.fora ? (r.fora.tens > r.fora.ftd ? ST('arm', r.foraBar) : `${fmt3(r.fora.tens)} ≤ ${fmt3(r.fora.ftd)}`) : '—';
    const pl = r.plano ? `${fmt3(r.plano.tau)} ≤ ${fmt3(r.plano.fvd)}` : '—';
    const pf = r.plano ? (r.plano.As ? ST('arm', `A_s ${fmt(r.plano.As)} cm²/borda`) : 'sem tração') : '—';
    h += `<tr class="click" data-memo="${key}"><td>${esc(r.p.name)}${r.p.ext ? ' <span class="pill">ext.</span>' : ''}</td><td>${r.p.group.name}</td><td>${fmt(r.p.L)}</td><td>${fmt(r.nG + r.nQ)}</td><td>${fmt3(r.sd)}</td><td>${fmt(r.lam)} / ${fmt3(r.R)}</td><td>${eco ? fmt3(r.fpkReq) : r.graute ? ST('arm', r.graute === 1 ? 'graute em todos os furos' : 'graute a cada 2 furos') : !r.okC ? ST('nok', 'f_pk ' + fmt3(r.fpkReq)) : (r.fbk || '> 24')}</td><td>${fo}</td><td>${pl}</td><td>${pf}</td><td>${st}</td></tr>`;
    if (on) h += `<tr class="memo"><td colspan="11">${memoWall(r, fl, R)}</td></tr>`;
  }
  h += `</tbody></table></div></div>`;
  // vergas
  h += `<div class="card"><div class="ch"><h3>Vergas</h3><span class="m">vão efetivo = vão livre + 2·mín(h/2; apoio/2) · cortante a d/2 da face · f_vk = 0,35 + 17,5ρ ≤ 0,7 MPa</span></div>
  <div style="overflow-x:auto"><table class="ct"><thead><tr><th>Abertura</th><th>Fiadas (h)</th><th>ℓ_ef (m)</th><th>q_d (kN/m)</th><th>M_d (kN·m)</th><th>V_d (kN)</th><th>A_s calc / mín (cm²)</th><th>Armadura</th><th>Situação</th><th>Tipo</th></tr></thead><tbody>`;
  for (const v of R.vergas) {
    const r = v.rec, best = r.r.ok ? r.r : (r.alt && r.alt.ok) ? r.alt : r.r, key = 'v' + v.o.id, on = openMemo.has(key);
    const stt = v.viaViga ? ST('cc', 'viga de concreto') : v.canaleta ? ST('cc', 'concreto na canaleta') : v.o.verga === 'concreto' ? ST('cc', 'concreto') : v.sugereConcreto ? ST('nok', 'usar concreto') : (v.o.vergaN || 1) < v.nSug ? ST('arm', `aplicar ${v.nSug} fiadas`) : ST('ok', 'OK');
    h += `<tr class="click" data-memo="${key}"><td>${S.floors.length > 1 ? `<span class="pill">${esc(v.floor.name)}</span> ` : ''}${esc(v.name)}</td><td>${v.viaViga ? 'viga' : r.n} (${fmt(r.hv)} cm)</td><td>${fmt(r.lef)}</td><td>${fmt(r.qd)}</td><td>${fmt(r.Md / 100)}</td><td>${fmt(r.Vd)}</td><td>${best.AsCalc != null ? fmt3(best.AsCalc) + ' / ' + fmt3(best.AsMin) : '—'}</td><td>${v.concreto ? 'etapa de concreto' : best.ok ? esc(best.sol.txt) : '—'}</td><td>${stt}</td>
      <td>${v.viaViga ? `<span style="color:var(--muted)">${esc(v.viaViga)}</span>` : v.canaleta ? `<select data-vn="${v.o.id}" title="Fiadas de canaleta">${[1, 2, 3, 4].map(n => `<option value="${n}" ${(v.o.vergaN || 1) === n ? 'selected' : ''}>${n} fiada${n > 1 ? 's' : ''}</option>`).join('')}</select>` : `<select data-vt="${v.o.id}"><option value="auto" ${!v.o.verga || v.o.verga === 'auto' ? 'selected' : ''}>Automático</option><option value="alvenaria" ${v.o.verga === 'alvenaria' ? 'selected' : ''}>Alvenaria</option><option value="concreto" ${v.o.verga === 'concreto' ? 'selected' : ''}>Concreto</option></select>
      <select data-vn="${v.o.id}" title="Fiadas da verga na paginação">${[1, 2, 3, 4].map(n => `<option value="${n}" ${(v.o.vergaN || 1) === n ? 'selected' : ''}>${n} fiada${n > 1 ? 's' : ''}</option>`).join('')}</select>`}</td></tr>`;
    if (on) h += `<tr class="memo"><td colspan="10">${memoVerga(v, R)}</td></tr>`;
  }
  if (!R.vergas.length) h += `<tr><td colspan="10">Sem aberturas.</td></tr>`;
  h += `</tbody></table></div></div>`;
  // contravergas
  if (R.contra.length) {
    h += `<div class="card"><div class="ch"><h3>Contravergas</h3><span class="m">${P.contraMode === 'minima' ? 'armadura mínima construtiva (0,15%·b·d), prolongada ' + fmt(C.apoio) + ' cm para cada lado — a NBR 16868-1 não traz critério de cálculo' : 'carga invertida = reação da parede adjacente (hipótese conservadora, fora da norma)'}</span></div>
    <table class="ct"><thead><tr><th>Janela</th><th>Comprimento (m)</th><th>A_s (cm²)</th><th>Armadura</th><th>Situação</th></tr></thead><tbody>`;
    for (const c of R.contra) h += `<tr><td>${S.floors.length > 1 ? `<span class="pill">${esc(c.floor.name)}</span> ` : ''}${esc(c.name)}</td><td>${fmt(c.comp)}</td><td>${fmt3(c.rec.r.As || 0)}</td><td>${c.rec.r.ok ? esc(c.rec.r.sol.txt) : esc(c.rec.r.why || '')}</td><td>${c.ok ? ST('ok', 'OK') : ST('nok', 'usar concreto')}</td></tr>`;
    h += `</tbody></table></div>`;
  }
  // coxins
  if (R.coxins.length) {
    h += `<div class="card"><div class="ch"><h3>Cargas concentradas (apoios de vigas aéreas)</h3><span class="m">σ_d ≤ 1,2·k·f_pk*/γm, com k = 1 (sem espraiamento) e prisma grauteado no coxim</span></div>
    <table class="ct"><thead><tr><th>Pavimento</th><th>Viga</th><th>Parede</th><th>R_k (kN)</th><th>R_d (kN)</th><th>σ_d (MPa)</th><th>Limite (MPa)</th><th>Situação</th></tr></thead><tbody>`;
    for (const c of R.coxins) h += `<tr><td>${esc(c.floor)}</td><td>${esc(c.beam)}</td><td>${esc(c.line)}</td><td>${fmt(c.Rk)}</td><td>${fmt(c.Rd)}</td><td>${fmt3(c.sd)}</td><td>${fmt3(c.lim)}</td><td>${c.ok ? ST('ok', 'OK') : ST('nok', 'não atende')}</td></tr>`;
    h += `</tbody></table></div>`;
  }
  // ações horizontais
  const wd = R.wind, LM = R.levelsMeta;
  const VM = (d, i) => { let V = 0, M = 0; for (let j = i; j < LM.length; j++) { V += LM[j]['F' + d]; M += LM[j]['F' + d] * (LM[j].z1 - LM[i].z0); } return [V, M]; };
  h += `<div class="card"><div class="ch"><h3>Ações horizontais</h3><span class="m">H = ${fmt(wd.Htot)} m · ${P.vento ? `q(H) = ${fmt3(wd.q)} kN/m²` : 'vento desligado'} · θ = ${wd.theta ? '1/' + Math.round(1 / wd.theta) : '—'}</span></div>
  <table class="ct"><thead><tr><th>Nível</th><th>Cota (m)</th><th>F_x (kN)</th><th>V_x base (kN)</th><th>M_x base (kN·m)</th><th>F_y (kN)</th><th>V_y base (kN)</th><th>M_y base (kN·m)</th></tr></thead><tbody>
  ${LM.map((L, i) => [L, i]).reverse().map(([L, i]) => { const [vx, mx] = VM('x', i), [vy, my] = VM('y', i); return `<tr><td>${esc(L.name)}</td><td>${fmt(L.z0)} a ${fmt(L.z1)}</td><td>${fmt(L.Fx)}</td><td>${fmt(vx)}</td><td>${fmt(mx)}</td><td>${fmt(L.Fy)}</td><td>${fmt(vy)}</td><td>${fmt(my)}</td></tr>`; }).join('')}
  </tbody></table><p class="note">Força por nível = vento (q(z)·Cₐ·largura·altura do nível) + desaprumo (θ·peso do nível). Distribuição pela rigidez à flexão de cada trecho do nível (I = t·L³/12, sem abas). Combinações ELU: 1,4G + 1,4Q + 1,4·0,6W e 1,4G + 1,4·0,5Q + 1,4W para compressão; 0,9G + 1,4W para tração e cisalhamento.</p></div>`;
  // concreto
  const conc = R.vergas.filter(v => v.concreto);
  h += `<div class="card"><div class="ch"><h3>Elementos de concreto — próxima etapa</h3><span class="m">esforços já levantados; o dimensionamento (NBR 6118) vem no módulo de concreto</span></div>
  <table class="ct"><thead><tr><th>Elemento</th><th>Seção (cm)</th><th>Vão (m)</th><th>q_d (kN/m)</th><th>M_d (kN·m)</th><th>V_d (kN)</th></tr></thead><tbody>
  ${conc.map(v => `<tr><td>Verga ${v.canaleta ? '(concreto na canaleta) ' : ''}${esc(v.name)}</td><td>${fmt(v.l.t)}×${fmt(v.rec.hv)}${v.canaleta ? ' (núcleo menor)' : ''}</td><td>${fmt(v.rec.lef)}</td><td>${fmt(v.rec.qd)}</td><td>${fmt(v.rec.Md / 100)}</td><td>${fmt(v.rec.Vd)}</td></tr>`).join('')}
  ${S.floors.flatMap(f => (RESALL[f.id] ? RESALL[f.id].beams : []).map(b => { const L = wlen(b.bm) / 100, ld = b.loads || {G:[0, 0], Q:[0, 0], self:0}; const q = (ld.G[0] + ld.G[1] + ld.Q[0] + ld.Q[1]) / L + ld.self; const qd = 1.4 * q; return `<tr><td>${S.floors.length > 1 ? esc(f.name) + ' · ' : ''}Viga aérea ${esc(b.bm.name)}</td><td>${fmt(b.bm.b)}×${fmt(b.bm.h)}</td><td>${fmt(L)}</td><td>${fmt(qd)}</td><td>${fmt(qd * L * L / 8)}</td><td>${fmt(qd * L / 2)}</td></tr>`; })).join('')}
  ${S.floors.flatMap(f => f.pillars).map(p => `<tr><td>Pilar ${esc(p.name)}</td><td>${fmt(p.bx)}×${fmt(p.by)}</td><td colspan="4">sem carga da alvenaria (elemento de modulação)</td></tr>`).join('')}
  ${!conc.length && !S.floors.some(f => f.beams.length || f.pillars.length) ? '<tr><td colspan="6">Nenhum elemento de concreto.</td></tr>' : ''}
  </tbody></table></div>`;
  h += `<p class="note">Base: NBR 16868-1:2020 (f_k = 0,7·f_pk; γm = 2,0; γs = 1,15; R = 1 − (λ/40)³; λ ≤ 24 não armada; f_vk e f_tk pela faixa da argamassa; flexo-compressão N_d/(A·R) + M_d/(W·K) ≤ f_d com K = 1,5), NBR 6120 (cargas) e NBR 6123 (vento). Relação f_pk/f_bk e prisma grauteado (f_pk*) estimados pela tabela de referência para blocos de concreto — confirmar com ensaios do fornecedor. Áreas de influência das lajes pelo apoio mais próximo (equivale às charneiras a 45° em painéis retangulares). Modelo simplificado: pavimentos iguais, parede fora do plano como faixa vertical biapoiada, contraventamento sem abas.</p>`;
  h += `<p class="note">Rotinas de cálculo versão ${CALC_VERSION} (${CALC_DATE}) · escopo: até ${LIMITE_PAV} pavimentos.</p>`;
  el.innerHTML = h;
  bindCalc();
}
function bindCalc(){
  const el = $('#calc');
  el.querySelectorAll('[data-k]').forEach(i => i.addEventListener('change', () => {
    const k = i.dataset.k; const v = i.type === 'checkbox' ? i.checked : i.tagName === 'SELECT' ? (isNaN(+i.value) ? i.value : +i.value) : +i.value;
    if (i.type === 'number' && (!(isFinite(v) && v >= 0) || badRange(k, v))) { renderCalc(); return; }
    commit(() => { S.calc[k] = v; });
  }));
  el.querySelectorAll('[data-memo]').forEach(tr => tr.onclick = e => { if (e.target.tagName === 'SELECT') return; const k = tr.dataset.memo; openMemo.has(k) ? openMemo.delete(k) : openMemo.add(k); renderCalc(); });
  el.querySelectorAll('[data-vt]').forEach(s => s.onchange = () => { const o = findOp(s.dataset.vt); commit(() => { o.verga = s.value; }); });
  el.querySelectorAll('[data-vn]').forEach(s => s.onchange = () => { const o = findOp(s.dataset.vn); commit(() => { o.vergaN = +s.value; }); });
  el.querySelectorAll('[data-mat]').forEach(i => i.addEventListener('change', () => {
    const [lk, k] = i.dataset.mat.split(':'), raw = String(i.value).trim().replace(',', '.'), v = +raw;
    if (raw !== '' && !(isFinite(v) && v > 0 && v <= 100)) { toast('Valor inválido'); renderCalc(); return; }
    commit(() => { const m = S.calc.matLv = S.calc.matLv || {}; m[lk] = m[lk] || {}; if (raw === '') delete m[lk][k]; else m[lk][k] = v; if (!Object.keys(m[lk]).length) delete m[lk]; });
  }));
  el.querySelectorAll('[data-matfbk]').forEach(b => b.onclick = () => { const [lk, v] = b.dataset.matfbk.split(':'); commit(() => { const m = S.calc.matLv = S.calc.matLv || {}; m[lk] = {...(m[lk] || {}), fbk:+v}; }); toast(`f_bk ${v} fixado — os trechos que precisam ficam com graute`); });
  const mr = $('#cMatReset'); if (mr) mr.onclick = () => commit(() => { S.calc.matLv = {}; });
  const cg = $('#cGraute'); if (cg) cg.onclick = () => {
    const R = getCalc(); let n = 0;
    commit(() => {
      for (const f of S.floors) {
        f.grout = f.grout.filter(g => g.auto !== 'comp');
        const seen = new Set();
        for (const L of R.levels.filter(L => L.f.id === f.id)) for (const r of L.rows.filter(r => r.graute)) {
          const l = r.p.l;
          for (const w of f.walls.filter(w => l.ids.includes(w.id))) {
            const d0 = Math.abs(w.x1 - l.x1) + Math.abs(w.y1 - l.y1), d1 = d0 + wlen(w), a = Math.max(r.p.a, d0), b = Math.min(r.p.b, d1);
            const key = w.id + ':' + Math.round(a); if (b - a < 5 || seen.has(key)) continue; seen.add(key);
            f.grout.push({id:uid(), wallId:w.id, type:'faixa', pos:Math.max(0, a - d0), len:b - a, y0:0, y1:l.top, auto:'comp', cada:r.graute === 0.5 ? 2 : 1}); n++;
          }
        }
      }
      const af = actFloor(); S.grout = af.grout;
    });
    toast(`${n} faixa(s) de graute lançadas nas paredes (a cada dois furos ou em todos, conforme o cálculo; vale para todas as repetições do pavimento) — veja nas elevações`);
  };
  const f = $('#cFloor'); if (f) f.onchange = () => { calcFloor = +f.value; renderCalc(); };
  const a = $('#cApply'); if (a) a.onclick = () => {
    const R = getCalc();
    commit(() => R.vergas.forEach(v => { const o = findOp(v.o.id); if (!o || v.canaleta) return; if (v.sugereConcreto) o.verga = 'concreto'; else if (v.nSug > (o.vergaN || 1)) o.vergaN = v.nSug; }));
    toast('Sugestões aplicadas — paginação atualizada');
  };
}
function memoWall(r, fl, R){
  const p = r.p, P = R.P, eco = S.config.system === 'ecologico';
  const fbk = eco ? null : R.fbkAt(fl.i), fpk = R.fpkAt(fl.i);
  let s = `<b>${esc(p.name)}</b> — trecho de ${fmt(p.a)} a ${fmt(p.b)} cm do eixo, L = ${fmt(p.L)} m, t = ${fmt(p.t * 100)} cm, grupo ${p.group.name} (${p.group.panels.map(x => esc(x.name)).join(', ')}).<br>`;
  s += `Cargas acumuladas no trecho (laje, parede, vigas e o que desce dos níveis de cima): G = ${fmt(r.NG)} kN, Q = ${fmt(r.NQ)} kN → na base de ${esc(fl.name)}: n_g = ${fmt(r.nG)} kN/m, n_q = ${fmt(r.nQ)} kN/m${P.grupos ? ' (homogeneizado no grupo)' : ''}.<br>`;
  s += `Compressão: <code>σ_d = 1,4(n_g + n_q)/t = ${fmt3(r.sd)} MPa</code>; <code>λ = ${fmt(r.h * 100)}/${fmt(p.t * 100)} = ${fmt(r.lam)}</code>; <code>R = 1 − (λ/40)³ = ${fmt3(r.R)}</code>; <code>f_pk ≥ σ_d·γm/(0,7·R) = ${fmt3(r.fpkReq)} MPa</code>${eco ? '' : ` → f_bk ${r.fbk || '> 24'} MPa (f_pk/f_bk = ${fmt(fpkRatio(r.fbk || 24))}); pavimento adota f_bk ${fbk} MPa (f_pk = ${fmt(fpk)} MPa)`}.<br>`;
  if (r.fora) s += `Vento fora do plano (faixa de 1 m biapoiada): <code>w = ${fmt3(r.fora.w)} kN/m²</code>, <code>M_k = w·h²/8 = ${fmt3(r.fora.Mk)} kN·m/m</code>; compressão combinada <code>${fmt3(r.fora.sc)} MPa</code>; tração <code>σ_t = ${fmt3(r.fora.tens)} MPa</code> vs <code>f_td = ${fmt3(r.fora.ftd)} MPa</code>${r.foraBar ? ` → armar: ${r.foraBar}` : ''}.<br>`;
  if (r.plano) s += `Contraventamento (direção ${p.lat.dir.toUpperCase()}, ${fmt(p.lat.share * 100)}% da rigidez): <code>V_k = ${fmt(r.plano.V)} kN</code>, <code>M_k = ${fmt(r.plano.M)} kN·m</code>; <code>τ_vd = ${fmt3(r.plano.tau)} MPa ≤ f_vd = f_vk/γm = ${fmt3(r.plano.fvk)}/2 = ${fmt3(r.plano.fvd)} MPa</code>; flexo-compressão <code>${fmt3(r.plano.sc)} MPa</code>; tração na borda <code>${fmt3(r.plano.st)} MPa</code>${r.plano.As ? ` → A_s = ${fmt(r.plano.As)} cm² em cada extremidade` : ''}.<br>`;
  s += r.checks.map(c => `${c.ok ? (c.arm ? '◐' : '✓') : '✗'} ${esc(c.k)}: ${esc(c.txt)}`).join('<br>');
  return s;
}
function memoVerga(v, R){
  const r = v.rec, best = r.r.ok ? r.r : (r.alt && r.alt.ok) ? r.alt : r.r, P = R.P;
  if (v.viaViga) return `<b>${esc(v.name)}</b> — a verga é a própria viga de concreto ${esc(v.viaViga)} (b = ${fmt(v.l.t)} cm, h = ${fmt(r.hv)} cm), que passa logo acima do vão.<br>Cargas (kN/m): peso próprio ${fmt(r.qSelf)}; parede acima ${fmt(r.qWall)}${r.arch ? ' (efeito arco)' : ''}; laje ${fmt(r.qSlab)}. <code>q_d = ${fmt(r.qd)} kN/m</code>, <code>ℓ_ef = ${fmt(r.lef)} m</code>, <code>M_d = ${fmt(r.Md / 100)} kN·m</code>, <code>V_d = ${fmt(r.Vd)} kN</code>. Armadura dimensionada na aba Concreto (NBR 6118).`;
  let s = `<b>${esc(v.name)}</b> — verga com ${r.n} fiada(s), b = ${fmt(v.l.t)} cm, h = ${fmt(r.hv)} cm, d = ${fmt(r.hv - P.cob)} cm.<br>`;
  s += `Cargas (kN/m): peso próprio ${fmt(r.qSelf)}; parede acima ${fmt(r.qWall)}${r.arch ? ' (efeito arco: triângulo a 60°, laje desconsiderada)' : ''}; laje ${fmt(r.qSlab)}. <code>q_d = 1,4·q = ${fmt(r.qd)} kN/m</code>.<br>`;
  s += `<code>ℓ_ef = ${fmt(r.lef)} m</code>; <code>M_d = q_d·ℓ²/8 = ${fmt(r.Md / 100)} kN·m</code>; <code>V_d = ${fmt(r.Vd)} kN</code> (a d/2 da face).<br>`;
  if (best.x != null) s += `Flexão (${best === r.r ? (r.tipo === 'trelica' ? 'treliça' : 'barras') : 'alternativa'}): <code>f_d = ${fmt3(best.fd * 10)} MPa</code>; <code>M_Rd,máx = 0,3·f_d·b·d² = ${fmt(best.Mmax / 100)} kN·m</code>; <code>x = ${fmt(best.x)} cm</code>; <code>z = ${fmt(best.z)} cm</code>; <code>A_s = M_d/(f_yd·z) = ${fmt3(best.AsCalc)} cm²</code>; <code>A_s,mín = 0,15%·b·d = ${fmt3(best.AsMin)} cm²</code>.<br>`;
  if (best.tau != null) s += `Cisalhamento: <code>τ_vd = V_d/(b·d) = ${fmt3(best.tau)} MPa</code> ≤ <code>f_vd = ${fmt3(best.fvd)} MPa</code> (ρ = ${fmt3(best.rho * 100)}%).<br>`;
  if (v.canaleta) return s + `Tijolo de solo-cimento: a verga é o concreto armado moldado em ${r.n} fiada(s) de canaleta — a seção resistente é o núcleo de concreto, dimensionado na etapa de concreto (NBR 6118) com os esforços acima.`;
  s += best.ok ? `Solução: <b>${esc(best.sol.txt)}</b>, prolongar ${fmt(S.config.apoio)} cm além de cada lado do vão.` : `Não atende em alvenaria (${esc(r.r.why || '')}${r.alt.why ? '; alternativa: ' + esc(r.alt.why) : ''}) → verga de concreto.`;
  if (v.trial.length > 1) s += `<br>Tentativas: ${v.trial.map(t => `${t.n} fiada(s): ${t.r.ok || t.alt.ok ? 'ok' : esc(t.r.why || t.alt.why || '')}`).join(' · ')}.`;
  return s;
}
