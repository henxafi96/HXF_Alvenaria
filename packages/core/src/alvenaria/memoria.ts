/**
 * Memória de cálculo didática de um trecho de parede (pedido do dono, 23/11/2026): para cada verificação, o que se
 * verifica e por quê, a fórmula, a conta com os números do trecho, o resultado e a conclusão. Não calcula nada novo:
 * só reorganiza o que o motor (motor/alvenaria.ts, calcStructure) já guardou no trecho, e confere que as contas
 * mostradas reproduzem os valores guardados (se não reproduzem, mostra só o resultado).
 *
 * Referências: NBR 16868-1:2020 — f_k = 0,7·f_pk, R = 1 − (λ/40)³ (compressão simples), flexocompressão com K = 1,5
 * (11.5.2), tração na flexão com f_td = f_tk/γ_m, cisalhamento f_vd = f_vk/γ_m, armadura mínima do 12.2.
 * Textos com a notação X_y (índice em subscrito na interface).
 */
import {fmt} from '../unidades';
import type {LinhaVerif, NivelResultado, ResultadoAlvenaria} from '../motor/alvenaria';

export type EstadoMemoria = 'ok' | 'arm' | 'nok' | 'info';
export interface PassoMemoria {
  /** o que o passo calcula, em palavras */ rotulo: string;
  /** fórmula com os símbolos */ formula?: string;
  /** a mesma fórmula com os números do trecho */ conta?: string;
  /** resultado com unidade */ resultado: string;
}
export interface SecaoMemoria {
  titulo: string; norma?: string;
  /** o que a seção verifica e por quê, em uma ou duas frases */ explicacao: string;
  passos: PassoMemoria[];
  conclusao?: {estado: EstadoMemoria; texto: string};
}
export interface MemoriaTrecho {
  titulo: string;
  resumo: {estado: EstadoMemoria; texto: string};
  dados: {rotulo: string; valor: string}[];
  secoes: SecaoMemoria[];
}

const f2 = (v: number) => fmt(v, 2), f3 = (v: number) => fmt(v, 3);
/** confere a conta exibida contra o valor do motor (tolerância relativa) */
const confere = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

/**
 * Monta a memória do trecho r no nível L. eco: tijolo ecológico (resistência informada, sem tabela de f_bk).
 */
export function memoriaTrecho(r: LinhaVerif, L: NivelResultado, R: ResultadoAlvenaria, eco = false): MemoriaTrecho {
  const p = r.p, t = p.t, tcm = t * 100, P = R.P;
  const coef = R.coef, gG = coef?.gG ?? 1.4, gQ = coef?.gQ ?? 1.4, nbr = P.combinacoesNbr !== false && !!coef;
  const gm = r.gmW ?? 2.0, Rr = r.R ?? 1, lam = r.lam ?? 0, h = r.h ?? 0, he = r.he ?? h;
  const nG = r.nG ?? 0, nQ = r.nQ ?? 0, sd = (r as {sd?: number}).sd ?? 0;
  const secoes: SecaoMemoria[] = [];

  // 1. cargas na base do trecho
  const LmGrupo = nG && Math.abs(nG - r.NG / p.L) > 1e-6;
  secoes.push({
    titulo: 'Cargas na base do trecho',
    explicacao: `Lajes, paredes e vigas acima descarregam neste trecho. As cargas somadas até a base de ${L.name} são divididas pelo comprimento para dar a carga por metro de parede${P.grupos && LmGrupo ? `; no grupo ${p.group?.name ?? ''} a carga é uniformizada entre as paredes amarradas (Bastos 11.4.2)` : ''}.`,
    passos: [
      {rotulo: 'Permanente acumulada', resultado: `G = ${f2(r.NG)} kN`},
      {rotulo: 'Acidental acumulada', resultado: `Q = ${f2(r.NQ)} kN`},
      LmGrupo
        ? {rotulo: 'Por metro, média do grupo', resultado: `n_g = ${f2(nG)} kN/m; n_q = ${f2(nQ)} kN/m`}
        : {rotulo: 'Por metro de parede', formula: 'n = G/L', conta: `n_g = ${f2(r.NG)}/${f2(p.L)}; n_q = ${f2(r.NQ)}/${f2(p.L)}`, resultado: `n_g = ${f2(nG)} kN/m; n_q = ${f2(nQ)} kN/m`}
    ]
  });

  // 2. esbeltez
  const lamMax = /≤ 30/.test(r.checks.find(c => c.k === 'esbeltez')?.txt ?? '') ? 30 : 24;
  const cEsb = r.checks.find(c => c.k === 'esbeltez');
  secoes.push({
    titulo: 'Esbeltez', norma: 'NBR 16868-1, 9.4',
    explicacao: 'Quanto mais alta e fina a parede, maior o risco de flambagem. A esbeltez λ compara a altura efetiva com a espessura e reduz a resistência pelo fator R.',
    passos: [
      he < h - 1e-9
        ? {rotulo: 'Altura efetiva (travada nas duas pontas)', formula: 'h_ef = 0,7·√(h·ℓ)', conta: `0,7·√(${f2(h * 100)}·${f2(p.L * 100)})`, resultado: `h_ef = ${f2(he * 100)} cm`}
        : {rotulo: 'Altura efetiva (entre lajes)', resultado: `h_ef = h = ${f2(h * 100)} cm`},
      {rotulo: 'Esbeltez', formula: 'λ = h_ef/t', conta: `${f2(he * 100)}/${f2(tcm)}`, resultado: `λ = ${f2(lam)} (limite ${lamMax})`},
      {rotulo: 'Redutor da resistência', formula: 'R = 1 − (λ/40)³', conta: `1 − (${f2(lam)}/40)³`, resultado: `R = ${f3(Rr)}`}
    ],
    conclusao: cEsb ? {estado: cEsb.ok ? (cEsb.arm ? 'arm' : 'ok') : 'nok', texto: cEsb.ok ? (cEsb.arm ? `λ entre 24 e 30: alvenaria armada (${r.armEsbeltez?.barra ?? r.foraBar ?? 'armadura mínima'})` : `λ = ${f2(lam)} ≤ ${lamMax}`) : `λ = ${f2(lam)} > ${lamMax}: aumentar a espessura ou travar a parede`} : undefined
  });

  // 3. compressão simples
  const Nd = nbr ? gG * nG + gQ * nQ : Math.max(gG, gQ) * (nG + nQ);
  const contaNd = confere(Nd / t / 1000, sd);
  const fpk1 = sd * gm / (0.7 * Rr);
  secoes.push({
    titulo: 'Compressão simples', norma: 'NBR 16868-1, 11.2',
    explicacao: 'A carga vertical de cálculo dividida pela espessura dá a tensão na parede. A resistência do prisma, reduzida pela esbeltez e pelo coeficiente γ_m, precisa ser maior que essa tensão.',
    passos: [
      contaNd
        ? {rotulo: 'Carga de cálculo por metro', formula: nbr ? 'N_d = γ_g·n_g + γ_q·n_q' : 'N_d = 1,4·(n_g + n_q)', conta: nbr ? `${f2(gG)}·${f2(nG)} + ${f2(gQ)}·${f2(nQ)}` : `${f2(Math.max(gG, gQ))}·(${f2(nG)} + ${f2(nQ)})`, resultado: `N_d = ${f2(Nd)} kN/m`}
        : {rotulo: 'Carga de cálculo por metro (combinação última)', resultado: `N_d = ${f2(sd * t * 1000)} kN/m`},
      {rotulo: 'Tensão de cálculo', formula: 'σ_d = N_d/t', conta: `${f2(sd * t * 1000)}/(${f2(t)}·1000)`, resultado: `σ_d = ${f3(sd)} MPa`},
      {rotulo: 'Prisma necessário', formula: 'f_pk ≥ σ_d·γ_m/(0,7·R)', conta: `${f3(sd)}·${gm.toFixed(1).replace('.', ',')}/(0,7·${f3(Rr)})`, resultado: `f_pk ≥ ${f3(fpk1)} MPa`}
    ]
  });

  // 4. vento fora do plano
  const fpks: {fonte: string; v: number}[] = [{fonte: 'compressão simples', v: fpk1}];
  if (r.fora) {
    const F = r.fora, W = t * t / 6, K = 1.5;
    const tens = (gQ * F.Mk / W - 0.9 * nG / t) / 1000, contaT = confere(tens, F.tens, 1e-6);
    const fpk2 = F.sc * gm / 0.7;
    fpks.push({fonte: 'flexocompressão (vento fora do plano)', v: fpk2});
    const arm = F.tens > F.ftd;
    secoes.push({
      titulo: 'Vento fora do plano', norma: 'NBR 16868-1, 11.5',
      explicacao: 'O vento empurra a parede de fora perpendicularmente ao seu plano. Toma-se uma faixa de 1 m, apoiada na laje de baixo e na de cima, que flete como uma viga. Se a face tracionada passar da resistência à tração da alvenaria, a parede precisa de armadura vertical.',
      passos: [
        {rotulo: 'Pressão do vento na parede', resultado: `w = ${f3(F.w)} kN/m²`},
        {rotulo: 'Momento na faixa de 1 m', formula: 'M_k = w·h²/8', conta: `${f3(F.w)}·${f2(h)}²/8`, resultado: `M_k = ${f3(F.Mk)} kN·m/m`},
        {rotulo: 'Módulo resistente da faixa', formula: 'W = t²/6', conta: `${f2(t)}²/6`, resultado: `W = ${fmt(W * 1e3, 3)}·10⁻³ m³/m`},
        contaT
          ? {rotulo: 'Tração na face (peso próprio favorável, 0,9·n_g)', formula: 'σ_t = γ_q·M_k/W − 0,9·n_g/t', conta: `(${f2(gQ)}·${f3(F.Mk)}/${fmt(W * 1e3, 3)}·10⁻³ − 0,9·${f2(nG)}/${f2(t)})/1000`, resultado: `σ_t = ${f3(F.tens)} MPa`}
          : {rotulo: 'Tração na face', resultado: `σ_t = ${f3(F.tens)} MPa`},
        {rotulo: 'Resistência à tração de cálculo', formula: 'f_td = f_tk/γ_m', resultado: `f_td = ${f3(F.ftd)} MPa`},
        ...(arm && F.AsNec != null ? [{rotulo: 'Armadura necessária (f_s = 0,5·f_yd, com 2ª ordem)', resultado: `A_s,nec = ${f3(F.AsNec)} cm²/m`},
          {rotulo: 'Armadura a dispor (mínima 0,10 %·t ou 1,4·A_s,nec, 12.2)', resultado: `A_s = ${f3(F.AsM)} cm²/m`}] : []),
        {rotulo: 'Flexocompressão: compressão somada ao momento do vento (K = 1,5)', formula: 'σ = N_d/(t·R) + M_d/(W·K); f_pk ≥ σ·γ_m/0,7', conta: `σ = ${f3(F.sc)} MPa; ${f3(F.sc)}·${gm.toFixed(1).replace('.', ',')}/0,7`, resultado: `f_pk ≥ ${f3(fpk2)} MPa`}
      ],
      conclusao: arm ? {estado: 'arm', texto: `σ_t = ${f3(F.tens)} > f_td = ${f3(F.ftd)} MPa → armar ${r.foraBar ?? ''}`.trim()} : {estado: 'ok', texto: `σ_t = ${f3(F.tens)} ≤ f_td = ${f3(F.ftd)} MPa: não precisa de armadura`}
    });
  }

  // 5. contraventamento (vento no plano)
  if (r.plano) {
    const Pl = r.plano, fpk3 = Pl.sc * gm / 0.7;
    fpks.push({fonte: 'flexocompressão no plano (contraventamento)', v: fpk3});
    const cCis = r.checks.find(c => c.k === 'cisalhamento'), cTr = r.checks.find(c => c.k === 'tração no plano');
    secoes.push({
      titulo: 'Contraventamento (vento no plano da parede)', norma: 'NBR 16868-1, 11.4 e 11.5',
      explicacao: `As paredes paralelas ao vento funcionam como pilares-parede que levam a força horizontal até a fundação. Cada trecho recebe uma parcela proporcional à sua rigidez${p.lat ? ` (direção ${String(p.lat.dir).toUpperCase()}: ${f2(p.lat.share * 100)} % da rigidez do nível)` : ''}${Pl.portico ? ', calculada no pórtico equivalente' : ''}.`,
      passos: [
        {rotulo: 'Esforços no trecho', resultado: `V_k = ${f2(Pl.V)} kN; M_k = ${f2(Pl.M)} kN·m`},
        {rotulo: 'Cisalhamento', formula: 'τ_vd ≤ f_vd = f_vk/γ_m', resultado: `τ_vd = ${f3(Pl.tau)} MPa; f_vd = ${f3(Pl.fvd)} MPa`},
        {rotulo: 'Flexocompressão no plano', formula: 'f_pk ≥ σ·γ_m/0,7', conta: `σ = ${f3(Pl.sc)} MPa; ${f3(Pl.sc)}·${gm.toFixed(1).replace('.', ',')}/0,7`, resultado: `f_pk ≥ ${f3(fpk3)} MPa`},
        {rotulo: 'Tração na ponta do trecho', resultado: `σ_t = ${f3(Pl.st)} MPa; f_td = ${f3(Pl.ftd)} MPa${Pl.As ? ` → A_s = ${f2(Pl.As)} cm² em cada ponta` : ''}`}
      ],
      conclusao: (cCis && !cCis.ok) || (cTr && !cTr.ok) ? {estado: 'nok', texto: [cCis, cTr].filter(c => c && !c.ok).map(c => c!.txt).join('; ')}
        : (cCis?.arm || cTr?.arm) ? {estado: 'arm', texto: [cCis, cTr].filter(c => c?.arm).map(c => c!.txt).join('; ')}
        : {estado: 'ok', texto: 'cisalhamento e tração no plano atendem sem armadura'}
    });
  }

  // 6. resistência adotada
  const gov = fpks.reduce((a, b) => (b.v > a.v ? b : a));
  const cComp = r.checks.find(c => c.k === 'compressão');
  const nivelFbk = L.fbkReq;
  secoes.push({
    titulo: eco ? 'Resistência do tijolo' : 'Resistência do bloco',
    explicacao: `Vale o maior prisma pedido pelas verificações acima (aqui, a ${gov.fonte}). ${eco ? 'Ele é comparado com a resistência informada do tijolo.' : 'Pela Tabela 3.2 do manual (NBR 16868-1) ele dá o f_bk mínimo do bloco; o nível adota o maior f_bk entre todos os trechos.'}`,
    passos: [
      ...fpks.map(x => ({rotulo: x.fonte, resultado: `f_pk ≥ ${f3(x.v)} MPa`})),
      {rotulo: 'Prisma necessário (o maior)', resultado: `f_pk,nec = ${f3(r.fpkReq ?? gov.v)} MPa`},
      ...(eco ? [] : [{rotulo: 'Bloco mínimo para este trecho', resultado: `f_bk ≥ ${r.fbk ?? '> 24'} MPa`},
        {rotulo: `Adotado no nível ${L.name}`, resultado: `f_bk = ${nivelFbk ?? '—'} MPa${r.graute ? ` com graute ${r.graute === 1 ? 'em todos os furos' : 'a cada dois furos'}` : ''}`}])
    ],
    conclusao: cComp ? {estado: cComp.ok ? 'ok' : 'nok', texto: cComp.txt} : undefined
  });

  // resumo
  const falhas = r.checks.filter(c => !c.ok), armar = r.checks.filter(c => c.ok && c.arm);
  const resumo: MemoriaTrecho['resumo'] = falhas.length
    ? {estado: 'nok', texto: `Não atende: ${falhas.map(c => c.k).join(', ')}.`}
    : armar.length
      ? {estado: 'arm', texto: `Atende com armadura — ${armar.map(c => c.k.replace(/^tração \(vento fora do plano\)$/, 'tração pelo vento fora do plano')).join('; ')}${r.foraBar ? `: ${r.foraBar}` : ''}.`}
      : {estado: 'ok', texto: 'Atende sem armadura de cálculo.'};
  return {
    titulo: `${p.name}${p.ext ? ' (parede externa)' : ''}`,
    resumo,
    dados: [
      {rotulo: 'Posição', valor: `${f2(p.a)} a ${f2(p.b)} cm do eixo`},
      {rotulo: 'Comprimento', valor: `L = ${f2(p.L)} m`},
      {rotulo: 'Espessura', valor: `t = ${f2(tcm)} cm`},
      {rotulo: 'Altura', valor: `h = ${f2(h * 100)} cm`},
      ...(p.group ? [{rotulo: 'Grupo', valor: p.group.name}] : []),
      {rotulo: 'γ_m', valor: gm.toFixed(1).replace('.', ',')}
    ],
    secoes
  };
}
