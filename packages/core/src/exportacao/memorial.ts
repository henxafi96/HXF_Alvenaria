/**
 * Memorial de cálculo em Word (.docx) editável, para o engenheiro revisar, completar e assinar (pedido do dono em
 * 10/11/2026). Nada de cálculo novo: o texto é montado com as premissas do projeto e as memórias e verificações que o
 * motor já registra (calcStructure, concAll, fundAll), na mesma linguagem da tela de resultados.
 *
 * Seções: 1 identificação · 2 normas · 3 materiais · 4 ações e combinações · 5 modelo estrutural · 6 paredes ·
 * 7 vergas e contravergas · 8 lajes · 9 vigas e cintas · 10 escadas · 11 fundação · 12 conclusão e responsabilidade.
 */
import {fmt} from '../unidades';
import {paredeDoBloco} from '../alvenaria/detalhamento';
import {FAMILIES} from '../motor/paginacao';
import {DURABILIDADE} from '../norma/nbr6118';
import {AVISO_RESPONSABILIDADE, CALC_VERSION} from '../versao';
import {escreverDocx, trechosDeHtml, type BlocoDoc, type DocumentoDocx, type Trecho} from './docx';
import type {EntradaEntregaveis, ProjetoEntregaveis} from './entregaveis';
import type {NivelResultado, ParamCalc, TentativaVerga} from '../motor/alvenaria';
import type {ParamConc} from '../motor/concreto';
import {avisosPlacasRadier} from './fundacao';
import type {DadosProjeto, ModeloExportacao} from './modelo';

type Check = {k: string; ok: boolean; arm?: boolean; txt: string};
const situacao = (cs: readonly Check[] | undefined, ok?: boolean): string =>
  ok === false || (cs ?? []).some(c => !c.ok) ? 'não atende' : (cs ?? []).some(c => c.arm) ? 'atende, com armadura' : 'atende';

/** verificações em itens: ✓ atende, ◐ atende armando, ✗ não atende */
const itensDeChecks = (cs: readonly Check[] | undefined): BlocoDoc[] => (cs ?? []).map(c => ({
  k: 'p', estilo: !c.ok ? 'nok' : c.arm ? 'arm' : 'ok', r: [{t: `${!c.ok ? '✗' : c.arm ? '◐' : '✓'} `}, {t: c.k, b: true}, {t: ': '}, ...trechosDeHtml(c.txt)]
}));
const memos = (ms: readonly string[] | undefined): BlocoDoc[] => (ms ?? []).map(m => ({k: 'p', r: trechosDeHtml(m)}));
const p = (r: string | Trecho[], estilo?: 'nota' | 'item'): BlocoDoc => ({k: 'p', r, ...(estilo ? {estilo} : {})});
const f2 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : fmt(v, 2));
const f3 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : fmt(v, 3));

export function memorialDeCalculo(E: EntradaEntregaveis, D: DadosProjeto, M: Pick<ModeloExportacao, 'empresa' | 'responsavel' | 'registro'>): DocumentoDocx {
  const S = E.S, alv = E.alv ?? null, conc = E.conc ?? null, fund = E.fund ?? null, Fp: NonNullable<ProjetoEntregaveis['fund']> = S.fund ?? {};
  const P: Partial<ParamCalc> = alv?.P ?? {}, Pc: Partial<ParamConc> & {fck: number; cLaje: number; cViga: number} = {fck: 25, fyk: 500, caa: 'II', cLaje: 2.5, cViga: 3, ...(S.conc ?? {}), ...(conc?.Pc ?? {})};
  const multi = S.floors.length > 1, pre = (f: {name: string} | null | undefined) => (multi && f ? f.name + ' · ' : ''), eco = S.config.system === 'ecologico';
  const B: BlocoDoc[] = [];
  const h1 = (t: string) => B.push({k: 'h', n: 1, texto: t}), h2 = (t: string) => B.push({k: 'h', n: 2, texto: t}), h3 = (t: string) => B.push({k: 'h', n: 3, texto: t});
  const tabela = (cab: string[], linhas: string[][], larguras?: number[]) => { if (linhas.length) B.push({k: 'tabela', cab, linhas, ...(larguras ? {larguras} : {})}); };

  // capa e sumário
  B.push({k: 'titulo', texto: 'MEMORIAL DE CÁLCULO ESTRUTURAL', sub: 'Alvenaria estrutural' + (conc ? ' e elementos de concreto armado' : '')});
  B.push(p([{t: D.obra || 'Obra', b: true}], undefined));
  for (const [r, v] of [['Cliente', D.cliente], ['Endereço', D.endereco], ['Responsável técnico', [M.responsavel, M.registro].filter(Boolean).join(' - ')], ['Revisão', `${D.revisao || '0'}${D.data ? ` - ${D.data}` : ''}`], ['Programa', `HXF Alvenaria ${CALC_VERSION}`]] as const)
    if (v) B.push(p([{t: `${r}: `, b: true}, {t: v}]));
  if (D.preliminar) B.push(p('Versão preliminar: há pendências bloqueantes no projeto (ver a seção 12). Não usar para execução.', 'nota'));
  B.push({k: 'quebra'}, {k: 'sumario'}, {k: 'quebra'});

  // 1 identificação
  h1('1 IDENTIFICAÇÃO E OBJETO');
  const nPav = S.floors.reduce((a: number, f) => a + Math.max(1, f.repeat ?? 1), 0);
  B.push(p(`Este memorial apresenta as premissas, os critérios e os resultados do dimensionamento estrutural da edificação "${D.obra || 'sem nome'}"${D.endereco ? `, situada em ${D.endereco}` : ''}, com ${nPav} pavimento(s) em ${eco ? 'tijolo ecológico (solo-cimento)' : 'alvenaria estrutural'}${conc ? ', lajes e demais elementos de concreto armado' : ''}${fund ? ' e fundação' : ''}.`));
  tabela(['Pavimento', 'Repetições', 'Paredes', 'Lajes', 'Vigas', 'Escadas'], S.floors.map(f => {
    const R = E.pag[f.id];
    return [f.name, String(Math.max(1, f.repeat ?? 1)), String(R?.lines.filter(l => l.kind !== 'vedacao').length ?? 0), String(f.slabs?.length ?? 0), String(f.beams?.length ?? 0), String(f.stairs?.length ?? 0)];
  }), [3, 2, 2, 2, 2, 2]);
  B.push(p(`O dimensionamento foi feito com o programa HXF Alvenaria, versão de cálculo ${CALC_VERSION}. Os resultados devem ser conferidos pelo responsável técnico, que pode editar este documento.`, 'nota'));

  // 2 normas
  h1('2 NORMAS TÉCNICAS');
  const normas = [
    'ABNT NBR 16868-1:2020 — Alvenaria estrutural. Parte 1: Projeto',
    'ABNT NBR 16868-2:2020 — Alvenaria estrutural. Parte 2: Execução e controle de obras',
    S.config.system === 'ceramico' ? 'ABNT NBR 15270-1:2017 — Componentes cerâmicos (blocos e tijolos)' : 'ABNT NBR 6136:2016 — Blocos vazados de concreto simples para alvenaria',
    'ABNT NBR 6118:2026 — Projeto de estruturas de concreto',
    'ABNT NBR 6120:2019 — Ações para o cálculo de estruturas de edificações',
    'ABNT NBR 6123:2023 — Forças devidas ao vento em edificações',
    'ABNT NBR 8681:2003 — Ações e segurança nas estruturas',
    'ABNT NBR 7480:2022 — Aço destinado a armaduras para estruturas de concreto armado',
    ...(fund ? ['ABNT NBR 6122:2019 — Projeto e execução de fundações'] : [])
  ];
  for (const n of normas) B.push(p(`• ${n}`, 'item'));

  // 3 materiais
  h1('3 MATERIAIS');
  h2('3.1 Alvenaria');
  const niveis = (alv?.levels ?? []).filter((l): l is NivelResultado & {spec: NonNullable<NivelResultado['spec']>} => !!l.spec);
  tabela(['Nível', 'f_bk (MPa)', 'f_pk (MPa)', 'f_a (MPa)', 'f_gk (MPa)', 'Argamassa'], niveis.map(l => [l.name, f2(l.spec.fbk), f2(l.spec.fpk), f2(l.spec.fa), f2(l.spec.fgk), l.arg?.lab ?? '—']), [3, 2, 2, 2, 2, 3]);
  B.push(p(`Resistência de prisma f_pk adotada pela relação do programa com o f_bk do bloco (tabelada quando indicado), a confirmar por ensaio de prisma conforme a NBR 16868-2. Coeficiente de ponderação da alvenaria γ_m = ${fmt(alv?.levels?.[0]?.rows?.[0]?.gmW ?? 2)} (ELU, combinações normais). Graute com f_gk mínimo indicado por nível.`));
  h2('3.2 Concreto e aço');
  const caa = (Pc.caa ?? 'II') as keyof typeof DURABILIDADE, Du = DURABILIDADE[caa] ?? DURABILIDADE.II;
  tabela(['Item', 'Valor'], [
    ['Classe de agressividade ambiental (NBR 6118, Tabela 6.1)', String(caa)],
    ['f_ck dos elementos de concreto', `${fmt(Pc.fck)} MPa`], ...(fund ? [['f_ck da fundação', `${fmt(Fp.fck ?? Pc.fck)} MPa`]] : []),
    ['Relação água/cimento máxima e consumo mínimo (Tabela 7.1, NBR 12655)', `${fmt(Du.ac)} · ${Du.consumo} kg/m³`],
    ['Cobrimento nominal — lajes e escadas (Tabela 7.2)', `${fmt(Pc.cLaje * 10, 0)} mm`], ['Cobrimento nominal — vigas', `${fmt(Pc.cViga * 10, 0)} mm`],
    ...(fund ? [['Cobrimento nominal — fundação', `${fmt((Fp.cob ?? 4.5) * 10, 0)} mm`]] : []),
    ['Aço', `CA-50 (f_yk = ${fmt(Pc.fyk ?? 500)} MPa) e CA-60 nas bitolas até 5 mm`],
    ['Coeficientes de ponderação (NBR 6118, 12.4)', 'γ_c = 1,4; γ_s = 1,15']
  ], [5, 3]);

  // 4 ações
  h1('4 AÇÕES E COMBINAÇÕES');
  h2('4.1 Ações verticais (NBR 6120)');
  tabela(['Ação', 'Valor'], [
    ['Peso específico do concreto armado', `${fmt(P.gConc ?? 25)} kN/m³`], ['Peso específico do graute', `${fmt(P.gGraute ?? 22)} kN/m³`],
    ['Revestimento e piso sobre as lajes', `${fmt(P.gRev ?? 1)} kN/m²`], ['Sobrecarga de uso', `${fmt(P.qUso ?? 1.5)} kN/m²`],
    ['Sobrecarga de escadas', `${fmt(P.qEscada ?? 2.5)} kN/m²`], ['Paredes (peso por m² de parede)', `${fmt(P.pPar ?? 2.4)} kN/m²`]
  ], [5, 3]);
  B.push(p('O peso próprio das paredes é calculado pela geometria (espessura, altura e aberturas) e o das lajes pela espessura e tipo de cada painel.'));
  if (P.vento) {
    h2('4.2 Vento (NBR 6123:2023)');
    tabela(['Parâmetro', 'Valor'], [['Velocidade básica V_0', `${fmt(P.V0!)} m/s`], ['Fator topográfico S_1', fmt(P.S1!)], ['Categoria de rugosidade e classe (S_2)', `${P.cat} · ${P.classe}`], ['Fator estatístico S_3', fmt(P.S3!)], ['Coeficiente de arrasto C_a', fmt(P.Ca!)],
      ...(alv?.wind ? [['Altura total considerada', `${fmt(alv.wind.Htot)} m`], ['Pressão dinâmica q (topo)', `${f3(alv.wind.q)} kN/m²`]] : [])], [5, 3]);
    B.push(p(`Pressão dinâmica q = 0,613·V_k², com V_k = V_0·S_1·S_2·S_3 e S_2 = b_m·F_r·(z/10)^p no topo de cada nível (4.2 e 5.3.3, Tabelas 1 e 2)${P.s2Nbr2023 === false ? '' : `; abaixo de ${P.cat === 'V' ? '10 m (categoria V)' : '5 m'} vale o S_2 dessa altura (Tabela 3 e 5.3.3)`}.`));
    if (P.desaprumo && alv?.wind?.theta) B.push(p(`Desaprumo (NBR 16868-1): θ_a = 1/(100·√H) = ${fmt(alv.wind.theta, 5)} rad, aplicado como força horizontal equivalente e combinado com o vento.`));
    const ms = (alv?.levelsMeta ?? []).filter(l => l.Fx != null);
    tabela(['Nível', 'F_x (kN)', 'F_y (kN)'], ms.map(l => [l.name, f2(l.Fx), f2(l.Fy)]), [4, 2, 2]);
  }
  h2(`4.${P.vento ? 3 : 2} Combinações (NBR 8681)`);
  const gz = alv?.gamaZ;
  if (gz) {
    const okGz = [gz.x, gz.y].every(v => v == null || v <= 1.1 + 1e-9);
    const vGz = (v?: number) => (v == null ? '—' : Number.isFinite(v) ? fmt(v, 3) : 'instável');
    B.push(p(`Estabilidade global (NBR 16868-1, 9.1.3, pelo γz da NBR 6118, 15.5.3, com a rigidez reduzida de 9.1.4: paredes 0,8·E·I e vigas 0,4·E·I, E = 800·f_pk de cada trecho): γz = ${vGz(gz.x)} na direção x e ${vGz(gz.y)} na direção y; ${okGz ? 'os efeitos de 2ª ordem ficam abaixo de 10 % dos de 1ª ordem.' : 'acima de 1,10: os efeitos de 2ª ordem passam de 10 % dos de 1ª ordem e o contraventamento precisa ser enrijecido.'} Deslocamento de cada nível: o maior entre os planos da direção e entre os casos com e sem excentricidade, a favor da segurança.${(alv?.levels?.length ?? 0) < 4 ? ' Com menos de quatro pavimentos o γz é só indicativo (a NBR 6118, 15.5.3, o define para estruturas com no mínimo quatro andares).' : ''}`));
  }
  const cf = alv?.coef;
  B.push(p(cf
    ? `Estado-limite último, combinação normal (NBR 16868-1, 8.9.8, Tabelas 6 e 7): F_d = γ_g·G + γ_q·(Q_1 + Σψ_0·Q_j), edificação tipo ${cf.tipo}${cf.tipo === 1 ? ' (carga acidental acima de 5 kN/m²)' : ''}, com γ_g = ${fmt(cf.gG)} e γ_q = ${fmt(cf.gQ)}, ψ_0 = ${fmt(cf.psiQ)} nas cargas acidentais e ${fmt(cf.psiW)} no vento. Na alvenaria, a compressão usa as cargas verticais com o vento reduzido e o vento principal com as cargas acidentais reduzidas; a tração e o cisalhamento usam o vento principal com a carga permanente favorável (γ_g = ${fmt(cf.gGfav)}).`
    : 'Estado-limite último, combinação normal: F_d = γ_g·G + γ_q·(Q_1 + Σψ_0·Q_j), com γ_g = γ_q = 1,4. Na alvenaria, as verificações de compressão usam a combinação das cargas verticais e as de tração e cisalhamento a combinação com o vento como ação principal, com redução da carga permanente favorável (γ_g = 0,9).'));
  if (conc?.ps) B.push(p(`Concreto armado (NBR 6118, 11.7): ${conc.ps.nome}; ψ_0 = ${fmt(conc.ps.p0)}, ψ_1 = ${fmt(conc.ps.p1)}, ψ_2 = ${fmt(conc.ps.p2)}. ELS de fissuração na combinação frequente e de deformação na quase permanente, com fluência α_f = ${fmt(Pc.alphaF ?? 1.32)}.`));

  // 5 modelo
  h1('5 MODELO ESTRUTURAL');
  for (const t of [
    'As cargas das lajes chegam às paredes pelas áreas de influência (charneiras plásticas); nas lajes unidirecionais, cada borda de apoio recebe p·ℓ/2, ou 0,62·p·ℓ na borda engastada e 0,38·p·ℓ na apoiada (Bastos 11.1). As cargas das paredes descem pavimento a pavimento até a fundação, acumuladas trecho a trecho.' + (P.pesoGraute === false ? '' : ` O peso das paredes (sem preenchimento de vazios, NBR 6120:2019, Tabela 2) soma o do graute, com ${fmt(P.gGraute ?? 22)} kN/m³: furos grauteados da modulação, canaletas de cintas, vergas e contravergas e, por rodadas do cálculo, o grauteamento dos trechos para compressão.`),
    P.grupos ? 'Paredes ligadas por amarração direta formam grupos isolados, limitados pelas aberturas; dentro de cada grupo as cargas verticais são uniformizadas a cada pavimento, distribuindo a carga total no comprimento total das paredes do grupo (NBR 16868-1, 9.6.1; Bastos 11.4.2), o que reduz picos de tensão em paredes pouco carregadas.' + (P.gruposNbr === false ? '' : ' Só há interação no encontro com amarração direta, isto é, com pelo menos 50 % das fiadas interpenetradas (3.1 e 9.6.1.1): cada junta a prumo da modulação no encontro tira a interpenetração das duas fiadas que ela separa; abaixo de 50 %, o encontro não liga as paredes no grupo nem dá aba ao contraventamento (9.6.2.1).' + (P.aberturasPequenas === false ? '' : ' Aberturas com maior dimensão até 61 cm e menor que 1/4 da altura e do comprimento da parede, a 60 cm ou mais das pontas, não separam grupos (9.6); a área delas continua descontada.') + (P.taxaInteracao ? ` Grupos ligados por aberturas interagem com taxa de ${fmt(P.taxaInteracao, 2)}: em cada pavimento, essa fração da diferença entre a carga por metro de cada grupo e a média ponderada do conjunto é uniformizada (Bastos 11.4.3).` : '') + ' Em cada grupo e pavimento verifica-se o cisalhamento nas interfaces (9.6): a força que atravessa a interface mais solicitada é limitada por Σ|ΔN_d|/2, sendo ΔN_d a diferença entre a carga própria de cada parede e a uniformizada, e τ_d = T/(t·h) ≤ f_vk/γ_m, com f_vk = 0,60 MPa na interface vertical com juntas amarradas (6.2.2.6) e t a menor espessura do grupo.') : 'As cargas verticais são consideradas em cada parede isolada, sem uniformização entre paredes ligadas (hipótese conservadora).',
    (P.porticos === false ? 'As ações horizontais (vento e desaprumo) são distribuídas entre as paredes de contraventamento de cada direção na proporção das rigidezes, em lajes consideradas diafragmas rígidos, sem torção em planta. ' : 'As ações horizontais (vento e desaprumo) são resolvidas por pórtico equivalente em cada direção: os trechos de parede entre aberturas são pilares engastados na base e as faixas de alvenaria sobre as aberturas, somadas à espessura da laje apoiada, são vigas, com trechos rígidos nas regiões de encontro, e os planos de paredes das duas direções ficam ligados pelas lajes, consideradas diafragmas rígidos, com translação e rotação em cada nível (contraventamento assimétrico, com a torção em planta), e a força de cada nível aplicada com a excentricidade da NBR 6123:2023, 6.1.4, nos dois sentidos (' + ((P.vizinhancaVento ? '0,15' : '0,075')) + ' da dimensão perpendicular ao vento) e sem ela, na envoltória (análise elástica linear, NBR 16868-1, 9.1.4). A primeira rodada usa a mesma rigidez em todas as paredes; as seguintes refazem o pórtico com a rigidez de cada trecho pelo prisma efetivo dele (E = 800·f_pk, com o graute escolhido) e as vigas com o prisma cheio, até o graute não mudar ou até ' + (P.rodadasPorticoMax ?? 3) + ' rodadas; na última, o trecho grauteado na rodada anterior não perde o graute (e, se o graute vinha alternando entre duas soluções, mantém-se a união delas). O modelo dá a cortante, o momento e a força normal de cada trecho, somados às cargas verticais nas verificações. Nas vergas, o momento do vento é resistido pela faixa inteira sobre a abertura, com a barra da verga como tirante (braço 0,9·d' + (P.vigasParede === false ? '' : ', ou 2/3 da altura da faixa, sem passar de 0,7 do vão livre, quando a faixa é viga-parede, com vão efetivo/altura < 3 (NBR 16868-1, 11.3.6)') + ') e a alvenaria acima comprimida (profundidade ≤ 0,2·d' + (P.vigasParede === false ? '' : ', ou ≤ 2·(d − z) na viga-parede') + '); o momento negativo, pela alvenaria da faixa, pela cinta de respaldo ou por barra superior. ') + (P.abasContraventamento === false ? 'A inércia de cada trecho é a da seção retangular t·L³/12, sem as abas.' : 'A inércia e o módulo resistente de cada trecho incluem as abas das paredes transversais amarradas nas pontas, com balanço de até 6·t de cada lado (NBR 16868-1, 10.1.3).'),
    'As paredes são verificadas à compressão simples com redução por esbeltez R = 1 − (λ/40)³, λ = h_e/t' + (P.esbeltezArmada === false ? ' ≤ 24' : ' ≤ 24 na alvenaria não armada e ≤ 30 na armada; o trecho com 24 < λ ≤ 30 sem armadura vertical de cálculo recebe a armadura vertical mínima de 0,10 % da seção (NBR 16868-1, 12.2)') + (P.alturaEfetivaLateral === false ? ' com h_e = h' : ', com h_e = min(h; 0,7·√(h·α_h·ℓ)) (NBR 16868-1, 9.4.1), α_h = 1,0, só nos trechos com parede de travamento nas duas pontas (comprimento ≥ h/5 e ≥ t, com laje ou viga de respaldo no topo). Hipótese conservadora adotada: o trecho com uma das pontas em abertura ou livre é verificado com h_e = h, sem o travamento lateral de uma só ponta (α_h = 2,5) que a norma admite, porque ela não define o painel com aberturas') + '; à tração por flexão fora do plano (vento sobre a faixa de 1 m biapoiada), ao cisalhamento e à tração no plano. Na flexocompressão, K = 1,5 (2,0 na flexão fora do plano de trecho totalmente grauteado), multiplicado por R no plano quando a ponta do trecho não é travada por aba (11.5.2); a armadura de tração é a integral das tensões de tração com f_s = 0,5·f_yd, somando o momento de 2ª ordem N·h_e²/(3600·t) da mesma combinação (0,9·G + 1,4·W) quando λ > 16, com a armadura mínima de 0,10 % da seção, dispensada quando a disposta vale 1,4 vez a necessária (11.5.3, 11.5.4 e 12.2). Quando τ_vd > f_vd, a parede recebe armadura horizontal de cisalhamento em canaletas grauteadas, com V_s = 0,75·f_yd·(A_sw/s)·d, s ≤ 0,5·d e ≤ 60 cm (NBR 16868-1, 11.4.3) e taxa mínima de 0,05 %·t·s.',
    `As vergas são vigas de alvenaria armada (canaletas grauteadas) biapoiadas sobre as aberturas${P.arco ? ', com o efeito arco quando há altura de parede suficiente acima' : ''}; quando a alvenaria não atende, passam a concreto armado. Contravergas ${P.contraMode === 'minima' ? 'com armadura mínima' : 'dimensionadas'}.`,
    ...(eco ? [] : [`Disposições construtivas (NBR 16868-1, 10.2 e 12): espaçamento entre juntas verticais de controle pela Tabela 10 (com as reduções por abertura e, no bloco de concreto, por cura sem vapor), juntas de dilatação a cada 24 m em planta, cobrimento de 15 mm no graute (paredes do bloco de ${fmt(paredeDoBloco(S.config as {paredeBloco?: unknown}, FAMILIES[String((S.config as {family?: string}).family)]))} cm), armadura até 8 % da área de graute do furo ou da canaleta (com o traspasse), diâmetros máximos, espaço livre entre barras, ancoragem de 12·Φ além do centro do apoio das vergas e armadura vertical mínima das paredes armadas. As situações fora desses limites estão nas pendências do projeto.`]),
    ...(conc ? ['Lajes maciças e treliçadas calculadas como placas isoladas (coeficientes de Grashof/Marcus nas armadas em cruz), com engaste nas bordas contínuas; vigas aéreas biapoiadas; escadas como lajes inclinadas armadas numa direção.'] : [])
  ]) B.push(p(t));

  // 6 paredes
  h1(`6 ${eco ? 'PAREDES (TIJOLO ECOLÓGICO)' : 'PAREDES DE ALVENARIA ESTRUTURAL'}`);
  if (eco) {
    B.push(p('No modo tijolo ecológico o programa faz só a paginação e o detalhamento padronizado, sem verificação estrutural (decisão de produto).', 'nota'));
    const Cc = S.config as {pilMax?: number; pilEncontro?: number; grampoEsp?: number};
    B.push(p(`Detalhamento padronizado (manual de referência: Buson, Autoconstrução com tijolos prensados de solo estabilizado, 6.6 a 6.9): colunas de sustentação grauteadas e armadas nos furos dos tijolos a cada ${Cc.pilMax ? fmt(Cc.pilMax) + ' cm' : 'espaçamento livre'} no máximo, nas laterais dos vãos e ${(Cc.pilEncontro ?? 0) >= 2 ? `com no mínimo ${Cc.pilEncontro} em cada canto ou encontro de paredes` : 'nos cantos e encontros'}; grampos metálicos ${Cc.grampoEsp ? `a cada ${fmt(Cc.grampoEsp)} cm ` : ''}nos encontros e entre colunas vizinhas; vergas com 1 fiada até 1,0 m de vão e 2 acima, salvo escolha no projeto; cintas corridas nas alturas de verga e contraverga e no respaldo. Traspasses e ancoragens das barras pela NBR 6118.`));
  }
  niveis.forEach((L, i) => {
    h2(`6.${i + 1} ${L.name}`);
    const rows = L.rows ?? [];
    tabela(['Trecho', 'L (m)', 'n_k (kN/m)', 'σ_d (MPa)', 'λ', 'R', 'f_pk,nec (MPa)', 'Situação'], rows.map(r => [r.p.name, f2(r.p.L), f2(r.nG! + r.nQ!), f3(r.sd), f2(r.lam), f3(r.R), f3(r.fpkReq), situacao(r.checks, r.ok)]), [2, 1.4, 1.6, 1.6, 1.2, 1.2, 1.8, 2.4]);
    if (L.interfaces?.length) tabela(['Grupo', 'Paredes', 'T_d (kN)', 'τ_d (MPa)', 'f_vd (MPa)', 'Situação'], L.interfaces.map(x => [x.grupo, x.paredes.join(', '), f2(x.T), f3(x.tau), f3(x.fvd), x.ok ? 'atende' : 'não atende']), [1.2, 4, 1.4, 1.4, 1.4, 1.6]);
    B.push(p(`Bloco adotado no nível: f_bk = ${f2(L.spec.fbk)} MPa (exigido pelo trecho mais solicitado, ${L.gov ?? '—'}: ${f2(L.fbkReq)} MPa).`));
    for (const r of rows) {
      h3(`${r.p.name}${r.p.group ? ` (grupo ${r.p.group.name})` : ''}`);
      B.push(p(`Trecho de ${f2(r.p.L)} m, t = ${fmt(r.p.t * 100)} cm. Cargas na base: n_g = ${f2(r.nG)} kN/m, n_q = ${f2(r.nQ)} kN/m. σ_d = 1,4·(n_g + n_q)/t = ${f3(r.sd)} MPa; λ = ${f2(r.lam)}; R = ${f3(r.R)}; f_pk ≥ σ_d·γ_m/(0,7·R) = ${f3(r.fpkReq)} MPa.`
        + (r.fora ? ` Vento fora do plano: w = ${f3(r.fora.w)} kN/m², M_k = ${f3(r.fora.Mk)} kN·m/m, σ_t = ${f3(r.fora.tens)} MPa ≤ f_td = ${f3(r.fora.ftd)} MPa${r.foraBar ? ` → armar ${r.foraBar}` : ''}.` : '')
        + (r.plano ? ` Contraventamento: V_k = ${f2(r.plano.V)} kN, M_k = ${f2(r.plano.M)} kN·m, τ_vd = ${f3(r.plano.tau)} ≤ f_vd = ${f3(r.plano.fvd)} MPa${r.plano.As ? `; A_s = ${f2(r.plano.As)} cm² em cada extremidade` : ''}.` : '')));
      B.push(...itensDeChecks(r.checks));
    }
    if ((L.matChecks ?? []).length) { h3(`Materiais do nível ${L.name}`); B.push(...itensDeChecks(L.matChecks)); }
  });

  // 7 vergas
  h1('7 VERGAS E CONTRAVERGAS');
  const vergas = alv?.vergas ?? [];
  if (!vergas.length) B.push(p('Sem aberturas com verga no projeto.'));
  tabela(['Abertura', 'Fiadas', 'ℓ_ef (m)', 'q_d (kN/m)', 'M_d (kN·m)', 'Solução', 'Situação'], vergas.map(v => {
    const r: Partial<TentativaVerga> = v.rec ?? {}, best = r.r?.ok ? r.r : r.alt?.ok ? r.alt : r.r;
    const sol = v.viaViga ? `viga ${v.viaViga}` : v.concreto || v.o?.verga === 'concreto' ? 'concreto armado' : v.canaleta ? 'cinta (canaleta)' : best?.sol?.txt ? best.sol.txt + (best.est ? ' + ' + best.est.txt : '') + (r.vento?.sup.modo === 'barra' ? ' + ' + r.vento.sup.txt : '') : '—';
    const nConc = conc?.vergas.find(x => x.v === v)?.nFiadas; // verga a concreto: fiadas da busca da etapa Concreto
    return [pre(v.floor) + v.name, String(nConc ?? r.n ?? '—'), f2(r.lef), f2(r.qd), f2((r.Md ?? NaN) / 100), sol, v.ok === false ? 'não atende' : 'atende'];
  }), [4, 1.2, 1.4, 1.6, 1.6, 2.4, 1.6]);
  if (vergas.length) B.push(p(`Vergas em alvenaria armada: flexão com f_d da alvenaria grauteada e A_s ≥ A_s,mín; cisalhamento com f_vk = 0,35 + 17,5·ρ ≤ 0,7 MPa, e, nas vergas de 2 ou mais fiadas, estribos de um ramo nos furos com V_s = 0,75·f_yd·(A_sw/s)·d ≥ V_d − f_vd·b·d, V_s ≤ 0,4·b·d·√f_pk/γ_m, s ≤ 0,5·d e taxa mínima de 0,07 % a 0,14 %·b conforme o f_gk (NBR 16868-1, 11.4.3)${P.vigasParede === false ? '' : '; a verga com vão efetivo/altura < 3 é viga-parede (NBR 16868-1, 11.3.6): braço z = 2/3·h, sem passar de 0,7 do vão livre, compressão no topo com bloco retangular de profundidade ≤ 2·(d − z) e armadura mínima de viga alta de 0,10 %·b·d (12.2); as juntas horizontais a partir da face inferior da verga, até min(0,5·d; 0,5·ℓ_ef), recebem duas barras de até 6,3 mm com área de pelo menos 0,04 % de t × altura da fiada cada, indicadas na modulação das paredes. O mesmo vale para a faixa sobre a abertura que resiste ao vento'}; apoio mínimo de ${fmt(S.config.apoio ?? 20)} cm de cada lado do vão.`));
  const contras = alv?.contra ?? [];
  tabela(['Contraverga', 'Comprimento (m)', 'Situação'], contras.map(c => [pre(c.floor) + c.name, f2(c.comp), c.ok === false ? 'não atende' : 'atende']), [5, 2, 2]);
  // apoios de vigas aéreas (coxins): NBR 16868-1, 11.2.4
  const coxins = alv?.coxins ?? [];
  if (coxins.length) {
    B.push(p(coxins.some(c => c.k != null)
      ? 'Apoios de vigas aéreas sobre coxins grauteados (NBR 16868-1, 11.2.4): σ_d, a tensão de contato somada à tensão já aplicada à parede, ≤ 1,2·k·f_pk*/γ_m, com k = √(A2/A1) ≤ 2,0 quando a tensão de contato é pelo menos 80 % de σ_d; A2 cresce ao longo da parede até o espraiamento a 45° na altura do coxim, o comprimento grauteado e a ponta da parede ou a abertura.'
      : 'Apoios de vigas aéreas sobre coxins grauteados: tensão de contato ≤ 1,2·f_pk*/γ_m.'));
    tabela(['Viga', 'Parede', 'R_d (kN)', 'σ_d (MPa)', 'k', 'Limite (MPa)', 'Situação'], coxins.map(c => [c.floor && multi ? `${c.floor} · ${c.beam}` : c.beam, c.line, f2(c.Rd), fmt(c.sd, 3), c.k != null ? f2(c.k) : '1', fmt(c.lim, 3), c.ok ? 'atende' : 'não atende']), [2, 1.6, 1.4, 1.4, 1, 1.6, 1.6]);
  }

  // 8 lajes
  h1('8 LAJES');
  const lajes = (conc?.slabs ?? []).filter(r => r.dirs);
  if (!lajes.length) B.push(p('Sem lajes calculadas pelo programa.'));
  for (const r of lajes) {
    const tipo = r.tipo === 'macica' ? 'maciça' : r.tipo === 'tre1' ? 'treliçada unidirecional' : r.tipo === 'tre2' ? 'treliçada bidirecional' : r.tipo;
    h2(`${pre(r.p.f)}${r.p.name} — ${tipo}, h = ${fmt(r.h)} cm, ${f2(r.p.Lx / 100)} × ${f2(r.p.Ly / 100)} m`);
    B.push(...memos(r.memo), ...itensDeChecks(r.checks));
  }

  // 9 vigas
  h1('9 VIGAS, VERGAS DE CONCRETO E CINTAS');
  type ComMemoria = {memo: string[]; checks: Check[]};
  const vigas: [string, ComMemoria][] = [...(conc?.beams ?? []).map(v => [`${pre(v.floor)}${v.name} — viga aérea ${fmt(v.spec?.b)}×${fmt(v.spec?.h)} cm`, v] as [string, ComMemoria]),
    ...(conc?.vergas ?? []).map(v => [`${pre(v.floor)}${v.name} — verga de concreto`, v] as [string, ComMemoria]),
    ...(conc?.cintas ?? []).map(c => [`${pre(c.floor)}${c.name} — ${c.tipo === 'resp' ? 'viga de respaldo' : 'viga intermediária'} ${fmt(c.b)}×${fmt(c.h)} cm`, c] as [string, ComMemoria])];
  if (!vigas.length) B.push(p('Sem vigas de concreto no projeto.'));
  for (const [t, v] of vigas) { h2(t); B.push(...memos(v.memo), ...itensDeChecks(v.checks)); }

  // 10 escadas
  h1('10 ESCADAS');
  const esc = conc?.stairs ?? [];
  if (!esc.length) B.push(p('Sem escadas no projeto.'));
  for (const r of esc) { h2(`${pre(r.rec.f)}${r.name} — laje inclinada h = ${fmt(r.h)} cm`); B.push(...memos(r.memo), ...itensDeChecks(r.checks)); }

  // 11 fundação
  h1('11 FUNDAÇÃO');
  if (!fund) B.push(p('Fundação não calculada pelo programa.'));
  else {
    const tipoF = ({estaca: 'estacas com blocos de coroamento e vigas baldrame', sapata: 'sapatas', radier: 'radier', corrida: 'sapatas corridas'} as Record<string, string>)[Fp.tipo as string] ?? String(Fp.tipo ?? '—');
    B.push(p(`Solução: ${(Fp.els?.radiers?.length ? 'radier' : tipoF)}. Tensão admissível do solo adotada σ_adm = ${fmt(Fp.sigma ?? 150)} kPa${Fp.spt ? ', com base na sondagem SPT informada' : ' (sem sondagem informada: confirmar por investigação do solo, NBR 6122 e NBR 8036)'}.`));
    const els: [string, ComMemoria][] = [
      ...(fund.radiers ?? []).map(r => [`Radier ${r.name}`, r] as [string, ComMemoria]), ...(fund.blocks ?? []).map(b => [`Bloco ${b.name}`, b] as [string, ComMemoria]),
      ...(fund.sapatas ?? []).map(s => [`Sapata ${s.name}`, s] as [string, ComMemoria]), ...(fund.beams ?? []).map(b => [`Viga baldrame ${b.name}`, b] as [string, ComMemoria])];
    for (const [t, x] of els) { h2(t); B.push(...memos(x.memo), ...itensDeChecks(x.checks)); }
    const w = [...(fund.warn ?? []), ...avisosPlacasRadier(Fp.els?.radiers ?? [])];
    if (w.length) { h2('Observações da fundação'); for (const x of w) B.push(p(`• ${x}`, 'item')); }
  }

  // 12 conclusão
  h1('12 CONCLUSÃO E RESPONSABILIDADE TÉCNICA');
  const todos: {el: string; cs: Check[]; ok?: boolean}[] = [
    ...niveis.flatMap(L => (L.rows ?? []).map(r => ({el: `${L.name} · ${r.p.name}`, cs: r.checks, ok: r.ok}))),
    ...lajes.map(r => ({el: pre(r.p.f) + r.p.name, cs: r.checks})), ...vigas.map(([t, v]) => ({el: t.split(' — ')[0]!, cs: v.checks ?? []})),
    ...esc.map(r => ({el: pre(r.rec.f) + r.name, cs: r.checks})),
    ...(fund ? [...(fund.radiers ?? []), ...(fund.blocks ?? []), ...(fund.sapatas ?? []), ...(fund.beams ?? [])].map(x => ({el: x.name, cs: x.checks ?? [], ok: x.ok})) : [])
  ];
  const falhas = todos.filter(x => x.ok === false || x.cs.some(c => !c.ok));
  B.push(p(falhas.length ? `${falhas.length} elemento(s) não atendem a todas as verificações e precisam de revisão antes da emissão final:` : `Todos os ${todos.length} elementos verificados atendem às verificações do programa para as ações e os materiais adotados.`));
  for (const x of falhas) B.push(p(`• ${x.el}: ${x.cs.filter(c => !c.ok).map(c => c.k).join(', ') || 'não atende'}`, 'item'));
  const avisos = [...(alv?.warnings ?? []), ...(conc?.warn ?? [])];
  if (avisos.length) { h2('Avisos do cálculo'); for (const a of avisos) B.push(p(`• ${a}`, 'item')); }
  B.push(p('As resistências dos materiais adotadas devem ser comprovadas no controle tecnológico da obra (NBR 16868-2 e NBR 12655). Qualquer alteração de arquitetura, uso ou cargas exige a revisão deste dimensionamento.'));
  B.push(p(AVISO_RESPONSABILIDADE));
  B.push(p(''), p(''), p('_______________________________________________'));
  B.push(p([{t: M.responsavel || 'Responsável técnico', b: true}]), p(M.registro || 'CREA/CAU nº'), p(D.data || ''));
  return {titulo: `Memorial de cálculo - ${D.obra || 'HXF Alvenaria'}`, rodape: `${D.obra || 'Memorial de cálculo'} - rev. ${D.revisao || '0'} - HXF Alvenaria ${CALC_VERSION}`, blocos: B};
}

/** arquivo .docx do memorial de cálculo */
export const docxMemorial = (E: EntradaEntregaveis, D: DadosProjeto, M: Pick<ModeloExportacao, 'empresa' | 'responsavel' | 'registro'>): Uint8Array =>
  escreverDocx(memorialDeCalculo(E, D, M));
