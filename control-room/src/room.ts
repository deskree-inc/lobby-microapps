// The room: a three.js scene of desks in rows, one per agent session, seen from above and in front. The person turns
// the view by dragging, zooms with the wheel or a pinch, and clicks a robot (or its name) to pick its session. Each
// station's name floats over it as a plain HTML label, so text never goes through a texture or markup.
import {
  ACESFilmicToneMapping, AmbientLight, CanvasTexture, Color, DirectionalLight, Fog, GridHelper, HemisphereLight, Mesh,
  MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, SRGBColorSpace, Vector2,
  Vector3, WebGLRenderer, BoxGeometry, Group,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Station, type Palette } from "./station";
import { agentName, sessionName, STATUS_WORD } from "./sessions";

const SPACING_X = 2.7, SPACING_Z = 4.2;

/** Desk n's place on the floor, for a room of cols columns, rows filling from the back. */
function place(n: number, cols: number): { x: number; z: number } {
  const row = Math.floor(n / cols), col = n % cols;
  return { x: (col - (cols - 1) / 2) * SPACING_X, z: row * SPACING_Z };
}

function columnsFor(count: number): number {
  return Math.max(2, Math.min(6, Math.ceil(Math.sqrt(count * 1.6))));
}

export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => {
    const raw = css.getPropertyValue(name).trim();
    try {
      return new Color(raw || fallback);
    } catch {
      return new Color(fallback);
    }
  };
  const bg = v("--lobby-color-bg", "#111214");
  const light = bg.getHSL({ h: 0, s: 0, l: 0 }).l > 0.5;
  return {
    bg,
    floor: light ? new Color(0xd9dbe0) : new Color(0x1a1c22),
    line: light ? new Color(0xbfc3cc) : new Color(0x2a2e38),
    desk: light ? new Color(0xb8bcc6) : new Color(0x4a4f5c),
    body: light ? new Color(0xe9ebef) : new Color(0xc9ced8),
    text: css.getPropertyValue("--lobby-color-text").trim() || "#ececec",
    status: {
      running: v("--lobby-color-running", "#60a5fa"),
      waiting: v("--lobby-color-waiting", "#facc14"),
      idle: v("--lobby-color-idle", "#a1a1aa"),
      finished: v("--lobby-color-finished", "#34d399"),
      stale: v("--lobby-color-stale", "#71717a"),
    },
    harness: { "claude-code": new Color(0xd97757), codex: new Color(0x10a37f), cursor: new Color(0x8b7cf6), opencode: new Color(0xe06c9f), antigravity: new Color(0x3b9eff) },
    selected: v("--lobby-color-focus", "#6f9dff"),
  };
}

function zTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#ffffff";
    g.font = "700 52px ui-sans-serif, system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("z", 32, 34);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Frees the geometry and materials under a group that is about to be emptied. */
function dispose(group: Group): void {
  group.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    }
  });
}

export interface RoomEvents {
  pick(key: string | null): void;
}

export class Room {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(42, 1, 0.1, 200);
  private controls: OrbitControls;
  private stations = new Map<string, Station>();
  private spare: Station[] = [];
  private labels = new Map<string, HTMLButtonElement>();
  private empties = new Group();
  private palette = readPalette();
  private z = zTexture();
  private ray = new Raycaster();
  private pointer = new Vector2();
  private hovered: Station | null = null;
  private selected: string | null = null;
  private floor: Mesh;
  private grid: GridHelper;
  private walls = new Group();
  private flight: { from: Vector3; to: Vector3; camFrom: Vector3; camTo: Vector3; start: number } | null = null;
  private start = performance.now();
  private cols = 3;
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private size = new Vector2();
  private tmp = new Vector3();
  private downAt = new Vector2();
  private frames = 0;

  constructor(private host: HTMLElement, private labelLayer: HTMLElement, private events: RoomEvents) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.domElement.className = "room-canvas";
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute("aria-label", "The control room: drag to turn, scroll to zoom, click a robot to see its session");
    host.prepend(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 40;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = 1.35;
    this.controls.screenSpacePanning = false;

    // Light: a soft sky, a key light that casts the shadows, and a little fill.
    const hemi = new HemisphereLight(0xdfe8ff, 0x20232b, 1.1);
    const key = new DirectionalLight(0xffffff, 2.2);
    key.position.set(-8, 14, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -18;
    key.shadow.camera.right = 18;
    key.shadow.camera.top = 18;
    key.shadow.camera.bottom = -18;
    key.shadow.camera.far = 60;
    key.shadow.bias = -0.0005;
    key.shadow.radius = 4;
    this.scene.add(hemi, key, key.target, new AmbientLight(0xffffff, 0.15));

    this.floor = new Mesh(new PlaneGeometry(200, 200), new MeshStandardMaterial({ color: this.palette.floor, roughness: 0.95 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.grid = new GridHelper(200, 100, this.palette.line, this.palette.line);
    this.grid.position.y = 0.005;
    this.scene.add(this.floor, this.grid, this.walls, this.empties);
    this.applyPalette();

    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointermove", (e) => this.hover(e));
    canvas.addEventListener("pointerdown", (e) => this.downAt.set(e.clientX, e.clientY));
    canvas.addEventListener("pointerup", (e) => {
      // A drag turns the view; only a click that stayed put picks.
      if (Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > 5) return;
      const s = this.stationAt(e);
      this.events.pick(s ? s.key : null);
    });
    canvas.addEventListener("pointerleave", () => this.setHover(null));
    this.controls.addEventListener("start", () => (this.flight = null));
    new ResizeObserver(() => this.resize()).observe(host);
    matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => this.setPalette());
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => (this.calm = e.matches));
    this.resize();
    this.layout(true);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** How many frames have been drawn, for the tests to see the room is alive. */
  get framesDrawn(): number {
    return this.frames;
  }

  /** Shows these sessions, each at the desk the seating gave it. */
  show(records: readonly SessionRecord[], desks: ReadonlyMap<string, number>): void {
    const keep = new Set(records.map((r) => r.key));
    for (const [key, st] of this.stations) {
      if (keep.has(key)) continue;
      this.scene.remove(st.root);
      this.spare.push(st);
      this.stations.delete(key);
      this.labels.get(key)?.remove();
      this.labels.delete(key);
    }
    const before = this.cols;
    const most = Math.max(-1, ...records.map((r) => desks.get(r.key) ?? 0));
    this.cols = records.length === 0 ? 3 : columnsFor(Math.max(most + 1, records.length));
    for (const r of records) {
      let st = this.stations.get(r.key);
      if (!st) {
        st = this.spare.pop() ?? new Station(this.palette, this.z);
        this.stations.set(r.key, st);
        this.scene.add(st.root);
      }
      st.set(r);
      st.setSelected(r.key === this.selected);
      const { x, z } = place(desks.get(r.key) ?? 0, this.cols);
      st.root.position.set(x, 0, z);
      this.label(r);
    }
    const grew = this.cols !== before || this.stations.size !== records.length;
    this.layout(grew || this.frames === 0);
  }

  private label(r: SessionRecord): void {
    let b = this.labels.get(r.key);
    if (!b) {
      b = document.createElement("button");
      b.type = "button";
      b.className = "label";
      const name = document.createElement("span");
      name.className = "label-name";
      const status = document.createElement("span");
      status.className = "label-status";
      b.append(name, status);
      const key = r.key;
      b.addEventListener("click", () => this.events.pick(key));
      this.labelLayer.append(b);
      this.labels.set(r.key, b);
    }
    b.dataset.status = r.status;
    b.dataset.key = r.key;
    (b.querySelector(".label-name") as HTMLElement).textContent = sessionName(r);
    (b.querySelector(".label-status") as HTMLElement).textContent =
      r.status === "waiting" && r.waitingTool ? `${STATUS_WORD.waiting}: ${r.waitingTool}` : STATUS_WORD[r.status];
    b.title = `${agentName(r.harness)} in ${r.cwd}`;
  }

  /** Marks one session as picked, or none. */
  select(key: string | null): void {
    this.selected = key;
    for (const [k, st] of this.stations) st.setSelected(k === key);
    for (const [k, b] of this.labels) b.classList.toggle("on", k === key);
  }

  /** Flies the view to a session's desk. */
  focus(key: string): void {
    const st = this.stations.get(key);
    if (!st) return;
    const to = st.root.position.clone().add(new Vector3(0, 1.2, -0.5));
    const offset = this.camera.position.clone().sub(this.controls.target).setLength(7.5);
    this.flight = { from: this.controls.target.clone(), to, camFrom: this.camera.position.clone(), camTo: to.clone().add(offset), start: performance.now() };
  }

  /** Brings the whole room back into view. */
  overview(): void {
    const { target, camera } = this.home();
    this.flight = { from: this.controls.target.clone(), to: target, camFrom: this.camera.position.clone(), camTo: camera, start: performance.now() };
  }

  private home(): { target: Vector3; camera: Vector3 } {
    const n = Math.max(this.stations.size, this.stations.size === 0 ? 6 : 1);
    const rows = Math.max(1, Math.ceil(n / this.cols));
    const width = this.cols * SPACING_X, depth = rows * SPACING_Z;
    const target = new Vector3(0, 1.4, (rows - 1) * SPACING_Z / 2 - 1);
    const aspect = this.size.x / Math.max(1, this.size.y) || 1.6;
    const span = Math.max(width / Math.min(aspect, 1.8), depth * 0.9, 6);
    const dist = span * 1.3 + 5;
    const camera = target.clone().add(new Vector3(0, 0.85, 0.62).normalize().multiplyScalar(dist));
    return { target, camera };
  }

  private layout(reframe: boolean): void {
    // Walls behind and to the sides of the rows, and a few empty desks when nobody is in.
    const rows = Math.max(1, Math.ceil(Math.max(this.stations.size, this.stations.size === 0 ? 6 : 1) / this.cols));
    dispose(this.walls);
    this.walls.clear();
    const wallMat = new MeshStandardMaterial({ color: this.palette.floor.clone().offsetHSL(0, 0, 0.03), roughness: 0.9 });
    const stripMat = new MeshStandardMaterial({ color: this.palette.selected, emissive: this.palette.selected, emissiveIntensity: 0.6 });
    const w = this.cols * SPACING_X + 4, backZ = -2.6;
    const back = new Mesh(new BoxGeometry(w, 4, 0.2), wallMat);
    back.position.set(0, 2, backZ);
    back.receiveShadow = true;
    const strip = new Mesh(new BoxGeometry(w, 0.05, 0.05), stripMat);
    strip.position.set(0, 3.2, backZ + 0.12);
    this.walls.add(back, strip);
    for (const side of [-1, 1]) {
      const d = rows * SPACING_Z + 3;
      const wall = new Mesh(new BoxGeometry(0.2, 4, d), wallMat);
      wall.position.set(side * w / 2, 2, backZ + d / 2);
      wall.receiveShadow = true;
      this.walls.add(wall);
    }
    dispose(this.empties);
    this.empties.clear();
    if (this.stations.size === 0) {
      const deskMat = new MeshStandardMaterial({ color: this.palette.desk, roughness: 0.7 });
      for (let i = 0; i < 6; i += 1) {
        const p = place(i, 3);
        const top = new Mesh(new BoxGeometry(1.7, 0.07, 0.8), deskMat);
        top.position.set(p.x, 0.76, p.z);
        top.castShadow = top.receiveShadow = true;
        this.empties.add(top);
        for (const [dx, dz] of [[-0.78, -0.34], [0.78, -0.34], [-0.78, 0.34], [0.78, 0.34]] as const) {
          const leg = new Mesh(new BoxGeometry(0.06, 0.72, 0.06), deskMat);
          leg.position.set(p.x + dx, 0.36, p.z + dz);
          leg.castShadow = true;
          this.empties.add(leg);
        }
      }
    }
    if (reframe) {
      const { target, camera } = this.home();
      this.controls.target.copy(target);
      this.camera.position.copy(camera);
      this.controls.update();
    }
  }

  private setPalette(): void {
    this.palette = readPalette();
    this.applyPalette();
    for (const st of [...this.stations.values(), ...this.spare]) st.setPalette(this.palette);
    this.layout(false);
  }

  private applyPalette(): void {
    const p = this.palette;
    this.scene.background = p.bg;
    this.scene.fog = new Fog(p.bg, 26, 70);
    (this.floor.material as MeshStandardMaterial).color.copy(p.floor);
    this.scene.remove(this.grid);
    this.grid.dispose();
    this.grid = new GridHelper(200, 100, p.line, p.line);
    this.grid.position.y = 0.005;
    this.scene.add(this.grid);
  }

  private resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (w === 0 || h === 0) return;
    this.size.set(w, h);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private stationAt(e: PointerEvent): Station | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.pointer, this.camera);
    const hits = this.ray.intersectObjects([...this.stations.values()].map((s) => s.hit), false);
    const key = hits[0]?.object.userData.key as string | undefined;
    return key ? this.stations.get(key) ?? null : null;
  }

  private hover(e: PointerEvent): void {
    if (e.buttons !== 0) return;
    this.setHover(this.stationAt(e));
  }

  private setHover(st: Station | null): void {
    if (this.hovered === st) return;
    this.hovered?.setHovered(false);
    this.hovered = st;
    st?.setHovered(true);
    this.renderer.domElement.classList.toggle("pointing", st !== null);
  }

  private frame(): void {
    const now = performance.now();
    if (this.flight) {
      const f = this.flight, k = Math.min(1, (now - f.start) / (this.calm ? 1 : 900));
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.controls.target.lerpVectors(f.from, f.to, e);
      this.camera.position.lerpVectors(f.camFrom, f.camTo, e);
      if (k >= 1) this.flight = null;
    }
    this.controls.update();
    const t = (now - this.start) / 1000;
    for (const st of this.stations.values()) st.animate(t, this.calm);
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
    this.frames += 1;
  }

  private placeLabels(): void {
    const w = this.size.x, h = this.size.y;
    for (const [key, b] of this.labels) {
      const st = this.stations.get(key);
      if (!st) continue;
      st.labelAnchor.getWorldPosition(this.tmp);
      const dist = this.tmp.distanceTo(this.camera.position);
      this.tmp.project(this.camera);
      const behind = this.tmp.z > 1;
      const x = (this.tmp.x * 0.5 + 0.5) * w, y = (-this.tmp.y * 0.5 + 0.5) * h;
      b.hidden = behind || x < -100 || x > w + 100 || y < -40 || y > h + 40;
      const scale = Math.max(0.6, Math.min(1, 14 / dist));
      b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
      b.style.zIndex = String(1000 - Math.round(dist * 10));
      b.style.opacity = String(Math.max(0.45, Math.min(1, 1.4 - dist / 30)));
    }
  }
}
