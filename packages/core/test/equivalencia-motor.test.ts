// Equivalência dos módulos do motor já convertidos para TypeScript com o motor original congelado (v0.11.0).
import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {legado} from './legado/carregar';
import * as N0 from '../src/motor/index';
/**
 * Motor novo sem as alturas comerciais do bloco J (config.jotas, decisão do dono de 12/11/2026): escolha do J por
 * altura e o J 19/9 no lugar da fiada de compensação são mudanças intencionais, testadas em paginacao-jotas.test.ts;
 * sem elas o resultado continua idêntico ao do original.
 */
/**
 * Cisalhamento armado (S.calc.cisalhamentoArmado, PR do lote 1 do plano Bastos, 22/11/2026): estribos nas vergas de
 * 2 fiadas, A_s maior na verga de 1 fiada no lugar de subir para 2, e armadura horizontal nas paredes de
 * contraventamento são mudanças intencionais, testadas em bastos-exemplos.test.ts e cisalhamento-motor.test.ts; com a
 * chave desligada o resultado continua idêntico ao do original. O mesmo para os avisos de disposições construtivas
 * (S.calc.avisosConstrutivos, lote 2: juntas de controle e de dilatação e detalhamento da seção 12 da NBR 16868-1) e para
 * a flexocompressão (S.calc.flexoArmada, lote 3: K·R, f_s = 0,5·f_yd, 2ª ordem e armadura mínima de parede armada) e as
 * abas do contraventamento (S.calc.abasContraventamento, lote 3) os coxins (S.calc.concentradaNbr, lote 4) a altura efetiva
 * com travamento lateral (S.calc.alturaEfetivaLateral, lote 4) as combinações (S.calc.combinacoesNbr, lote 4) e o pórtico
 * equivalente (S.calc.porticos, lote 4).
 */
const N: typeof N0 = {...N0,
  calcStructure: ((S: any, RES: any) => { const r: any = N0.calcStructure({...S, calc: {...(S.calc || {}), cisalhamentoArmado: false, avisosConstrutivos: false, flexoArmada: false, abasContraventamento: false, concentradaNbr: false, alturaEfetivaLateral: false, esbeltezArmada: false, combinacoesNbr: false, porticos: false, vigasParede: false, s2Nbr2023: false, gruposNbr: false, pesoGraute: false}}, RES); if (r?.P) { delete r.P.gruposNbr; delete r.P.pesoGraute; delete r.P.vigasParede; delete r.P.s2Nbr2023; delete r.P.cisalhamentoArmado; delete r.P.avisosConstrutivos; delete r.P.flexoArmada; delete r.P.abasContraventamento; delete r.P.concentradaNbr; delete r.P.alturaEfetivaLateral; delete r.P.esbeltezArmada; delete r.P.combinacoesNbr; delete r.P.porticos; } for (const p of r?.panels ?? []) delete p.secao; for (const L of r?.levels ?? []) for (const x of L.rows ?? []) delete x.fpkReqG; for (const v of r?.vergas ?? []) for (const t of [v.rec, ...(v.trial ?? []), ...(v.trialConc ?? [])]) if (t) { delete t.qG; delete t.qQ; } return r; }) as typeof N0.calcStructure,
  migrate: (S: any) => { const r = N0.migrate(S); if (r?.config) { delete r.config.jotas; delete r.config.pilEncontro; delete r.config.vergaVao2; delete r.config.amarracaoT; delete r.config.barrasForaDosVaos; } return r; },
  // regras do tijolo ecológico do manual de referência (23/11/2026): desligadas para reproduzir a 0.11.0
  defaultConfig: (f?: string) => { const c = N0.defaultConfig(f); delete c.jotas; delete c.pilEncontro; delete c.vergaVao2; delete c.amarracaoT; delete c.barrasForaDosVaos; return c; }};
const O = legado();
it('motor/norma.ts ≡ norma.js 0.11.0', () => {
  let n = 0;
  for (const fck of [20, 25, 30, 40, 50]) { const M = O.mat({fck, fyk: 500});
    for (const phi of [5, 6.3, 8, 10, 12.5, 16, 20, 25]) {
      for (const [a, b] of [[1, 1], [2, 3], [0.2, 5], [3, 2]]) { expect((N as any).lbNec(phi, M, a, b, true)).toEqual(O.lbNec(phi, M, a, b, true)); expect((N as any).lbNec(phi, M, a, b, false, false)).toEqual(O.lbNec(phi, M, a, b, false, false)); for (const p of [10, 25, 33, 50, 100]) expect((N as any).l0t(phi, M, a, b, p)).toBe(O.l0t(phi, M, a, b, p)); n++; }
      for (const len of [500, 1300, 2500, 4000]) expect((N as any).withSplices(len, phi, M)).toEqual(O.withSplices(len, phi, M));
      for (const Ms of [0, 500, 2500, 9000]) for (const sec of [{b: 20, h: 45, d: 41, As: 3, phi, n: 3}, {b: 100, h: 10, d: 7.5, As: 2.5, phi, s: 15}, {b: 9, h: 16, d: 14, As: 0.8, phi, n: 2, bc: 42}]) {
        for (const caa of ['I', 'II', 'IV', undefined]) expect((N as any).crackCheck(Ms, sec, M, {caa})).toEqual(O.crackCheck(Ms, sec, M, {caa}));
      }
    }
  }
  for (const [b, h] of [[14, 40], [20, 70], [20, 120], [30, 200]]) expect((N as any).skin(b, h)).toEqual(O.skin(b, h));
  const rows = [O.barRow('V1', 1, 10, 3, 455), O.barRow('V1', 2, 5, 20, 100), O.barRow('L1', 'N1', 6.3, 12.4, 300, 'x')];
  expect((N as any).steelSummary(rows.map((r: any) => ({...r})), 0.1)).toEqual(O.steelSummary(rows, 0.1));
  for (const u of ['gar', 'res', '', undefined]) for (const g of ['res', 'com', 'gar', 'xx']) expect((N as any).psiOf(u, {grupo: g})).toEqual(O.psiOf(u, {grupo: g}));
  expect((N as any).combTxt(O.psiOf('', {grupo: 'com'}))).toBe(O.combTxt(O.psiOf('', {grupo: 'com'})));
  expect(n).toBeGreaterThan(100);
});

/** projeção estável de um resultado: sem as referências de volta aos dados de entrada (pavimento, parede, laje…) */
const REFS = new Set(['f', 'floor', 'br', 'v', 'l', 'cb', 'rec', 'st', 'sl', 'nb', 'spec', 'b', 'p', 'group', 'sb', 'bm', 'beam', 's', 'F', 'o']);
function plano(x: unknown): unknown {
  const vistos = new WeakSet<object>();
  const ir = (o: any, chave = ''): any => {
    if (typeof o === 'function') return '[função]';
    if (o === null || typeof o !== 'object') return typeof o === 'number' && !Number.isFinite(o) ? String(o) : o;
    if (o instanceof Map || o instanceof Set) return ir([...o.values()]);
    if (REFS.has(chave) && chave !== '') return o.id ?? o.name ?? o.label ?? '[ref]';
    if (vistos.has(o)) return '[ciclo]';
    vistos.add(o);
    if (Array.isArray(o) || ArrayBuffer.isView(o)) return Array.from(o as any, (e: any) => ir(e));
    return Object.fromEntries(Object.keys(o).sort().map(k => [k, ir(o[k], k)]));
  };
  return ir(x);
}
/** primeira diferença entre duas projeções, com o caminho */
function diferenca(a: any, b: any, cam = '$'): string | null {
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) return `${cam}: ${JSON.stringify(a)?.slice(0, 80)} ≠ ${JSON.stringify(b)?.slice(0, 80)}`;
  if (a === null || typeof a !== 'object') return Object.is(a, b) ? null : `${cam}: ${a} ≠ ${b}`;
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of ks) { if (!(k in a) || !(k in b)) return `${cam}.${k}: presente só em ${k in a ? 'novo' : 'original'}`; const d = diferenca(a[k], b[k], `${cam}.${k}`); if (d) return d; }
  return null;
}

describe('motor/concreto.ts ≡ conc.js 0.11.0', () => {
  const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8'));
  const pipeline = (E: any, S0: any) => {
    const S = E.migrate(JSON.parse(JSON.stringify(S0))), RES: any = {};
    for (const f of S.floors) RES[f.id] = E.paginate(E.floorView(S, f));
    return {S, RES, C: E.calcStructure(S, RES)};
  };
  // variantes: cada tipo de laje, e concreto/agressividade diferentes
  const variantes: [string, (S: any) => void][] = [
    ['original', () => {}],
    ...['macica', 'tre1', 'tre2', 'prelaje', 'alveolar'].map(t => [`lajes ${t}`, (S: any) => { for (const f of S.floors) for (const s of f.slabs) { s.tipo = t; if (t === 'alveolar') { s.esp = 15; s.capAdm = 4; } if (t.startsWith('tre')) s.esp = 16; } }] as [string, (S: any) => void]),
    ['C40, CAA III, comercial, sem continuidade', (S: any) => { S.conc = {fck: 40, caa: 'III', grupo: 'com', contMacica: false, cLaje: 3.5, cViga: 4}; }],
    ['C20, cobrimento abaixo do mínimo', (S: any) => { S.conc = {fck: 20, caa: 'IV', cLaje: 2, cViga: 2.5}; }]
  ];
  for (const nome of ['casa-29', 'sobrado-blc39', 'escada-patamar']) for (const [v, mod] of variantes) {
    it(`${nome} · ${v}`, () => {
      const S0 = fx(nome); mod(S0);
      const a = pipeline(O, S0), b = pipeline(O, S0);
      b.S.conc = {...(b.S.conc || {}), nbr2026: false};   // critérios da NBR 6118:2026 desligados (conferência de 23/11/2026)
      const rn: any = (N as any).concAll(b.S, b.RES, b.C); delete rn.Pc.nbr2026;
      expect(diferenca(plano(rn), plano(O.concAll(a.S, a.RES, a.C)))).toBeNull();
    });
  }
  it('vigas biapoiadas com cargas pontuais, várias seções', () => {
    let n = 0;
    for (const fck of [20, 30, 50]) for (const [b, h] of [[12, 30], [14, 40], [19, 60], [20, 80]]) for (const L of [250, 400, 700]) for (const P of [0, 20, 60]) {
      const spec = {name: 'V', L, b, h, wg: 0.08, wq: 0.03, wSelf: 0.02, pts: P ? [{a: L / 3, G: P, Q: P / 3}, {a: 0.8 * L, G: P / 2, Q: 0}] : [], hasWalls: P > 20, apoio: 14};
      const Pc = {fck, fyk: 500, caa: 'II', grupo: 'res', cLaje: 2.5, cViga: 3, alphaF: 1.32, contMacica: true};
      expect(diferenca(plano((N as any).designRCBeam(JSON.parse(JSON.stringify(spec)), Pc, O.mat(Pc))), plano(O.designRCBeam(spec, Pc, O.mat(Pc))))).toBeNull(); n++;
    }
    expect(n).toBe(108);
  });
});

describe('motor/alvenaria.ts ≡ calc.js 0.11.0', () => {
  const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8'));
  const rodar = (E: any, S0: any) => {
    const S = E.migrate(JSON.parse(JSON.stringify(S0))), RES: any = {};
    for (const f of S.floors) RES[f.id] = E.paginate(E.floorView(S, f));
    return E.calcStructure(S, RES);
  };
  const calc = (c: object) => (S: any) => { S.calc = {...(S.calc || {}), ...c}; };
  const variantes: [string, (S: any) => void][] = [
    ['padrão', () => {}],
    ['sem vento, sem desaprumo', calc({vento: false, desaprumo: false})],
    ['sem grupos', calc({grupos: false})],
    ['vento forte, categoria I, classe C, cp 1,5', calc({V0: 50, cat: 'I', classe: 'C', cp: 1.5, Ca: 1.4})],
    ['argamassa fixa faixa 0, lateral', calc({arg: 0, argLateral: true})],
    ['treliça, contraverga invertida, arco', calc({armPref: 'trelica', contraMode: 'invertida', arco: true})],
    ['sem graute para compressão, fbk mínimo 8', calc({grautComp: false, fbkMin: 8})],
    ['cargas altas', calc({qUso: 5, gRev: 3, pPar: 3.2, vergaMax: 3})],
    ['f_bk e prisma fixados no térreo', (S: any) => { const f = S.floors[0]; S.calc = {...(S.calc || {}), matLv: {[f.id + '#0']: {fbk: 6, fpk: 5, fgk: 25}}}; }],
    ['três pavimentos tipo', (S: any) => { S.floors[S.floors.length - 1].repeat = 3; }]
  ];
  for (const nome of ['casa-29', 'sobrado-blc39', 'escada-patamar', 'eco-125']) for (const [v, mod] of variantes) {
    it(`${nome} · ${v}`, () => {
      const S0 = fx(nome); mod(S0);
      const a = rodar(O, S0), b = rodar(N, S0);
      expect(diferenca(plano(b), plano(a))).toBeNull();
      for (let i = 1; i <= a.levels.length; i++) { expect(b.fbkAt(i)).toBe(a.fbkAt(i)); expect(b.fpkAt(i)).toBe(a.fpkAt(i)); }
    });
  }
});

describe('motor/fundacoes.ts ≡ fund.js 0.11.0', () => {
  const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8'));
  const base = (E: any, S0: any) => {
    const S = E.migrate(JSON.parse(JSON.stringify(S0))), RES: any = {};
    for (const f of S.floors) RES[f.id] = E.paginate(E.floorView(S, f));
    return {S, RES, C: E.calcStructure(S, RES)};
  };
  const semIds = (els: any) => JSON.parse(JSON.stringify(els, (k, v) => (k === 'id' ? undefined : v)));
  const casos: [string, string, string | undefined, (F: any, els: any) => void][] = [
    ['casa-29', 'estaca', undefined, () => {}],
    ['casa-29', 'estaca', undefined, (F, els) => { els.blocos.forEach((b: any, i: number) => { b.n = 1 + (i % 4); }); F.estacas[0].Padm = null; }],
    ['casa-29', 'estaca', undefined, (F, els) => { els.blocos.forEach((b: any, i: number) => { b.n = 3 + (i % 2); b.dir = i % 2 ? 'y' : 'x'; }); F.estacas.push({id: 'e2', nome: 'E2', tipo: 'helice', D: 40, L: 10, Padm: 600}); els.blocos.forEach((b: any, i: number) => { if (i % 3 === 0) b.est = 'e2'; }); }],
    ['sobrado-blc39', 'sapata', 'isolada', () => {}],
    ['sobrado-blc39', 'sapata', 'isolada', (F, els) => { F.Es = 12; F.nu = 0.35; F.wlim = 15; F.blim = 600; els.sapatas.forEach((s: any, i: number) => { if (i % 2) { s.B = 120; s.h = 40; } }); }],
    ['sobrado-blc39', 'sapata', 'corrida', () => {}],
    ['sobrado-blc39', 'sapata', 'corrida', (F, els) => { F.Es = 8; els.baldrames.forEach((b: any, i: number) => { if (i % 2) b.Bc = 70; }); }],
    ['escada-patamar', 'radier', undefined, () => {}],
    ['escada-patamar', 'radier', undefined, F => { F.Es = 15; }],
    ['escada-patamar', 'radier', undefined, F => { F.kv = 20000; F.radBb = 20; F.radHb = 40; }],
    ['casa-29', 'sapata', 'isolada', (F, els) => { els.baldrames.splice(0, 2); els.sapatas.splice(0, 1); }] // apoios faltando
  ];
  casos.forEach(([nome, tipo, modo, mod], k) => {
    it(`caso ${k + 1}: ${nome} · ${tipo}${modo ? ' ' + modo : ''}`, () => {
      const S0 = fx(nome), a = base(O, S0), b = base(N, S0);
      // lançamento automático: mesmos elementos (os ids são aleatórios)
      const elsO = O.fundAutoEls(a.S, a.RES, a.C, tipo, modo), elsN = (N as any).fundAutoEls(b.S, b.RES, b.C, tipo, modo);
      expect(semIds(elsN)).toEqual(semIds(elsO));
      for (const [S] of [[a.S], [b.S]] as any[]) { S.fund = O.normFund({...S.fund, tipo, sapModo: modo || S.fund.sapModo}); S.fund.els = JSON.parse(JSON.stringify(elsO)); mod(S.fund, S.fund.els); }
      b.S.conc = {...(b.S.conc || {}), nbr2026: false};   // critérios da NBR 6118:2026 desligados (ℓ_b ≥ 25φ)
      const ra = O.fundAll(a.S, a.RES, a.C), rn = (N as any).fundAll(b.S, b.RES, b.C); if (rn.Pc) delete rn.Pc.nbr2026;
      // campos novos da conferência da NBR 6122:2022 (Tabela 4 e tensão usada), sem efeito com a chave desligada
      const tSem = new Map<any, any>(), semT4 = (E: any) => { if (!E) return; delete E.sig; if (E.T?.t4) { if (!tSem.has(E.T)) { const {t4: _t4, ...T} = E.T; tSem.set(E.T, T); } E.T = tSem.get(E.T); } };
      (rn.estTypes ?? []).forEach(semT4); (rn.blocks ?? []).forEach((bl: any) => semT4(bl.E));
      // mudança intencional (aprovada pelo revisor em 11/11/2026): o radier pelo método rígido passou a lançar as
      // barras das malhas no quadro. Compara-se o resto com o 0.11.0; as barras novas são conferidas à parte.
      const rigidos = rn.radiers.filter((r: any) => !r.mesh).map((r: any) => r.name);
      if (rigidos.length) {
        const novas = rn.bars.filter((x: any) => rigidos.includes(x.el));
        expect(novas.length).toBe(rn.radiers.filter((r: any) => !r.mesh).reduce((t: number, r: any) => t + r.bars.length, 0));
        expect(novas.every((x: any) => /^(inferior|superior) [xy] \(Ø/.test(x.obs) && x.n > 0 && x.comp > 0)).toBe(true);
        rn.bars = rn.bars.filter((x: any) => !rigidos.includes(x.el));
        for (const r of rn.radiers) if (!r.mesh) delete r.bars;
        for (const r of [rn, ra]) { delete r.anc; delete r.resumo; }
      }
      expect(diferenca(plano(rn), plano(ra))).toBeNull();
      expect(ra.blocks.length + ra.sapatas.length + ra.beams.length + ra.radiers.length).toBeGreaterThan(0);
    });
  });
  it('rotinas isoladas: viga contínua, Décourt, recalque', () => {
    for (const L of [300, 600, 950]) for (const sups of [[0, L], [0, L / 2, L], [40, L / 3, 0.8 * L]]) {
      const segs = [{a: 0, b: L, w: 0.12}, {a: L / 4, b: L / 4 + 10, w: 3}];
      expect(diferenca(plano((N as any).contBeam(L, sups, segs)), plano(O.contBeam(L, sups, segs)))).toBeNull();
    }
    const N_ = [3, 5, 8, 12, 15, 20, 25, 30];
    for (const solo of ['argila', 'silte_arg', 'areia']) for (const t of ['escavada', 'helice', 'premoldada']) for (const L of [3, 5, 7, 9]) expect((N as any).decourt(N_, solo, t, 30, L)).toEqual(O.decourt(N_, solo, t, 30, L));
    for (const LB of [0.5, 1, 1.7, 4, 50, 200]) expect((N as any).iwRigid(LB)).toBe(O.iwRigid(LB));
  });
});

describe('motor/paginacao.ts ≡ engine.js 0.11.0', () => {
  const fx = (n: string) => JSON.parse(readFileSync(new URL(`../../../prototipo/test/fixtures/${n}.json`, import.meta.url), 'utf8'));
  const pag = (E: any, S0: any) => { const S = E.migrate(JSON.parse(JSON.stringify(S0))); return S.floors.map((f: any) => E.paginate(E.floorView(S, f))); };
  const igual = (S0: any) => {
    const a = pag(O, S0), b = pag(N, S0);
    expect(diferenca(plano(b), plano(a))).toBeNull();
    return a;
  };
  // planta genérica: retângulo W×H com paredes internas em T e em cruz, portas e janelas
  const planta = (fam: string, W: number, H: number, xi: number, yi: number, extra: (S: any) => void = () => {}) => {
    const w = (id: string, x1: number, y1: number, x2: number, y2: number, kind = 'estrutural') => ({id, name: id.toUpperCase(), x1, y1, x2, y2, kind});
    const S: any = {config: {family: fam}, floors: [{id: 'F1', name: 'Térreo', repeat: 1,
      walls: [w('p1', 0, 0, W, 0), w('p2', W, 0, W, H), w('p3', 0, H, W, H), w('p4', 0, 0, 0, H), w('p5', xi, 0, xi, H), w('p6', 0, yi, W, yi), w('p7', xi, yi, W, yi + 0, 'vedacao')].filter(x => x.x1 !== x.x2 || x.y1 !== x.y2),
      openings: [{id: 'o1', wallId: 'p1', type: 'porta', pos: 60, w: 90, h: 210, sill: 0}, {id: 'o2', wallId: 'p3', type: 'janela', pos: 100, w: 120, h: 100, sill: 100}, {id: 'o3', wallId: 'p2', type: 'janela', pos: 45, w: 60, h: 60, sill: 140, verga: 'concreto'}],
      slabs: [{id: 's1', name: 'L1', x1: 0, y1: 0, x2: W, y2: H, esp: 10, level: 280}], beams: [], stairs: [], grout: [{id: 'g1', wallId: 'p4', type: 'ponto', pos: 150}], pillars: [], niveis: []}]};
    extra(S); return S;
  };
  for (const f of ['casa-29', 'sobrado-blc39', 'escada-patamar', 'eco-125']) it(`projeto ${f}`, () => { igual(fx(f)); });
  const famílias = ['29', '39', 'blc29', 'blc39', 'blc19', 'e125', 'e15'];
  const medidas: [number, number, number, number][] = [[600, 450, 300, 240], [735, 510, 285, 195], [900, 600, 450, 300], [420, 360, 210, 165]];
  famílias.forEach(fam => medidas.forEach(([W, H, xi, yi]) => it(`planta ${fam} ${W}×${H}`, () => { igual(planta(fam, W, H, xi, yi)); })));
  const variantes: [string, (S: any) => void][] = [
    ['amarração invertida, sem respaldo de canaleta', S => { S.config.flip = true; S.config.respaldo = false; }],
    ['viga de respaldo e intermediária, canaleta lançada', S => { const w = S.floors[0].walls; w[0].vr = 1; w[1].vi = '6'; w[3].cf = '4, 9'; }],
    ['canaleta a cada 4 fiadas, pilaretes a cada 120 cm', S => { S.config.canalCada = 4; S.config.pilMax = 120; }],
    ['pilar, viga aérea e escada', S => { const f = S.floors[0]; f.pillars = [{id: 'pl', name: 'P1', x: 0, y: 225, bx: 14, by: 30}]; f.beams = [{id: 'b', name: 'V1', x1: 0, y1: 300, x2: 300, y2: 300, b: 14, h: 40, cargas: []}]; f.stairs = [{id: 'e', name: 'E1', x1: 310, y1: 10, x2: 400, y2: 250, dir: '+y', base: 0, top: 280, esp: 12}]; }],
    ['faixa de graute a cada 2 furos, respaldo manual 270', S => { const f = S.floors[0]; f.grout.push({id: 'gf', wallId: 'p1', type: 'faixa', pos: 200, len: 160, y0: 0, y1: 120, cada: 2}); f.walls.forEach((w: any) => { w.h = 270; }); }],
    ['nível intermediário com laje de patamar', S => { const f = S.floors[0]; f.niveis = [{id: 'n1', name: 'N1', z: 140}]; f.slabs.push({id: 's2', name: 'LP', x1: 300, y1: 0, x2: 600, y2: 120, esp: 10, level: 140, nv: 'n1'}); }],
    ['bloco T desativado', S => { S.config = {family: '29', blocks: [{name: '14×29', L: 29, kind: 'inteiro', active: true}, {name: '14×14', L: 14, kind: 'meio', active: true}, {name: '14×44', L: 44, kind: 'especial', uso: 'T', active: false}]}; }]
  ];
  variantes.forEach(([nome, mod]) => it(`variante: ${nome}`, () => { igual(planta('39', 600, 450, 300, 240, mod)); igual(planta('blc29', 735, 510, 285, 195, mod)); }));
  it('fill isolado: trechos de 1 a 300 cm, com vizinhas, graute, encontros e canaletas', () => {
    const fam = O.defaultConfig('blc39').blocks;
    for (let R = 1; R <= 300; R += 7) for (const ends of [['canto', 'ab'], ['enc', 'fim'], ['no', 'canto']]) {
      const args = [R, fam, 1, [[R / 3, 1], [R / 2, 0.6]], [R / 4], ends, {nodes: [R / 2], t: 14, canal: [[0, R / 2]], canalFull: R > 150, jreq: R % 2 === 1}];
      expect((N as any).fill(...JSON.parse(JSON.stringify(args)))).toEqual(O.fill(...args));
    }
  });
  it('migrate e configurações padrão', () => {
    for (const fam of [undefined, '29', '39', 'blc29', 'blc39', 'blc19', 'e125', 'e15', 'xx']) expect((N as any).defaultConfig(fam)).toEqual(O.defaultConfig(fam));
    const antigo = {config: {family: '39', blocks: [{name: '14×39', L: 39, kind: 'inteiro', active: true}, {name: '14×54', L: 54, kind: 'especial', active: true}]}, walls: [{id: 'w', x1: 0, y1: 0, x2: 100, y2: 0}], slabs: [{tipo: 'premoldada'}]};
    // única diferença intencional: cobrimento + Ø/2 da alvenaria armada (calc.cob) 4 → 5 cm, decisão do revisor de 11/11/2026
    const velho = O.migrate(JSON.parse(JSON.stringify(antigo))); velho.calc.cob = 5;
    expect(diferenca(plano((N as any).migrate(JSON.parse(JSON.stringify(antigo)))), plano(velho))).toBeNull();
    expect(O.migrate(JSON.parse(JSON.stringify(antigo))).calc.cob).toBe(4);
  });
});
