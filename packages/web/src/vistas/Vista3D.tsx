import {useEffect, useRef} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {floorHeight, type Linha, type Peca, type ResultadoPaginacao} from '@hxf/core/motor';
import {FACES_SOLIDO, solidosFundacao, solidosPavimento, type Forma, type Solido} from '@hxf/core';
import {furos} from './geometria';

export interface Opcoes3D { transparente: boolean; graute: boolean; armaduras: boolean; canaletas: boolean; lajes: boolean; concreto: boolean; fundacao: boolean; corteFiada: number | null; }
interface Pav { id: string; nome: string; repete: number; R: ResultadoPaginacao; escadas: Parameters<typeof solidosPavimento>[1]; }
/** elementos da fundação com os resultados do motor (null quando não há fundação lançada) */
export interface Fund3D { els: Parameters<typeof solidosFundacao>[0]; K: Parameters<typeof solidosFundacao>[1]; Fp: Parameters<typeof solidosFundacao>[2]; }

/** cores dos sólidos de concreto e da fundação */
const COR_SOLIDO: Record<Solido['tipo'], number> = {viga: 0x9aa39c, pilar: 0x55635e, escada: 0xcdb89f, baldrame: 0x8f8574, sapataCorrida: 0xa89c86, bloco: 0x8f8574, estaca: 0x6e6455, sapata: 0x8f8574, radier: 0xa89c86, vigaBorda: 0x8f8574};
const FUNDACAO = new Set<Solido['tipo']>(['baldrame', 'sapataCorrida', 'bloco', 'estaca', 'sapata', 'radier', 'vigaBorda']);
/** chave de seleção de um elemento no 3D: "el:tipo:id:pavimento" ("fundacao" para os elementos da fundação) */
export const chaveElemento3D = (tipo: string, id: string, pav: string) => `el:${tipo}:${id}:${pav}`;

/** geometria three.js de uma forma do core (z da planta → Y, y da planta → Z) */
function geometria(f: Forma): THREE.BufferGeometry {
  if (f.t === 'caixa') { const g = new THREE.BoxGeometry(f.x2 - f.x1, f.z2 - f.z1, f.y2 - f.y1); g.translate((f.x1 + f.x2) / 2, (f.z1 + f.z2) / 2, (f.y1 + f.y2) / 2); return g; }
  if (f.t === 'cilindro') { const g = new THREE.CylinderGeometry(f.r, f.r, f.z2 - f.z1, 16); g.translate(f.x, (f.z1 + f.z2) / 2, f.y); return g; }
  // sólido de 8 vértices: faces em leque; (x, y, z) → (x, z, y) inverte a orientação, então os triângulos vão ao contrário
  const pos: number[] = [];
  for (const face of FACES_SOLIDO) for (let i = 1; i + 1 < face.length; i++) for (const k of [face[0]!, face[i + 1]!, face[i]!]) { const p = f.v[k]!; pos.push(p[0], p[2], p[1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}

const COR: Record<string, number> = {inteiro: 0xcfd4bf, meio: 0xa8d3ba, especial: 0x6f9c94, compensador: 0xd9b45a, canaleta: 0xf7a37f, j: 0xe98559, comp: 0x7c1614};
const tipoDe = (p: Peca) => p.grf ? 'comp' : p.lb ? 'j' : p.can ? 'canaleta' : (COR[p.kind] ? p.kind : 'inteiro');

/**
 * Vista 3D dos pavimentos com blocos instanciados (um InstancedMesh por tipo de peça), graute nos furos,
 * armaduras verticais nos pontos de graute, lajes, elementos de concreto (vigas, pilares, escadas) e fundação, estes
 * dois com a geometria de @hxf/core (resultados/modelo3d). Eixos: x da planta → X, y da planta → Z, altura → Y (cm).
 */
export function Vista3D({pavs, C, fund, op, selecionado, aoSelecionar}: {pavs: Pav[]; C: {wallH: number; bh: number; joint: number; espelho?: number}; fund?: Fund3D | null; op: Opcoes3D; selecionado?: string | null; aoSelecionar?: (chave: string) => void}) {
  const caixa = useRef<HTMLDivElement>(null);
  const cena = useRef<{materiais: Record<string, THREE.MeshStandardMaterial>; grupos: Record<string, THREE.Object3D>; render: () => void; realcar: (k: string | null) => void} | null>(null);

  // monta a cena quando o projeto muda
  useEffect(() => {
    const el = caixa.current!;
    const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setClearColor(0x031f1b); // fundo do tema escuro (--fundo)
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a90, 1.6));
    const sol = new THREE.DirectionalLight(0xffffff, 1.4); sol.position.set(600, 1200, 900); scene.add(sol);
    const camera = new THREE.PerspectiveCamera(35, 1, 5, 50000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const materiais: Record<string, THREE.MeshStandardMaterial> = {};
    for (const [k, c] of Object.entries(COR)) materiais[k] = new THREE.MeshStandardMaterial({color: c, roughness: 0.9, transparent: true});
    materiais.graute = new THREE.MeshStandardMaterial({color: 0x065148, roughness: 0.7});
    materiais.aco = new THREE.MeshStandardMaterial({color: 0x7c1614, roughness: 0.4, metalness: 0.3});
    materiais.laje = new THREE.MeshStandardMaterial({color: 0xeef0e8, roughness: 1, transparent: true, opacity: 0.55});
    for (const [k, c] of Object.entries(COR_SOLIDO)) materiais['s-' + k] = new THREE.MeshStandardMaterial({color: c, roughness: 0.85});
    materiais.realce = new THREE.MeshStandardMaterial({color: 0xf1662e, roughness: 0.6, emissive: 0x7a2f10, emissiveIntensity: 0.4});
    const grupos: Record<string, THREE.Object3D> = {blocos: new THREE.Group(), graute: new THREE.Group(), armaduras: new THREE.Group(), lajes: new THREE.Group(), concreto: new THREE.Group(), fundacao: new THREE.Group()};
    /** sólidos de concreto e da fundação: cada um guarda a chave do elemento e a altura de corte */
    const addSolido = (s: Solido, zb: number, pav: string) => {
      const m = new THREE.Mesh(geometria(s.forma), materiais['s-' + s.tipo]);
      m.position.y = zb; m.updateMatrix();
      const zMin = s.forma.t === 'caixa' || s.forma.t === 'cilindro' ? s.forma.z1 : Math.min(...s.forma.v.map(p => p[2]));
      m.userData = {chave: chaveElemento3D(s.el.tipo, s.el.id, pav), nome: s.nome, zMin, zb, base: materiais['s-' + s.tipo]};
      (FUNDACAO.has(s.tipo) ? grupos.fundacao! : grupos.concreto!).add(m);
      if (s.tipo !== 'estaca') box.union(new THREE.Box3().setFromObject(m)); // as estacas não entram no enquadramento
    };
    Object.values(grupos).forEach(g => scene.add(g));

    // coleta as peças de todos os pavimentos (repetições empilhadas)
    const caixas: Record<string, {m: THREE.Matrix4; linha: string; fiada: number}[]> = {};
    const furosG: {m: THREE.Matrix4; fiada: number}[] = [];
    const ch = C.bh + C.joint, box = new THREE.Box3();
    let z0 = 0, fiadaBase = 0;
    /** base (cm) e primeira fiada de cada pavimento empilhado, para achar a altura do corte */
    const pisos: {zb: number; fb: number}[] = [];
    const corte = new THREE.Plane(new THREE.Vector3(0, -1, 0), Infinity);
    renderer.localClippingEnabled = true;
    const mat = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    for (const pav of pavs) {
      const Hf = floorHeight(pav.R, C);
      for (let r = 0; r < pav.repete; r++) {
        pisos.push({zb: z0, fb: fiadaBase});
        for (const l of pav.R.lines) addLinha(l, z0, fiadaBase);
        for (const s of solidosPavimento(pav.R, pav.escadas, C)) addSolido(s, z0, pav.id);
        for (const s of pav.R.slabs) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(s.x2 - s.x1, s.esp, s.y2 - s.y1), materiais.laje);
          m.position.set((s.x1 + s.x2) / 2, z0 + s.level + s.esp / 2, (s.y1 + s.y2) / 2); grupos.lajes!.add(m);
        }
        z0 += Hf; fiadaBase += Math.round(Hf / ch);
      }
    }
    function addLinha(l: Linha, zb: number, fb: number) {
      const H = l.o === 'H';
      l.courses.forEach((c, k) => {
        const y0 = zb + k * ch, cy = y0 + C.bh / 2;
        for (const p of c.pieces) {
          const mid = (p.x0 + p.x1) / 2, cx = H ? l.x1 + mid : l.x1, cz = H ? l.y1 : l.y1 + mid;
          const sx = H ? p.L : l.t, sz = H ? l.t : p.L;
          if (p.lb) {
            // bloco J: canaleta com a aba alta do lado de fora (sem laje) e a baixa do lado da laje, que apoia nela.
            // flange = +1: aba alta do lado +y (horizontal) ou +x (vertical); jTipo "alto/baixo" (ex.: 29/19)
            const [alto, baixo] = (/^(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)$/.exec(p.jTipo ?? '')?.slice(1).map(v => +v.replace(',', '.')) ?? [C.bh + 10, C.bh]) as [number, number];
            const e = Math.min(2.5, l.t * 0.2), fundo = 3, sgn = p.flange || 1, off = (l.t - e) / 2;
            const parte = (s0: number, larg: number, h: number) => (caixas.j ??= []).push({m: mat(H ? cx : cx + s0, y0 + h / 2, H ? cz + s0 : cz, H ? p.L : larg, h, H ? larg : p.L), linha: l.key, fiada: fb + k + 1});
            parte(sgn * off, e, alto); parte(-sgn * off, e, baixo); parte(0, l.t - 2 * e, fundo);
          } else (caixas[tipoDe(p)] ??= []).push({m: mat(cx, cy, cz, sx, C.bh, sz), linha: l.key, fiada: fb + k + 1});
          box.expandByPoint(new THREE.Vector3(cx, y0 + C.bh, cz));
          if (!p.grf && p.gc.length) for (const gi of p.gc) {
            const h = furos(p.x0, p.L)[gi]; if (h == null) continue;
            furosG.push({m: mat(H ? l.x1 + h : l.x1, y0 + ch / 2, H ? l.y1 : l.y1 + h, 6, ch, 6), fiada: fb + k + 1});
          }
          if (p.can) furosG.push({m: mat(cx, cy, cz, H ? p.L * 0.98 : l.t * 0.4, C.bh * 0.6, H ? l.t * 0.4 : p.L * 0.98), fiada: fb + k + 1}); // concreto da cinta
        }
      });
      if (l.kind !== 'vedacao') for (const p of l.pts) {
        if (p.dup || p.d < 0 || p.d > l.L) continue;
        const hb = p.ate ?? l.top + 30; // barra sob a abertura morre no peitoril (barrasNasAberturas)
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, hb, 8), materiais.aco);
        cyl.position.set(H ? l.x1 + p.d : l.x1, zb + hb / 2, H ? l.y1 : l.y1 + p.d); cyl.userData = {zb, fb, h: hb};
        grupos.armaduras!.add(cyl);
      }
    }
    if (fund) for (const s of solidosFundacao(fund.els, fund.K, fund.Fp)) addSolido(s, 0, 'fundacao');
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const fiadasInst: {mesh: THREE.InstancedMesh; itens: {m: THREE.Matrix4; fiada: number}[]}[] = [];
    const chaves: {mesh: THREE.InstancedMesh; linhas: string[]}[] = [];
    for (const [tipo, itens] of Object.entries(caixas)) {
      const mesh = new THREE.InstancedMesh(geo, materiais[tipo]!, itens.length);
      itens.forEach((it, i) => mesh.setMatrixAt(i, it.m)); grupos.blocos!.add(mesh);
      fiadasInst.push({mesh, itens}); chaves.push({mesh, linhas: itens.map(i => i.linha)});
    }
    if (furosG.length) {
      const mesh = new THREE.InstancedMesh(geo, materiais.graute, furosG.length);
      furosG.forEach((it, i) => mesh.setMatrixAt(i, it.m)); grupos.graute!.add(mesh); fiadasInst.push({mesh, itens: furosG});
    }
    // enquadramento
    const centro = box.getCenter(new THREE.Vector3()), tam = box.getSize(new THREE.Vector3()), raio = Math.max(tam.x, tam.y, tam.z, 200);
    controls.target.copy(centro);
    camera.position.set(centro.x + raio * 1.1, centro.y + raio * 0.9, centro.z + raio * 1.4);

    const ajustar = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(ajustar); ro.observe(el); ajustar();
    let quadro = 0;
    const laco = () => { controls.update(); renderer.render(scene, camera); quadro = requestAnimationFrame(laco); };
    laco();

    // corte por fiada: esconde instâncias acima da fiada escolhida (escala zero)
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    (grupos as any).cortar = (fiada: number | null) => {
      for (const {mesh, itens} of fiadasInst) { itens.forEach((it, i) => mesh.setMatrixAt(i, fiada != null && it.fiada > fiada ? zero : it.m)); mesh.instanceMatrix.needsUpdate = true; }
      // armaduras: cortadas na mesma altura
      for (const o of grupos.armaduras!.children) {
        const {zb, fb, h} = o.userData as {zb: number; fb: number; h: number};
        const hv = fiada == null ? h : Math.min(h, (fiada - fb) * ch);
        o.visible = hv > 0; if (hv > 0) { o.scale.y = hv / h; o.position.y = zb + hv / 2; }
      }
      // concreto: plano de corte na altura da fiada (a fundação fica sempre inteira)
      let zc = Infinity;
      if (fiada != null) { const p = [...pisos].reverse().find(q => q.fb < fiada) ?? pisos[0]; zc = p ? p.zb + (fiada - p.fb) * ch : Infinity; }
      corte.constant = zc;
      for (const k of ['s-viga', 's-pilar', 's-escada', 'realce']) { materiais[k]!.clippingPlanes = fiada == null ? [] : [corte]; materiais[k]!.needsUpdate = true; }
      for (const o of grupos.concreto!.children) o.visible = (o.userData.zMin as number) + (o.userData.zb as number) < zc - 0.5;
    };
    // clique numa peça seleciona a parede
    const ray = new THREE.Raycaster(), ponto = new THREE.Vector2();
    let inicio: {x: number; y: number} | null = null;
    const desce = (e: PointerEvent) => { inicio = {x: e.clientX, y: e.clientY}; };
    const sobe = (e: PointerEvent) => {
      if (!inicio || Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > 4 || !aoSelecionar) return;
      const r = renderer.domElement.getBoundingClientRect();
      ponto.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ponto, camera);
      const alvos: THREE.Object3D[] = [...chaves.map(c => c.mesh)];
      if (grupos.concreto!.visible) alvos.push(...grupos.concreto!.children.filter(o => o.visible));
      if (grupos.fundacao!.visible) alvos.push(...grupos.fundacao!.children);
      const hit = ray.intersectObjects(alvos, false).find(h => h.object.visible && (h.instanceId == null || !zerada(h.object as THREE.InstancedMesh, h.instanceId)));
      if (!hit) return;
      if (hit.instanceId != null && hit.object instanceof THREE.InstancedMesh) { const c = chaves.find(c => c.mesh === hit.object); const k = c?.linhas[hit.instanceId]; if (k) aoSelecionar(k); }
      else if (hit.object.userData.chave) aoSelecionar(hit.object.userData.chave as string);
    };
    const mz = new THREE.Matrix4();
    const zerada = (m: THREE.InstancedMesh, i: number) => { m.getMatrixAt(i, mz); return mz.elements[0] === 0 && mz.elements[5] === 0; };
    /** destaca em laranja os sólidos do elemento selecionado */
    const realcar = (k: string | null) => {
      for (const g of [grupos.concreto!, grupos.fundacao!]) for (const o of g.children) { const m = o as THREE.Mesh; m.material = k && o.userData.chave === k ? materiais.realce! : o.userData.base; }
    };
    renderer.domElement.addEventListener('pointerdown', desce); renderer.domElement.addEventListener('pointerup', sobe);
    cena.current = {materiais, grupos, render: () => renderer.render(scene, camera), realcar};
    return () => {
      cancelAnimationFrame(quadro); ro.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', desce); renderer.domElement.removeEventListener('pointerup', sobe);
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
      Object.values(materiais).forEach(m => m.dispose()); renderer.dispose(); el.removeChild(renderer.domElement); cena.current = null;
    };
  }, [pavs, fund, C.bh, C.joint, C.wallH, C.espelho, aoSelecionar]);

  // aplica as opções sem remontar a cena
  useEffect(() => {
    const c = cena.current; if (!c) return;
    for (const k of Object.keys(COR)) {
      const m = c.materiais[k]!, can = k === 'canaleta' || k === 'j';
      m.opacity = op.transparente ? (can ? (op.canaletas ? 0.5 : 0.08) : 0.14) : 1;
      m.depthWrite = !op.transparente; m.needsUpdate = true;
    }
    c.grupos.graute!.visible = op.transparente && op.graute;
    c.grupos.armaduras!.visible = op.transparente && op.armaduras;
    c.grupos.lajes!.visible = op.lajes;
    c.grupos.concreto!.visible = op.concreto;
    c.grupos.fundacao!.visible = op.fundacao;
    (c.grupos as any).cortar?.(op.corteFiada);
  }, [op.transparente, op.graute, op.armaduras, op.canaletas, op.lajes, op.concreto, op.fundacao, op.corteFiada, pavs, fund]);

  useEffect(() => { cena.current?.realcar(selecionado ?? null); }, [selecionado, pavs, fund]);

  return <div ref={caixa} className="tres" role="img" aria-label="Vista 3D: arraste para girar, roda para aproximar, clique numa parede ou num elemento de concreto para selecioná-lo" />;
}
