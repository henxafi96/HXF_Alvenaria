/**
 * Conta e projetos na nuvem (etapa 3). Só é carregado quando o Supabase está configurado; sem isso o programa segue
 * no modo local (arquivo .json e navegador).
 *
 * Fica no cabeçalho: botão "Nuvem" (estado do projeto) e o "Salvar", que grava uma versão nova do projeto da nuvem.
 * As regras (assentos, licença, sessão única, conflito) vêm do banco; aqui só se mostra o que fazer em cada caso.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {fmt} from '@hxf/core';
import {supabase, nuvemDoUsuario, dispositivo, type User} from './cliente';
import {diasRestantes, linkDoConvite, ErroNuvem, type Nuvem, type Organizacao, type ProjetoResumo, type Versao, type Membro, type Convite, type Papel} from './api';

/** projeto aberto da nuvem (guardado no navegador junto com o projeto em edição) */
interface Vinculo { id: string; org: string; nome: string; versao: number; hash: string; }
const CHAVE_VINCULO = 'hxf-nuvem-vinculo', CHAVE_ORG = 'hxf-nuvem-org';
const ler = <T,>(k: string): T | null => { try { const t = localStorage.getItem(k); return t ? JSON.parse(t) as T : null; } catch { return null; } };
const gravar = (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };
/** impressão digital do projeto: diz se há alterações desde a última gravação, mesmo depois de recarregar a página */
function hashDe(S: unknown): string {
  const t = JSON.stringify(S); let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return `${t.length}:${h >>> 0}`;
}
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'});
const PAPEIS: Record<Papel, string> = {dono: 'Dono', admin: 'Administrador', membro: 'Membro'};

// registro de erros: fica no módulo para continuar valendo quando a tela cai na proteção de erro
const atual: {n: Nuvem | null; org: string | null} = {n: null, org: null};
if (typeof window !== 'undefined') {
  const reg = (nome: string, e: unknown) => atual.n?.evento(atual.org, 'erro', nome, {msg: String((e as any)?.message ?? e).slice(0, 500), pilha: String((e as any)?.stack ?? '').slice(0, 2000)});
  window.addEventListener('error', ev => reg('janela', ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', ev => reg('promessa', ev.reason));
  window.addEventListener('hxf-erro', ev => reg('interface', (ev as CustomEvent).detail));
}

type Aba = 'projetos' | 'historico' | 'equipe' | 'conta';
interface Props { S: any; abrir: (dados: unknown) => void; baixarArquivo: () => void; }

export default function PainelNuvem({S, abrir, baixarArquivo}: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [pronto, setPronto] = useState(false);
  const [n, setN] = useState<Nuvem | null>(null);
  const [orgs, setOrgs] = useState<Organizacao[]>([]);
  const [orgId, setOrgId] = useState<string | null>(() => ler<string>(CHAVE_ORG));
  const [vinc, setVinc] = useState<Vinculo | null>(() => ler<Vinculo>(CHAVE_VINCULO));
  const [aberto, setAberto] = useState<Aba | 'entrar' | null>(null);
  const [aviso, setAviso] = useState<{erro: ErroNuvem; ver?: number} | null>(null);
  const [gravando, setGravando] = useState(false);
  const [recuperar, setRecuperar] = useState(false);
  const convite = useMemo(() => new URLSearchParams(location.search).get('convite'), []);

  const org = orgs.find(o => o.id === orgId) ?? orgs[0] ?? null;
  atual.n = n; atual.org = org?.id ?? null;
  const sujo = !vinc || hashDe(S) !== vinc.hash;
  useEffect(() => gravar(CHAVE_VINCULO, vinc), [vinc]);
  useEffect(() => { if (org) gravar(CHAVE_ORG, org.id); }, [org]);

  const carregarOrgs = useCallback(async (x: Nuvem) => { try { setOrgs(await x.organizacoes()); } catch (e) { setAviso({erro: e as ErroNuvem}); } }, []);
  // login: sessão do Supabase guardada no navegador; uma sessão do programa por conta
  useEffect(() => {
    const c = supabase();
    c.auth.getSession().then(({data}) => {
      setUser(data.session?.user ?? null);
      if (data.session) { const x = nuvemDoUsuario(); setN(x); carregarOrgs(x); }
      setPronto(true);
    });
    const {data: sub} = c.auth.onAuthStateChange((ev, sessao) => {
      setUser(sessao?.user ?? null);
      if (ev === 'PASSWORD_RECOVERY') { setRecuperar(true); setAberto('entrar'); }
      if (ev === 'SIGNED_IN') {
        setAberto(a => a === 'entrar' && !convite ? 'projetos' : a);
        const x = nuvemDoUsuario(true); setN(x);
        x.assumirSessao(dispositivo()).then(() => { carregarOrgs(x); x.evento(null, 'uso', 'entrar'); }).catch(e => setAviso({erro: e}));
      }
      if (ev === 'SIGNED_OUT') { setN(null); setOrgs([]); }
    });
    return () => sub.subscription.unsubscribe();
  }, [carregarOrgs, convite]);
  useEffect(() => { if (pronto && convite) setAberto(user ? 'equipe' : 'entrar'); }, [pronto, convite, user]);
  // assentos e licença mudam pelo administrador: relidos a cada abertura do painel e troca de seção
  useEffect(() => { if (aberto && aberto !== 'entrar' && n) carregarOrgs(n); }, [aberto, n, carregarOrgs]);

  const tratar = (e: unknown, ver?: number) => {
    const erro = e instanceof ErroNuvem ? e : new ErroNuvem('desconhecido', String((e as any)?.message ?? e));
    setAviso({erro, ver}); return erro;
  };

  const salvar = useCallback(async (comoNovo = false) => {
    if (!n || !org) { setAberto(user ? 'projetos' : 'entrar'); return; }
    setGravando(true);
    try {
      const nome = S.meta?.descricao || 'Projeto sem nome';
      if (!vinc || comoNovo || vinc.org !== org.id) {
        const id = await n.criar(org.id, comoNovo && vinc ? `${nome} (cópia)` : nome, S);
        setVinc({id, org: org.id, nome, versao: 1, hash: hashDe(S)});
      } else {
        const v = await n.salvar(vinc.id, vinc.versao, S, nome);
        setVinc({...vinc, nome, versao: v, hash: hashDe(S)});
      }
      setAviso(null); n.evento(org.id, 'uso', 'salvar');
    } catch (e) {
      const erro = tratar(e);
      if (erro.codigo === 'conflito' && vinc) { try { const p = await n.abrir(vinc.id); setAviso({erro, ver: p.versao}); } catch { /* fica a mensagem */ } }
    } finally { setGravando(false); }
  }, [n, org, vinc, S, user]);

  // Ctrl+S grava na nuvem
  const salvarRef = useRef(salvar); salvarRef.current = salvar;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvarRef.current(); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  // aviso ao fechar a aba com alterações não gravadas na nuvem
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (vinc && sujo) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f);
  }, [vinc, sujo]);

  const abrirDaNuvem = async (id: string, forcar = false) => {
    if (!n) return;
    if (!forcar && vinc && sujo && !confirm('O projeto atual tem alterações que não foram gravadas na nuvem. Abrir outro mesmo assim?')) return;
    try {
      const p = await n.abrir(id);
      abrir(p.dados);
      // o projeto aberto passa por prepararProjeto (migração): o hash é tirado na próxima renderização
      setVinc({id: p.id, org: p.org_id, nome: p.nome, versao: p.versao, hash: ''});
      setAberto(null); setAviso(null);
    } catch (e) { tratar(e); }
  };
  // depois de abrir, o projeto já preparado vira a referência de "sem alterações"
  useEffect(() => { if (vinc && vinc.hash === '') setVinc(v => v && {...v, hash: hashDe(S)}); }, [S, vinc]);

  const estado = !user ? 'Entrar' : !vinc ? 'Nuvem' : sujo ? `v${vinc.versao} · não gravado` : `v${vinc.versao} · gravado`;
  const somenteLeitura = org && !org.ativa;

  return (
    <>
      <button type="button" className="bt-cab" onClick={() => setAberto(user ? 'projetos' : 'entrar')} aria-label="Conta e projetos na nuvem" title={user?.email ?? 'Entrar para gravar na nuvem'}>
        <span aria-hidden>☁</span>{estado}
      </button>
      <button type="button" className="bt-principal" onClick={() => salvar()} disabled={gravando || !!somenteLeitura} title="Gravar uma versão nova na nuvem (Ctrl+S)">
        {gravando ? 'Gravando…' : 'Salvar'}
      </button>
      {/* fora do cabeçalho (cores e posição próprias) */}
      {aviso && createPortal(
        <div className="aviso-nuvem" role="alert">
          <span>{aviso.erro.message}{aviso.erro.codigo === 'conflito' && aviso.ver ? ` A versão atual é a ${aviso.ver}; a sua cópia é da ${vinc?.versao}.` : ''}</span>
          {aviso.erro.codigo === 'sessao_encerrada' && n && <button type="button" className="bt-secundario" onClick={() => n.assumirSessao(dispositivo()).then(() => setAviso(null)).catch(tratar)}>Usar a conta aqui</button>}
          {aviso.erro.codigo === 'conflito' && vinc && <>
            <button type="button" className="bt-secundario" onClick={() => abrirDaNuvem(vinc.id, true)}>Abrir a versão mais nova</button>
            <button type="button" className="bt-secundario" onClick={() => salvar(true)}>Gravar a minha como cópia</button>
          </>}
          {(aviso.erro.codigo === 'rede' || aviso.erro.codigo === 'licenca_expirada') && <button type="button" className="bt-secundario" onClick={baixarArquivo}>Baixar arquivo</button>}
          <button type="button" className="bt-x" aria-label="Fechar aviso" onClick={() => setAviso(null)}>×</button>
        </div>, document.body
      )}
      {aberto && createPortal(
        <div className="fundo-modal centro" role="dialog" aria-modal="true" aria-label="Nuvem" onKeyDown={e => { if (e.key === 'Escape') setAberto(null); }}>
          <div className="dialogo nuvem">
            <div className="nuvem-topo">
              <h2>{aberto === 'entrar' ? 'Entrar' : 'Nuvem'}</h2>
              {user && aberto !== 'entrar' && (
                <nav className="abas-nuvem" aria-label="Seções da nuvem">
                  {(['projetos', 'historico', 'equipe', 'conta'] as Aba[]).map(a => (
                    <button key={a} type="button" aria-pressed={aberto === a} onClick={() => setAberto(a)} disabled={a === 'historico' && !vinc}>
                      {{projetos: 'Projetos', historico: 'Histórico', equipe: 'Equipe', conta: 'Conta'}[a]}
                    </button>
                  ))}
                </nav>
              )}
              <button type="button" className="bt-x" aria-label="Fechar" onClick={() => setAberto(null)}>×</button>
            </div>
            {aberto === 'entrar' ? <Entrar recuperar={recuperar} aoRecuperado={() => { setRecuperar(false); setAberto('projetos'); }} convite={!!convite} />
              : !n ? <p>Carregando…</p>
              : <>
                {org && <FaixaOrg orgs={orgs} org={org} aoTrocar={id => setOrgId(id)} />}
                {aberto === 'projetos' && <Projetos n={n} org={org} eu={user!.id} vinc={vinc} aoBaixar={baixarArquivo} sujo={sujo} nomeAtual={S.meta?.descricao || 'Projeto sem nome'}
                  aoAbrir={abrirDaNuvem} aoSalvar={() => salvar()} aoCriarOrg={async nome => { try { const id = await n.criarOrganizacao(nome); setOrgId(id); await carregarOrgs(n); } catch (e) { tratar(e); } }}
                  aoExcluido={id => { if (vinc?.id === id) setVinc(null); }} aoErro={tratar} />}
                {aberto === 'historico' && vinc && <Historico n={n} vinc={vinc} sujo={sujo} aoAbrirVersao={d => { abrir(d); setVinc(null); setAberto(null); }}
                  aoRestaurado={() => abrirDaNuvem(vinc.id, true)} aoErro={tratar} />}
                {aberto === 'equipe' && <Equipe n={n} org={org} eu={user!.id} convite={convite} aoMudou={() => carregarOrgs(n)} aoErro={tratar} />}
                {aberto === 'conta' && <Conta user={user!} org={org} aoSair={async () => { await supabase().auth.signOut(); setVinc(null); setAberto(null); }} />}
              </>}
          </div>
        </div>, document.body
      )}
    </>
  );
}

function FaixaOrg({orgs, org, aoTrocar}: {orgs: Organizacao[]; org: Organizacao; aoTrocar: (id: string) => void}) {
  const dias = diasRestantes(org);
  return (
    <div className="faixa-org">
      {orgs.length > 1 ? (
        <label className="campo" style={{flexDirection: 'row', alignItems: 'center', gap: 8}}><span>Organização</span>
          <select value={org.id} onChange={e => aoTrocar(e.target.value)}>{orgs.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
      ) : <strong>{org.nome}</strong>}
      <span>{PAPEIS[org.papel]} · {org.ocupados} de {org.assentos} assento(s)</span>
      <span className={org.ativa ? (dias <= 3 ? 'alerta' : '') : 'alerta'}>
        {!org.ativa ? 'Licença vencida: somente leitura' : org.licenca_ate ? `Licença até ${new Date(org.licenca_ate).toLocaleDateString('pt-BR')}` : `Período de teste: ${dias} dia(s)`}
      </span>
    </div>
  );
}

function Entrar({recuperar, aoRecuperado, convite}: {recuperar: boolean; aoRecuperado: () => void; convite: boolean}) {
  const [modo, setModo] = useState<'entrar' | 'criar' | 'esqueci'>('entrar');
  const [email, setEmail] = useState(''), [senha, setSenha] = useState(''), [msg, setMsg] = useState<{ok: boolean; t: string} | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const c = supabase();
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault(); setOcupado(true); setMsg(null);
    try {
      if (recuperar) { const {error} = await c.auth.updateUser({password: senha}); if (error) throw error; aoRecuperado(); return; }
      if (modo === 'entrar') { const {error} = await c.auth.signInWithPassword({email, password: senha}); if (error) throw error; }
      else if (modo === 'criar') {
        const {data, error} = await c.auth.signUp({email, password: senha, options: {emailRedirectTo: location.href}});
        if (error) throw error;
        if (!data.session) setMsg({ok: true, t: 'Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.'});
      } else {
        const {error} = await c.auth.resetPasswordForEmail(email, {redirectTo: location.href.replace(/[?#].*$/, '')});
        if (error) throw error; setMsg({ok: true, t: 'Se o e-mail estiver cadastrado, chegará um link para criar uma senha nova.'});
      }
    } catch (x) {
      const t = String((x as any)?.message ?? x);
      setMsg({ok: false, t: /Invalid login/i.test(t) ? 'E-mail ou senha incorretos.' : /not confirmed/i.test(t) ? 'Confirme o e-mail pelo link enviado antes de entrar.' : /at least/i.test(t) ? 'A senha precisa ter pelo menos 8 caracteres.' : /already registered/i.test(t) ? 'Esse e-mail já tem conta. Entre ou recupere a senha.' : t});
    } finally { setOcupado(false); }
  };
  return (
    <form className="form-nuvem" onSubmit={enviar}>
      {convite && !recuperar && <p className="aviso ok">Você recebeu um convite. Entre (ou crie a conta) com o e-mail convidado para aceitar.</p>}
      {recuperar ? <p>Escolha a senha nova.</p> : (
        <label className="campo"><span>E-mail</span><input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      )}
      {modo !== 'esqueci' && <label className="campo"><span>{recuperar ? 'Senha nova' : 'Senha'}</span>
        <input type="password" autoComplete={modo === 'criar' || recuperar ? 'new-password' : 'current-password'} minLength={8} required value={senha} onChange={e => setSenha(e.target.value)} /></label>}
      {msg && <p className={`aviso${msg.ok ? ' ok' : ''}`} role="status">{msg.t}</p>}
      <button type="submit" className="bt-escuro" disabled={ocupado}>{recuperar ? 'Gravar senha' : {entrar: 'Entrar', criar: 'Criar conta', esqueci: 'Enviar link'}[modo]}</button>
      {!recuperar && <div className="links-nuvem">
        {modo !== 'entrar' && <button type="button" className="bt-link" onClick={() => setModo('entrar')}>Já tenho conta</button>}
        {modo !== 'criar' && <button type="button" className="bt-link" onClick={() => setModo('criar')}>Criar conta</button>}
        {modo !== 'esqueci' && <button type="button" className="bt-link" onClick={() => setModo('esqueci')}>Esqueci a senha</button>}
      </div>}
      <small>Ao criar a conta você concorda com os termos de uso e a política de privacidade (LGPD) do HXF Alvenaria.</small>
    </form>
  );
}

function Projetos({n, org, eu, vinc, aoBaixar, sujo, nomeAtual, aoAbrir, aoSalvar, aoCriarOrg, aoExcluido, aoErro}: {n: Nuvem; org: Organizacao | null; eu: string; vinc: Vinculo | null; aoBaixar: () => void; sujo: boolean; nomeAtual: string;
  aoAbrir: (id: string) => void; aoSalvar: () => void; aoCriarOrg: (nome: string) => void; aoExcluido: (id: string) => void; aoErro: (e: unknown) => void}) {
  const [lista, setLista] = useState<ProjetoResumo[] | null>(null);
  const [pessoas, setPessoas] = useState<Membro[]>([]);
  const [nomeOrg, setNomeOrg] = useState('');
  const recarregar = useCallback(() => { if (org) Promise.all([n.projetos(org.id), n.membros(org.id)]).then(([p, m]) => { setLista(p); setPessoas(m); }).catch(aoErro); }, [n, org, aoErro]);
  useEffect(recarregar, [recarregar]);
  if (!org) return (
    <form className="form-nuvem" onSubmit={e => { e.preventDefault(); if (nomeOrg.trim()) aoCriarOrg(nomeOrg.trim()); }}>
      <p>Para gravar projetos na nuvem, crie a organização do seu escritório (você será o dono; o período de teste começa agora). Se você foi convidado, abra o link do convite.</p>
      <label className="campo"><span>Nome do escritório</span><input required value={nomeOrg} onChange={e => setNomeOrg(e.target.value)} /></label>
      <button type="submit" className="bt-escuro">Criar organização</button>
    </form>
  );
  const quem = (id: string | null) => { const p = pessoas.find(x => x.user_id === id); return p ? (p.nome || p.email) : '—'; };
  // mesma regra do banco (excluir_projeto): gestor exclui qualquer um; membro, só os que criou
  const podeExcluir = (p: ProjetoResumo) => org.papel !== 'membro' || p.criado_por === eu;
  return (
    <div className="lista-nuvem">
      <div className="faixa-acao">
        <span>Em edição: <b>{nomeAtual}</b> {vinc ? (vinc.org === org.id ? `· versão ${vinc.versao}${sujo ? ', com alterações não gravadas' : ''}` : '· de outra organização') : '· ainda não está na nuvem'}</span>
        <button type="button" className="bt-secundario" onClick={aoBaixar} title="Arquivo .hxf.json no computador">Baixar arquivo</button>
        {org.ativa && <button type="button" className="bt-principal" onClick={aoSalvar}>{vinc && vinc.org === org.id ? 'Gravar versão nova' : 'Gravar na nuvem'}</button>}
      </div>
      {lista === null ? <p>Carregando…</p> : lista.length === 0 ? <p className="vazio">Nenhum projeto da organização na nuvem ainda.</p> : (
        <table className="ct">
          <thead><tr><th>Projeto</th><th>Versão</th><th>Cálculo</th><th>Gravado em</th><th>Por</th><th /></tr></thead>
          <tbody>{lista.map(p => (
            <tr key={p.id} aria-current={vinc?.id === p.id ? 'true' : undefined}>
              <td><b>{p.nome}</b></td><td className="num">{p.versao}</td><td className="num">{p.calc_version}</td><td>{quando(p.atualizado_em)}</td><td>{quem(p.atualizado_por)}</td>
              <td style={{whiteSpace: 'nowrap'}}>
                <button type="button" className="bt-secundario" onClick={() => aoAbrir(p.id)}>Abrir</button>{' '}
                {podeExcluir(p) && <button type="button" className="bt-perigo" onClick={() => { if (confirm(`Excluir "${p.nome}" da nuvem? O histórico deixa de aparecer para a equipe.`)) n.excluir(p.id).then(() => { aoExcluido(p.id); recarregar(); }).catch(aoErro); }}>Excluir</button>}
              </td>
            </tr>))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Historico({n, vinc, sujo, aoAbrirVersao, aoRestaurado, aoErro}: {n: Nuvem; vinc: Vinculo; sujo: boolean; aoAbrirVersao: (dados: unknown) => void; aoRestaurado: () => void; aoErro: (e: unknown) => void}) {
  const [vs, setVs] = useState<Versao[] | null>(null);
  useEffect(() => { n.versoes(vinc.id).then(setVs).catch(aoErro); }, [n, vinc.id, vinc.versao, aoErro]);
  return (
    <div className="lista-nuvem">
      <p>Cada gravação vira uma versão. Restaurar grava a versão escolhida como uma versão nova, sem apagar as outras.{sujo ? ' Há alterações não gravadas no projeto em edição.' : ''}</p>
      {vs === null ? <p>Carregando…</p> : (
        <table className="ct">
          <thead><tr><th>Versão</th><th>Gravada em</th><th>Cálculo</th><th>Observação</th><th /></tr></thead>
          <tbody>{vs.map(v => (
            <tr key={v.versao} aria-current={v.versao === vinc.versao ? 'true' : undefined}>
              <td className="num">{v.versao}</td><td>{quando(v.criado_em)}</td><td className="num">{v.calc_version}</td><td>{v.mensagem}</td>
              <td style={{whiteSpace: 'nowrap'}}>{v.versao !== vinc.versao && <>
                <button type="button" className="bt-secundario" onClick={() => n.dadosDaVersao(vinc.id, v.versao).then(aoAbrirVersao).catch(aoErro)} title="Abre uma cópia solta, fora da nuvem">Ver cópia</button>{' '}
                <button type="button" className="bt-secundario" onClick={() => { if (!sujo || confirm('As alterações não gravadas serão substituídas. Restaurar?')) n.restaurar(vinc.id, v.versao).then(aoRestaurado).catch(aoErro); }}>Restaurar</button>
              </>}</td>
            </tr>))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Equipe({n, org, eu, convite, aoMudou, aoErro}: {n: Nuvem; org: Organizacao | null; eu: string; convite: string | null; aoMudou: () => void; aoErro: (e: unknown) => void}) {
  const [ms, setMs] = useState<Membro[]>([]), [cs, setCs] = useState<Convite[]>([]);
  const [email, setEmail] = useState(''), [papel, setPapel] = useState<'membro' | 'admin'>('membro');
  const [link, setLink] = useState<string | null>(null), [aceite, setAceite] = useState<string | null>(null);
  const gestor = org && org.papel !== 'membro';
  const recarregar = useCallback(() => { if (org) Promise.all([n.membros(org.id), gestor ? n.convites(org.id) : Promise.resolve([])]).then(([m, c]) => { setMs(m); setCs(c); }).catch(aoErro); }, [n, org, gestor, aoErro]);
  useEffect(recarregar, [recarregar]);
  const aceitar = async () => {
    try { await n.aceitarConvite(convite!); history.replaceState(null, '', location.pathname); setAceite('Convite aceito: você agora faz parte da organização.'); aoMudou(); }
    catch (e) { aoErro(e); }
  };
  const mudar = (p: Promise<void>) => p.then(() => { recarregar(); aoMudou(); }).catch(aoErro);
  return (
    <div className="lista-nuvem">
      {convite && !aceite && <div className="faixa-acao"><span>Você abriu um link de convite.</span><button type="button" className="bt-principal" onClick={aceitar}>Aceitar convite</button></div>}
      {aceite && <p className="aviso ok">{aceite}</p>}
      {org && <>
        <table className="ct">
          <thead><tr><th>Pessoa</th><th>Papel</th><th>Desde</th><th /></tr></thead>
          <tbody>{ms.map(m => (
            <tr key={m.user_id}>
              <td>{m.nome ? <><b>{m.nome}</b> · </> : null}{m.email}{m.user_id === eu ? ' (você)' : ''}</td>
              <td>{org.papel === 'dono' && m.user_id !== eu ? (
                <select aria-label={`Papel de ${m.email}`} value={m.papel} onChange={e => mudar(n.mudarPapel(org.id, m.user_id, e.target.value as Papel))}>
                  {(Object.keys(PAPEIS) as Papel[]).map(p => <option key={p} value={p}>{PAPEIS[p]}</option>)}</select>) : PAPEIS[m.papel]}</td>
              <td>{new Date(m.desde).toLocaleDateString('pt-BR')}</td>
              <td>{(m.user_id === eu || (gestor && (m.papel === 'membro' || org.papel === 'dono'))) && (
                <button type="button" className="bt-perigo" onClick={() => { if (confirm(m.user_id === eu ? 'Sair da organização?' : `Remover ${m.email}? O assento fica livre.`)) mudar(n.remover(org.id, m.user_id)); }}>{m.user_id === eu ? 'Sair' : 'Remover'}</button>)}</td>
            </tr>))}
          </tbody>
        </table>
        {gestor && <>
          <h3>Convidar</h3>
          <form className="faixa-acao" onSubmit={e => { e.preventDefault(); n.convidar(org.id, email, papel).then(t => { setLink(linkDoConvite(location.href, t)); setEmail(''); recarregar(); aoMudou(); }).catch(aoErro); }}>
            <label className="campo" style={{flex: 1}}><span>E-mail</span><input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
            <label className="campo"><span>Papel</span><select value={papel} onChange={e => setPapel(e.target.value as 'membro' | 'admin')}><option value="membro">Membro</option><option value="admin">Administrador</option></select></label>
            <button type="submit" className="bt-escuro" disabled={org.ocupados >= org.assentos} title={org.ocupados >= org.assentos ? 'Sem assento livre' : undefined}>Gerar convite</button>
          </form>
          {link && <p className="aviso ok">Envie este link para a pessoa (vale 7 dias, só para o e-mail convidado): <input readOnly value={link} onFocus={e => e.target.select()} style={{width: '100%'}} />
            <button type="button" className="bt-secundario" onClick={() => navigator.clipboard?.writeText(link)}>Copiar link</button></p>}
          {cs.length > 0 && <table className="ct">
            <thead><tr><th>Convite pendente</th><th>Papel</th><th>Vence</th><th /></tr></thead>
            <tbody>{cs.map(c => (
              <tr key={c.id}><td>{c.email}</td><td>{PAPEIS[c.papel]}</td><td>{new Date(c.expira_em).toLocaleDateString('pt-BR')}</td>
                <td><button type="button" className="bt-secundario" onClick={() => navigator.clipboard?.writeText(linkDoConvite(location.href, c.token))}>Copiar link</button>{' '}
                  <button type="button" className="bt-perigo" onClick={() => mudar(n.cancelarConvite(c.id))}>Cancelar</button></td></tr>))}
            </tbody>
          </table>}
          <small>Assentos ocupados: {fmt(org.ocupados)} de {fmt(org.assentos)} (membros + convites pendentes). Para mais assentos, fale com o suporte do HXF.</small>
        </>}
      </>}
    </div>
  );
}

function Conta({user, org, aoSair}: {user: User; org: Organizacao | null; aoSair: () => void}) {
  return (
    <div className="lista-nuvem">
      <p>Conectado como <b>{user.email}</b>{org ? <> · {PAPEIS[org.papel]} de <b>{org.nome}</b></> : null}.</p>
      <p>Uma conta usa um assento e pode ficar ativa em um dispositivo por vez: ao entrar em outro, este deixa de gravar até você retomar a sessão.</p>
      <button type="button" className="bt-secundario" onClick={aoSair}>Sair da conta</button>
    </div>
  );
}
