import {beforeAll, describe, expect, it} from 'vitest';
import {bancoSupabase, type Banco, type Usuario} from './supabase-local.mjs';

/**
 * Regras de acesso do SaaS (decisões do dono, item 4): licença por assento, projetos da organização, uma sessão ativa
 * por conta, histórico de versões e gravação com concorrência otimista.
 */
let B: Banco;
let ana: Usuario, beto: Usuario, caio: Usuario, estranho: Usuario;
let org: string, proj: string;
const S_ANA = '00000000-0000-4000-8000-00000000a001', S_BETO = '00000000-0000-4000-8000-00000000b001';
const dados = (n: number) => ({config: {family: 'blb39'}, floors: [], marca: n});
const falha = async (p: Promise<unknown>, msg: string) => { await expect(p).rejects.toThrow(msg); };

beforeAll(async () => {
  B = await bancoSupabase();
  ana = await B.criarUsuario('ana@escritorio.com.br');
  beto = await B.criarUsuario('beto@escritorio.com.br');
  caio = await B.criarUsuario('caio@outro.com.br');
  estranho = await B.criarUsuario('x@fora.com');
  await B.como(ana, 'select public.assumir_sessao($1, $2)', [S_ANA, 'teste']);
  await B.como(beto, 'select public.assumir_sessao($1, $2)', [S_BETO, 'teste']);
});

describe('organização, convites e assentos', () => {
  it('quem cria a organização é dono; período de teste de 14 dias e 1 assento', async () => {
    [{criar_organizacao: org}] = await B.como(ana, `select public.criar_organizacao('Escritório Ana')`);
    const [o] = await B.como(ana, 'select papel, assentos, ocupados, ativa, round(extract(epoch from teste_ate - now()) / 86400) as dias from public.minhas_organizacoes');
    expect(o).toMatchObject({papel: 'dono', assentos: 1, ocupados: 1, ativa: true});
    expect(Number(o.dias)).toBe(14);
  });
  it('sem assento livre o convite é recusado; o administrador do SaaS libera assentos', async () => {
    await falha(B.como(ana, `select public.convidar($1, 'beto@escritorio.com.br')`, [org]), 'sem_assentos');
    await falha(B.como(ana, 'update public.organizacoes set assentos = 5 where id = $1', [org]), 'permission denied');
    await B.admin('update public.organizacoes set assentos = 2 where id = $1', [org]);
    await B.como(ana, `select public.convidar($1, 'Beto@Escritorio.com.br ')`, [org]);
    // o convite pendente ocupa o segundo assento
    await falha(B.como(ana, `select public.convidar($1, 'caio@outro.com.br')`, [org]), 'sem_assentos');
  });
  it('o convite só serve para o e-mail convidado', async () => {
    const [{token}] = await B.admin(`select token from public.convites where org_id = $1`, [org]);
    await falha(B.como(caio, 'select public.aceitar_convite($1)', [token]), 'convite_de_outro_email');
    await B.como(beto, 'select public.aceitar_convite($1)', [token]);
    await falha(B.como(beto, 'select public.aceitar_convite($1)', [token]), 'convite_invalido');
    const ms = await B.como(beto, 'select papel from public.membros where org_id = $1 order by papel', [org]);
    expect(ms.map(m => m.papel)).toEqual(['dono', 'membro']);
  });
  it('colegas veem nome e e-mail pelo perfil; o e-mail não é editável', async () => {
    const ps = await B.como(beto, 'select email from public.perfis order by email');
    expect(ps.map(p => p.email)).toEqual(['ana@escritorio.com.br', 'beto@escritorio.com.br']);
    await falha(B.como(beto, `update public.perfis set email = 'x@x.com' where id = $1`, [beto.id]), 'permission denied');
    await B.como(beto, `update public.perfis set nome = 'Beto' where id = $1`, [beto.id]);
    expect(await B.como(ana, 'select nome from public.perfis where id = $1', [beto.id])).toEqual([{nome: 'Beto'}]);
    expect(await B.como(caio, 'select email from public.perfis')).toEqual([]);
  });
  it('convite cancelado libera o assento; só o gestor cancela', async () => {
    await B.admin('update public.organizacoes set assentos = 3 where id = $1', [org]);
    const [{convidar: _t}] = await B.como(ana, `select public.convidar($1, 'caio@outro.com.br')`, [org]);
    const [c] = await B.como(ana, `select id from public.convites where org_id = $1 and aceito_em is null`, [org]);
    await falha(B.como(beto, 'select public.cancelar_convite($1)', [c.id]), 'sem_permissao');
    await B.como(ana, 'select public.cancelar_convite($1)', [c.id]);
    const [o] = await B.como(ana, 'select ocupados from public.minhas_organizacoes');
    expect(o.ocupados).toBe(2);
    await B.admin('update public.organizacoes set assentos = 2 where id = $1', [org]);
  });
  it('membro não convida nem remove; o único dono não sai', async () => {
    await falha(B.como(beto, `select public.convidar($1, 'z@z.com')`, [org]), 'sem_permissao');
    await falha(B.como(beto, 'select public.remover_membro($1, $2)', [org, ana.id]), 'sem_permissao');
    await falha(B.como(ana, 'select public.remover_membro($1, $2)', [org, ana.id]), 'ultimo_dono');
  });
  it('quem não é membro não vê a organização nem os membros', async () => {
    expect(await B.como(caio, 'select * from public.organizacoes')).toHaveLength(0);
    expect(await B.como(caio, 'select * from public.membros')).toHaveLength(0);
    expect(await B.como(null, 'select 1 from public.organizacoes').catch(e => String(e))).toMatch(/permission denied/);
  });
});

describe('projetos, versões e sessão', () => {
  it('criar projeto grava a versão 1 no histórico', async () => {
    [{criar_projeto: proj}] = await B.como(ana, `select public.criar_projeto($1, $2, 'Sobrado', $3, 3, '0.15.0')`, [org, S_ANA, dados(1)]);
    const vs = await B.como(beto, 'select versao, mensagem from public.projeto_versoes where projeto_id = $1', [proj]);
    expect(vs).toEqual([{versao: 1, mensagem: 'criado'}]);
  });
  it('escrita direta nas tabelas é bloqueada (só pelas funções)', async () => {
    await falha(B.como(ana, `update public.projetos set nome = 'x' where id = $1`, [proj]), 'permission denied');
    await falha(B.como(ana, `insert into public.projetos (org_id, nome, dados, schema_version, calc_version) values ($1, 'x', '{}', 3, '0')`, [org]), 'permission denied');
    await falha(B.como(ana, 'delete from public.projeto_versoes'), 'permission denied');
  });
  it('concorrência otimista: a segunda gravação sobre a mesma base dá conflito', async () => {
    const [{salvar_projeto: v2}] = await B.como(beto, `select public.salvar_projeto($1, $2, 1, $3, 3, '0.15.0', null, 'paredes')`, [proj, S_BETO, dados(2)]);
    expect(v2).toBe(2);
    await falha(B.como(ana, `select public.salvar_projeto($1, $2, 1, $3, 3, '0.15.0')`, [proj, S_ANA, dados(3)]), 'conflito');
    const [p] = await B.como(ana, 'select versao, dados, atualizado_por from public.projetos where id = $1', [proj]);
    expect(p).toMatchObject({versao: 2, dados: dados(2), atualizado_por: beto.id});
  });
  it('restaurar uma versão cria uma versão nova, sem reescrever o histórico', async () => {
    const [{restaurar_versao: v}] = await B.como(ana, 'select public.restaurar_versao($1, $2, 1)', [proj, S_ANA]);
    expect(v).toBe(3);
    const vs = await B.como(ana, 'select versao, mensagem, dados from public.projeto_versoes where projeto_id = $1 order by versao', [proj]);
    expect(vs.map(x => [x.versao, x.mensagem, x.dados.marca])).toEqual([[1, 'criado', 1], [2, 'paredes', 2], [3, 'restaurada a versão 1', 1]]);
  });
  it('uma sessão por conta: entrar em outro dispositivo bloqueia a gravação no primeiro', async () => {
    const S2 = '00000000-0000-4000-8000-00000000a002';
    await B.como(ana, 'select public.assumir_sessao($1, $2)', [S2, 'notebook']);
    await falha(B.como(ana, `select public.salvar_projeto($1, $2, 3, $3, 3, '0.15.0')`, [proj, S_ANA, dados(4)]), 'sessao_encerrada');
    await B.como(ana, `select public.salvar_projeto($1, $2, 3, $3, 3, '0.15.0')`, [proj, S2, dados(4)]);
    // a sessão de outra pessoa não vale
    await falha(B.como(beto, `select public.salvar_projeto($1, $2, 4, $3, 3, '0.15.0')`, [proj, S2, dados(5)]), 'sessao_encerrada');
  });
  it('fora da organização o projeto não aparece nem pode ser gravado', async () => {
    await B.como(caio, 'select public.assumir_sessao($1)', ['00000000-0000-4000-8000-00000000c001']);
    expect(await B.como(caio, 'select * from public.projetos')).toHaveLength(0);
    expect(await B.como(caio, 'select * from public.projeto_versoes')).toHaveLength(0);
    await falha(B.como(caio, `select public.salvar_projeto($1, $2, 4, '{}', 3, '0')`, [proj, '00000000-0000-4000-8000-00000000c001']), 'projeto_inexistente');
    await falha(B.como(caio, `select public.criar_projeto($1, $2, 'x', '{}', 3, '0')`, [org, '00000000-0000-4000-8000-00000000c001']), 'sem_permissao');
  });
  it('licença vencida: leitura liberada, gravação bloqueada', async () => {
    await B.admin(`update public.organizacoes set teste_ate = now() - interval '1 day' where id = $1`, [org]);
    expect(await B.como(beto, 'select id from public.projetos')).toHaveLength(1);
    await falha(B.como(beto, `select public.salvar_projeto($1, $2, 4, $3, 3, '0.15.0')`, [proj, S_BETO, dados(6)]), 'licenca_expirada');
    await B.admin(`update public.organizacoes set licenca_ate = now() + interval '1 year' where id = $1`, [org]);
    await B.como(beto, `select public.salvar_projeto($1, $2, 4, $3, 3, '0.15.0')`, [proj, S_BETO, dados(6)]);
  });
  it('membro só exclui o próprio projeto; gestor exclui qualquer um (exclusão lógica)', async () => {
    await falha(B.como(beto, 'select public.excluir_projeto($1, $2)', [proj, S_BETO]), 'sem_permissao');
    const [{assumir: _}] = await B.como(ana, `select public.assumir_sessao($1) as assumir`, [S_ANA]);
    await B.como(ana, 'select public.excluir_projeto($1, $2)', [proj, S_ANA]);
    expect(await B.como(beto, 'select id from public.projetos')).toHaveLength(0);
    expect(await B.admin('select excluido_em is not null as x from public.projetos where id = $1', [proj])).toEqual([{x: true}]);
  });
});

describe('eventos e funções internas', () => {
  it('eventos: o usuário registra, mas não lê; organização alheia vira nula', async () => {
    await B.como(caio, `select public.registrar_evento($1, 'erro', 'calculo', '{"msg": "x"}')`, [org]);
    await B.como(ana, `select public.registrar_evento($1, 'uso', 'pdf')`, [org]);
    await falha(B.como(ana, 'select * from public.eventos'), 'permission denied');
    const ev = await B.admin('select user_id, org_id, nome from public.eventos order by id');
    expect(ev).toEqual([{user_id: caio.id, org_id: null, nome: 'calculo'}, {user_id: ana.id, org_id: org, nome: 'pdf'}]);
  });
  it('visão e contagem de assentos só para quem é da organização (ajustes do advisor)', async () => {
    await falha(B.como(null, 'select * from public.minhas_organizacoes'), 'permission denied');
    expect(await B.como(caio, 'select public.assentos_ocupados($1) as n', [org])).toEqual([{n: null}]);
    const [{n}] = await B.como(ana, 'select public.assentos_ocupados($1) as n', [org]);
    expect(n).toBeGreaterThan(0);
  });
  it('funções auxiliares não ficam expostas; anônimo não executa nada', async () => {
    await falha(B.como(ana, `select public.exigir_sessao($1)`, [S_ANA]), 'permission denied');
    await falha(B.como(null, `select public.criar_organizacao('x')`), 'permission denied');
    await falha(B.como(estranho, `select public.mudar_papel($1, $2, 'dono')`, [org, estranho.id]), 'sem_permissao');
  });
});
