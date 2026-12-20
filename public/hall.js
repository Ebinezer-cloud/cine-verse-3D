// The 3D cinema hall.
import * as THREE from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

export const ROWS = 'ABCDEFGHIJKL';
export const PER_ROW = 16;
export const tierOf = (row) => (row < 4 ? 'classic' : row < 9 ? 'prime' : 'recliner');

const SEAT_W = 0.78, ROW_D = 1.35, STEP = 0.27, AISLE = 1.5, FRONT_Z = -4;
const COLORS = {
  classic: 0x8a2231, prime: 0x7a1c3c, recliner: 0x66203f,
  taken: 0x2b2830, hover: 0xd4556a, selected: 0xffa51f,
};

function seatPos(row, col) {
  const block = col < 4 ? -1 : col < 12 ? 0 : 1; // two aisles
  const x = (col - 7.5) * SEAT_W + block * AISLE;
  return new THREE.Vector3(x, row * STEP, FRONT_Z + row * ROW_D);
}
const HALF_W = seatPos(0, 15).x + 1.6;
const BACK_Z = FRONT_Z + ROWS.length * ROW_D + 1.2;
const SCREEN_Z = -13;
const SCREEN = { w: 14, h: 6, y: 4.1 };

export class Hall {
  constructor(container, { onSeatClick, onHover }) {
    this.container = container;
    this.onSeatClick = onSeatClick;
    this.onHover = onHover;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.4;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x08040c);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    this.taken = new Set();
    this.selected = new Set();
    this.hover = -1;
    this.mode = 'overview';
    this.orbit = { yaw: 0, pitch: 0.52, dist: 19 };
    this.look = { yaw: 0, pitch: 0 };
    this.target = new THREE.Vector3(0, 0.8, 1);
    this.camPos = new THREE.Vector3(0, 14, 24);
    this.camLook = this.target.clone();
    this.buildRoom();
    this.buildSeats();
    this.buildScreen();
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  box(w, h, d, color, x, y, z, extra = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra }));
    m.position.set(x, y, z);
    this.scene.add(m);
    return m;
  }

  buildRoom() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffe4d6, 0x2a1638, 1.7));
    const key = new THREE.DirectionalLight(0xfff0e0, 1.1);
    key.position.set(4, 14, 8);
    s.add(key);
    this.screenLight = new THREE.PointLight(0xb9d2ff, 60, 30, 1.6);
    this.screenLight.position.set(0, 4, SCREEN_Z + 3);
    s.add(this.screenLight);

    const depth = BACK_Z - SCREEN_Z;
    const midZ = (BACK_Z + SCREEN_Z) / 2;
    this.box(HALF_W * 2, 0.2, depth, 0x1c1018, 0, -0.65, midZ);
    // stepped floor under each row, with glowing aisle lights
    for (let r = 0; r < ROWS.length; r++) {
      const y = r * STEP, z = FRONT_Z + r * ROW_D;
      this.box(HALF_W * 2, y + 0.55, ROW_D, 0x2a1822, 0, (y - 0.55) / 2, z);
      for (const col of [3.5, 11.5]) {
        const x = (seatPos(0, Math.floor(col)).x + seatPos(0, Math.ceil(col)).x) / 2;
        this.box(AISLE * 0.8, 0.02, 0.05, 0x39d5ff, x, y + 0.012, z - ROW_D / 2 + 0.04, { emissive: 0x39d5ff, emissiveIntensity: 1.5 });
      }
    }
    // walls, panels and sconces
    const sconce = new THREE.MeshBasicMaterial({ color: 0xffd9a8 });
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffb877, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      // single-sided planes so the wall never blocks an outside camera
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(depth, 11), new THREE.MeshStandardMaterial({ color: 0x55303f, roughness: 1 }));
      wall.position.set(side * HALF_W, 4.5, midZ);
      wall.rotation.y = -side * Math.PI / 2;
      s.add(wall);
      for (let z = SCREEN_Z + 4; z < BACK_Z - 1; z += 3.6) {
        const y = 4.6 + Math.max(0, z - FRONT_Z) * 0.13;
        this.box(0.12, 9, 0.14, 0x2b141f, side * (HALF_W - 0.07), 4, z + 1.8);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), sconce);
        lamp.position.set(side * (HALF_W - 0.15), y, z);
        const beam = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.6, 20, 1, true), beamMat);
        beam.position.set(side * (HALF_W - 0.35), y - 1.3, z);
        s.add(lamp, beam);
      }
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 12), new THREE.MeshStandardMaterial({ color: 0x3a1e2c }));
    back.position.set(0, 5, BACK_Z);
    back.rotation.y = Math.PI;
    s.add(back);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 12), new THREE.MeshStandardMaterial({ color: 0x1b0e16 }));
    front.position.set(0, 5, SCREEN_Z - 0.3);
    s.add(front);
  }

  buildSeats() {
    const rb = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, r);
    // [geometry, x, y, z, tilt, shade]   seats face -z (towards the screen)
    this.parts = [
      [rb(0.56, 0.2, 0.6), 0, 0.36, -0.02, 0, 1],
      [rb(0.56, 0.48, 0.2), 0, 0.66, 0.34, 0.14, 1],
      [rb(0.52, 0.3, 0.2), 0, 1.04, 0.41, 0.14, 1.12],
      [rb(0.14, 0.42, 0.72, 0.05), -0.35, 0.36, 0.05, 0, 0.72],
      [rb(0.14, 0.42, 0.72, 0.05), 0.35, 0.36, 0.05, 0, 0.72],
      [rb(0.5, 0.16, 0.5, 0.04), 0, 0.16, 0.04, 0, 0.4],
    ];
    const count = ROWS.length * PER_ROW;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.05 });
    const dummy = new THREE.Object3D();
    this.meshes = this.parts.map(([geo, x, y, z, tilt]) => {
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      for (let i = 0; i < count; i++) {
        const p = seatPos(Math.floor(i / PER_ROW), i % PER_ROW);
        dummy.position.set(p.x + x, p.y + y, p.z + z);
        dummy.rotation.set(tilt, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
      return mesh;
    });
    // glow pads under selected seats
    this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.95, 1.05).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }), 10);
    this.glow.count = 0;
    this.glow.frustumCulled = false;
    this.scene.add(this.glow);
    this.paint();
  }

  seatId(i) { return ROWS[Math.floor(i / PER_ROW)] + ((i % PER_ROW) + 1); }
  index(id) { return ROWS.indexOf(id[0]) * PER_ROW + Number(id.slice(1)) - 1; }

  paint() {
    const c = new THREE.Color();
    for (let i = 0; i < ROWS.length * PER_ROW; i++) {
      const id = this.seatId(i);
      const sel = this.selected.has(id);
      const hex = sel ? COLORS.selected : this.taken.has(id) ? COLORS.taken : i === this.hover ? COLORS.hover : COLORS[tierOf(Math.floor(i / PER_ROW))];
      this.meshes.forEach((mesh, p) => {
        c.setHex(hex).multiplyScalar(this.parts[p][5] * (sel ? 1.25 : 1));
        mesh.setColorAt(i, c);
      });
    }
    this.meshes.forEach((m) => { m.instanceColor.needsUpdate = true; });
    const dummy = new THREE.Object3D();
    let n = 0;
    for (const id of this.selected) {
      const i = this.index(id);
      const p = seatPos(Math.floor(i / PER_ROW), i % PER_ROW);
      dummy.position.set(p.x, p.y + 0.02, p.z);
      dummy.updateMatrix();
      this.glow.setMatrixAt(n++, dummy.matrix);
    }
    this.glow.count = n;
    this.glow.instanceMatrix.needsUpdate = true;
  }

  setState(taken, selected) {
    this.taken = taken;
    this.selected = selected;
    this.paint();
  }

  buildScreen() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1280;
    this.canvas.height = 548;
    this.ctx = this.canvas.getContext('2d');
    this.screenTex = new THREE.CanvasTexture(this.canvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false }));
    screen.position.set(0, SCREEN.y, SCREEN_Z);
    this.scene.add(screen);
    this.box(SCREEN.w + 0.5, SCREEN.h + 0.5, 0.1, 0x050308, 0, SCREEN.y, SCREEN_Z - 0.1);
    this.movie = { title: 'CineVerse 3D' };
    this.image = null;
    // Optional: drop your own clip at public/screen.mp4 to play it on the screen.
    const v = document.createElement('video');
    Object.assign(v, { src: 'screen.mp4', loop: true, muted: true, playsInline: true });
    v.addEventListener('canplay', () => { this.video = v; v.play().catch(() => {}); }, { once: true });
  }

  setMovie(movie) {
    this.movie = movie;
    this.image = null;
    const src = movie.backdrop || movie.poster;
    if (!src) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { if (this.movie === movie) this.image = img; };
    img.src = src;
  }

  drawScreen(t) {
    const g = this.ctx, W = this.canvas.width, H = this.canvas.height, s = t / 1000;
    const cover = (media, mw, mh, zoom) => {
      const k = Math.max(W / mw, H / mh) * zoom;
      g.drawImage(media, (W - mw * k) / 2, (H - mh * k) / 2, mw * k, mh * k);
    };
    if (this.video) cover(this.video, this.video.videoWidth, this.video.videoHeight, 1);
    else if (this.image) cover(this.image, this.image.width, this.image.height, 1.05 + Math.sin(s / 4) * 0.05);
    else {
      const hue = this.movie.hue ?? 250;
      const grad = g.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, `hsl(${hue},70%,14%)`);
      grad.addColorStop(1, `hsl(${(hue + 60) % 360},75%,38%)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `hsla(${(hue + i * 9) % 360},90%,75%,0.16)`;
        g.beginPath();
        g.arc((i * 197 + s * (14 + (i % 5) * 9)) % (W + 160) - 80, (i * 83) % H, 12 + (i % 7) * 9, 0, 7);
        g.fill();
      }
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = '800 92px system-ui, sans-serif';
      g.fillText(this.movie.title, W / 2, H / 2 + 14, W - 100);
      g.font = '400 34px system-ui, sans-serif';
      g.fillText('NOW SHOWING', W / 2, H / 2 + 86);
    }
    this.screenTex.needsUpdate = true;
  }

  // ---------- camera ----------
  overview() {
    this.mode = 'overview';
    Object.assign(this.orbit, { yaw: 0, pitch: 0.52, dist: 19 });
  }
  focusSeat(id) { this.mode = 'seat'; this.focus = id; }
  pov(id) { this.mode = 'pov'; this.focus = id; this.look = { yaw: 0, pitch: 0 }; }
  screenView() { this.mode = 'screen'; }

  desired() {
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    const aspect = this.camera.aspect;
    if (this.mode === 'overview') {
      const d = this.orbit.dist * Math.max(1, 1.25 / aspect);
      const { yaw, pitch } = this.orbit;
      pos.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d).add(this.target);
      look.copy(this.target);
    } else if (this.mode === 'screen') {
      pos.set(0, 5.5, Math.min(BACK_Z - 1, 3 / Math.min(1, aspect)));
      look.set(0, SCREEN.y - 0.4, SCREEN_Z);
    } else {
      const i = this.index(this.focus);
      const p = seatPos(Math.floor(i / PER_ROW), i % PER_ROW);
      if (this.mode === 'seat') {
        pos.set(p.x, p.y + 1.75, p.z - 2.25);
        look.set(p.x, p.y + 0.55, p.z);
      } else {
        pos.set(p.x, p.y + 1.38, p.z - 0.05); // eye height
        const dir = new THREE.Vector3(0, SCREEN.y - 0.7, SCREEN_Z).sub(pos);
        const yaw = Math.atan2(dir.x, -dir.z) + this.look.yaw;
        const pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) + this.look.pitch;
        look.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(5).add(pos);
      }
    }
    return { pos, look };
  }

  frame(t) {
    if (!this.container.clientWidth) return;
    const dt = Math.min((t - (this.last ?? t)) / 1000, 0.1);
    this.last = t;
    const { pos, look } = this.desired();
    const k = 1 - Math.exp(-dt * 4.5);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    const fov = this.mode === 'pov' ? (this.camera.aspect < 1 ? 82 : 62) : 50;
    if (Math.abs(this.camera.fov - fov) > 0.1) {
      this.camera.fov += (fov - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
    this.drawScreen(t);
    this.glow.material.opacity = 0.35 + Math.sin(t / 260) * 0.15;
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const hit = ray.intersectObjects(this.meshes)[0];
    return hit ? hit.instanceId : -1;
  }

  bindInput() {
    const el = this.renderer.domElement;
    const pointers = new Map();
    let travel = 0, pinch = 0;
    const zoom = (f) => { this.orbit.dist = THREE.MathUtils.clamp(this.orbit.dist * f, 7, 30); };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      if (!pointers.size) travel = 0;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = 0;
    });
    el.addEventListener('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) {
        const i = this.pick(e);
        if (i !== this.hover) { this.hover = i; this.paint(); }
        el.style.cursor = i >= 0 && !this.taken.has(this.seatId(i)) ? 'pointer' : 'grab';
        this.onHover(i >= 0 ? this.seatId(i) : null, e);
        return;
      }
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      travel += Math.abs(dx) + Math.abs(dy);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) zoom(pinch / d);
        pinch = d;
      } else if (this.mode === 'pov') {
        this.look.yaw = THREE.MathUtils.clamp(this.look.yaw - dx * 0.004, -1.6, 1.6);
        this.look.pitch = THREE.MathUtils.clamp(this.look.pitch + dy * 0.003, -0.7, 0.6);
      } else if (this.mode === 'overview') {
        this.orbit.yaw = THREE.MathUtils.clamp(this.orbit.yaw - dx * 0.005, -0.8, 0.8);
        this.orbit.pitch = THREE.MathUtils.clamp(this.orbit.pitch + dy * 0.004, 0.22, 1.25);
      }
    });
    const end = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && travel < 8 && !pointers.size) {
        const i = this.pick(e);
        if (i >= 0) this.onSeatClick(this.seatId(i));
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => { this.onHover(null); if (this.hover >= 0) { this.hover = -1; this.paint(); } });
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (this.mode !== 'pov') { this.mode = 'overview'; zoom(e.deltaY > 0 ? 1.08 : 0.92); } }, { passive: false });
  }
}
