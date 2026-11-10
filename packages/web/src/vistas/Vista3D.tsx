import {useEffect, useRef} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {floorHeight, type Linha, type Peca, type ResultadoPaginacao} from '@hxf/core/motor';
import {furos} from './geometria';

export interface Opcoes3D { transparente: boolean; graute: boolean; armaduras: boolean; canaletas: boolean; lajes: boolean; corteFiada: number | null; }
interface Pav { id: string; nome: string; repete: number; R: ResultadoPaginacao; }

const COR: Record<string, number> = {inteiro: 0xcfd4bf, meio: 0xa8d3ba, especial: 0x6f9c94, compensador: 0xd9b45a, canaleta: 0xf7a37f, j: 0xe98559, comp: 0x7c1614};
const tipoDe = (p: Peca) => p.grf ? 'comp' : p.lb ? 'j' : p.can ? 'canaleta' : (COR[p.kind] ? p.kind : 'inteiro');

/**
 * Vista 3D dos pavimentos com blocos instanciados (um InstancedMesh por tipo de peça), graute nos furos,
 * armaduras verticais nos pontos de graute e lajes. Eixos: x da planta → X, y da planta → Z, altura → Y (cm).
 */
export function Vista3D({pavs, C, op, aoSelecionar}: {pavs: Pav[]; C: {wallH: number; bh: number; joint: number}; op: Opcoes3D; aoSelecionar?: (chave: string) => void}) {
  const caixa = useRef<HTMLDivElement>(null);
  const cena = useRef<{materiais: Record<string, THREE.MeshStandardMaterial>; grupos: Record<string, THREE.Object3D>; render: () => void} | null>(null);

  // monta a cena quando o projeto muda
  useEffect(() => {
    const el = caixa.current!;
    const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setClearColor(0xe3e6d9);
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
    const grupos: Record<string, THREE.Object3D> = {blocos: new THREE.Group(), graute: new THREE.Group(), armaduras: new THREE.Group(), lajes: new THREE.Group()};
    Object.values(grupos).forEach(g => scene.add(g));

    // coleta as peças de todos os pavimentos (repetições empilhadas)
    const caixas: Record<string, {m: THREE.Matrix4; linha: string; fiada: number}[]> = {};
    const furosG: {m: THREE.Matrix4; fiada: number}[] = [];
    const ch = C.bh + C.joint, box = new THREE.Box3();
    let z0 = 0, fiadaBase = 0;
    const mat = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    for (const pav of pavs) {
      const Hf = floorHeight(pav.R, C);
      for (let r = 0; r < pav.repete; r++) {
        for (const l of pav.R.lines) addLinha(l, z0, fiadaBase);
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
          (caixas[tipoDe(p)] ??= []).push({m: mat(cx, cy, cz, sx, C.bh, sz), linha: l.key, fiada: fb + k + 1});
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
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, l.top + 30, 8), materiais.aco);
        cyl.position.set(H ? l.x1 + p.d : l.x1, zb + (l.top + 30) / 2, H ? l.y1 : l.y1 + p.d); cyl.userData = {zb, fb, h: l.top + 30};
        grupos.armaduras!.add(cyl);
      }
    }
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
      const hit = ray.intersectObjects(chaves.map(c => c.mesh))[0];
      if (hit && hit.instanceId != null) { const c = chaves.find(c => c.mesh === hit.object); const k = c?.linhas[hit.instanceId]; if (k) aoSelecionar(k); }
    };
    renderer.domElement.addEventListener('pointerdown', desce); renderer.domElement.addEventListener('pointerup', sobe);
    cena.current = {materiais, grupos, render: () => renderer.render(scene, camera)};
    return () => {
      cancelAnimationFrame(quadro); ro.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', desce); renderer.domElement.removeEventListener('pointerup', sobe);
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
      Object.values(materiais).forEach(m => m.dispose()); renderer.dispose(); el.removeChild(renderer.domElement); cena.current = null;
    };
  }, [pavs, C.bh, C.joint, C.wallH, aoSelecionar]);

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
    (c.grupos as any).cortar?.(op.corteFiada);
  }, [op.transparente, op.graute, op.armaduras, op.canaletas, op.lajes, op.corteFiada, pavs]);

  return <div ref={caixa} className="tres" role="img" aria-label="Vista 3D das paredes: arraste para girar, roda para aproximar, clique numa parede para selecioná-la" />;
}
