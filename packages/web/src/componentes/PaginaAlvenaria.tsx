/*
 * Resultado da alvenaria (NBR 16868-1): conclusão, síntese, premissas usadas, materiais para a obra, especificação
 * por nível, paredes, vergas, contravergas, coxins e ações horizontais. Os números vêm do motor (calcStructure);
 * aqui só se organiza e se formata.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {Notacao} from './ui';
import {useState} from 'react';
import {fmt, memoriaTrecho, quantitativoAlvenaria, sincronizarAtivo, armadurasDoProjeto, gravarArmaduras, type AcaoArmadura} from '@hxf/core';
import {FBK_LIST, matSpec, parseFiadas, moduleOf, type ContravergaAlvenaria, type Coxim, type LinhaVerif, type NivelMeta, type NivelResultado, type ResultadoAlvenaria, type VergaAlvenaria} from '@hxf/core/motor';
import type {Analise} from '../estado/analise';
import {novoId} from '../estado/lancamento';
import {Cartoes, Conclusao, PremissasUsadas, Situacao, Tabela, f2, f3, milhar, type Coluna} from './ResultadoComum';

export interface PropsPagina { A: Analise; S: any; trocar: (N: any) => void; irPara: (destino: string) => void; aoParede: (rotulo: string) => void; }

export function PaginaAlvenaria({A, S, trocar, irPara, aoParede}: PropsPagina) {
  const R = A.alv, eco = S.config.system === 'ecologico';
  const Q = quantitativoAlvenaria(S, A.pag);
  const levels = (R?.levels ?? []).filter(Boolean);
  const [nivel, setNivel] = useState<number>(() => levels[0]?.i ?? 0);
  const [confirmar, setConfirmar] = useState(false);
  const [confirmarCis, setConfirmarCis] = useState(false);
  const [confirmarArm, setConfirmarArm] = useState(false);
  if (!R) return (
    <div className="resultado">
      <Conclusao etapa="Etapa 3 de 6 · Alvenaria estrutural · NBR 16868-1" tom="info" titulo="Dimensionamento da alvenaria indisponível" texto={A.calculoBloqueado ?? 'Lance paredes estruturais e lajes para dimensionar.'} />
      <Materiais Q={Q} eco={eco} />
    </div>
  );
  const rows = levels.flatMap(L => L.rows.map((r) => ({...r, nivel: L})));
  const falha = rows.filter(r => !r.ok), armar = rows.filter(r => r.ok && r.checks.some((c) => c.arm));
  const vergasAj = R.vergas.filter((v) => !v.canaleta && !v.viaViga && ((v.sugereConcreto && v.o.verga !== 'concreto') || (!v.sugereConcreto && v.nSug > (v.o.vergaN || 1))));
  // paredes de contraventamento com canaleta armada ao cisalhamento ainda não lançada (motor: plano.canaletas.faltam)
  const canaletasAj = rows.filter(r => r.plano?.canaletas?.faltam.length);
  // armadura vertical pedida pelo cálculo e ainda sem ponto de graute com a barra (core: aplicarArmaduras)
  const acoesArm: AcaoArmadura[] = armadurasDoProjeto(S, R.levels as any, A.pag as any, moduleOf(S.config));
  const pendArm = new Set(acoesArm.map(a => `${a.pavimento}|${a.trecho}`));
  const armPend = armar.filter(r => pendArm.has(`${r.nivel.f?.id}|${r.p.name}`));
  /** resumo por trecho para a confirmação: pontos novos e trocas de barra */
  const resumoArm = [...acoesArm.reduce((m, a) => {
    const k = `${a.pavimento}|${a.trecho}`, x = m.get(k) ?? {pav: S.floors.find((f: any) => f.id === a.pavimento)?.name ?? '', trecho: a.trecho, novos: new Map<string, number>(), trocas: new Map<string, number>(), motivos: new Set<string>()};
    const g = a.id ? x.trocas : x.novos; g.set(a.bar, (g.get(a.bar) ?? 0) + 1); x.motivos.add(a.motivo); m.set(k, x); return m;
  }, new Map<string, {pav: string; trecho: string; novos: Map<string, number>; trocas: Map<string, number>; motivos: Set<string>}>()).values()];
  const listaBarras = (g: Map<string, number>) => [...g].map(([b, n]) => `${n} × ${b}`).join(', ');
  const tom = falha.length ? 'nok' : armar.length || vergasAj.length || canaletasAj.length ? 'arm' : 'ok';
  const fbks = levels.map(L => eco ? `f_pk ≥ ${f3(L.fbkReq)}` : `${R.levels[L.i - 1]!.fbkReq}`);
  // um valor só quando todos os níveis usam o mesmo bloco; senão, de baixo para cima
  const fbkTxt = new Set(fbks).size === 1 ? `${fbks[0]} MPa${levels.length > 1 ? ' em todos os níveis' : ''}` : `${fbks.join(' / ')} MPa (de baixo para cima)`;
  const titulo = falha.length ? `${falha.length} trecho(s) de parede não atendem` : !rows.length ? 'Nenhum trecho de parede estrutural para verificar'
    : eco ? 'As paredes atendem com o prisma informado' : `As paredes atendem com bloco de ${fbkTxt}`;
  const texto = falha.length ? 'Veja abaixo quais verificações falham; aumente o f_bk, graute os trechos ou mude a geometria.'
    : [armPend.length ? `${armPend.length} trecho(s) pedem armadura vertical ainda não lançada.` : armar.length ? `${armar.length} trecho(s) armados (barras nos pontos de graute).` : '', vergasAj.length ? `${vergasAj.length} verga(s) precisam de mais fiadas ou de concreto.` : '', canaletasAj.length ? `${canaletasAj.length} trecho(s) pedem canaletas armadas ao cisalhamento ainda não lançadas.` : ''].filter(Boolean).join(' ') || 'Compressão, cisalhamento, flexão e vergas verificados.';
  const L = levels.find(x => x.i === nivel) ?? levels[0];

  const nConcDe = (v: VergaAlvenaria) => A.conc?.vergas.find(x => x.v.o.id === v.o.id && x.floor?.id === v.floor?.id)?.nFiadas;
  const aplicarVergas = () => {
    const N = JSON.parse(JSON.stringify(S));
    for (const v of vergasAj) for (const f of N.floors) {
      const o = f.openings.find((x: any) => x.id === v.o.id); if (!o) continue;
      // concreto: a altura vem da busca de uma em uma fiada da etapa Concreto (nFiadas)
      const nConc = nConcDe(v);
      if (v.sugereConcreto) { o.verga = 'concreto'; if (nConc) o.vergaN = nConc; } else o.vergaN = v.nSug;
    }
    sincronizarAtivo(N, N.active); trocar(N);
  };
  const aplicarCanaletas = () => {
    const N = JSON.parse(JSON.stringify(S));
    for (const r of canaletasAj) {
      const f = N.floors.find((x: any) => x.id === r.nivel.f?.id); if (!f) continue;
      // todas as paredes da linha recebem as mesmas fiadas (a paginação só junta paredes com as mesmas canaletas lançadas)
      for (const id of r.p.l?.ids ?? []) {
        const w = f.walls.find((x: any) => x.id === id); if (!w) continue;
        w.cf = parseFiadas([...parseFiadas(w.cf), ...r.plano!.canaletas!.faltam].join(',')).join(', ');
      }
    }
    sincronizarAtivo(N, N.active); trocar(N);
  };
  const aplicarArmaduras = () => {
    const N = JSON.parse(JSON.stringify(S));
    gravarArmaduras(N, acoesArm, novoId);
    sincronizarAtivo(N, N.active); trocar(N);
  };
  const setMat = (lk: string, k: string, v: number | null) => {
    const N = JSON.parse(JSON.stringify(S)), m = N.calc.matLv = N.calc.matLv || {};
    m[lk] = m[lk] || {}; if (v == null) delete m[lk][k]; else m[lk][k] = v;
    if (!Object.keys(m[lk]).length) delete m[lk];
    trocar(N);
  };

  const colParedes: Coluna<LinhaVerif>[] = [
    {t: 'Trecho', v: r => <>{r.p.name}{r.p.ext ? <small className="vazio"> ext.</small> : null}</>},
    {t: 'Grupo', v: r => r.p.group?.name ?? '—', ess: false},
    {t: 'L (m)', v: r => f2(r.p.L), num: true},
    {t: 'n_k (kN/m)', v: r => f2(r.nG! + r.nQ!), num: true, ess: false},
    {t: 'σ_d (MPa)', v: r => f3(r.sd), num: true},
    {t: 'λ / R', v: r => `${f2(r.lam)} / ${f3(r.R)}`, ess: false},
    {t: eco ? 'f_pk nec.' : 'f_bk mín.', v: r => eco ? f3(r.fpkReq) : r.graute ? <Situacao tom="arm">{r.graute === 1 ? 'graute em todos os furos' : 'graute a cada 2 furos'}</Situacao> : !r.okC ? <Situacao tom="nok">f<sub>pk</sub> {f3(r.fpkReq)}</Situacao> : (r.fbk ?? '> 24')},
    {t: 'Vento fora do plano', v: r => r.fora ? (r.fora.tens > r.fora.ftd ? <Situacao tom="arm">{r.foraBar}</Situacao> : `${f3(r.fora.tens)} ≤ ${f3(r.fora.ftd)}`) : '—', ess: false},
    {t: 'Cisalhamento', v: r => !r.plano ? '—' : r.plano.hor ? <Situacao tom="arm">{r.plano.hor.txt}</Situacao> : `${f3(r.plano.tau)} ≤ ${f3(r.plano.fvd)}`, ess: false},
    {t: 'Flexão no plano', v: r => r.plano ? (r.plano.As ? <Situacao tom="arm">A<sub>s</sub> {f2(r.plano.As)} cm²/borda</Situacao> : 'sem tração') : '—', ess: false},
    {t: 'Situação', v: r => !r.ok ? <Situacao tom="nok">não atende</Situacao> : !r.checks.some((c) => c.arm) ? <Situacao tom="ok">OK</Situacao>
      : pendArm.has(`${(r as any).nivel?.f?.id ?? L?.f?.id}|${r.p.name}`) || r.plano?.canaletas?.faltam.length ? <Situacao tom="arm">armar</Situacao> : <Situacao tom="info">armada</Situacao>},
    {t: '', v: r => <button type="button" className="bt-link" onClick={e => { e.stopPropagation(); aoParede(r.p.l?.label ?? r.p.name); }}>na planta</button>}
  ];
  const colVergas: Coluna<VergaAlvenaria>[] = [
    {t: 'Abertura', v: v => `${S.floors.length > 1 ? v.floor.name + ' · ' : ''}${v.name}`},
    {t: 'Fiadas (h)', v: v => `${v.viaViga ? 'viga' : v.rec.n} (${f2(v.rec.hv)} cm)`},
    {t: 'ℓ_ef (m)', v: v => f2(v.rec.lef), num: true},
    {t: 'q_d (kN/m)', v: v => f2(v.rec.qd), num: true, ess: false},
    {t: 'M_d (kN·m)', v: v => f2(v.rec.Md / 100), num: true},
    {t: 'V_d (kN)', v: v => f2(v.rec.Vd), num: true, ess: false},
    {t: 'Armadura', v: v => { const b = v.rec.r.ok ? v.rec.r : v.rec.alt?.ok ? v.rec.alt : null; return v.concreto ? 'etapa de concreto' : b ? b.sol!.txt + ('est' in b && b.est ? ' + ' + b.est.txt : '') + (v.rec.vento?.sup.modo === 'barra' ? ' + ' + v.rec.vento.sup.txt : '') : '—'; }},
    {t: 'Situação', v: v => v.viaViga ? <Situacao tom="info">viga de concreto</Situacao> : v.canaleta ? <Situacao tom="info">concreto na canaleta</Situacao> : v.o.verga === 'concreto' ? <Situacao tom="info">concreto</Situacao> : v.sugereConcreto ? <Situacao tom="nok">usar concreto</Situacao> : (v.o.vergaN || 1) < v.nSug ? <Situacao tom="arm">aplicar {v.nSug} fiadas</Situacao> : <Situacao tom="ok">OK</Situacao>}
  ];
  const lm: NivelMeta[] = R.levelsMeta ?? [];
  const VM = (d: 'x' | 'y', i: number) => { let V = 0, M = 0; for (let j = i; j < lm.length; j++) { V += lm[j]![`F${d}` as const]!; M += lm[j]![`F${d}` as const]! * (lm[j]!.z1 - lm[i]!.z0); } return [V, M]; };

  return (
    <div className="resultado">
      <Conclusao etapa="Etapa 3 de 6 · Alvenaria estrutural · NBR 16868-1" tom={tom} titulo={titulo} texto={texto} acao={vergasAj.length || canaletasAj.length || acoesArm.length ? <>
        {acoesArm.length ? <button type="button" className="bt-principal" onClick={() => setConfirmarArm(true)}>Aplicar armaduras</button> : null}
        {vergasAj.length ? <button type="button" className="bt-principal" onClick={() => setConfirmar(true)}>Aplicar sugestões de vergas</button> : null}
        {canaletasAj.length ? <button type="button" className="bt-principal" onClick={() => setConfirmarCis(true)}>Aplicar canaletas</button> : null}
      </> : undefined} />
      {confirmarArm && (
        <div className="fundo-modal centro" role="dialog" aria-modal="true" aria-label="Confirmar armaduras verticais" onKeyDown={e => { if (e.key === 'Escape') setConfirmarArm(false); }}>
          <div className="dialogo" style={{width: 'min(720px, 100%)'}}>
            <h2>Lançar a armadura vertical em {resumoArm.length} trecho(s)?</h2>
            <p className="vazio" style={{margin: 0}}>Entram pontos de graute com a barra pedida pelo cálculo, na malha de juntas e sem passar do espaçamento; pontos lançados com barra menor trocam de barra. O detalhamento e o quadro de ferros passam a ter essas barras. Dá para desfazer com Ctrl+Z.</p>
            <table className="ct"><thead><tr><th>Trecho</th><th>Pontos novos</th><th>Troca de barra</th><th>Motivo</th></tr></thead>
              <tbody>{resumoArm.map(x => <tr key={x.pav + x.trecho}>
                <td>{S.floors.length > 1 ? `${x.pav} · ` : ''}{x.trecho}</td>
                <td><b>{listaBarras(x.novos) || '—'}</b></td>
                <td>{listaBarras(x.trocas) || '—'}</td>
                <td>{[...x.motivos].join('; ')}</td>
              </tr>)}</tbody></table>
            <div className="acoes" style={{justifyContent: 'flex-end'}}>
              <button type="button" className="bt-secundario" onClick={() => setConfirmarArm(false)} autoFocus>Cancelar</button>
              <button type="button" className="bt-principal" onClick={() => { aplicarArmaduras(); setConfirmarArm(false); }}>Aplicar</button>
            </div>
          </div>
        </div>
      )}
      {confirmarCis && (
        <div className="fundo-modal centro" role="dialog" aria-modal="true" aria-label="Confirmar canaletas armadas ao cisalhamento" onKeyDown={e => { if (e.key === 'Escape') setConfirmarCis(false); }}>
          <div className="dialogo" style={{width: 'min(640px, 100%)'}}>
            <h2>Lançar canaletas armadas em {canaletasAj.length} trecho(s)?</h2>
            <p className="vazio" style={{margin: 0}}>As fiadas abaixo passam a ser de canaleta grauteada com a barra indicada (cisalhamento no plano, NBR 16868-1, 11.4.3). Dá para desfazer com Ctrl+Z.</p>
            <table className="ct"><thead><tr><th>Trecho</th><th>Fiadas</th><th>Armadura</th></tr></thead>
              <tbody>{canaletasAj.map(r => <tr key={r.p.key + r.nivel.i}>
                <td>{levels.length > 1 ? `${r.nivel.name} · ` : ''}{r.p.name}</td>
                <td><b>{r.plano!.canaletas!.faltam.join(', ')}</b></td>
                <td>{r.plano!.hor?.txt}</td>
              </tr>)}</tbody></table>
            <div className="acoes" style={{justifyContent: 'flex-end'}}>
              <button type="button" className="bt-secundario" onClick={() => setConfirmarCis(false)} autoFocus>Cancelar</button>
              <button type="button" className="bt-principal" onClick={() => { aplicarCanaletas(); setConfirmarCis(false); }}>Aplicar</button>
            </div>
          </div>
        </div>
      )}
      {confirmar && (
        <div className="fundo-modal centro" role="dialog" aria-modal="true" aria-label="Confirmar sugestões de vergas" onKeyDown={e => { if (e.key === 'Escape') setConfirmar(false); }}>
          <div className="dialogo" style={{width: 'min(640px, 100%)'}}>
            <h2>Aplicar {vergasAj.length} sugestão(ões) de verga?</h2>
            <p className="vazio" style={{margin: 0}}>A paginação das paredes muda conforme abaixo. Dá para desfazer com Ctrl+Z.</p>
            <table className="ct"><thead><tr><th>Abertura</th><th>Hoje</th><th>Passa a</th></tr></thead>
              <tbody>{vergasAj.map((v) => <tr key={v.o.id + (v.floor?.id ?? '')}>
                <td>{S.floors.length > 1 ? `${v.floor.name} · ` : ''}{v.name}</td>
                <td>{v.o.verga === 'concreto' ? 'concreto' : `alvenaria, ${v.o.vergaN || 1} fiada(s)`}</td>
                <td><b>{v.sugereConcreto ? `concreto, ${nConcDe(v) ?? '?'} fiada(s)` : `alvenaria, ${v.nSug} fiadas`}</b></td>
              </tr>)}</tbody></table>
            <div className="acoes" style={{justifyContent: 'flex-end'}}>
              <button type="button" className="bt-secundario" onClick={() => setConfirmar(false)} autoFocus>Cancelar</button>
              <button type="button" className="bt-principal" onClick={() => { aplicarVergas(); setConfirmar(false); }}>Aplicar</button>
            </div>
          </div>
        </div>
      )}
      <Cartoes itens={[
        {valor: eco ? `${f3(Math.max(...levels.map(l => l.fbkReq!)))} MPa` : new Set(fbks).size === 1 ? `${fbks[0]} MPa` : `${fbks.join(' / ')} MPa`, rotulo: eco ? 'f_pk do prisma necessário' : new Set(fbks).size === 1 ? `f_bk do bloco${levels.length > 1 ? ' em todos os níveis' : ''}` : 'f_bk do bloco (de baixo para cima)'},
        {valor: `${rows.length - falha.length} de ${rows.length}`, rotulo: 'trechos de parede atendem', tom: falha.length ? 'nok' : 'ok'},
        {valor: `${R.vergas.length - vergasAj.length} de ${R.vergas.length}`, rotulo: 'vergas resolvidas', tom: vergasAj.length ? 'arm' : 'ok'},
        {valor: `${fmt(Q.grauteL / 1000, 2)} m³`, rotulo: `de graute · ${milhar(Q.acoM)} m de aço vertical`}
      ]} />
      <PremissasUsadas S={S} ids={['calc.fbkMin', 'calc.fpkEco', 'calc.gRev', 'calc.qUso', 'calc.pPar', 'calc.vento', 'calc.V0', 'calc.cat', 'calc.arg', 'calc.grautComp']} aoEditar={() => irPara('premissas')} />
      <Materiais Q={Q} eco={eco} />
      {!eco && (
        <section className="tabela-resultado" aria-label="Especificação de materiais">
          <div className="tabela-cab"><h2>Especificação de materiais <small>por nível</small></h2>
            {Object.keys(S.calc.matLv || {}).length > 0 && <button type="button" className="bt-secundario" onClick={() => { const N = JSON.parse(JSON.stringify(S)); N.calc.matLv = {}; trocar(N); }}>Voltar tudo ao automático</button>}
          </div>
          <div className="rolagem"><table className="ct">
            <thead><tr><th>Nível</th><th>f<sub>bk</sub> do bloco</th><th className="num">f<sub>a</sub> argamassa</th><th className="num">f<sub>gk</sub> graute</th><th className="num">f<sub>pk</sub> prisma oco</th><th className="num">f<sub>pk</sub>* prisma cheio</th><th>Governa</th><th>Conferência</th></tr></thead>
            <tbody>{levels.slice().reverse().map(Lv => {
              const T = matSpec(Lv.fbkReq!), bad = (Lv.matChecks ?? []).filter((c) => !c.ok);
              return <tr key={Lv.lkey}>
                <td>{Lv.name}</td>
                <td><select aria-label={`f_bk de ${Lv.name}`} value={Lv.override ? String(Lv.fbkReq) : ''} onChange={e => setMat(Lv.lkey!, 'fbk', e.target.value ? +e.target.value : null)}>
                  <option value="">automático ({Lv.fbkAuto} MPa)</option>{FBK_LIST.map(f => <option key={f} value={f}>{f} MPa</option>)}
                </select></td>
                <td className="num">{f2(Lv.spec?.fa ?? T.fa)}</td><td className="num">{f2(Lv.spec?.fgk ?? T.fgk)}</td><td className="num">{f2(Lv.spec?.fpk ?? T.fpk)}</td><td className="num">{f2(Lv.spec?.fpks ?? T.fpks)}</td>
                <td>{Lv.gov ?? '—'}</td>
                <td>{bad.length ? bad.map((c) => <div key={c.k}><Situacao tom={c.warnOnly ? 'arm' : 'nok'}>{c.k}</Situacao> <small>{c.txt}</small></div>) : <Situacao tom="ok">OK</Situacao>}</td>
              </tr>;
            })}</tbody>
          </table></div>
          <p className="nota">f<sub>k</sub> = 0,7·f<sub>pk</sub>. Valores indicativos pela tabela de referência (Parsekian &amp; Medeiros, Tabela 3.2), a confirmar na caracterização prévia e no controle da obra (NBR 16868-2 e -3).</p>
        </section>
      )}
      <Tabela<LinhaVerif> titulo={`Paredes${levels.length > 1 ? ` · ${L!.name}` : ''}`} linhas={L?.rows ?? []} colunas={colParedes} chave={r => r.p.key ?? r.p.name}
        atencao={r => !r.ok || r.checks.some((c) => c.arm)} memorial={r => <MemoParede r={r} L={L!} R={R} eco={eco} />}
        extra={<>
          {levels.length > 1 ? <select aria-label="Nível das paredes" value={L!.i} onChange={e => setNivel(+e.target.value)}>{levels.slice().reverse().map(x => <option key={x.i} value={x.i}>{x.name}</option>)}</select> : null}
          {acoesArm.length ? <button type="button" className="bt-principal" onClick={() => setConfirmarArm(true)}>Aplicar armaduras</button> : null}
        </>}
        nota="Esforços na base do nível. σ_d = 1,4(n_g + n_q)/t; R = 1 − (λ/40)³; f_pk ≥ σ_d·γm/(0,7·R) (NBR 16868-1, γm = 2,0)." vazio="Nenhuma parede estrutural neste nível." />
      <Tabela<VergaAlvenaria> titulo="Vergas" linhas={R.vergas} colunas={colVergas} chave={v => v.o.id + (v.floor?.id ?? '')}
        atencao={v => !v.viaViga && !v.canaleta && v.o.verga !== 'concreto' && (v.sugereConcreto || (v.o.vergaN || 1) < v.nSug)} memorial={v => <MemoVerga v={v} R={R} apoio={S.config.apoio} />}
        nota="Vão efetivo = vão livre + 2·mín(h/2; apoio/2); cortante a d/2 da face; f_vk = 0,35 + 17,5ρ ≤ 0,7 MPa." vazio="Sem aberturas." />
      {R.contra.length > 0 && <Tabela<ContravergaAlvenaria> titulo="Contravergas" linhas={R.contra} chave={c => c.name + (c.floor?.id ?? '')} atencao={c => !c.ok}
        colunas={[{t: 'Janela', v: c => c.name}, {t: 'Comprimento (m)', v: c => f2(c.comp), num: true}, {t: 'A_s (cm²)', v: c => f3(c.rec.r.As || 0), num: true}, {t: 'Armadura', v: c => c.rec.r.ok ? c.rec.r.sol!.txt : (c.rec.r.why || '')}, {t: 'Situação', v: c => c.ok ? <Situacao tom="ok">OK</Situacao> : <Situacao tom="nok">usar concreto</Situacao>}]}
        nota={R.P.contraMode === 'minima' ? 'Armadura mínima construtiva (0,15%·b·d): a NBR 16868-1 não traz critério de cálculo.' : 'Carga invertida = reação da parede (hipótese conservadora, fora da norma).'} />}
      {R.coxins.length > 0 && <Tabela<Coxim> titulo="Apoios de vigas aéreas (coxins)" linhas={R.coxins} chave={(c, i) => c.beam + c.line + i} atencao={c => !c.ok}
        colunas={[{t: 'Pavimento', v: c => c.floor}, {t: 'Viga', v: c => c.beam}, {t: 'Parede', v: c => c.line}, {t: 'R_d (kN)', v: c => f2(c.Rd), num: true}, {t: 'σ prévia (MPa)', v: c => c.sigma0 != null ? f3(c.sigma0) : '—', num: true, ess: false}, {t: 'σ_d (MPa)', v: c => f3(c.sd), num: true}, {t: 'k', v: c => c.k != null ? f2(c.k) : '1', num: true, ess: false}, {t: 'Limite (MPa)', v: c => f3(c.lim), num: true}, {t: 'Situação', v: c => c.ok ? <Situacao tom="ok">OK</Situacao> : <Situacao tom="nok">não atende</Situacao>}]}
        nota={R.coxins.some(c => c.k != null) ? "NBR 16868-1, 11.2.4: σ_d (contato + tensão já aplicada à parede) ≤ 1,2·k·f_pk*/γm, com k = √(A2/A1) ≤ 2,0 no coxim grauteado; A2 cresce ao longo da parede até o espraiamento a 45° na altura do coxim, o comprimento grauteado e a ponta da parede ou a abertura." : "σ_d ≤ 1,2·k·f_pk*/γm, com k = 1 (sem espraiamento) e prisma grauteado no coxim."} />}
      {lm.length > 0 && <Tabela<NivelMeta & {i: number}> titulo="Ações horizontais" linhas={lm.map((x, i) => ({...x, i})).reverse()} chave={x => x.name}
        colunas={[{t: 'Nível', v: x => x.name}, {t: 'Cota (m)', v: x => `${f2(x.z0)} a ${f2(x.z1)}`}, {t: 'F_x (kN)', v: x => f2(x.Fx), num: true}, {t: 'V_x base (kN)', v: x => f2(VM('x', x.i)[0]), num: true}, {t: 'M_x base (kN·m)', v: x => f2(VM('x', x.i)[1]), num: true, ess: false}, {t: 'F_y (kN)', v: x => f2(x.Fy), num: true}, {t: 'V_y base (kN)', v: x => f2(VM('y', x.i)[0]), num: true}, {t: 'M_y base (kN·m)', v: x => f2(VM('y', x.i)[1]), num: true, ess: false}]}
        nota={`H = ${f2(R.wind!.Htot)} m · ${R.P.vento ? `q(H) = ${f3(R.wind!.q)} kN/m²` : 'vento desligado'} · θ = ${R.wind!.theta ? '1/' + Math.round(1 / R.wind!.theta) : '—'}. ${R.porticos ? `Pórtico equivalente das duas direções com a rotação das lajes (torção em planta, excentricidade de ${R.P.vizinhancaVento ? '0,15' : '0,075'} da dimensão perpendicular ao vento)${R.gamaZ ? ` · γz = ${R.gamaZ.x != null ? f3(R.gamaZ.x) : '—'} (x), ${R.gamaZ.y != null ? f3(R.gamaZ.y) : '—'} (y), limite 1,10` : ''}.` : 'Distribuição pela rigidez de cada trecho (I = t·L³/12, sem abas).'}`} />}
      {R.warnings.length > 0 && <div className="aviso">{R.warnings.map((w: string) => <div key={w}>{w}</div>)}</div>}
      <p className="nota">Base: NBR 16868-1:2020, NBR 6120:2019 e NBR 6123:2023. Modelo simplificado: parede fora do plano como faixa vertical biapoiada, contraventamento sem abas.</p>
      <div className="acoes"><button type="button" className="bt-principal" onClick={() => irPara('concreto')}>Próxima etapa: Concreto →</button></div>
    </div>
  );
}

function Materiais({Q, eco}: {Q: ReturnType<typeof quantitativoAlvenaria>; eco: boolean}) {
  const pc = eco ? 'tijolos' : 'blocos';
  return (
    <section className="tabela-resultado" aria-label="Materiais para a obra">
      <div className="tabela-cab"><h2>Materiais para a obra <small>sem perdas</small></h2></div>
      <div className="materiais">
        <div><strong className="num">{milhar(Q.total)}</strong><span>peças no total</span></div>
        <div><strong className="num">{milhar(Q.blocos)}</strong><span>{pc}</span></div>
        <div><strong className="num">{milhar(Q.canaletas)}{eco ? '' : ` / ${milhar(Q.blocosJ)}`}</strong><span>{eco ? 'canaletas' : 'canaletas U / blocos J'}</span></div>
        <div className={Q.preenchimentos ? 'nok' : ''}><strong className="num">{milhar(Q.preenchimentos)}</strong><span>preenchimentos com graute</span></div>
        <div><strong className="num">{milhar(Q.grauteL)}</strong><span>litros de graute</span></div>
        <div><strong className="num">{milhar(Q.acoM)}</strong><span>m de armadura vertical</span></div>
        <div><strong className="num">{milhar(Q.telas)}</strong><span>telas de ligação</span></div>
        <div><strong className="num">{fmt(Q.areaM2, 1)}</strong><span>m² de alvenaria</span></div>
        {eco && <><div><strong className="num">{Q.pilaretes}</strong><span>pilaretes</span></div><div><strong className="num">{Q.grampos}</strong><span>grampos</span></div><div><strong className="num">{fmt(Q.colaKg, 1)}</strong><span>kg de cola PVA</span></div></>}
      </div>
      <details>
        <summary>Peças por tipo ({Q.nomes.length})</summary>
        <table className="ct" style={{maxWidth: 560, marginTop: 8}}><tbody>{Q.nomes.map(n => <tr key={n}><td>{n}</td><td className="num">{milhar(Q.totais[n]!)}</td></tr>)}</tbody></table>
      </details>
    </section>
  );
}

const SIMBOLO: Record<string, string> = {ok: '✓', arm: '◐', nok: '✗', info: 'i'};
/** memória didática do trecho (memoriaTrecho, core): resumo, dados e, por verificação, o porquê, a fórmula, a conta e o resultado */
function MemoParede({r, L, R, eco}: {r: LinhaVerif; L: NivelResultado; R: ResultadoAlvenaria; eco: boolean}) {
  const m = memoriaTrecho(r, L, R, eco);
  return (
    <div className="memo memo-didatica">
      <div className={`memo-resumo ${m.resumo.estado}`}><span aria-hidden>{SIMBOLO[m.resumo.estado]}</span><b>{m.titulo}</b> <Notacao t={m.resumo.texto} /></div>
      <dl className="memo-dados">{m.dados.map(d => <div key={d.rotulo}><dt><Notacao t={d.rotulo} /></dt><dd><Notacao t={d.valor} /></dd></div>)}</dl>
      {m.secoes.map((sec, i) => (
        <section key={sec.titulo} className="memo-secao">
          <h4><span className="memo-num">{i + 1}</span>{sec.titulo}{sec.norma && <small>{sec.norma}</small>}</h4>
          <p className="memo-exp"><Notacao t={sec.explicacao} /></p>
          <div className="memo-passos">
            {sec.passos.map((ps, j) => (
              <div key={j} className="memo-passo">
                <span className="memo-rot"><Notacao t={ps.rotulo} /></span>
                <span className="memo-conta">{ps.formula && <code><Notacao t={ps.formula} /></code>}{ps.conta && <code className="sub">= <Notacao t={ps.conta} /></code>}</span>
                <b className="memo-res"><Notacao t={ps.resultado} /></b>
              </div>
            ))}
          </div>
          {sec.conclusao && <div className={`memo-conclusao ${sec.conclusao.estado}`}>{SIMBOLO[sec.conclusao.estado]} <Notacao t={sec.conclusao.texto} /></div>}
        </section>
      ))}
      <details className="memo-verifs">
        <summary>Todas as verificações do trecho ({r.checks.length})</summary>
        {r.checks.map((c, i) => <div key={i} className={c.ok ? (c.arm ? 'arm' : 'ok') : 'nok'}>{c.ok ? (c.arm ? '◐' : '✓') : '✗'} <b><Notacao t={c.k} /></b>: <Notacao t={c.txt} /></div>)}
      </details>
    </div>
  );
}

function MemoVerga({v, R, apoio}: {v: VergaAlvenaria; R: ResultadoAlvenaria; apoio: number}) {
  const r = v.rec, best = r.r.ok ? r.r : r.alt?.ok ? r.alt : r.r;
  return (
    <div className="memo">
      <div><b>{v.name}</b>: {v.viaViga ? `a verga é a própria viga de concreto ${v.viaViga}` : `verga com ${r.n} fiada(s), b = ${f2(v.l.t)} cm, h = ${f2(r.hv)} cm, d = ${f2(r.hv - R.P.cob)} cm`}.</div>
      <div>Cargas (kN/m): peso próprio {f2(r.qSelf)}; parede acima {f2(r.qWall)}{r.arch ? ' (efeito arco)' : ''}; laje {f2(r.qSlab)}. <code>q<sub>d</sub> = {f2(r.qd)} kN/m</code>, <code>ℓ<sub>ef</sub> = {f2(r.lef)} m</code>, <code>M<sub>d</sub> = {f2(r.Md / 100)} kN·m</code>, <code>V<sub>d</sub> = {f2(r.Vd)} kN</code>.</div>
      {!v.viaViga && r.vento && <div>Vento (pórtico equivalente): na faixa sobre a abertura <code>M<sub>k</sub> = {f2(r.vento.M)} kN·m</code>, <code>V<sub>k</sub> = {f2(r.vento.V)} kN</code>; o momento vai para a faixa inteira de {f2(r.vento.faixa)} cm, com a barra da verga como tirante (<code>T<sub>d</sub> = {f2(r.vento.T)} kN</code>, compressão em {f2(r.vento.y)} cm{r.vento.vigaParede ? <>; viga-parede, NBR 16868-1, 11.3.6: <code>z = 2/3·h ≤ 0,7·L = {f2(r.vento.vigaParede.z)} cm</code>, compressão ≤ <code>2·(d − z) = {f2(r.vento.vigaParede.yMax)} cm</code>{r.vento.vigaParede.juntas.juntas ? <>; armar {r.vento.vigaParede.juntas.juntas} junta(s) a partir da face inferior, até {f2(r.vento.vigaParede.juntas.zona)} cm, com <code>A<sub>s</sub> ≥ {f3(r.vento.vigaParede.juntas.AsJunta)} cm²</code> cada{r.vento.vigaParede.juntas.barras ? <> → <b>{r.vento.vigaParede.juntas.barras.txt}</b></> : null}</> : null}</> : null}){best.AsVento ? <> e <code>A<sub>s</sub> ≥ {f3(best.AsVento)} cm²</code></> : null}; momento negativo nas pontas <code>{f2(r.vento.Msup / 100)} kN·m</code>: {r.vento.sup.txt}.</div>}
      {!v.viaViga && best.vigaParede && <div>Viga-parede (NBR 16868-1, 11.3.6: <code>ℓ<sub>ef</sub>/h = {f2(best.vigaParede.lef / r.hv)} {'<'} 3</code>): braço <code>z = 2/3·h ≤ 0,7·L = {f2(best.vigaParede.z)} cm</code>; compressão no topo <code>y = {f2(best.vigaParede.yNec)} ≤ 2·(d − z) = {f2(best.vigaParede.yDisp)} cm</code>{best.vigaParede.juntas.juntas ? <>; armar {best.vigaParede.juntas.juntas} junta(s) a partir da face inferior, até {f2(best.vigaParede.juntas.zona)} cm, com <code>A<sub>s</sub> ≥ {f3(best.vigaParede.juntas.AsJunta)} cm²</code> cada{best.vigaParede.juntas.barras ? <> → <b>{best.vigaParede.juntas.barras.txt}</b></> : null}</> : null}.</div>}
      {!v.viaViga && best.x != null && <div>Flexão: <code>f<sub>d</sub> = {f3(best.fd! * 10)} MPa</code>; <code>M<sub>Rd,máx</sub> = {f2(best.Mmax! / 100)} kN·m</code>; <code>A<sub>s</sub> = {f3(best.AsCalc)} cm²</code> (mín. {f3(best.AsMin)}).</div>}
      {!v.viaViga && best.tau != null && !best.cis && <div>Cisalhamento: <code>τ<sub>vd</sub> = {f3(best.tau)} ≤ f<sub>vd</sub> = {f3(best.fvd)} MPa</code>.</div>}
      {!v.viaViga && best.cis && <div>Cisalhamento (2 ou mais fiadas, estribo obrigatório, NBR 16868-1, 11.4.3): <code>τ<sub>vd</sub> = {f3(best.tau)} MPa</code>, <code>f<sub>vd</sub> = {f3(best.fvd)} MPa</code>; <code>V<sub>a</sub> = {f2(best.cis.Va)} kN</code>, <code>V<sub>s</sub> = {f2(best.cis.Vs)} kN</code> (máx. {f2(best.cis.VsMax)}); <code>A<sub>sw</sub>/s = {(best.est?.aswNec ?? best.cis.asw).toFixed(4).replace('.', ',')} cm²/cm</code> (mín. {best.cis.aswMin.toFixed(4).replace('.', ',')}), <code>s ≤ {f2(best.cis.sMax)} cm</code>{best.est ? <> → <b>{best.est.txt}</b> ({best.est.aco})</> : null}.</div>}
      {!v.viaViga && !v.canaleta && <div>{best.ok ? <>Solução: <b>{best.sol!.txt}</b>{best.est ? <> + <b>{best.est.txt}</b></> : null}, prolongar {f2(apoio)} cm além de cada lado do vão.</> : <>Não atende em alvenaria ({r.r.why}) → verga de concreto.</>}</div>}
    </div>
  );
}
