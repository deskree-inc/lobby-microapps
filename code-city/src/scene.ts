// The city in 3D, with three.js: one instanced mesh for the districts, one for the buildings, a glow that each
// building carries in its own attribute, and bloom so that what changed lately shines. Beams of light stand over
// the files an agent is editing now.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { STEP, type Plan } from './layout';

export interface Look { color: string; glow: number }
const LIVE_FOR = 45_000;       // how long a building shines after an edit
const SKY = new THREE.Color('#0a0d14');

export class City {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 5000);
  private controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private ground: THREE.Mesh;
  private districts?: THREE.InstancedMesh;
  private buildings?: THREE.InstancedMesh;
  private glow?: THREE.InstancedBufferAttribute;
  private heat?: THREE.InstancedBufferAttribute;
  private base: number[] = [];
  private plan?: Plan;
  private live = new Map<number, number>();     // building to when it was edited
  private beams = new Map<number, THREE.Mesh>();
  private hovered = -1;
  private picked = -1;
  private dirty = true;
  private labels: { el: HTMLElement; at: THREE.Vector3; width?: number }[] = [];
  private fly?: { from: THREE.Vector3; to: THREE.Vector3; camFrom: THREE.Vector3; camTo: THREE.Vector3; t0: number };
  private ray = new THREE.Raycaster();
  onHover: (index: number, x: number, y: number) => void = () => {};
  onPick: (index: number) => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private labelLayer: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.background = SKY;
    this.scene.fog = new THREE.FogExp2(SKY, 0.004);
    this.scene.add(new THREE.HemisphereLight('#b7c7ff', '#1a1420', 1.4));
    const sun = new THREE.DirectionalLight('#ffe9cf', 2.1);
    sun.position.set(0.6, 1, 0.35);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight('#6f8cff', 0.6);
    fill.position.set(-0.7, 0.4, -0.5);
    this.scene.add(fill);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#10141d' }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.02;
    this.scene.add(this.ground);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('change', () => { this.dirty = true; });

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.4, 0.6);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    new ResizeObserver(() => this.resize()).observe(canvas.parentElement ?? canvas);
    this.resize();

    let downAt = { x: 0, y: 0 };
    canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) return;
      const i = this.hit(e);
      this.pick(i);
      this.onPick(i);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.buttons) return;
      const i = this.hit(e);
      if (i !== this.hovered) { this.hovered = i; this.paint(); }
      this.onHover(i, e.clientX, e.clientY);
    });
    canvas.addEventListener('pointerleave', () => { if (this.hovered >= 0) { this.hovered = -1; this.paint(); } this.onHover(-1, 0, 0); });
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  private resize() {
    const box = (this.canvas.parentElement ?? this.canvas).getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private hit(e: PointerEvent): number {
    if (!this.buildings) return -1;
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const got = this.ray.intersectObject(this.buildings, false)[0];
    return got?.instanceId ?? -1;
  }

  show(plan: Plan, looks: Look[], keepView = false) {
    this.plan = plan;
    for (const m of [this.districts, this.buildings]) if (m) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }
    for (const b of this.beams.values()) this.scene.remove(b);
    if (this.pointer) { this.scene.remove(this.pointer.beam); this.pointer = undefined; }
    this.beams.clear();
    this.live.clear();
    this.hovered = this.picked = -1;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();

    // districts: plinths, lighter the deeper they sit
    const dm = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), Math.max(1, plan.districts.length));
    dm.count = plan.districts.length;
    plan.districts.forEach((d, i) => {
      m4.makeScale(d.w, STEP, d.d).setPosition(d.x, (d.depth - 1) * STEP, d.z);
      dm.setMatrixAt(i, m4);
      dm.setColorAt(i, c.set('#1b2130').lerp(new THREE.Color('#3a4560'), Math.min(1, d.depth / 6)));
    });
    this.scene.add(dm);
    this.districts = dm;

    // buildings, with a glow attribute the shader adds as light of the building's own colour
    const mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nattribute float heat;\nvarying float vGlow;\nvarying float vHeat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nvHeat = heat;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vHeat;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.62, 0.16), clamp(vHeat * 2.0, 0.0, 1.0));')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow + vec3(1.0, 0.5, 0.1) * vHeat * 0.3;');
    };
    const geo = box.clone();
    const n = Math.max(1, plan.buildings.length);
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    this.glow.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('glow', this.glow);
    this.heat = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    this.heat.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('heat', this.heat);
    const bm = new THREE.InstancedMesh(geo, mat, n);
    bm.count = plan.buildings.length;
    this.base = [];
    plan.buildings.forEach((b, i) => {
      m4.makeScale(b.w, b.height, b.d).setPosition(b.x, b.base, b.z);
      bm.setMatrixAt(i, m4);
      const look = looks[i] ?? { color: '#8f96a3', glow: 0 };
      bm.setColorAt(i, c.set(look.color));
      this.base[i] = look.glow;
    });
    bm.computeBoundingSphere();
    bm.computeBoundingBox();
    this.scene.add(bm);
    this.buildings = bm;
    this.paint();

    this.ground.scale.set(plan.side * 6, plan.side * 6, 1);
    (this.scene.fog as THREE.FogExp2).density = 0.9 / Math.max(60, plan.side * 2.2);

    // names over the largest districts at the top
    this.labelLayer.replaceChildren();
    this.labels = plan.districts.filter((d) => d.depth === 1).sort((a, b) => b.w * b.d - a.w * a.d).slice(0, 10).map((d) => {
      const el = document.createElement('span');
      el.className = 'label';
      el.textContent = d.name;
      this.labelLayer.append(el);
      return { el, at: new THREE.Vector3(d.x + d.w / 2, (d.depth) * STEP + 0.2, d.z + d.d / 2) };
    });
    if (!keepView) this.home();
    this.dirty = true;
  }

  // The view from the south-east, high enough to see the whole city.
  home() {
    if (!this.plan) return;
    const tallest = this.plan.buildings.reduce((m, b) => Math.max(m, b.base + b.height), 0);
    const s = Math.max(12, this.plan.side, tallest * 1.8);
    this.controls.target.set(0, Math.min(tallest * 0.3, s * 0.15), 0);
    this.camera.position.set(s * 0.75, s * 0.7, s * 0.95);
    this.controls.maxDistance = s * 4;
    this.controls.minDistance = 2;
    this.controls.update();
    this.dirty = true;
  }

  restyle(looks: Look[]) {
    if (!this.buildings || !this.plan) return;
    const c = new THREE.Color();
    looks.forEach((l, i) => { this.buildings!.setColorAt(i, c.set(l.color)); this.base[i] = l.glow; });
    if (this.buildings.instanceColor) this.buildings.instanceColor.needsUpdate = true;
    this.paint();
  }

  // Files an agent just changed: each shines and gets a beam for a while.
  edited(indexes: number[], at = performance.now()) {
    if (!this.plan) return;
    for (const i of indexes) {
      const b = this.plan.buildings[i];
      if (!b) continue;
      this.live.set(i, at);
      if (!this.beams.has(i)) {
        const r = Math.max(0.12, Math.min(b.w, b.d) * 0.28), tall = 60;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.6, tall, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.set(b.x + b.w / 2, b.base + b.height + tall / 2, b.z + b.d / 2);
        this.scene.add(beam);
        this.beams.set(i, beam);
      }
    }
  }

  get liveCount() { return this.live.size; }

  // A file someone points at: a cyan beam over it for a while, apart from the amber of edits.
  private pointer?: { beam: THREE.Mesh; at: number };
  point(i: number) {
    const b = this.plan?.buildings[i];
    if (!b) return;
    if (this.pointer) { this.scene.remove(this.pointer.beam); this.pointer.beam.geometry.dispose(); }
    const r = Math.max(0.15, Math.min(b.w, b.d) * 0.35), tall = 80;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 2.2, tall, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#5fe3ff', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(b.x + b.w / 2, b.base + b.height + tall / 2, b.z + b.d / 2);
    this.scene.add(beam);
    this.pointer = { beam, at: performance.now() };
    this.dirty = true;
  }

  pick(i: number) {
    this.picked = i;
    this.paint();
  }

  // Flies the camera to a building, keeping the angle it looks from.
  focus(i: number) {
    const b = this.plan?.buildings[i];
    if (!b) return;
    // look down on it from above the roofs around it, from the side the camera is on now
    const to = new THREE.Vector3(b.x + b.w / 2, b.base + b.height * 0.75, b.z + b.d / 2);
    const dist = Math.max(14, b.height * 1.1 + 12);
    const dir = this.camera.position.clone().sub(this.controls.target).setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 1);
    dir.normalize().multiplyScalar(dist * 0.75);
    const camTo = new THREE.Vector3(to.x + dir.x, b.base + b.height + dist * 0.95, to.z + dir.z);
    this.fly = { from: this.controls.target.clone(), to, camFrom: this.camera.position.clone(), camTo, t0: performance.now() };
    this.pick(i);
  }

  private paint() {
    if (!this.glow || !this.heat) return;
    const arr = this.glow.array as Float32Array, hot = this.heat.array as Float32Array, now = performance.now();
    for (let i = 0; i < this.base.length; i++) {
      let g = this.base[i]! * 0.6;
      if (i === this.hovered) g += 0.3;
      if (i === this.picked) g += 0.45;
      arr[i] = g;
      const at = this.live.get(i);
      // an edit warms the building to amber, pulsing, and cools over LIVE_FOR
      hot[i] = at === undefined ? 0 : 0.75 * Math.max(0, 1 - (now - at) / LIVE_FOR) * (0.7 + 0.3 * Math.sin(now / 160));
    }
    this.glow.needsUpdate = true;
    this.heat.needsUpdate = true;
    this.dirty = true;
  }

  private frame(t: number) {
    if (this.fly) {
      const k = Math.min(1, (t - this.fly.t0) / 700), e = 1 - (1 - k) ** 3;
      this.controls.target.lerpVectors(this.fly.from, this.fly.to, e);
      this.camera.position.lerpVectors(this.fly.camFrom, this.fly.camTo, e);
      if (k >= 1) this.fly = undefined;
      this.dirty = true;
    }
    this.controls.update();
    if (this.live.size) {
      const now = performance.now();
      for (const [i, at] of this.live) {
        const left = 1 - (now - at) / LIVE_FOR, beam = this.beams.get(i);
        if (left <= 0) { this.live.delete(i); if (beam) { this.scene.remove(beam); beam.geometry.dispose(); this.beams.delete(i); } continue; }
        if (beam) (beam.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.3 * left * (0.7 + 0.3 * Math.sin(now / 200));
      }
      this.paint();
    }
    if (this.pointer) {
      const left = 1 - (performance.now() - this.pointer.at) / 20_000;
      if (left <= 0) { this.scene.remove(this.pointer.beam); this.pointer.beam.geometry.dispose(); this.pointer = undefined; }
      else (this.pointer.beam.material as THREE.MeshBasicMaterial).opacity = 0.15 + 0.35 * left * (0.75 + 0.25 * Math.sin(performance.now() / 180));
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.composer.render();
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, v = new THREE.Vector3();
    // The names, biggest district first; one that would sit on a name already placed is left out, so they stay readable.
    const taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const l of this.labels) {
      v.copy(l.at).project(this.camera);
      let off = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      if (!off) {
        const hw = (l.width ??= l.el.offsetWidth || 80) / 2 + 6, box = { x0: x - hw, x1: x + hw, y0: y - 28, y1: y + 4 };
        off = taken.some((t) => box.x0 < t.x1 && box.x1 > t.x0 && box.y0 < t.y1 && box.y1 > t.y0);
        if (!off) taken.push(box);
      }
      l.el.hidden = off;
      if (!off) l.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  }
}

export function webglWorks(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
