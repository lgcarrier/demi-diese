// Three.js note highway. Visual time comes from the audio clock (passed in each frame).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { LANES } from '../core/microtone.js';

export const LANE_COLORS = [0xff3d7f, 0xffb627, 0x2ee6c5, 0x3d8bff, 0xa66bff];
const QT_COLOR = 0xdffbff;
const LANE_W = 1.0, HW = LANES * LANE_W, LEN = 46, MAX_NOTES = 512;
const laneX = (l) => (l - (LANES - 1) / 2) * LANE_W;

export class Highway {
  constructor(canvas, { quality = 'high' } = {}) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(devicePixelRatio, quality === 'low' ? 1 : 1.75));
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x07050f, 0.024);
    this.cam = new THREE.PerspectiveCamera(52, 1, 0.1, 200);
    this.camBase = new THREE.Vector3(0, 3.5, 5.6);
    this.cam.position.copy(this.camBase); this.cam.lookAt(0, 0, -9);
    this.speed = 11; // world units per second
    this.shake = 0; this.flash = new Float32Array(LANES); this.press = new Float32Array(LANES); this.qtGlow = 0;
    this._build();
    this.composer = new EffectComposer(this.r);
    this.composer.addPass(new RenderPass(this.scene, this.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.45, 0.72);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.r.setSize(w, h, false); this.composer.setSize(w, h);
    this.cam.aspect = w / h;
    // pull back on portrait screens so all lanes stay visible
    const portrait = h > w; this.cam.fov = portrait ? 70 : 52;
    this.camBase.set(0, portrait ? 4.6 : 3.5, portrait ? 7.2 : 5.6);
    this.cam.updateProjectionMatrix();
  }
  _build() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x8a7dff, 0x100818, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 1.3); key.position.set(2, 6, 4); s.add(key);
    // sky dome gradient
    const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { time: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vP; uniform float time; void main(){ float h = vP.y; vec3 a = vec3(0.012,0.008,0.03), b = vec3(0.09,0.03,0.16), c = vec3(0.25,0.06,0.22);' +
        'vec3 col = mix(a, b, smoothstep(-0.2, 0.25, h)); col = mix(col, c, smoothstep(0.05, -0.08, abs(h - 0.06)) * 0.55); gl_FragColor = vec4(col, 1.0); }' }));
    s.add(sky);
    // highway surface: glassy dark slab with lane separators and a scrolling sheen
    this.hwMat = new THREE.ShaderMaterial({ transparent: true, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, scroll: { value: 0 }, flash: { value: new Float32Array(LANES) }, colors: { value: LANE_COLORS.map((c) => new THREE.Color(c)) } }]),
      vertexShader: '#include <fog_pars_vertex>\nvarying vec2 vUv; void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: '#include <fog_pars_fragment>\nvarying vec2 vUv; uniform float time; uniform float scroll; uniform float flash[5]; uniform vec3 colors[5];' +
        'void main(){ float x = vUv.x * 5.0; float lane = floor(x); float fx = fract(x); float edge = smoothstep(0.035, 0.0, min(fx, 1.0 - fx));' +
        'float far = vUv.y; vec3 base = mix(vec3(0.03,0.025,0.06), vec3(0.06,0.03,0.1), far);' +
        'int li = int(clamp(lane, 0.0, 4.0)); vec3 lc = colors[0]; float fl = flash[0];' +
        'for (int i = 0; i < 5; i++) { if (i == li) { lc = colors[i]; fl = flash[i]; } }' +
        'float stripe = 0.5 + 0.5 * sin((vUv.y * 46.0 + scroll) * 1.2); base += lc * 0.035 * (1.0 - far) + lc * 0.012 * stripe;' +
        'base += lc * edge * 0.32; float rail = smoothstep(0.012, 0.0, min(vUv.x, 1.0 - vUv.x)); base += vec3(0.9,0.75,1.0) * rail * 0.5;' +
        'base = mix(base, vec3(1.0,0.12,0.15) * 0.6, fl * (1.0 - far) * 0.8);' +
        'gl_FragColor = vec4(base, 0.94);\n#include <fog_fragment>\n}' });
    const hw = new THREE.Mesh(new THREE.PlaneGeometry(HW, LEN), this.hwMat);
    hw.rotation.x = -Math.PI / 2; hw.position.z = -LEN / 2 + 2; s.add(hw);
    // side rails (emissive strips)
    const railMat = new THREE.MeshBasicMaterial({ color: 0x7a5cc4 });
    for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, LEN), railMat); r.position.set(sx * (HW / 2 + 0.03), 0.04, -LEN / 2 + 2); s.add(r); }
    // beat / bar lines
    this.beatLines = new THREE.InstancedMesh(new THREE.BoxGeometry(HW, 0.012, 0.03), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 }), 256);
    this.beatLines.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(256 * 3), 3);
    this.beatLines.frustumCulled = false; s.add(this.beatLines);
    // hit line + fret targets
    const hl = new THREE.Mesh(new THREE.BoxGeometry(HW + 0.2, 0.02, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.position.set(0, 0.02, 0); s.add(hl);
    this.qtBar = new THREE.Mesh(new THREE.BoxGeometry(HW + 0.4, 0.03, 0.16), new THREE.MeshBasicMaterial({ color: QT_COLOR, transparent: true, opacity: 0.0 }));
    this.qtBar.position.set(0, 0.03, 0.42); s.add(this.qtBar);
    this.targets = [];
    for (let l = 0; l < LANES; l++) {
      const g = new THREE.Group(); g.position.set(laneX(l), 0.03, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 12, 48), new THREE.MeshStandardMaterial({ color: LANE_COLORS[l], emissive: LANE_COLORS[l], emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.3 }));
      ring.rotation.x = -Math.PI / 2; g.add(ring);
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.27, 40), new THREE.MeshBasicMaterial({ color: LANE_COLORS[l], transparent: true, opacity: 0.12 }));
      core.rotation.x = -Math.PI / 2; core.position.y = 0.005; g.add(core);
      s.add(g); this.targets.push({ g, ring, core });
    }
    // notes: regular gems (round) and quarter-tone gems (hexagonal + halo)
    const gem = new THREE.CylinderGeometry(0.38, 0.42, 0.18, 40); gem.translate(0, 0.1, 0);
    const hex = new THREE.CylinderGeometry(0.42, 0.42, 0.22, 6); hex.translate(0, 0.12, 0);
    const mk = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, MAX_NOTES); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_NOTES * 3), 3); m.frustumCulled = false; s.add(m); return m; };
    this.gems = mk(gem, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.gemCaps = mk(new THREE.CylinderGeometry(0.17, 0.22, 0.05, 32).translate(0, 0.21, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.hexes = mk(hex, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.halos = mk(new THREE.TorusGeometry(0.54, 0.04, 8, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6).translate(0, 0.12, 0), new THREE.MeshBasicMaterial({ color: QT_COLOR }));
    this.tails = mk(new THREE.BoxGeometry(0.16, 0.05, 1).translate(0, 0.05, -0.5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }));
    // 24-TET ring in the sky: 24 segments, lit by the pitch classes being played
    this.ring = new THREE.Group(); this.ring.position.set(0, 13, -75); this.segs = [];
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2, odd = i % 2 === 1;
      const seg = new THREE.Mesh(new THREE.RingGeometry(odd ? 10.2 : 9.4, odd ? 11.4 : 11.4, 8, 1, a0 + 0.02, Math.PI * 2 / 24 - 0.04), new THREE.MeshBasicMaterial({ color: odd ? QT_COLOR : 0xb388ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, fog: false }));
      this.ring.add(seg); this.segs.push({ seg, glow: 0, odd });
    }
    const inner = new THREE.Mesh(new THREE.RingGeometry(8.9, 9.0, 96), new THREE.MeshBasicMaterial({ color: 0x8f6bff, transparent: true, opacity: 0.5, fog: false })); this.ring.add(inner);
    s.add(this.ring);
    // drifting dust
    const n = 600, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 60; pos[i * 3 + 1] = Math.random() * 18 - 1; pos[i * 3 + 2] = -Math.random() * 70 + 6; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xb9a3ff, size: 0.06, transparent: true, opacity: 0.55, depthWrite: false })); s.add(this.dust);
    // hit sparks (pooled)
    this.sparkN = 900; const sp = new Float32Array(this.sparkN * 3), sc = new Float32Array(this.sparkN * 3);
    this.sparkV = new Float32Array(this.sparkN * 3); this.sparkL = new Float32Array(this.sparkN); this.sparkI = 0;
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sparks.frustumCulled = false; s.add(this.sparks);
    this._m = new THREE.Matrix4(); this._c = new THREE.Color(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._sc = new THREE.Vector3();
  }
  burst(lane, color, count = 36, qt = false) {
    const p = this.sparks.geometry.attributes.position.array, c = this.sparks.geometry.attributes.color.array, col = new THREE.Color(qt ? QT_COLOR : color);
    for (let k = 0; k < count; k++) {
      const i = this.sparkI = (this.sparkI + 1) % this.sparkN;
      p[i * 3] = laneX(lane) + (Math.random() - 0.5) * 0.3; p[i * 3 + 1] = 0.15; p[i * 3 + 2] = (Math.random() - 0.5) * 0.2;
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4;
      this.sparkV[i * 3] = Math.cos(a) * sp * 0.5; this.sparkV[i * 3 + 1] = 2 + Math.random() * 5; this.sparkV[i * 3 + 2] = Math.sin(a) * sp * 0.4 + 1;
      this.sparkL[i] = 0.35 + Math.random() * 0.4; c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
    }
  }
  onHit(lane, note, grade) {
    this.burst(lane, LANE_COLORS[lane], grade === 'parfait' ? 44 : 24, note.qt);
    if (note.p24 !== undefined) { const pc = ((Math.round(note.p24) % 24) + 24) % 24; this.segs[pc].glow = 1; }
  }
  onMiss(lane) { this.flash[lane] = 1; this.shake = Math.min(1, this.shake + 0.55); }
  /** Draw the frame at song time t (seconds, as heard). */
  render(t, chart, judge, dt) {
    const notes = chart?.notes || [], st = judge?.state || [];
    const horizon = LEN / this.speed;
    // beat lines
    let bi = 0;
    if (chart) {
      const map = chart.map, off = chart.meta.offsetMs / 1000;
      const b0 = Math.max(0, map.secToBeat(t - off - 0.3)), b1 = map.secToBeat(t - off + horizon);
      for (const g of chart.grid || []) {
        if (g.beat < b0 - 1) continue; if (g.beat > b1 || bi >= 256) break;
        const z = -(map.beatToSec(g.beat) + off - t) * this.speed; if (z > 1) continue;
        this._sc.set(1, g.isBar ? 2.2 : 1, g.isBar ? 2.0 : 1);
        this._m.compose(this._v.set(0, 0.006, z), this._q.identity(), this._sc);
        this.beatLines.setMatrixAt(bi, this._m);
        this._c.set(g.isBar ? 0xe6d8ff : 0x5d4b8a); this.beatLines.setColorAt(bi, this._c); bi++;
      }
    }
    this.beatLines.count = bi; this.beatLines.instanceMatrix.needsUpdate = true; if (bi) this.beatLines.instanceColor.needsUpdate = true;
    // notes
    let gi = 0, hi = 0, ti = 0;
    const pulse = 0.5 + 0.5 * Math.sin(t * 9);
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i], s = st[i] || {};
      if (n.end < t - 0.3) continue; if (n.t > t + horizon) break;
      const x = laneX(n.lane), col = LANE_COLORS[n.lane];
      const zHead = -(n.t - t) * this.speed;
      const holding = s.holding; const done = (s.hit && !s.holding) || s.holdDone;
      if (n.len > 0 && !(s.missed && n.end < t) && !s.holdDone) {
        const zs = holding ? 0 : Math.min(zHead, 0.3), ze = -(n.end - t) * this.speed;
        const L = Math.max(0.01, zs - ze);
        this._m.compose(this._v.set(x, 0, zs), this._q.identity(), this._sc.set(holding ? 1.5 : 1, 1, L));
        this.tails.setMatrixAt(ti, this._m); this._c.set(s.missed ? 0x3a3a48 : col).multiplyScalar(holding ? 1.6 + pulse : 0.9); this.tails.setColorAt(ti, this._c); ti++;
      }
      if (s.hit || (s.missed && zHead > 0.6)) continue;
      if (done) continue;
      const lift = s.missed ? 0 : 0;
      this._c.set(s.missed ? 0x2a2633 : col);
      if (n.qt) {
        this._m.compose(this._v.set(x, lift, zHead), this._q.identity(), this._sc.set(1, 1, 1));
        this.hexes.setMatrixAt(hi, this._m); this.hexes.setColorAt(hi, this._c);
        this.halos.setMatrixAt(hi, this._m); this.halos.setColorAt(hi, this._c.set(s.missed ? 0x333344 : QT_COLOR).multiplyScalar(0.8 + 0.6 * pulse)); hi++;
      } else {
        this._m.compose(this._v.set(x, lift, zHead), this._q.identity(), this._sc.set(1, 1, 1));
        this.gems.setMatrixAt(gi, this._m); this.gems.setColorAt(gi, this._c);
        this.gemCaps.setMatrixAt(gi, this._m); this.gemCaps.setColorAt(gi, this._c.set(s.missed ? 0x444444 : 0xffffff)); gi++;
      }
      if (gi >= MAX_NOTES || hi >= MAX_NOTES || ti >= MAX_NOTES) break;
    }
    for (const [m, c] of [[this.gems, gi], [this.gemCaps, gi], [this.hexes, hi], [this.halos, hi], [this.tails, ti]]) {
      m.count = c; m.instanceMatrix.needsUpdate = true; if (c) m.instanceColor.needsUpdate = true;
    }
    // targets, flashes, qt bar
    for (let l = 0; l < LANES; l++) {
      const tg = this.targets[l], p = this.press[l];
      tg.g.scale.setScalar(1 + p * 0.18); tg.ring.material.emissiveIntensity = 0.5 + p * 2.5; tg.core.material.opacity = 0.12 + p * 0.5;
      this.flash[l] = Math.max(0, this.flash[l] - dt * 3.2);
    }
    this.hwMat.uniforms.flash.value.set(this.flash);
    this.hwMat.uniforms.scroll.value = t * this.speed;
    this.qtBar.material.opacity += ((this.qtGlow ? 0.85 : 0.0) - this.qtBar.material.opacity) * Math.min(1, dt * 20);
    // 24-TET ring
    this.ring.rotation.z += dt * 0.03;
    for (const sgm of this.segs) { sgm.glow = Math.max(0, sgm.glow - dt * 1.4); sgm.seg.material.opacity = 0.1 + sgm.glow * 0.9; }
    // sparks
    const p = this.sparks.geometry.attributes.position.array, c = this.sparks.geometry.attributes.color.array;
    for (let i = 0; i < this.sparkN; i++) {
      if (this.sparkL[i] <= 0) { p[i * 3 + 1] = -50; continue; }
      this.sparkL[i] -= dt; this.sparkV[i * 3 + 1] -= 14 * dt;
      p[i * 3] += this.sparkV[i * 3] * dt; p[i * 3 + 1] += this.sparkV[i * 3 + 1] * dt; p[i * 3 + 2] += this.sparkV[i * 3 + 2] * dt;
      const k = Math.max(0, 1 - dt * 2.2); c[i * 3] *= k; c[i * 3 + 1] *= k; c[i * 3 + 2] *= k;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true; this.sparks.geometry.attributes.color.needsUpdate = true;
    this.dust.rotation.y = Math.sin(t * 0.05) * 0.05; this.dust.position.z = (t * 0.6) % 10;
    // camera: damped shake on misses + slow breathing
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.reducedMotion ? 0 : this.shake * this.shake * 0.12;
    this.cam.position.set(this.camBase.x + Math.sin(t * 0.4) * 0.06 + (Math.random() - 0.5) * sh, this.camBase.y + (Math.random() - 0.5) * sh, this.camBase.z);
    this.cam.lookAt(0, 0, -9);
    this.composer.render(dt);
  }
}
