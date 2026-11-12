/**
 * Projetos na nuvem (etapa 3): organizações, projetos com versões, membros e convites, sobre o banco de
 * `supabase/migrations`. As regras (assentos, licença, sessão única, conflito de versão) ficam no banco; aqui só se
 * chama as funções e se traduz o erro para o usuário.
 *
 * `Backend` é a fatia mínima do cliente que a API usa — supabase-js em produção (cliente.ts) e um Postgres em processo
 * nos testes —, para que as chamadas sejam testadas contra o SQL de verdade.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface Backend {
  /** chama uma função do banco com argumentos nomeados; lança `ErroNuvem` */
  rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T>;
  /** lê linhas de uma tabela ou visão (RLS aplicada); filtros por igualdade, `null` = "is null" */
  ler<T = any>(tabela: string, colunas: string, filtros?: Record<string, string | number | null>, ordem?: {col: string; asc: boolean}): Promise<T[]>;
}

export type Papel = 'dono' | 'admin' | 'membro';
export interface Organizacao { id: string; nome: string; papel: Papel; assentos: number; ocupados: number; teste_ate: string; licenca_ate: string | null; ativa: boolean; }
export interface ProjetoResumo { id: string; nome: string; versao: number; calc_version: string; atualizado_em: string; atualizado_por: string | null; criado_por: string | null; }
export interface ProjetoAberto { id: string; org_id: string; nome: string; versao: number; dados: any; }
export interface Versao { versao: number; mensagem: string; criado_em: string; criado_por: string | null; calc_version: string; }
export interface Membro { user_id: string; papel: Papel; desde: string; nome: string; email: string; }
export interface Convite { id: string; email: string; papel: Papel; token: string; expira_em: string; }

/** erro do banco com o código da regra (ex.: 'conflito') e a mensagem para o usuário */
export class ErroNuvem extends Error {
  constructor(public codigo: string, mensagem: string, public detalhe?: string) { super(mensagem); }
}

const MENSAGENS: Record<string, string> = {
  nao_autenticado: 'Entre na sua conta para continuar.',
  sessao_encerrada: 'Sua conta entrou em outro dispositivo. Para gravar aqui, retome a sessão neste navegador.',
  licenca_expirada: 'O período de teste ou a licença da organização venceu: os projetos ficam só para leitura. Fale com o administrador.',
  sem_assentos: 'Todos os assentos da organização estão ocupados. Remova alguém, cancele um convite ou peça mais assentos.',
  sem_permissao: 'Você não tem permissão para isso nesta organização.',
  conflito: 'Outra pessoa gravou este projeto depois da sua cópia.',
  convite_invalido: 'Convite inválido, vencido ou já usado.',
  convite_de_outro_email: 'Este convite foi feito para outro e-mail. Entre com o e-mail convidado.',
  ja_membro: 'Essa pessoa já faz parte da organização.',
  ultimo_dono: 'A organização precisa de pelo menos um dono.',
  projeto_inexistente: 'Projeto não encontrado (pode ter sido excluído).',
  versao_inexistente: 'Versão não encontrada.',
  papel_invalido: 'Papel inválido.'
};

/** traduz o erro do banco (mensagem = código levantado em `raise exception`) */
export function traduzirErro(e: {message?: string; details?: string; detail?: string} | unknown): ErroNuvem {
  if (e instanceof ErroNuvem) return e;
  const msg = String((e as any)?.message ?? e ?? '');
  const codigo = Object.keys(MENSAGENS).find(k => msg === k || msg.includes(k));
  if (codigo) return new ErroNuvem(codigo, MENSAGENS[codigo]!, (e as any)?.details ?? (e as any)?.detail);
  if (/fetch|network|Failed to/i.test(msg)) return new ErroNuvem('rede', 'Sem conexão com o servidor. O projeto continua salvo neste navegador.');
  return new ErroNuvem('desconhecido', msg || 'Erro desconhecido no servidor.');
}

/** projeto pronto para gravar: versões do esquema e do cálculo vão em colunas próprias */
export interface Versoes { schema: number; calc: string; }

export class Nuvem {
  constructor(private b: Backend, private v: Versoes, public sessao: string) {}

  /** torna esta a sessão ativa da conta (a anterior, em outro dispositivo, deixa de gravar) */
  assumirSessao(dispositivo: string): Promise<void> { return this.b.rpc('assumir_sessao', {p_sessao: this.sessao, p_dispositivo: dispositivo}).then(() => undefined); }

  organizacoes(): Promise<Organizacao[]> { return this.b.ler('minhas_organizacoes', 'id,nome,papel,assentos,ocupados,teste_ate,licenca_ate,ativa', {}, {col: 'nome', asc: true}); }
  criarOrganizacao(nome: string): Promise<string> { return this.b.rpc('criar_organizacao', {p_nome: nome}); }

  projetos(org: string): Promise<ProjetoResumo[]> {
    return this.b.ler('projetos', 'id,nome,versao,calc_version,atualizado_em,atualizado_por,criado_por', {org_id: org}, {col: 'atualizado_em', asc: false});
  }
  async abrir(id: string): Promise<ProjetoAberto> {
    const [p] = await this.b.ler<ProjetoAberto>('projetos', 'id,org_id,nome,versao,dados', {id});
    if (!p) throw new ErroNuvem('projeto_inexistente', MENSAGENS.projeto_inexistente!);
    return p;
  }
  criar(org: string, nome: string, dados: unknown): Promise<string> {
    return this.b.rpc('criar_projeto', {p_org: org, p_sessao: this.sessao, p_nome: nome, p_dados: dados, p_schema: this.v.schema, p_calc: this.v.calc});
  }
  /** grava sobre a versão `base`; com outra gravação no meio lança ErroNuvem('conflito') com a versão atual em `detalhe` */
  salvar(id: string, base: number, dados: unknown, nome?: string, mensagem = ''): Promise<number> {
    return this.b.rpc('salvar_projeto', {p_projeto: id, p_sessao: this.sessao, p_base: base, p_dados: dados, p_schema: this.v.schema, p_calc: this.v.calc, p_nome: nome ?? null, p_mensagem: mensagem});
  }
  versoes(id: string): Promise<Versao[]> { return this.b.ler('projeto_versoes', 'versao,mensagem,criado_em,criado_por,calc_version', {projeto_id: id}, {col: 'versao', asc: false}); }
  async dadosDaVersao(id: string, versao: number): Promise<any> {
    const [v] = await this.b.ler('projeto_versoes', 'dados', {projeto_id: id, versao});
    if (!v) throw new ErroNuvem('versao_inexistente', MENSAGENS.versao_inexistente!);
    return v.dados;
  }
  restaurar(id: string, versao: number): Promise<number> { return this.b.rpc('restaurar_versao', {p_projeto: id, p_sessao: this.sessao, p_versao: versao}); }
  excluir(id: string): Promise<void> { return this.b.rpc('excluir_projeto', {p_projeto: id, p_sessao: this.sessao}).then(() => undefined); }

  async membros(org: string): Promise<Membro[]> {
    const ms = await this.b.ler<{user_id: string; papel: Papel; desde: string}>('membros', 'user_id,papel,desde', {org_id: org}, {col: 'desde', asc: true});
    const ps = await this.b.ler<{id: string; nome: string; email: string}>('perfis', 'id,nome,email');
    return ms.map(m => { const p = ps.find(x => x.id === m.user_id); return {...m, nome: p?.nome ?? '', email: p?.email ?? ''}; });
  }
  convites(org: string): Promise<Convite[]> { return this.b.ler('convites', 'id,email,papel,token,expira_em', {org_id: org, aceito_em: null}, {col: 'criado_em', asc: true}); }
  convidar(org: string, email: string, papel: 'admin' | 'membro' = 'membro'): Promise<string> { return this.b.rpc('convidar', {p_org: org, p_email: email, p_papel: papel}); }
  cancelarConvite(id: string): Promise<void> { return this.b.rpc('cancelar_convite', {p_convite: id}).then(() => undefined); }
  aceitarConvite(token: string): Promise<string> { return this.b.rpc('aceitar_convite', {p_token: token}); }
  remover(org: string, user: string): Promise<void> { return this.b.rpc('remover_membro', {p_org: org, p_user: user}).then(() => undefined); }
  mudarPapel(org: string, user: string, papel: Papel): Promise<void> { return this.b.rpc('mudar_papel', {p_org: org, p_user: user, p_papel: papel}).then(() => undefined); }

  /** registro de uso e de erros; nunca atrapalha o usuário */
  evento(org: string | null, tipo: 'uso' | 'erro', nome: string, detalhe: Record<string, unknown> = {}): void {
    this.b.rpc('registrar_evento', {p_org: org, p_tipo: tipo, p_nome: nome, p_detalhe: detalhe}).catch(() => { /* registro é opcional */ });
  }
}

/** link de convite (o e-mail é enviado pela própria pessoa; envio automático fica para a etapa com e-mail transacional) */
export const linkDoConvite = (base: string, token: string): string => `${base.replace(/[?#].*$/, '')}?convite=${token}`;

/** dias restantes do teste ou da licença (arredondado para cima; 0 = vencida) */
export function diasRestantes(o: Pick<Organizacao, 'teste_ate' | 'licenca_ate'>, agora = Date.now()): number {
  const fim = Date.parse(o.licenca_ate ?? o.teste_ate);
  return Math.max(0, Math.ceil((fim - agora) / 86400000));
}
