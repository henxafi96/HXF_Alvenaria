/* ------------------------------ concreto armado ------------------------------ */
let CONC = null, concDirty = true;
const openC = new Set();
function getConc(){ if (concDirty || !CONC) { CONC = concAll(S, RESALL, getCalc()); concDirty = false; } return CONC; }
function renderConc(){
  { const b = calcBlock(); if (b) { $('#conc').innerHTML = blockCard(b); return; } }
  const K = getConc(), Pc = K.Pc, el = $('#conc'), multi = S.floors.length > 1;
  const num = (lab, k, step, unit) => `<label>${lab}${unit ? ` <span style="color:var(--muted)">(${unit})</span>` : ''}<input type="number" step="${step || 'any'}" data-ck="${k}" value="${Pc[k]}"></label>`;
  const stc = r => !r.ok ? ST('nok', 'não atende') : r.pend ? ST('arm', 'conferir') : ST('ok', 'OK');
  const TIPO = {macica:'Maciça', tre1:'Treliçada 1D', tre2:'Treliçada 2D', prelaje:'Pré-laje', alveolar:'Painel alveolar', premoldada:'Treliçada 1D'};
  let h = (K.warn.length ? `<div class="warnlist" style="margin-bottom:14px">${K.warn.map(w => `<div class="chk warn">${esc(w)}</div>`).join('')}</div>` : '') + `<details class="cardd"><summary>Parâmetros (NBR 6118)</summary><div class="cfg" style="margin-top:12px">
    ${num('f_ck', 'fck', 5, 'MPa')}${num('f_yk (CA-50)', 'fyk', 10, 'MPa')}${num('Cobrimento de lajes', 'cLaje', 0.5, 'cm')}${num('Cobrimento de vigas', 'cViga', 0.5, 'cm')}
    <label>Classe de agressividade ambiental<select data-ck="caa">${Object.entries(CAA).map(([k, v]) => `<option value="${k}" ${Pc.caa === k ? 'selected' : ''}>${v.nome}</option>`).join('')}</select></label>
    <label>Uso predominante (fatores ψ)<select data-ck="grupo">${Object.entries(PSI).map(([k, v]) => `<option value="${k}" ${Pc.grupo === k ? 'selected' : ''}>${v.nome.split(' (')[0]} · ψ₀ ${fmt(v.p0)} · ψ₁ ${fmt(v.p1)} · ψ₂ ${fmt(v.p2)}</option>`).join('')}</select></label>
    ${num('α_f (fluência, Δξ)', 'alphaF', 0.01)}
    <label class="cb"><input type="checkbox" data-ck="contMacica" ${Pc.contMacica ? 'checked' : ''}> Continuidade (engaste) entre painéis de lajes maciças e pré-lajes</label>
  </div><p class="note">E_cs = α_i·5600√f_ck; f_ctm = 0,3·f_ck^(2/3); γ_c = 1,4; γ_s = 1,15. Ao trocar a classe de agressividade, os cobrimentos vão para os mínimos da Tabela 7.2 e a abertura limite de fissuras segue a Tabela 13.4 (CAA ${esc(Pc.caa)}: w_k ≤ ${fmt((CAA[Pc.caa] || CAA.II).wk)} mm). ${esc(combTxt(K.ps))} (lajes de garagem usam ψ de garagem). Flecha com inércia equivalente de Branson e fluência a∞ = a₀(1 + α_f), α_f = 1,32 para carga aos 30 dias e ρ' = 0.</p></details>`;
  // lajes
  h += `<div class="card"><div class="ch"><h3>Lajes</h3><span class="m">painéis definidos pelos apoios (paredes estruturais e vigas) · bordas E engastada / A apoiada / L livre · clique para o memorial</span></div>
  <div style="overflow-x:auto"><table class="ct"><thead><tr><th>Painel</th><th>Tipo</th><th>ℓx × ℓy (m)</th><th>h (cm)</th><th>Bordas</th><th>p_d (kN/m²)</th><th>Direção X</th><th>Direção Y</th><th>Flecha</th><th>Situação</th></tr></thead><tbody>`;
  for (const r of K.slabs) {
    const key = 's' + r.p.f.id + r.p.name, on = openC.has(key);
    const dcol = dd => { const d = (r.dirs || []).find(x => x.dd === dd); if (!d) return '—'; if (d.dist) return `distr. ${esc(d.mp.txt)}`; if (d.mp) return `${esc(d.mp.txt)}${d.mn ? ` / neg ${esc(d.mn.txt)}` : ''}`; if (d.tr) return `${esc(d.tr.nome)}${d.add ? ' + ' + esc(d.add.txt) : ''}`; return '—'; };
    const fle = r.flecha ? `${fmt(r.flecha.ainf * 10)} / ${fmt(r.flecha.lim * 10)} mm` : (r.dirs && r.dirs.some(d => d.ainf != null)) ? r.dirs.filter(d => d.ainf != null).map(d => `${fmt(d.ainf * 10)}/${fmt(d.lim * 10)}`).join(' · ') + ' mm' : '—';
    h += `<tr class="click" data-cm="${key}"><td>${multi ? `<span class="pill">${esc(r.p.f.name)}</span> ` : ''}${esc(r.p.name)}</td><td>${TIPO[r.tipo] || r.tipo}</td><td>${fmt(r.p.Lx / 100)} × ${fmt(r.p.Ly / 100)}</td><td>${fmt(r.h)}</td><td>${r.edgesTxt ? esc(r.edgesTxt.replace(/esq |dir |inf |sup /g, '').replace(/ · /g, '')) : '—'}</td><td>${fmt(r.pd)}</td><td>${dcol('x')}</td><td>${dcol('y')}</td><td>${fle}</td><td>${stc(r)}</td></tr>`;
    if (on) h += `<tr class="memo"><td colspan="10">${r.memo.join('<br>')}<br>${r.checks.map(c => `${c.ok ? '✓' : '✗'} ${esc(c.k)}: ${esc(c.txt)}`).join('<br>')}</td></tr>`;
  }
  if (!K.slabs.length) h += `<tr><td colspan="10">Nenhuma laje lançada.</td></tr>`;
  h += `</tbody></table></div><p class="note">Maciças e pré-lajes: método das faixas (Grashof) com coeficientes de borda — conservador para momentos positivos, momentos negativos não compatibilizados entre painéis (adota-se o maior). Treliçadas: nervura biapoiada como seção T (verificada como laje, intereixo ≤ 65 cm), treliça escolhida pela altura h − capa. Painel alveolar: verificação pela tabela do fabricante.</p></div>`;
  // vigas
  h += `<div class="card"><div class="ch"><h3>Vigas aéreas</h3><span class="m">biapoiadas · cargas de laje, peso próprio, paredes de cima e cargas manuais (edite no painel da viga, na planta)</span></div>
  <div style="overflow-x:auto"><table class="ct"><thead><tr><th>Viga</th><th>Seção</th><th>Vão (m)</th><th>Paredes em cima</th><th>M_d (kN·m)</th><th>V_d (kN)</th><th>Armadura</th><th>Estribos</th><th>Flecha</th><th>Situação</th></tr></thead><tbody>`;
  for (const r of K.beams) {
    const key = 'b' + r.br.floor.id + r.br.bm.id, on = openC.has(key);
    h += `<tr class="click" data-cm="${key}"><td>${multi ? `<span class="pill">${esc(r.br.floor.name)}</span> ` : ''}${esc(r.name)}${(r.br.bm.cargas || []).length ? ' <span class="pill">+ manual</span>' : ''}</td><td>${fmt(r.spec.b)}×${fmt(r.spec.h)}</td><td>${fmt(r.spec.L / 100)}</td><td>${r.br.walls.length ? esc(r.br.walls.join(', ')) : '—'}</td><td>${fmt(r.Md / 100)}</td><td>${fmt(r.Vd)}</td><td>${r.bars ? esc(r.bars.txt) : '—'}</td><td>${r.est ? esc(r.est.txt) : '—'}</td><td>${fmt(r.fle.ainf * 10)} mm</td><td>${stc(r)}</td></tr>`;
    if (on) h += `<tr class="memo"><td colspan="10">${r.memo.join('<br>')}<br>${r.checks.map(c => `${c.ok ? '✓' : '✗'} ${esc(c.k)}: ${esc(c.txt)}`).join('<br>')}</td></tr>`;
  }
  if (!K.beams.length) h += `<tr><td colspan="10">Nenhuma viga aérea lançada.</td></tr>`;
  h += `</tbody></table></div></div>`;
  // vigas de respaldo e intermediárias
  h += `<div class="card"><div class="ch"><h3>Vigas de respaldo e intermediárias</h3><span class="m">apoiadas na alvenaria (fiadas inteiras substituídas por concreto) · defina no painel da parede</span></div>
  <div style="overflow-x:auto"><table class="ct"><thead><tr><th>Viga</th><th>Tipo</th><th>Seção</th><th>Comprimento (m)</th><th>Verga de</th><th>Inferior</th><th>Superior</th><th>Estribos</th><th>Concreto (m³)</th><th>Aço (kg)</th><th>Situação</th></tr></thead><tbody>`;
  for (const r of (K.cintas || [])) {
    const key = 'c' + r.floor.id + r.cb.id, on = openC.has(key), rep = r.floor.repeat > 1 ? ` (×${r.floor.repeat})` : '';
    h += `<tr class="click" data-cm="${key}"><td>${multi ? `<span class="pill">${esc(r.floor.name)}</span> ` : ''}${esc(r.name)}</td><td>${r.tipo === 'resp' ? 'respaldo' : 'intermediária'}</td><td>${fmt(r.b)}×${fmt(r.h)}</td><td>${fmt(r.len / 100)}</td><td>${r.vs.length ? r.vs.length + ' vão(s)' : '—'}</td><td>${esc(r.inf.txt)}</td><td>${esc(r.sup.txt)}</td><td>${esc(r.est.txt)}</td><td>${fmt(r.vol * r.floor.repeat)}${rep}</td><td>${fmt(r.kg * r.floor.repeat)}</td><td>${stc(r)}</td></tr>`;
    if (on) h += `<tr class="memo"><td colspan="11">${r.memo.join('<br>')}<br>${r.checks.map(c => `${c.ok ? '✓' : '✗'} ${esc(c.k)}: ${esc(c.txt)}`).join('<br>')}</td></tr>`;
  }
  if (!(K.cintas || []).length) h += `<tr><td colspan="11">Nenhuma. Para lançar, selecione uma parede na planta e escolha "Viga de concreto no respaldo" ou informe as fiadas das vigas intermediárias.</td></tr>`;
  h += `</tbody></table></div><p class="note">Fora dos vãos a viga é cinta sobre apoio contínuo (armadura mínima). Sobre portas e janelas logo abaixo dela, funciona como verga e é dimensionada como biapoiada; a armadura inferior corrida é a maior exigida. Aço estimado sem traspasses e ancoragens.</p></div>`;
  // escadas
  h += `<div class="card"><div class="ch"><h3>Escadas</h3><span class="m">laje inclinada armada numa direção, biapoiada nas bordas de saída e chegada · carga por m² de projeção horizontal · clique para o memorial</span></div>
  <div style="overflow-x:auto"><table class="ct"><thead><tr><th>Escada</th><th>Degraus</th><th>Vão horiz. (m)</th><th>h (cm)</th><th>p_d (kN/m²)</th><th>Longitudinal</th><th>Distribuição</th><th>Apoios (saída / chegada)</th><th>Flecha</th><th>Situação</th></tr></thead><tbody>`;
  for (const r of (K.stairs || [])) {
    const key = 'e' + r.rec.f.id + r.st.id, on = openC.has(key);
    h += `<tr class="click" data-cm="${key}"><td>${multi ? `<span class="pill">${esc(r.rec.f.name)}</span> ` : ''}${esc(r.name)}</td><td>${r.rec.si.n} × ${fmt(r.rec.si.espelho)}/${fmt(r.rec.si.piso)}</td><td>${fmt(r.Lh)}</td><td>${fmt(r.h)}</td><td>${fmt(r.pd)}</td><td>${esc(r.mp.txt)}</td><td>${esc(r.dist.txt)}</td><td>${r.rec.edges.map(e => e.apoio ? esc(e.apoio) : '<b style="color:#7c1614">sem apoio</b>').join(' / ')}</td><td>${fmt(r.ainf * 10)} / ${fmt(r.lim * 10)} mm</td><td>${stc(r)}</td></tr>`;
    if (on) h += `<tr class="memo"><td colspan="10">${r.memo.join('<br>')}<br>${r.checks.map(c => `${c.ok ? '✓' : '✗'} ${esc(c.k)}: ${esc(c.txt)}`).join('<br>')}</td></tr>`;
  }
  if (!(K.stairs || []).length) h += `<tr><td colspan="10">Nenhuma escada lançada.</td></tr>`;
  h += `</tbody></table></div><p class="note">Sobrecarga de escada ${fmt(getCalc().P.qEscada)} kN/m² (NBR 6120; ajuste na aba Alvenaria). As reações descem pelas paredes ou vigas colineares às bordas; borda sobre laje de patamar entra como carga distribuída no patamar; borda no piso do pavimento descarrega na laje ou fundação de baixo.</p></div>`;
  // vergas de concreto
  h += `<div class="card"><div class="ch"><h3>Vergas de concreto</h3><span class="m">vergas marcadas como concreto (ou concreto na canaleta, no tijolo ecológico), com as cargas levantadas no cálculo da alvenaria</span></div>
  <div style="overflow-x:auto"><table class="ct"><thead><tr><th>Verga</th><th>Seção</th><th>ℓ_ef (m)</th><th>M_d (kN·m)</th><th>V_d (kN)</th><th>Armadura</th><th>Estribos</th><th>Flecha</th><th>Situação</th></tr></thead><tbody>`;
  for (const r of K.vergas) {
    const key = 'v' + r.floor.id + r.v.o.id, on = openC.has(key);
    h += `<tr class="click" data-cm="${key}"><td>${multi ? `<span class="pill">${esc(r.floor.name)}</span> ` : ''}${esc(r.name)}${r.canaleta ? ' <span class="pill">na canaleta</span>' : ''}${r.viaViga ? ' <span class="pill">trecho da viga</span>' : ''}</td><td>${fmt(r.spec.b)}×${fmt(r.spec.h)}</td><td>${fmt(r.spec.L / 100)}</td><td>${fmt(r.Md / 100)}</td><td>${fmt(r.Vd)}</td><td>${r.bars ? esc(r.bars.txt) : '—'}</td><td>${r.est ? esc(r.est.txt) : '—'}</td><td>${fmt(r.fle.ainf * 10)} mm</td><td>${stc(r)}</td></tr>`;
    if (on) h += `<tr class="memo"><td colspan="9">${r.memo.join('<br>')}<br>${r.checks.map(c => `${c.ok ? '✓' : '✗'} ${esc(c.k)}: ${esc(c.txt)}`).join('<br>')}${r.canaleta ? '<br>Na canaleta de solo-cimento a largura útil de concreto é menor que a espessura do tijolo: confirme b_w com a geometria da canaleta do fabricante.' : ''}</td></tr>`;
  }
  if (!K.vergas.length) h += `<tr><td colspan="9">Nenhuma verga de concreto (todas em alvenaria armada).</td></tr>`;
  h += `</tbody></table></div></div>`;
  const C = getCalc();
  if (C.info && C.info.length) h += `<div class="card"><div class="ch"><h3>Paredes apoiadas em vigas</h3></div><div class="warnlist">${C.info.map(t => `<div class="chk ok">${esc(t)}</div>`).join('')}</div></div>`;
  h += `<p class="note">Base: NBR 6118:2023 — flexão no domínio 2/3 com x/d ≤ 0,45; A_s,mín por ρ_mín (0,15% até C30); cisalhamento de lajes sem estribos por V_Rd1 = τ_Rd·k·(1,2 + 40ρ₁)·b·d; vigas pelo modelo I (V_Rd2 = 0,27·α_v2·f_cd·b·d, V_c = 0,6·f_ctd·b·d, ρ_sw,mín = 0,2·f_ctm/f_ywk); deslocamentos limite ℓ/250 e, para elementos que suportam alvenaria, ℓ/500 ≤ 10 mm após a construção da parede; fissuração pela 17.3.3.2 na combinação frequente; armadura de pele em vigas com h > 60 cm; ancoragem nos apoios extremos (18.3.2.4) com decalagem do modelo I.</p>`;
  h += ancTable(K.anc) + barTable(K.bars, K.resumo, K.trel, 'Quadro de ferros — concreto (lajes, vigas, vergas e cintas)');
  h += `<p class="note">Rotinas de cálculo versão ${CALC_VERSION} (${CALC_DATE}).</p>`;
  el.innerHTML = h;
  el.querySelectorAll('[data-ck]').forEach(i => i.addEventListener('change', () => {
    const k = i.dataset.ck;
    if (i.tagName === 'SELECT') { commit(() => { S.conc[k] = i.value; if (k === 'caa') { const c = CAA[i.value]; S.conc.cLaje = c.cL; S.conc.cViga = c.cV; } }); return; }
    const v = i.type === 'checkbox' ? i.checked : +i.value;
    if (i.type !== 'checkbox' && (!(isFinite(v) && v >= 0) || badRange(k, v))) { renderConc(); return; }
    commit(() => { S.conc[k] = v; });
  }));
  el.querySelectorAll('[data-cm]').forEach(tr => tr.onclick = () => { const k = tr.dataset.cm; openC.has(k) ? openC.delete(k) : openC.add(k); renderConc(); });
}

// tabelas compartilhadas de detalhamento
function ancTable(anc){
  if (!anc || !anc.length) return '';
  return `<div class="card"><div class="ch"><h3>Ancoragem e emendas</h3><span class="m">NBR 6118, 9.4.2 e 9.5.2 — CA-50, f_bd = η₁·η₂·η₃·f_ctd</span></div><div style="overflow-x:auto"><table class="ct"><thead><tr><th>Bitola</th><th>ℓ_b reta, boa aderência (cm)</th><th>ℓ_b reta, má aderência (cm)</th><th>ℓ_b,nec com gancho, mín. (cm)</th><th>Traspasse até 50% emendadas (cm)</th><th>Traspasse 100% (cm)</th></tr></thead><tbody>
  ${anc.map(a => `<tr><td>Ø${dstr(a.d)}</td><td>${a.lb}</td><td>${a.lbm}</td><td>${a.lbg}</td><td>${a.l50}</td><td>${a.l100}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">ℓ_b,nec = α·ℓ_b·A_s,calc/A_s,ef ≥ máx(0,3ℓ_b; 10φ; 10 cm), α = 0,7 com gancho. Traspasse ℓ_0t = α_0t·ℓ_b,nec (α_0t = 1,8 até 50% e 2,0 acima). Má aderência: barras horizontais na metade superior de peças com h ≥ 60 cm ou a menos de 30 cm da face superior em peças mais altas. Barras acima de 12 m já saem no quadro com as emendas.</p></div>`;
}
function barTable(rows, resumo, trel, title){
  if (!rows.length && !(trel && trel.length)) return '';
  const tot = resumo.reduce((a, r) => a + r.kg, 0);
  return `<details class="cardd"><summary>${esc(title)} · ${fmt(tot)} kg${trel && trel.length ? ` + ${fmt(trel.reduce((a, t) => a + t.m, 0))} m de treliça` : ''}</summary>
  <div style="overflow-x:auto;margin-top:12px"><table class="ct"><thead><tr><th>Elemento</th><th>Pos.</th><th>Aço</th><th>Bitola</th><th>Quant.</th><th>Comp. unit. (cm)</th><th>Comp. total (m)</th><th>Observação</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${esc(r.el)}</td><td>${r.pos}</td><td>${r.aco}</td><td>Ø${dstr(r.phi)}</td><td>${r.n}</td><td>${r.comp}</td><td>${fmt(r.tot)}</td><td>${esc(r.obs)}</td></tr>`).join('')}
  ${(trel || []).map(t => `<tr><td>${esc(t.el)}</td><td>—</td><td>CA-60</td><td>${esc(t.nome)}</td><td>${t.n}</td><td>${Math.ceil(t.comp)}</td><td>${fmt(t.m)}</td><td>treliça</td></tr>`).join('')}
  </tbody></table></div>
  <h4>Resumo do aço</h4><table class="ct" style="max-width:560px"><thead><tr><th>Aço</th><th>Bitola</th><th>Comprimento (m)</th><th>Peso (kg)</th></tr></thead><tbody>
  ${resumo.map(r => `<tr><td>${r.aco}</td><td>Ø${dstr(r.phi)}</td><td>${fmt(r.m)}</td><td>${fmt(r.kg)}</td></tr>`).join('')}<tr class="tot"><td colspan="3">Total (sem perdas)</td><td>${fmt(tot)}</td></tr></tbody></table>
  <p class="note">Comprimentos com ganchos e emendas, sem perdas de corte. Pavimentos tipo já multiplicados pelas repetições.</p></details>`;
}
