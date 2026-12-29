// One desk in the room: the desk, a chair, the robot that stands for one agent session, and the screen floating
// behind it. The robot types while its session works, raises a hand while it waits on the person, nods off while it
// is idle, leans back once it has finished, and greys over when its session has gone quiet.
import {
  BoxGeometry, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PlaneGeometry, RingGeometry, SphereGeometry, SRGBColorSpace,
  Sprite, SpriteMaterial,
} from "three";

export interface Palette {
  bg: Color;
  floor: Color;
  line: Color;
  desk: Color;
  body: Color;
  text: string;
  status: Record<SessionStatus, Color>;
  harness: Record<HarnessId, Color>;
  selected: Color;
}

// Shared geometry: every station is built from the same few shapes.
const G = {
  deskTop: new BoxGeometry(1.7, 0.07, 0.8),
  deskLeg: new BoxGeometry(0.06, 0.72, 0.06),
  keyboard: new BoxGeometry(0.62, 0.03, 0.2),
  mug: new CylinderGeometry(0.06, 0.05, 0.13, 16),
  seat: new CylinderGeometry(0.32, 0.32, 0.07, 24),
  seatBack: new BoxGeometry(0.58, 0.5, 0.06),
  stem: new CylinderGeometry(0.04, 0.04, 0.42, 8),
  base: new CylinderGeometry(0.26, 0.26, 0.03, 5),
  torso: new CapsuleGeometry(0.21, 0.26, 6, 16),
  chest: new BoxGeometry(0.24, 0.16, 0.04),
  head: new BoxGeometry(0.44, 0.34, 0.36),
  visor: new PlaneGeometry(0.36, 0.2),
  eye: new SphereGeometry(0.042, 12, 8),
  antenna: new CylinderGeometry(0.012, 0.012, 0.16, 6),
  tip: new SphereGeometry(0.038, 12, 8),
  upper: new CapsuleGeometry(0.055, 0.2, 4, 8),
  fore: new CapsuleGeometry(0.05, 0.18, 4, 8),
  hand: new SphereGeometry(0.065, 12, 8),
  thigh: new CapsuleGeometry(0.075, 0.24, 4, 8),
  panel: new PlaneGeometry(1.5, 0.75),
  frame: new PlaneGeometry(1.56, 0.81),
  ring: new RingGeometry(0.95, 1.08, 48),
  hit: new BoxGeometry(1.9, 2.4, 2.2),
};

const SCREEN_W = 256, SCREEN_H = 128;

/** An arm: a shoulder joint, the upper arm hanging from it, an elbow joint, the forearm and the hand. */
interface Arm { shoulder: Group; elbow: Group }

export class Station {
  readonly root = new Group();
  /** The invisible box a click lands on. */
  readonly hit: Mesh;
  /** Where the name label sits, above the screen. */
  readonly labelAnchor = new Object3D();
  key = "";
  status: SessionStatus = "idle";
  waitingTool = "";
  harness: HarnessId = "claude-code";

  private robot = new Group();
  private head = new Group();
  private torso: Mesh;
  private eyes: Mesh[] = [];
  private left: Arm;
  private right: Arm;
  private chair = new Group();
  private screen: Mesh;
  private screenFrame: Mesh;
  private canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private texture: CanvasTexture;
  private ring: Mesh;
  private zs: Sprite[] = [];
  private mats: {
    body: MeshStandardMaterial; chest: MeshStandardMaterial; eye: MeshStandardMaterial; tip: MeshStandardMaterial;
    ring: MeshBasicMaterial; frame: MeshBasicMaterial; screen: MeshBasicMaterial;
  };
  private seed = Math.random() * 100;
  private lines: number[] = [];
  private lastDraw = -1;
  private selected = false;
  private hovered = false;

  constructor(private palette: Palette, zTexture: CanvasTexture) {
    const p = palette;
    const std = (color: Color, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) =>
      new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, ...extra });
    const body = std(p.body, { metalness: 0.35, roughness: 0.4 });
    const dark = std(new Color(0x15171c), { roughness: 0.3 });
    const deskMat = std(p.desk, { roughness: 0.7 });
    const legMat = std(new Color(0x3a3d45), { metalness: 0.6, roughness: 0.35 });
    this.mats = {
      body,
      chest: std(p.harness["claude-code"], { emissiveIntensity: 0.25 }),
      eye: new MeshStandardMaterial({ color: 0x000000, emissive: p.status.running, emissiveIntensity: 1.6 }),
      tip: new MeshStandardMaterial({ color: 0x000000, emissive: p.status.running, emissiveIntensity: 1.4 }),
      ring: new MeshBasicMaterial({ color: p.status.waiting, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false }),
      frame: new MeshBasicMaterial({ color: p.status.running, transparent: true, opacity: 0.35, side: DoubleSide, depthWrite: false }),
      screen: new MeshBasicMaterial({ transparent: true, opacity: 0.92, side: DoubleSide, depthWrite: false }),
    };
    const mesh = (g: BoxGeometry | CylinderGeometry | CapsuleGeometry | SphereGeometry | PlaneGeometry, m: MeshStandardMaterial | MeshBasicMaterial, shadow = true) => {
      const x = new Mesh(g, m);
      x.castShadow = shadow;
      x.receiveShadow = shadow;
      return x;
    };

    // The desk, in front of the robot, with a keyboard and a mug.
    const desk = new Group();
    const top = mesh(G.deskTop, deskMat);
    top.position.y = 0.76;
    desk.add(top);
    for (const [x, z] of [[-0.78, -0.34], [0.78, -0.34], [-0.78, 0.34], [0.78, 0.34]] as const) {
      const leg = mesh(G.deskLeg, legMat);
      leg.position.set(x, 0.36, z);
      desk.add(leg);
    }
    const keyboard = mesh(G.keyboard, dark);
    keyboard.position.set(0, 0.81, -0.12);
    desk.add(keyboard);
    const mug = mesh(G.mug, std(p.harness.codex, { roughness: 0.3 }));
    mug.position.set(0.62, 0.86, 0.12);
    desk.add(mug);
    this.root.add(desk);

    // The chair, behind the desk, facing it and the camera.
    this.chair.position.set(0, 0, -0.78);
    this.chair.scale.setScalar(1.18);
    const seat = mesh(G.seat, dark);
    seat.position.y = 0.46;
    const back = mesh(G.seatBack, dark);
    back.position.set(0, 0.78, -0.3);
    back.rotation.x = -0.12;
    const stem = mesh(G.stem, legMat);
    stem.position.y = 0.22;
    const base = mesh(G.base, legMat);
    base.position.y = 0.02;
    this.chair.add(seat, back, stem, base);
    this.root.add(this.chair);

    // The robot, seated on the chair.
    this.robot.position.set(0, 0, -0.78);
    this.robot.scale.setScalar(1.18);
    this.torso = mesh(G.torso, body);
    this.torso.position.y = 0.9;
    const chest = mesh(G.chest, this.mats.chest);
    chest.position.set(0, 0.95, 0.2);
    this.robot.add(this.torso, chest);
    for (const x of [-0.11, 0.11]) {
      const thigh = mesh(G.thigh, body);
      thigh.rotation.x = Math.PI / 2;
      thigh.position.set(x, 0.56, 0.16);
      this.robot.add(thigh);
    }
    this.head.position.y = 1.34;
    const skull = mesh(G.head, body);
    const visor = mesh(G.visor, dark, false);
    visor.position.set(0, 0.0, 0.181);
    this.head.add(skull, visor);
    for (const x of [-0.085, 0.085]) {
      const eye = mesh(G.eye, this.mats.eye, false);
      eye.position.set(x, 0.01, 0.19);
      eye.scale.z = 0.4;
      this.eyes.push(eye);
      this.head.add(eye);
    }
    const antenna = mesh(G.antenna, legMat);
    antenna.position.y = 0.25;
    const tip = mesh(G.tip, this.mats.tip, false);
    tip.position.y = 0.34;
    this.head.add(antenna, tip);
    this.robot.add(this.head);
    const arm = (side: number): Arm => {
      const shoulder = new Group();
      shoulder.position.set(0.29 * side, 1.08, 0.02);
      const upper = mesh(G.upper, body);
      upper.position.y = -0.15;
      const elbow = new Group();
      elbow.position.y = -0.3;
      const fore = mesh(G.fore, body);
      fore.position.y = -0.13;
      const hand = mesh(G.hand, dark);
      hand.position.y = -0.28;
      elbow.add(fore, hand);
      shoulder.add(upper, elbow);
      this.robot.add(shoulder);
      return { shoulder, elbow };
    };
    this.left = arm(-1);
    this.right = arm(1);
    this.root.add(this.robot);

    // The screen, floating behind and above the robot, tilted towards the camera.
    const c = this.canvas.getContext("2d");
    if (!c) throw new Error("no 2d canvas");
    this.canvas.width = SCREEN_W;
    this.canvas.height = SCREEN_H;
    this.ctx = c;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.mats.screen.map = this.texture;
    this.screenFrame = new Mesh(G.frame, this.mats.frame);
    this.screen = new Mesh(G.panel, this.mats.screen);
    const holo = new Group();
    holo.position.set(0, 2.3, -1.3);
    holo.rotation.x = -0.18;
    this.screen.position.z = 0.005;
    holo.add(this.screenFrame, this.screen);
    this.root.add(holo);
    this.labelAnchor.position.set(0, 2.8, -1.35);
    this.root.add(this.labelAnchor);

    // A ring on the floor and a marker over the head, lit while the session waits on the person.
    this.ring = new Mesh(G.ring, this.mats.ring);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.set(0, 0.012, -0.35);
    this.root.add(this.ring);

    // Three Zs drifting up while the robot sleeps.
    for (let i = 0; i < 3; i += 1) {
      const z = new Sprite(new SpriteMaterial({ map: zTexture, color: p.status.idle, transparent: true, depthWrite: false }));
      z.visible = false;
      this.zs.push(z);
      this.root.add(z);
    }

    this.hit = new Mesh(G.hit, new MeshBasicMaterial({ visible: false }));
    this.hit.position.set(0, 1.2, -0.45);
    this.root.add(this.hit);
  }

  /** Points the station at one session. */
  set(s: SessionRecord): void {
    const changed = s.status !== this.status || s.harness !== this.harness || (s.waitingTool ?? "") !== this.waitingTool;
    this.key = s.key;
    this.hit.userData.key = s.key;
    this.status = s.status;
    this.harness = s.harness;
    this.waitingTool = s.waitingTool ?? "";
    if (changed) this.recolour();
  }

  setPalette(palette: Palette): void {
    this.palette = palette;
    this.recolour();
  }

  setSelected(on: boolean): void {
    this.selected = on;
    this.recolour();
  }

  setHovered(on: boolean): void {
    if (this.hovered === on) return;
    this.hovered = on;
    this.recolour();
  }

  private recolour(): void {
    const p = this.palette, c = p.status[this.status];
    const off = this.status === "stale";
    this.mats.eye.emissive.copy(off ? new Color(0x222222) : c);
    this.mats.tip.emissive.copy(off ? new Color(0x222222) : c);
    const chest = p.harness[this.harness] ?? p.desk; // an agent this version doesn't know has a plain chest plate
    this.mats.chest.color.copy(chest);
    this.mats.chest.emissive.copy(chest);
    this.mats.body.color.copy(p.body).multiplyScalar(off ? 0.55 : this.status === "finished" ? 0.85 : 1);
    this.mats.frame.color.copy(this.selected ? p.selected : c);
    this.mats.frame.opacity = this.selected ? 0.9 : this.hovered ? 0.6 : 0.35;
    this.mats.ring.color.copy(this.selected ? p.selected : c);
    this.lastDraw = -1;
  }

  /** Moves the robot and redraws its screen, at time t in seconds. calm softens every motion, for reduced motion. */
  animate(t: number, calm: boolean): void {
    const k = calm ? 0.25 : 1, s = this.seed, st = this.status;
    const L = this.left, R = this.right, head = this.head;
    // A rest pose each frame, which each status then changes.
    let torsoY = 0.9, headX = 0, headY = 0, headZ = 0, lean = 0;
    let lS = -0.55, lE = -1.15, rS = -0.55, rE = -1.15, rZ = 0, lZ = 0, eyeY = 1;

    if (st === "running") {
      // Typing: forearms tapping out of step, the head nodding along to the screen now and then.
      lS = -0.95; rS = -0.95;
      lE = -0.75 + Math.sin(t * 17 + s) * 0.16 * k;
      rE = -0.75 + Math.sin(t * 17 + s + 2.1) * 0.16 * k;
      headX = 0.12 + Math.sin(t * 2.3 + s) * 0.05 * k;
      headY = Math.sin(t * 0.7 + s) * 0.18 * k;
      torsoY = 0.9 + Math.sin(t * 8 + s) * 0.006 * k;
      eyeY = Math.sin(t * 0.9 + s) > 0.97 ? 0.15 : 1;
    } else if (st === "waiting") {
      // A hand up and waving, the head turned to the person.
      rS = -2.75; rE = -0.25;
      rZ = 0.4 + Math.sin(t * 6 + s) * 0.3 * k;
      lS = -0.6; lE = -1.0;
      headX = -0.12;
      headZ = Math.sin(t * 3 + s) * 0.08 * k;
      torsoY = 0.92 + Math.abs(Math.sin(t * 3 + s)) * 0.02 * k;
      eyeY = Math.sin(t * 1.3 + s) > 0.95 ? 0.15 : 1;
    } else if (st === "idle") {
      // Asleep at the desk: head down, eyes shut, breathing slowly.
      lS = -0.75; rS = -0.75; lE = -1.35; rE = -1.35;
      headX = 0.5 + Math.sin(t * 1.1 + s) * 0.04 * k;
      headZ = 0.12;
      torsoY = 0.88 + Math.sin(t * 1.1 + s) * 0.012 * k;
      eyeY = 0.12;
    } else if (st === "finished") {
      // Done: leaning back, hands behind the head.
      lean = -0.22;
      lS = -2.7; rS = -2.7; lE = -2.3; rE = -2.3; lZ = 0.5; rZ = -0.5;
      headX = -0.2;
      eyeY = 0.45;
    } else {
      // Gone quiet: slumped to one side, still.
      lS = -0.1; rS = -0.1; lE = -0.1; rE = -0.1;
      headX = 0.35; headZ = 0.35;
      torsoY = 0.86;
      eyeY = 0.3;
    }

    this.torso.position.y = torsoY;
    this.robot.rotation.x = lean;
    head.position.y = torsoY + 0.44;
    head.rotation.set(headX, headY, headZ);
    L.shoulder.rotation.set(lS, 0, lZ);
    L.elbow.rotation.x = lE;
    R.shoulder.rotation.set(rS, 0, rZ);
    R.elbow.rotation.x = rE;
    for (const e of this.eyes) e.scale.y = eyeY;
    this.mats.eye.emissiveIntensity = st === "waiting" ? 1.4 + Math.sin(t * 5) * 0.6 : 1.6;
    this.mats.tip.emissiveIntensity = st === "waiting" ? 1.2 + Math.max(0, Math.sin(t * 6 + s)) * 2.5 : 1.4;

    const waiting = st === "waiting";
    const pulse = (t * 0.9 + s) % 1;
    this.ring.visible = waiting || this.selected;
    this.mats.ring.opacity = this.selected ? 0.85 : waiting ? 0.75 * (1 - pulse) : 0;
    this.ring.scale.setScalar(this.selected ? 1 : 0.7 + pulse * (calm ? 0.1 : 0.5));

    const sleeping = st === "idle";
    this.zs.forEach((z, i) => {
      z.visible = sleeping;
      if (!sleeping) return;
      const phase = ((t * 0.35 * (calm ? 0.5 : 1) + i / 3 + s) % 1);
      z.position.set(0.25 + phase * 0.4, 1.8 + phase * 0.7, -0.7);
      const size = 0.12 + phase * 0.14;
      z.scale.set(size, size, size);
      (z.material as SpriteMaterial).opacity = Math.sin(phase * Math.PI) * 0.9;
    });

    // The screen redraws about eight times a second, which is plenty for scrolling text.
    const frame = Math.floor(t * (st === "running" ? 8 : 2));
    if (frame !== this.lastDraw) {
      this.lastDraw = frame;
      this.drawScreen(frame);
      this.texture.needsUpdate = true;
    }
  }

  private drawScreen(frame: number): void {
    const g = this.ctx, p = this.palette, st = this.status;
    const c = `#${p.status[st].getHexString()}`;
    g.clearRect(0, 0, SCREEN_W, SCREEN_H);
    g.fillStyle = "rgba(10, 12, 18, 0.82)";
    g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    g.font = "600 20px ui-monospace, Menlo, monospace";
    g.textBaseline = "middle";
    if (st === "running") {
      // Lines of "code" scrolling up, each a few coloured runs.
      if (this.lines.length === 0) for (let i = 0; i < 8; i += 1) this.lines.push(this.rand(i));
      this.lines.push(this.rand(frame));
      this.lines.shift();
      this.lines.forEach((seed, row) => {
        let x = 14 + (Math.floor(seed * 7) % 4) * 14;
        let r = seed;
        for (let run = 0; run < 4 && x < SCREEN_W - 20; run += 1) {
          r = (r * 9301 + 49297) % 233280 / 233280;
          const w = 10 + r * 52;
          g.fillStyle = run === 0 ? c : run % 2 ? "rgba(236,236,236,0.55)" : "rgba(236,236,236,0.3)";
          g.fillRect(x, 10 + row * 14, w, 7);
          x += w + 7;
        }
      });
      if (frame % 2 === 0) {
        g.fillStyle = c;
        g.fillRect(14, 10 + 7 * 14, 9, 9);
      }
    } else if (st === "waiting") {
      const on = frame % 2 === 0;
      g.strokeStyle = c;
      g.lineWidth = on ? 6 : 3;
      g.strokeRect(5, 5, SCREEN_W - 10, SCREEN_H - 10);
      g.fillStyle = c;
      g.textAlign = "center";
      g.font = "700 26px ui-sans-serif, system-ui, sans-serif";
      g.fillText("NEEDS YOU", SCREEN_W / 2, 48);
      g.font = "500 18px ui-monospace, Menlo, monospace";
      g.fillStyle = "rgba(236,236,236,0.85)";
      g.fillText(this.fit(this.waitingTool || "waiting", SCREEN_W - 32), SCREEN_W / 2, 86);
      g.textAlign = "left";
    } else if (st === "idle") {
      g.fillStyle = c;
      g.globalAlpha = 0.5;
      const x = 30 + ((frame * 23) % (SCREEN_W - 60)), y = 30 + ((frame * 37) % (SCREEN_H - 60));
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    } else if (st === "finished") {
      g.strokeStyle = c;
      g.lineWidth = 10;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(98, 66);
      g.lineTo(120, 88);
      g.lineTo(162, 42);
      g.stroke();
    } else {
      for (let i = 0; i < 260; i += 1) {
        g.fillStyle = `rgba(200,200,200,${this.rand(frame * 300 + i) * 0.25})`;
        g.fillRect(this.rand(i + frame) * SCREEN_W, this.rand(i * 7 + frame) * SCREEN_H, 3, 3);
      }
    }
  }

  private rand(n: number): number {
    const x = Math.sin(n * 12.9898 + this.seed * 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  private fit(text: string, width: number): string {
    if (this.ctx.measureText(text).width <= width) return text;
    let t = text;
    while (t.length > 1 && this.ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1);
    return `${t}…`;
  }
}
