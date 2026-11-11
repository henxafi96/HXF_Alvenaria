/* ------------------------------ fundações ------------------------------ */
let FUND = null, fundDirty = true, fundMode = false;
const openF = new Set();
function getFund(){ if (fundDirty || !FUND) { FUND = fundAll(S, RESALL, getCalc()); fundDirty = false; } return FUND; }
const FT = {fbloco:'blocos', fsapata:'sapatas', fbald:'baldrames', fradier:'radiers'};
const fEls = () => S.fund.els;
function enterFund(on){
  if (on && calcBlock()) { toast(calcBlock().k === 'eco' ? 'Tijolo ecológico: fundações não são calculadas neste modo' : `Fundações disponíveis para até ${LIMITE_PAV} pavimentos`); renderFloorSel(); return; }
  fundMode = !!on; sel = null; draw = null;
  if (fundMode) { if (S.active !== S.floors[0].id) setFloor(S.floors[0].id); planMode = 'walls'; }
  $('#tools').classList.toggle('fund', fundMode);
  setTool('select'); renderAll();
}
function genFund(tipo, modo){
  const n = Object.values(fEls()).reduce((a, x) => a + x.length, 0);
  commit(() => { S.fund.els = fundAutoEls(S, RESALL, getCalc(), tipo, modo); if (tipo !== 'radier' && tipo !== 'estaca' && tipo !== 'sapata') return; S.fund.tipo = tipo; if (modo) S.fund.sapModo = modo; });
  if (fundMode) setTool('select');
  const ed = S.fund.estacas.find(x => x.id === S.fund.estDef);
  if (tipo === 'estaca' && ed && !ed.Padm) { toast(`Estaca ${ed.nome} sem capacidade de carga: o gerador usou o limite estrutural — informe a capacidade no cadastro`); return; }
  toast(`${n ? 'Fundação substituída' : 'Fundação gerada'} — edite os elementos na planta (Ctrl+Z desfaz)`);
}
const stF = r => r.ok ? ST('ok', 'OK') : ST('nok', 'não atende');

function renderFund(){
  { const b = calcBlock(); if (b) { $('#fund').innerHTML = blockCard(b).replace('Dimensionamento indisponível', 'Fundações indisponíveis'); return; } }
  const K = getFund(), Fp = K.Fp, el = $('#fund'), els = fEls();
  const num = (lab, k, step, unit, ph) => `<label>${lab}${unit ? ` <span style="color:var(--muted)">(${unit})</span>` : ''}<input type="number" step="${step || 'any'}" data-fk="${k}" value="${Fp[k] ?? ''}" ${ph ? `placeholder="${esc(ph)}"` : ''}></label>`;
  const selF = (lab, k, opts) => `<label>${lab}<select data-fk="${k}">${opts.map(([v, n]) => `<option value="${v}" ${String(Fp[k]) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const memoRow = (key, r, cols) => openF.has(key) ? `<tr class="memo"><td colspan="${cols}">${r.memo.join('<br>')}<br>${r.checks.map(c => `${c.ok ? '✓' : '✗'} ${esc(c.k)}: ${esc(c.txt)}`).join('<br>')}</td></tr>` : '';
  const f0 = S.floors[0];
  let h = `<div class="card"><div class="ch"><h3>Lançamento</h3><span class="m">os elementos são lançados na planta, no nível "Fundação" (como no Eberick/TQS) — o programa calcula o que você lançar</span></div>
  <div class="segbtns"><button class="btn pri" data-golanc>Lançar / editar na planta</button>
  <span style="align-self:center;color:var(--muted);font-size:13px;margin-left:8px">Gerar uma proposta automática (substitui o lançamento atual):</span>
  <button class="btn" data-gen="estaca">Blocos sobre estacas + baldrames</button><button class="btn" data-gen="sapata:isolada">Sapatas isoladas + baldrames</button><button class="btn" data-gen="sapata:corrida">Sapatas corridas</button><button class="btn" data-gen="radier">Radier</button></div>
  <p class="note">${K.empty ? 'Nenhum elemento lançado ainda.' : `${els.blocos.length} bloco(s), ${els.sapatas.length} sapata(s), ${els.baldrames.length} baldrame(s), ${els.radiers.length} radier(s).`} Cargas características na base do ${esc(f0.name)}: ${fmt(K.Nwalls || 0)} kN das paredes.</p>
  ${K.warn.length ? `<div class="warnlist">${K.warn.map(w => `<div class="chk warn">${esc(w)}</div>`).join('')}</div>` : ''}</div>`;
  h += `<details class="cardd" ${K.empty ? 'open' : ''}><summary>Parâmetros (concreto, solo, padrões dos elementos)</summary><div class="cfg" style="margin-top:12px">
    ${num('f_ck', 'fck', 5, 'MPa')}${num('Cobrimento', 'cob', 0.5, 'cm')}${num('Baldrame: largura padrão', 'bB', 1, 'cm')}${num('Baldrame: altura padrão', 'hB', 5, 'cm')}
    ${num('σ_adm do solo (sapatas e radier)', 'sigma', 5, 'kPa')}${num('Sapata: altura mínima', 'sapHmin', 5, 'cm')}${num('Radier: espessura padrão', 'radH', 1, 'cm')}${num('Radier: viga de borda b', 'radBb', 5, 'cm')}${num('Radier: viga de borda h', 'radHb', 5, 'cm')}${num('Radier: balanço (gerador)', 'radBal', 5, 'cm')}
    ${num('Solo: módulo de deformabilidade E_s', 'Es', 1, 'MPa', 'necessário p/ recalques')}${num('Solo: coeficiente de Poisson ν', 'nu', 0.05)}${num('Solo: k_v (opcional, sobrepõe E_s)', 'kv', 500, 'kN/m³', 'calculado por E_s')}${num('Recalque máximo admissível', 'wlim', 1, 'mm')}${num('Distorção angular limite 1/', 'blim', 50)}
    ${num('Gerador: espaçamento máx. de estacas', 'estSmax', 10, 'cm')}${num('Gerador: espaçamento máx. de sapatas', 'sapSmax', 10, 'cm')}
  </div><p class="note">A tensão admissível do solo e a capacidade de carga das estacas são dados de entrada, vindos da investigação geotécnica (NBR 6122). O programa não as calcula. E_s também é dado de entrada: com ele, as sapatas recebem verificação de recalque elástico (w = σ·B·(1 − ν²)·I_w/E_s) e distorção angular entre apoios vizinhos, e o radier é calculado em grelha sobre molas (Winkler).</p></details>`;
  // cadastro de estacas
  const used = id => els.blocos.filter(b => (b.est || Fp.estDef) === id).reduce((a, b) => a + (+b.n || 1), 0);
  h += `<div class="card"><div class="ch"><h3>Cadastro de estacas</h3><span class="m">tipos usados no projeto · cada bloco escolhe o seu · ● = padrão para novos blocos e para o gerador</span></div>
  <div style="overflow-x:auto"><table class="ct"><thead><tr><th></th><th>Nome</th><th>Tipo</th><th>Ø (cm)</th><th>Comprimento (m)</th><th>Capacidade de carga (kN)</th><th>Limite estrutural (kN)</th><th>Estacas no projeto</th><th></th></tr></thead><tbody>
  ${Fp.estacas.map(e => { const T = EST_TIPOS[e.tipo] || EST_TIPOS.escavada, Pstr = T.sig ? T.sig / 10 * Math.PI * e.D * e.D / 4 : null, over = Pstr && e.Padm > Pstr; return `<tr>
    <td><input type="radio" name="estdef" data-edef="${e.id}" ${e.id === Fp.estDef ? 'checked' : ''} style="width:auto" title="Padrão"></td>
    <td><input data-ec="${e.id}:nome" value="${esc(e.nome)}" style="width:80px"></td>
    <td><select data-ec="${e.id}:tipo">${Object.entries(EST_TIPOS).map(([k, v]) => `<option value="${k}" ${e.tipo === k ? 'selected' : ''}>${v.nome}</option>`).join('')}</select></td>
    <td><input type="number" step="5" data-ec="${e.id}:D" value="${e.D}" style="width:70px"></td><td><input type="number" step="0.5" data-ec="${e.id}:L" value="${e.L}" style="width:70px"></td>
    <td><input type="number" step="5" data-ec="${e.id}:Padm" value="${e.Padm ?? ''}" placeholder="obrigatório" style="width:110px;${e.Padm ? '' : 'border-color:#7c1614'}"></td>
    <td>${Pstr ? fmt(Pstr) + (over ? ' ' + ST('nok', 'excedido') : '') : 'fabricante'}</td><td>${used(e.id)}</td>
    <td>${Fp.estacas.length > 1 ? `<button class="btn danger" data-edel="${e.id}" ${used(e.id) ? 'disabled title="Em uso"' : ''}>×</button>` : ''}</td></tr>`; }).join('')}
  </tbody></table></div><div class="btns"><button class="btn" data-eadd>+ Tipo de estaca</button></div>
  <p class="note">Limite estrutural pela tensão média da NBR 6122 (Strauss 4, escavada 5, hélice contínua 6 MPa); pré-moldadas conforme o fabricante. Armadura de ligação com o bloco: no mínimo 4Ø10 com 2 m para estacas só comprimidas.</p></div>`;
  if (K.blocks.length) {
    h += `<div class="card"><div class="ch"><h3>Blocos sobre estacas</h3><span class="m">clique para o memorial</span></div><div style="overflow-x:auto"><table class="ct"><thead><tr><th>Bloco</th><th>Posição (cm)</th><th>N_k (kN)</th><th>Estaca</th><th>Estacas (lançadas / necessárias)</th><th>Dimensões (cm)</th><th>Armadura</th><th>Situação</th></tr></thead><tbody>`;
    for (const b of K.blocks) { const key = 'b' + b.el.id; h += `<tr class="click" data-fm="${key}"><td>${esc(b.name)}</td><td>${fmt(b.x)}; ${fmt(b.y)}</td><td>${fmt(b.Rk)}</td><td>${esc(b.E.nome)} (${b.E.Pa ? fmt(b.E.Pa) + ' kN' : '—'})</td><td>${b.n} / ${b.nNeed}</td><td>${fmt(b.a)}×${fmt(b.b)}×${fmt(b.h)}</td><td>${esc(b.arm)}</td><td>${stF(b)}</td></tr>` + memoRow(key, b, 8); }
    h += `</tbody></table></div></div>`;
  }
  if (K.sapatas.length) {
    h += `<div class="card"><div class="ch"><h3>Sapatas isoladas</h3><span class="m">rígidas, método das bielas</span></div><div style="overflow-x:auto"><table class="ct"><thead><tr><th>Sapata</th><th>Posição (cm)</th><th>N_k (kN)</th><th>B × B × h (cm)</th><th>σ (kPa)</th><th>Recalque (mm)</th><th>Armadura (2 direções)</th><th>Situação</th></tr></thead><tbody>`;
    for (const s of K.sapatas) { const key = 's' + s.el.id; h += `<tr class="click" data-fm="${key}"><td>${esc(s.name)}</td><td>${fmt(s.x)}; ${fmt(s.y)}</td><td>${fmt(s.Rk)}</td><td>${fmt(s.B)}×${fmt(s.B)}×${fmt(s.h)}${s.auto ? ' <span class="pill">auto</span>' : ''}</td><td>${fmt(s.sigE)}</td><td>${s.w != null ? fmt(s.w) : '—'}</td><td>${esc(s.mt.txt)}</td><td>${stF(s)}</td></tr>` + memoRow(key, s, 8); }
    h += `</tbody></table></div></div>`;
  }
  if (K.beams.length) {
    h += `<div class="card"><div class="ch"><h3>Vigas baldrame</h3><span class="m">contínuas sobre blocos, sapatas ou outras baldrames · ou sobre sapata corrida</span></div><div style="overflow-x:auto"><table class="ct"><thead><tr><th>Viga</th><th>Seção</th><th>Comprimento (m)</th><th>Apoio</th><th>M+_d / M−_d (kN·m)</th><th>V_d (kN)</th><th>Inferior</th><th>Superior</th><th>Estribos</th><th>Sapata corrida</th><th>Situação</th></tr></thead><tbody>`;
    for (const b of K.beams) { const key = 'v' + b.vb.id; h += `<tr class="click" data-fm="${key}"><td>${esc(b.name)}</td><td>${fmt(b.b)}×${fmt(b.h)}</td><td>${fmt(b.L / 100)}</td><td>${b.corr ? 'contínuo' : b.nApoios + ' apoios'}</td><td>${b.corr ? '—' : `${fmt(b.Mp / 100)} / ${fmt(b.Mn / 100)}`}</td><td>${b.corr ? '—' : fmt(b.Vd)}</td><td>${esc(b.inf.txt)}</td><td>${esc(b.sup.txt)}</td><td>${b.est ? esc(b.est.txt) : '—'}</td><td>${b.corr ? `B ${fmt(b.Bc)} × h ${fmt(b.hc)} · ${esc(b.mt.txt)}${b.w != null ? ` · w = ${fmt(b.w)} mm` : ''}` : '—'}</td><td>${stF(b)}</td></tr>` + memoRow(key, b, 11); }
    h += `</tbody></table></div><p class="note">Impermeabilizar o topo e as faces da baldrame antes da primeira fiada. Ancoragens e emendas não detalhadas.</p></div>`;
  }
  for (const R of K.radiers) {
    if (R.molas) {
      h += `<div class="card"><div class="ch"><h3>Radier ${esc(R.name)} — grelha sobre base elástica</h3><span class="m">h = ${fmt(R.h)} cm · ${fmt(R.A)} m² · k_v = ${fmt(R.kv)} kN/m³ · ${stF(R)}</span></div>
      <div class="warnlist">${R.checks.map(c => `<div class="chk ${c.ok ? 'ok' : 'warn'}">${esc(c.k)}: ${esc(c.txt)}</div>`).join('')}${R.hSug ? `<div class="chk warn">Espessura que atende: <b>${R.hSug} cm</b> <button class="btn" data-radh="${R.el.id}:${R.hSug}">Usar</button></div>` : ''}</div>
      <div style="overflow-x:auto;margin-top:10px"><table class="ct" style="max-width:900px"><thead><tr><th>Malha</th><th>M_d (kN·m/m)</th><th>A_s (cm²/m)</th><th>Armadura</th><th>w_k (mm)</th></tr></thead><tbody>
      ${[['xbot', 'Inferior, direção x'], ['xtop', 'Superior, direção x'], ['ybot', 'Inferior, direção y'], ['ytop', 'Superior, direção y']].map(([k, n]) => { const m = R.mesh[k]; return `<tr><td>${n}</td><td>${fmt(m.Md / 100)}</td><td>${fmt(m.As)}</td><td>${esc(m.m.txt)}</td><td>${fmt(m.fis.wk)}</td></tr>`; }).join('')}
      <tr><td>Viga de borda ${fmt(S.fund.radBb)}×${fmt(Math.max(R.h, S.fund.radHb))}</td><td>${fmt(1.4 * R.borda.Mb / 100)} / −${fmt(1.4 * R.borda.Mt / 100)} kN·m</td><td>—</td><td>${esc(R.borda.inf.txt)} inf. · ${esc(R.borda.sup.txt)} sup. · ${R.borda.est ? esc(R.borda.est.txt) : '—'}</td><td>—</td></tr></tbody></table></div>
      <p class="note">${R.memo.join('<br>')}</p><p class="note">Executar sobre lastro de brita e lona plástica, com o solo compactado.</p></div>`;
      continue;
    }
    h += `<div class="card"><div class="ch"><h3>Radier ${esc(R.name)}</h3><span class="m">h = ${fmt(R.h)} cm · ${fmt(R.A)} m² · ${stF(R)}</span></div>
    <div class="warnlist">${R.checks.map(c => `<div class="chk ${c.ok ? 'ok' : 'warn'}">${esc(c.k)}: ${esc(c.txt)}</div>`).join('')}${R.hSug ? `<div class="chk warn">Espessura mínima que atende: <b>${R.hSug} cm</b> <button class="btn" data-radh="${R.el.id}:${R.hSug}">Usar</button></div>` : ''}</div>
    <p class="note">${R.memo.join('<br>')}</p>
    <h4>Painéis (laje invertida entre paredes)</h4><div style="overflow-x:auto"><table class="ct"><thead><tr><th>Painel</th><th>ℓx × ℓy (m)</th><th>Bordas</th><th>Vão x: superior / sobre paredes</th><th>Vão y: superior / sobre paredes</th><th>Situação</th></tr></thead><tbody>
    ${R.panels.map(p => `<tr><td>${esc(p.name)}</td><td>${fmt(p.Lx)} × ${fmt(p.Ly)}</td><td>${['L', 'R', 'B', 'T'].map(k => p.p.edges[k].t).join('')}</td>${p.dirs.map(d => `<td>${esc(d.top.txt)} / ${esc(d.bot.txt)} <span style="color:var(--muted)">(M ${fmt(d.Mp / 100)} / ${fmt(d.Mn / 100)})</span></td>`).join('')}<td>${stF(p)}</td></tr>`).join('')}
    </tbody></table></div>
    <h4>Apoio das paredes</h4><div style="overflow-x:auto"><table class="ct"><thead><tr><th>Parede</th><th>q_k (kN/m)</th><th>Posição</th><th>b_ef = t + 2h (cm)</th><th>σ local (kPa)</th><th>Situação</th></tr></thead><tbody>
    ${R.walls.map(w => `<tr><td>${esc(w.l.label)}</td><td>${fmt(w.wq)}</td><td>${w.borda ? 'borda (viga de borda)' : 'interna'}</td><td>${fmt(w.bef)}</td><td>${fmt(w.sl)}</td><td>${w.ok ? ST('ok', 'OK') : ST('nok', `nervura ≥ ${fmt(w.need)} cm`)}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="note">Executar sobre lastro de brita e lona plástica, com o solo compactado. Recalques não verificados.</p></div>`;
  }
  if (K.settle && K.settle.length) h += `<div class="card"><div class="ch"><h3>Recalques diferenciais</h3><span class="m">distorção angular entre apoios vizinhos · limite 1/${Fp.blim}</span></div><div style="overflow-x:auto"><table class="ct" style="max-width:800px"><thead><tr><th>Entre</th><th>Δw (mm)</th><th>Distância (m)</th><th>Distorção angular</th><th>Situação</th></tr></thead><tbody>${K.settle.map(x => `<tr><td>${esc(x.a)} e ${esc(x.b)}</td><td>${fmt(x.dw)}</td><td>${fmt(x.L / 100)}</td><td>${x.beta > 0 ? '1/' + fmt(1 / x.beta) : '0'}</td><td>${x.ok ? ST('ok', 'OK') : ST('nok', 'excede')}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">Recalque elástico de sapata rígida na superfície de meio homogêneo (I_w de Perloff pela relação L/B), sem redução por embutimento — a favor da segurança. Recalques de estacas e efeito de grupo ficam para o módulo geotécnico.</p></div>`;
  if (K.info) h += `<p class="note">${esc(K.info)}</p>`;
  h += ancTable(K.anc) + barTable(K.bars, K.resumo, [], 'Quadro de ferros — fundação');
  if (K.quant.length) h += `<div class="card"><div class="ch"><h3>Quantitativo de fundação</h3></div><table class="ct"><thead><tr><th>Item</th><th>Quantidade</th><th>Concreto (m³)</th></tr></thead><tbody>${K.quant.map(q => `<tr><td>${esc(q[0])}</td><td>${esc(q[1])}</td><td>${q[2]}</td></tr>`).join('')}</tbody></table>
  <p class="note">Base: NBR 6122:2019 e NBR 6118:2023. Paredes estruturais pela descida de cargas; vedações pelo peso próprio.</p></div>`;
  el.innerHTML = h;
  el.querySelector('[data-golanc]').onclick = () => { setTab('plan'); enterFund(true); };
  el.querySelectorAll('[data-gen]').forEach(b => b.onclick = () => { const [t, m] = b.dataset.gen.split(':'); genFund(t, m); });
  el.querySelectorAll('[data-radh]').forEach(b => b.onclick = () => { const [id, v] = b.dataset.radh.split(':'); commit(() => { const r = fEls().radiers.find(x => x.id === id); if (r) r.h = +v; }); });
  el.querySelectorAll('[data-fk]').forEach(i => i.addEventListener('change', () => {
    const k = i.dataset.fk;
    if (i.tagName === 'SELECT') { commit(() => { S.fund[k] = i.value; }); return; }
    const raw = String(i.value).trim().replace(',', '.');
    if (raw === '' && (k === 'Es' || k === 'kv')) { commit(() => { S.fund[k] = null; }); return; }
    const v = +raw; if (!(isFinite(v) && v > 0) || badRange(k, v)) { renderFund(); return; }
    commit(() => { S.fund[k] = v; });
  }));
  el.querySelectorAll('[data-ec]').forEach(i => i.addEventListener('change', () => {
    const [id, f] = i.dataset.ec.split(':'), e = S.fund.estacas.find(x => x.id === id); if (!e) return;
    if (f === 'nome' || f === 'tipo') { commit(() => { e[f] = i.value.trim() || e[f]; }); return; }
    const raw = String(i.value).trim().replace(',', '.'); if (raw === '' && f === 'Padm') { commit(() => { e.Padm = null; }); return; }
    const v = +raw; if (!(isFinite(v) && v > 0) || badRange(f, v)) { renderFund(); return; }
    commit(() => { e[f] = v; });
  }));
  el.querySelectorAll('[data-edef]').forEach(i => i.addEventListener('change', () => commit(() => { S.fund.estDef = i.dataset.edef; })));
  el.querySelectorAll('[data-edel]').forEach(b => b.onclick = () => commit(() => { S.fund.estacas = S.fund.estacas.filter(x => x.id !== b.dataset.edel); }));
  const ea = el.querySelector('[data-eadd]'); if (ea) ea.onclick = () => commit(() => { const base = S.fund.estacas.find(x => x.id === S.fund.estDef) || S.fund.estacas[0]; S.fund.estacas.push({...base, id:uid(), nome:nextName(S.fund.estacas.map(x => ({name:x.nome})), 'E'), Padm:null}); });
  el.querySelectorAll('[data-fm]').forEach(tr => tr.onclick = () => { const k = tr.dataset.fm; openF.has(k) ? openF.delete(k) : openF.add(k); renderFund(); });
}

/* ---------- planta: nível Fundação ---------- */
function fundSize(K, t, o){
  if (t === 'fbloco') { const r = K.blocks.find(b => b.el === o); if (r) return o.dir === 'y' ? [r.b, r.a] : [r.a, r.b]; return [60, 60]; }
  if (t === 'fsapata') { const r = K.sapatas.find(b => b.el === o); const B = r ? r.B : (o.B || 60); return [B, B]; }
  return [0, 0];
}
function fundHit(wx, wy){
  const K = getFund(), els = fEls(), tol = 6 / view.s;
  for (const [t, arr] of [['fbloco', els.blocos], ['fsapata', els.sapatas]]) for (const o of arr) { const [a, b] = fundSize(K, t, o); if (Math.abs(wx - o.x) <= a / 2 + tol && Math.abs(wy - o.y) <= b / 2 + tol) return {type:t, id:o.id}; }
  for (const o of els.baldrames) {
    const hz = o.y1 === o.y2, b = Math.max(10, o.b || S.fund.bB), a0 = hz ? Math.min(o.x1, o.x2) : Math.min(o.y1, o.y2), a1 = hz ? Math.max(o.x1, o.x2) : Math.max(o.y1, o.y2);
    const a = hz ? wx : wy, d = hz ? Math.abs(wy - o.y1) : Math.abs(wx - o.x1);
    if (a >= a0 - tol && a <= a1 + tol && d <= b / 2 + tol) return {type:'fbald', id:o.id};
  }
  const r = els.radiers.filter(o => wx >= Math.min(o.x1, o.x2) && wx <= Math.max(o.x1, o.x2) && wy >= Math.min(o.y1, o.y2) && wy <= Math.max(o.y1, o.y2))[0];
  return r ? {type:'fradier', id:r.id} : null;
}
function fundClick(wx, wy){
  const els = fEls(), p0 = snapPoint(wx, wy), p = {x:p0.x || 0, y:p0.y || 0};
  if (tool === 'fbloco' || tool === 'fsapata') {
    const w = nearestWall(wx, wy, 10), dir = w && orient(w) === 'V' ? 'y' : 'x';
    const o = tool === 'fbloco' ? {id:uid(), name:nextName(els.blocos, 'B'), x:p.x, y:p.y, n:1, dir, est:S.fund.estDef} : {id:uid(), name:nextName(els.sapatas, 'S'), x:p.x, y:p.y, B:null, h:null};
    commit(() => { els[FT[tool]].push(o); sel = {type:tool, id:o.id}; });
    return true;
  }
  if (tool === 'fbald') {
    if (!draw) { draw = {x:p.x, y:p.y, cur:p}; renderPlan(); return true; }
    const q = ortho(draw, p); if (q.x === draw.x && q.y === draw.y) return true;
    const o = {id:uid(), name:nextName(els.baldrames, 'VB'), x1:Math.min(draw.x, q.x), y1:Math.min(draw.y, q.y), x2:Math.max(draw.x, q.x), y2:Math.max(draw.y, q.y), b:null, h:null, corrida:false, Bc:null};
    commit(() => { els.baldrames.push(o); sel = {type:'fbald', id:o.id}; });
    draw = {x:q.x, y:q.y, cur:q}; renderPlan(); return true;
  }
  if (tool === 'fradier') {
    if (!draw) { draw = {x:p.x, y:p.y, cur:p}; renderPlan(); return true; }
    if (p.x === draw.x || p.y === draw.y) { toast('Clique no canto oposto do radier'); return true; }
    const o = {id:uid(), name:nextName(els.radiers, 'R'), x1:Math.min(draw.x, p.x), y1:Math.min(draw.y, p.y), x2:Math.max(draw.x, p.x), y2:Math.max(draw.y, p.y), h:null};
    commit(() => { els.radiers.push(o); sel = {type:'fradier', id:o.id}; });
    draw = null; setTool('select'); return true;
  }
  return false;
}
function planFund(X, Y, s){
  const K = getFund(), els = fEls(); let h = '';
  const isSel = (t, id) => sel && sel.type === t && sel.id === id;
  const res = (arr, el) => arr.find(r => r.el === el || r.vb === el);
  h += `<rect x="-50000" y="-50000" width="100000" height="100000" fill="rgba(238,240,232,.62)"/>`;
  for (const o of els.radiers) {
    const R = K.radiers.find(r => r.el === o), on = isSel('fradier', o.id), x1 = Math.min(o.x1, o.x2), y1 = Math.min(o.y1, o.y2), w = Math.abs(o.x2 - o.x1), hh = Math.abs(o.y2 - o.y1);
    h += `<rect x="${X(x1)}" y="${Y(y1)}" width="${w * s}" height="${hh * s}" fill="rgba(6,81,72,.14)" stroke="${on ? '#f1662e' : R && !R.ok ? '#7c1614' : '#065148'}" stroke-width="${on ? 3 : 1.6}"/>`;
    h += `<rect x="${X(x1) + S.fund.radBb * s / 2}" y="${Y(y1) + S.fund.radBb * s / 2}" width="${Math.max(0, (w - S.fund.radBb) * s)}" height="${Math.max(0, (hh - S.fund.radBb) * s)}" fill="none" stroke="#065148" stroke-width="${S.fund.radBb * s}" stroke-opacity=".18"/>`;
    h += `<text x="${X(x1) + 6}" y="${Y(y1) + 16}" font-size="12" font-weight="700" fill="#065148" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(o.name)} · h ${fmt(R ? R.h : (o.h || S.fund.radH))}${R && !R.ok ? ' ✗' : ''}</text>`;
  }
  for (const o of els.baldrames) {
    const r = res(K.beams, o), on = isSel('fbald', o.id), b = Math.max(10, o.b || S.fund.bB), hz = o.y1 === o.y2;
    const ext = hz ? [[o.x1 - b / 2, o.y1], [o.x2 + b / 2, o.y2]] : [[o.x1, o.y1 - b / 2], [o.x2, o.y2 + b / 2]];
    if (o.corrida && r) h += `<line x1="${X(ext[0][0])}" y1="${Y(ext[0][1])}" x2="${X(ext[1][0])}" y2="${Y(ext[1][1])}" stroke="#f1662e" stroke-width="${r.Bc * s}" stroke-opacity=".22"/>`;
    h += `<line x1="${X(ext[0][0])}" y1="${Y(ext[0][1])}" x2="${X(ext[1][0])}" y2="${Y(ext[1][1])}" stroke="${on ? '#f1662e' : r && !r.ok ? '#7c1614' : '#065148'}" stroke-width="${Math.max(3, b * s)}" stroke-opacity="${on ? .8 : .55}"/>`;
    const mx = hz ? o.x1 + (o.x2 - o.x1) * 0.3 : o.x1, my = hz ? o.y1 : o.y1 + (o.y2 - o.y1) * 0.3;
    h += `<text x="${X(mx) + (hz ? 0 : b * s / 2 + 4)}" y="${Y(my) + (hz ? -b * s / 2 - 4 : 0)}" font-size="10.5" font-weight="700" text-anchor="${hz ? 'middle' : 'start'}" fill="${r && !r.ok ? '#7c1614' : '#065148'}" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(o.name)} ${fmt(b)}×${fmt(Math.max(20, o.h || S.fund.hB))}${o.corrida ? ' + SC' : ''}${r && !r.ok ? ' ✗' : ''}</text>`;
  }
  for (const o of els.sapatas) {
    const r = res(K.sapatas, o), on = isSel('fsapata', o.id), B = r ? r.B : (o.B || 60);
    h += `<rect x="${X(o.x - B / 2)}" y="${Y(o.y - B / 2)}" width="${B * s}" height="${B * s}" fill="rgba(241,102,46,.25)" stroke="${on ? '#f1662e' : r && !r.ok ? '#7c1614' : '#b8461a'}" stroke-width="${on ? 2.6 : 1.2}"/>`;
    h += `<text x="${X(o.x)}" y="${Y(o.y - B / 2) - 4}" font-size="10" font-weight="700" text-anchor="middle" fill="#152826" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(o.name)} ${fmt(B)}${r && !r.ok ? ' ✗' : ''}</text>`;
  }
  for (const o of els.blocos) {
    const r = res(K.blocks, o), on = isSel('fbloco', o.id), [w, hh] = fundSize(K, 'fbloco', o);
    h += `<rect x="${X(o.x - w / 2)}" y="${Y(o.y - hh / 2)}" width="${w * s}" height="${hh * s}" fill="rgba(241,102,46,.22)" stroke="${on ? '#f1662e' : r && !r.ok ? '#7c1614' : '#b8461a'}" stroke-width="${on ? 2.6 : 1.2}"/>`;
    const Dt = estType(S.fund, o.est).D, rr = Dt / 2 * s, n = Math.max(1, Math.min(4, +o.n || 1)), e = r && r.e ? r.e : Math.max(3 * Dt, Dt + 60);
    const loc = n === 1 ? [[0, 0]] : n === 2 ? [[-e / 2, 0], [e / 2, 0]] : n === 3 ? [[-e / 2, e * Math.sqrt(3) / 6], [e / 2, e * Math.sqrt(3) / 6], [0, -e * Math.sqrt(3) / 3]] : [[-e / 2, -e / 2], [e / 2, -e / 2], [-e / 2, e / 2], [e / 2, e / 2]];
    loc.forEach(([u, v]) => { const cx = X(o.x + (o.dir === 'y' ? v : u)), cy = Y(o.y + (o.dir === 'y' ? u : v)); h += `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="#7c1614" stroke-width="1.4"/><path d="M${cx - rr} ${cy}H${cx + rr}M${cx} ${cy - rr}V${cy + rr}" stroke="#7c1614" stroke-width=".7"/>`; });
    h += `<text x="${X(o.x + w / 2) + 3}" y="${Y(o.y - hh / 2) - 3}" font-size="10" font-weight="700" fill="${r && !r.ok ? '#7c1614' : '#152826'}" stroke="#eef0e8" stroke-width="3" paint-order="stroke">${esc(o.name)} ${esc(estType(S.fund, o.est).nome)}${n > 1 ? ' ×' + n : ''}${r && !r.ok ? ' ✗' : ''}</text>`;
  }
  return h;
}
function renderSideFund(el){
  const K = getFund(), els = fEls(), C = S.config;
  const T = sel && sel.type, o = sel && FT[T] ? els[FT[T]].find(x => x.id === sel.id) : null;
  const chk = r => r ? `<div class="warnlist" style="margin-top:8px">${r.checks.map(c => `<div class="chk ${c.ok ? 'ok' : 'warn'}">${esc(c.k)}: ${esc(c.txt)}</div>`).join('')}</div>` : '';
  let h = '';
  if (o && T === 'fbloco') {
    const r = K.blocks.find(b => b.el === o);
    h += `<span class="tag">Bloco sobre estacas</span><h3>${esc(o.name)}</h3><div class="form">
      <div class="row2">${inp('Nome', 'data-fe="name"', esc(o.name))}<label>Estacas<select data-fe="n">${[1, 2, 3, 4].map(k => `<option value="${k}" ${(+o.n || 1) === k ? 'selected' : ''}>${k} estaca${k > 1 ? 's' : ''}</option>`).join('')}</select></label></div>
      <div class="row2">${inp('X (cm)', 'data-fe="x"', o.x, 'number')}${inp('Y (cm)', 'data-fe="y"', o.y, 'number')}</div>
      <label>Tipo de estaca (cadastro)<select data-fe="est">${S.fund.estacas.map(e => `<option value="${e.id}" ${estType(S.fund, o.est).id === e.id ? 'selected' : ''}>${esc(e.nome)} · Ø${fmt(e.D)} × ${fmt(e.L)} m · ${e.Padm ? fmt(e.Padm) + ' kN' : 'sem capacidade'}</option>`).join('')}</select></label>
      <label>Alinhamento das estacas<select data-fe="dir"><option value="x" ${o.dir !== 'y' ? 'selected' : ''}>Horizontal (x)</option><option value="y" ${o.dir === 'y' ? 'selected' : ''}>Vertical (y)</option></select></label></div>`;
    if (r) h += kv([['N_k', `${fmt(r.Rk)} kN`], ['Estacas', `${r.n} lançada(s) · ${r.nNeed} necessária(s)`], ['Estaca', `${esc(r.E.nome)}: Ø${fmt(r.E.D)} × ${fmt(r.E.L)} m · ${r.E.Pa ? fmt(r.E.Pa) + ' kN' : 'capacidade não informada'}`], ['Bloco', `${fmt(r.a)}×${fmt(r.b)}×${fmt(r.h)} cm`], ['Armadura', esc(r.arm)]]) + chk(r);
    if (r && r.nNeed > (+o.n || 1) && r.nNeed <= 4) h += `<div class="btns"><button class="btn pri" data-fset="n:${r.nNeed}">Usar ${r.nNeed} estacas</button></div>`;
  } else if (o && T === 'fsapata') {
    const r = K.sapatas.find(b => b.el === o);
    h += `<span class="tag">Sapata isolada</span><h3>${esc(o.name)}</h3><div class="form">
      ${inp('Nome', 'data-fe="name"', esc(o.name))}
      <div class="row2">${inp('X (cm)', 'data-fe="x"', o.x, 'number')}${inp('Y (cm)', 'data-fe="y"', o.y, 'number')}</div>
      <div class="row2">${inp('Lado B (cm)', 'data-fe="B"', o.B, 'number', r ? fmt(r.B) + ' (auto)' : 'auto')}${inp('Altura h (cm)', 'data-fe="h"', o.h, 'number', r ? fmt(r.h) + ' (auto)' : 'auto')}</div></div>`;
    if (r) h += kv([['N_k', `${fmt(r.Rk)} kN`], ['Dimensões', `${fmt(r.B)}×${fmt(r.B)}×${fmt(r.h)} cm`], ['σ no solo', `${fmt(r.sigE)} kPa (adm. ${fmt(S.fund.sigma)})`], ['Armadura', `${esc(r.mt.txt)} nas 2 direções`]]) + chk(r);
  } else if (o && T === 'fbald') {
    const r = K.beams.find(b => b.vb === o);
    h += `<span class="tag">Viga baldrame</span><h3>${esc(o.name)}</h3><div class="form">
      ${inp('Nome', 'data-fe="name"', esc(o.name))}
      <div class="row2">${inp('Largura b (cm)', 'data-fe="b"', o.b, 'number', fmt(S.fund.bB) + ' (padrão)')}${inp('Altura h (cm)', 'data-fe="h"', o.h, 'number', fmt(S.fund.hB) + ' (padrão)')}</div>
      ${coordsForm(o, 'fe')}
      <label style="display:flex;gap:8px;align-items:center;flex-direction:row"><input type="checkbox" data-fe="corrida" ${o.corrida ? 'checked' : ''} style="width:auto"> Sobre sapata corrida (apoio contínuo no solo)</label>
      ${o.corrida ? inp('Largura da sapata corrida (cm)', 'data-fe="Bc"', o.Bc, 'number', r && r.Bc ? fmt(r.Bc) + ' (auto)' : 'auto') : ''}</div>`;
    if (r) h += kv(r.corr ? [['Carga', `${fmt(r.N)} kN · q_k máx ${fmt(r.qk)} kN/m`], ['Sapata corrida', `${fmt(r.Bc)} × ${fmt(r.hc)} cm · ${esc(r.mt.txt)}`], ['Baldrame', `${esc(r.inf.txt)} por face · ${esc(r.est.txt)}`]]
      : [['Carga', `${fmt(r.N)} kN`], ['Apoios', r.nApoios ? `${r.nApoios} · vão máx. ${fmt(r.vmax / 100)} m` : '—'], ['M+_d / M−_d', `${fmt(r.Mp / 100)} / ${fmt(r.Mn / 100)} kN·m`], ['Inferior / superior', `${esc(r.inf.txt)} / ${esc(r.sup.txt)}`], ['Estribos', r.est ? esc(r.est.txt) : '—']]) + chk(r);
  } else if (o && T === 'fradier') {
    const r = K.radiers.find(b => b.el === o);
    h += `<span class="tag">Radier</span><h3>${esc(o.name)}</h3><div class="form">
      <div class="row2">${inp('Nome', 'data-fe="name"', esc(o.name))}${inp('Espessura (cm)', 'data-fe="h"', o.h, 'number', fmt(S.fund.radH) + ' (padrão)')}</div>
      ${coordsForm(o, 'fe')}</div>`;
    if (r) h += kv([['Área', `${fmt(r.A)} m²`], ['Cargas das paredes', `${fmt(r.Nw)} kN`], ['σ méd / máx', `${fmt(r.smed)} / ${fmt(r.smax)} kPa`]]) + chk(r) + (r.hSug ? `<div class="btns"><button class="btn pri" data-fset="h:${r.hSug}">Usar h = ${r.hSug} cm</button></div>` : '');
  } else {
    sel = null;
    const nEl = els.blocos.length + els.sapatas.length + els.baldrames.length + els.radiers.length;
    h += `<span class="tag">Nível</span><h3>Fundação</h3>
    <div class="help" style="margin-top:10px"><p><b>K</b> bloco sobre estacas · <b>S</b> sapata isolada · <b>B</b> viga baldrame · <b>R</b> radier · <b>V</b> selecionar.</p>
    <p>Blocos e sapatas: clique no ponto (prende nos encontros das paredes do ${esc(S.floors[0].name)}). Baldrames: clique no início e no fim (encadeia). Radier: dois cantos opostos.</p>
    <p>A baldrame se apoia nos blocos e sapatas sob o seu eixo, ou na ponta sobre outra baldrame. Marque "sapata corrida" para apoio contínuo.</p></div>
    <h4>Gerar proposta automática</h4><div class="btns"><button class="btn" data-gen="estaca">Estacas</button><button class="btn" data-gen="sapata:isolada">Sapatas</button><button class="btn" data-gen="sapata:corrida">Corridas</button><button class="btn" data-gen="radier">Radier</button></div>
    <h4>Elementos (${nEl})</h4><div class="list">`;
    const row = (t, x, d, r) => `<div class="li" data-sel="${t}:${x.id}"><span>${esc(x.name)}${r && !r.ok ? ' <span style="color:#7c1614">✗</span>' : ''}</span><span class="m">${d}</span></div>`;
    els.radiers.forEach(x => { h += row('fradier', x, `radier · h ${fmt(x.h || S.fund.radH)}`, K.radiers.find(r => r.el === x)); });
    els.baldrames.forEach(x => { h += row('fbald', x, `baldrame${x.corrida ? ' + sapata corrida' : ''}`, K.beams.find(r => r.vb === x)); });
    els.blocos.forEach(x => { const r = K.blocks.find(b => b.el === x); h += row('fbloco', x, `bloco ${x.n || 1} estaca(s)${r ? ' · ' + fmt(r.Rk) + ' kN' : ''}`, r); });
    els.sapatas.forEach(x => { const r = K.sapatas.find(b => b.el === x); h += row('fsapata', x, `sapata${r ? ' ' + fmt(r.B) + ' · ' + fmt(r.Rk) + ' kN' : ''}`, r); });
    if (!nEl) h += `<div class="ro">Nada lançado.</div>`;
    h += `</div>${K.warn.length ? `<div class="warnlist" style="margin-top:10px">${K.warn.map(w => `<div class="chk warn">${esc(w)}</div>`).join('')}</div>` : nEl ? `<div class="chk ${K.ok ? 'ok' : 'warn'}" style="margin-top:10px">${K.ok ? 'Todos os elementos atendem e todas as paredes têm fundação.' : 'Há elementos que não atendem — veja os marcados com ✗.'}</div>` : ''}
    <div class="btns"><button class="btn" data-gotab="fund">Ver cálculo e parâmetros</button><button class="btn" data-exitf>Voltar ao ${esc(S.floors[0].name)}</button></div>`;
  }
  if (o) h += `<div class="btns"><button class="btn" data-back>← Fundação</button><button class="btn danger" data-delf>Excluir</button></div>`;
  el.innerHTML = h;
  const num = v => { if (String(v).trim() === '') return null; const n = +String(v).replace(',', '.'); return isFinite(n) ? Math.round(n * 100) / 100 : undefined; };
  el.querySelectorAll('[data-fe]').forEach(i => i.addEventListener('change', () => {
    const f = i.dataset.fe;
    if (i.type === 'checkbox') { commit(() => { o[f] = i.checked; }); return; }
    if (f === 'name') { commit(() => { o.name = i.value.trim() || o.name; }); return; }
    if (f === 'dir' || f === 'est') { commit(() => { o[f] = i.value; }); return; }
    const v = num(i.value); if (v === undefined || (v === null && !['B', 'h', 'b', 'Bc'].includes(f)) || (v !== null && v < 0)) { renderSide(); return; }
    const t = {...o, [f]: v};
    if (T === 'fbald' && t.x1 !== t.x2 && t.y1 !== t.y2) { toast('A baldrame precisa ser horizontal ou vertical'); renderSide(); return; }
    commit(() => { o[f] = f === 'n' ? Math.max(1, Math.min(4, v)) : v; if (T === 'fbald') { const a = [o.x1, o.x2].sort((p, q) => p - q), b = [o.y1, o.y2].sort((p, q) => p - q); o.x1 = a[0]; o.x2 = a[1]; o.y1 = b[0]; o.y2 = b[1]; } });
  }));
  el.querySelectorAll('[data-fset]').forEach(b => b.onclick = () => { const [k, v] = b.dataset.fset.split(':'); commit(() => { o[k] = +v; }); });
  el.querySelectorAll('[data-sel]').forEach(d => d.onclick = () => { const [t, id] = d.dataset.sel.split(':'); sel = {type:t, id}; renderPlan(); renderSide(); });
  el.querySelectorAll('[data-gen]').forEach(b => b.onclick = () => { const [t, m] = b.dataset.gen.split(':'); genFund(t, m); });
  const q = s => el.querySelector(s);
  if (q('[data-back]')) q('[data-back]').onclick = () => { sel = null; renderPlan(); renderSide(); };
  if (q('[data-delf]')) q('[data-delf]').onclick = deleteFund;
  if (q('[data-exitf]')) q('[data-exitf]').onclick = () => enterFund(false);
  if (q('[data-gotab]')) q('[data-gotab]').onclick = () => setTab('fund');
}
function deleteFund(){
  if (!sel || !FT[sel.type]) return;
  const k = FT[sel.type], id = sel.id;
  commit(() => { S.fund.els[k] = S.fund.els[k].filter(x => x.id !== id); sel = null; });
}
