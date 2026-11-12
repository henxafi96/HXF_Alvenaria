import {beforeAll, describe, expect, it} from 'vitest';
import {bancoSupabase, type Banco, type Usuario} from '../../../supabase/test/supabase-local.mjs';
import {Nuvem, traduzirErro, diasRestantes, linkDoConvite, type Backend} from '../src/nuvem/api';

/** a API da interface contra o SQL da migração (Postgres em processo), como se fosse o PostgREST do Supabase */
function backendDe(B: Banco, u: Usuario): Backend {
  return {
    async rpc(fn, args) {
      const ks = Object.keys(args);
      const sql = `select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
      const vs = ks.map(k => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
      try { return (await B.como(u, sql, vs))[0]?.r; } catch (e) { throw traduzirErro(e); }
    },
    async ler(tabela, colunas, filtros = {}, ordem) {
      const ks = Object.keys(filtros);
      const where = ks.map((k, i) => filtros[k] === null ? `${k} is null` : `${k} = $${i + 1}`).join(' and ');
      const sql = `select ${colunas} from public.${tabela}${where ? ' where ' + where : ''}${ordem ? ` order by ${ordem.col} ${ordem.asc ? 'asc' : 'desc'}` : ''}`;
      try { return await B.como(u, sql, ks.map(k => filtros[k]).filter(v => v !== null)); } catch (e) { throw traduzirErro(e); }
    }
  };
}
const V = {schema: 3, calc: '0.15.0'};
let B: Banco, ana: Usuario, beto: Usuario, nA: Nuvem, nB: Nuvem, org: string, proj: string;

beforeAll(async () => {
  B = await bancoSupabase();
  ana = await B.criarUsuario('ana@escritorio.com.br'); beto = await B.criarUsuario('beto@escritorio.com.br');
  nA = new Nuvem(backendDe(B, ana), V, '00000000-0000-4000-8000-0000000000a1');
  nB = new Nuvem(backendDe(B, beto), V, '00000000-0000-4000-8000-0000000000b1');
  await nA.assumirSessao('teste'); await nB.assumirSessao('teste');
});

describe('API da nuvem (interface) sobre o banco', () => {
  it('organização, assentos e convite por link', async () => {
    org = await nA.criarOrganizacao('Escritório Ana');
    const [o] = await nA.organizacoes();
    expect(o).toMatchObject({nome: 'Escritório Ana', papel: 'dono', assentos: 1, ocupados: 1, ativa: true});
    expect(diasRestantes(o!)).toBe(14);
    await expect(nA.convidar(org, 'beto@escritorio.com.br')).rejects.toMatchObject({codigo: 'sem_assentos'});
    await B.admin('update public.organizacoes set assentos = 3 where id = $1', [org]);
    const token = await nA.convidar(org, 'beto@escritorio.com.br');
    expect(linkDoConvite('https://app.hxf.com.br/?x=1#a', token)).toBe(`https://app.hxf.com.br/?convite=${token}`);
    expect((await nA.convites(org)).map(c => c.email)).toEqual(['beto@escritorio.com.br']);
    expect(await nB.aceitarConvite(token)).toBe(org);
    expect(await nA.convites(org)).toEqual([]);
    const ms = await nA.membros(org);
    expect(ms.map(m => [m.email, m.papel])).toEqual([['ana@escritorio.com.br', 'dono'], ['beto@escritorio.com.br', 'membro']]);
  });
  it('criar, listar, abrir e salvar com versão; conflito traduzido com a versão atual', async () => {
    proj = await nA.criar(org, 'Sobrado', {config: {family: 'blb39'}, n: 1});
    expect((await nB.projetos(org)).map(p => [p.nome, p.versao, p.calc_version])).toEqual([['Sobrado', 1, '0.15.0']]);
    const p = await nB.abrir(proj);
    expect(p).toMatchObject({nome: 'Sobrado', versao: 1, dados: {n: 1}});
    expect(await nB.salvar(proj, 1, {n: 2}, 'Sobrado R1', 'paredes')).toBe(2);
    const e = await nA.salvar(proj, 1, {n: 3}).catch(x => x);
    expect(e).toMatchObject({codigo: 'conflito', message: 'Outra pessoa gravou este projeto depois da sua cópia.'});
    expect((await nA.abrir(proj)).nome).toBe('Sobrado R1');
  });
  it('histórico, dados de uma versão e restaurar', async () => {
    expect((await nA.versoes(proj)).map(v => [v.versao, v.mensagem])).toEqual([[2, 'paredes'], [1, 'criado']]);
    expect(await nA.dadosDaVersao(proj, 1)).toEqual({config: {family: 'blb39'}, n: 1});
    expect(await nA.restaurar(proj, 1)).toBe(3);
    expect((await nA.abrir(proj)).dados.n).toBe(1);
  });
  it('sessão em outro dispositivo: mensagem para retomar', async () => {
    const outra = new Nuvem(backendDe(B, ana), V, '00000000-0000-4000-8000-0000000000a2');
    await outra.assumirSessao('notebook');
    await expect(nA.salvar(proj, 3, {n: 4})).rejects.toMatchObject({codigo: 'sessao_encerrada'});
    await nA.assumirSessao('teste');
    expect(await nA.salvar(proj, 3, {n: 4})).toBe(4);
  });
  it('papéis, remoção, exclusão e eventos', async () => {
    await expect(nB.excluir(proj)).rejects.toMatchObject({codigo: 'sem_permissao'});
    await nA.mudarPapel(org, beto.id, 'admin');
    expect((await nB.organizacoes())[0]!.papel).toBe('admin');
    await nB.excluir(proj);
    expect(await nA.projetos(org)).toEqual([]);
    nA.evento(org, 'uso', 'pdf', {folhas: 3});
    await new Promise(r => setTimeout(r, 50));
    expect(await B.admin('select nome, detalhe from public.eventos')).toEqual([{nome: 'pdf', detalhe: {folhas: 3}}]);
    await nA.remover(org, beto.id);
    expect(await nB.organizacoes()).toEqual([]);
  });
  it('erros de rede e desconhecidos', () => {
    expect(traduzirErro(new TypeError('Failed to fetch')).codigo).toBe('rede');
    expect(traduzirErro({message: 'algo'}).message).toBe('algo');
  });
});
