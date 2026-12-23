import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ── 무지개 7색 자연 기운 (Neo): 색마다 자연의 상징이 있고, 방출(상자에서 쏟아짐)·흡수(몸에 빨려 듦)·자연의 힘이 모두 다름
//  fill: 흡수하면 채워지는 게이지 두 가지, lift/spin/swirl: 회오리가 띄우는 높이, 도는 방향, 속도
//  storm/gale: 번개와 바람의 힘은 play.js 의 stormStep / galeStep, 나머지는 아래 createNature
export const ENERGIES = [
  { id: 'fire', name: '불 기운', color: '#ff2f22', shape: 'flame', fill: ['hp', 'atk'], lift: 1.4, spin: 1, swirl: 7.0,
    out: '화르륵! 불꽃이 치솟는다!', cry: '활활— 불꽃이 번져 나간다!' },
  { id: 'sun', name: '태양 기운', color: '#ff8c1a', shape: 'sun', fill: ['atk', 'def'], lift: 1.2, spin: 1, swirl: 4.5,
    out: '번쩍! 햇살이 퍼진다!', cry: '쨍— 해가 떠오른다!' },
  { id: 'bolt', name: '번개 기운', color: '#ffe92e', shape: 'bolt', fill: ['hp', 'atk'], lift: 1.7, spin: -1, swirl: 9.0, storm: true,
    out: '찌릿찌릿! 번개가 튄다!', cry: '찌리리리릿—!' },
  { id: 'forest', name: '숲 기운', color: '#35d63a', shape: 'leaf', fill: ['hp', 'def'], lift: 1.6, spin: -1, swirl: 6.0,
    out: '사르륵! 나뭇잎이 흩날린다!', cry: '쑥쑥— 새싹이 돋아난다!' },
  { id: 'water', name: '물 기운', color: '#1a93ff', shape: 'drop', fill: ['hp', 'def'], lift: 1.8, spin: -1, swirl: 4.2,
    out: '퐁퐁! 물줄기가 솟는다!', cry: '철썩— 물결이 밀려온다!' },
  { id: 'wind', name: '바람 기운', color: '#4a50ff', shape: 'wind', fill: ['hp', 'def'], lift: 1.9, spin: 1, swirl: 7.5, gale: true,
    out: '휘리릭! 바람이 맴돈다!', cry: '휘이이잉— 공들이 날아간다!' },
  { id: 'moon', name: '달빛 기운', color: '#a83cff', shape: 'moon', fill: ['atk', 'def'], lift: 2.1, spin: 1, swirl: 3.6,
    out: '스르르… 달빛이 피어오른다!', cry: '두둥실— 공들이 달빛에 떠오른다!' },
];

// 상징 그림 (64×64 캔버스, 가운데가 원점)
export const SHAPES = {
  flame: (g) => {
    g.beginPath(); g.moveTo(2, -25); g.bezierCurveTo(6, -12, 19, -6, 17, 8); g.bezierCurveTo(16, 19, 8, 23, 0, 23);
    g.bezierCurveTo(-10, 23, -17, 16, -16, 6); g.bezierCurveTo(-15, -1, -10, -4, -9, -11); g.bezierCurveTo(-5, -8, -3, -5, -3, -2); g.bezierCurveTo(2, -8, 4, -16, 2, -25); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.shadowBlur = 0; g.globalAlpha = 0.55;
    g.beginPath(); g.moveTo(1, 3); g.bezierCurveTo(9, 10, 7, 19, 0, 19); g.bezierCurveTo(-8, 19, -8, 10, 1, 3); g.fill();
  },
  sun: (g) => {
    g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); g.lineWidth = 5; g.lineCap = 'round'; g.strokeStyle = '#fff';
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(Math.cos(a) * 17, Math.sin(a) * 17); g.lineTo(Math.cos(a) * 24, Math.sin(a) * 24); g.stroke(); }
  },
  bolt: (g) => { g.beginPath(); g.moveTo(6, -24); g.lineTo(-10, 2); g.lineTo(0, 2); g.lineTo(-6, 24); g.lineTo(12, -4); g.lineTo(2, -4); g.closePath(); g.fill(); },
  leaf: (g) => {
    g.rotate(0.6); g.beginPath(); g.moveTo(0, -23); g.quadraticCurveTo(17, -2, 0, 17); g.quadraticCurveTo(-17, -2, 0, -23); g.fill();
    g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(0, 14); g.lineTo(0, 24); g.stroke();
    g.globalCompositeOperation = 'destination-out'; g.shadowBlur = 0; g.globalAlpha = 0.6; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -14); g.lineTo(0, 14); g.stroke();
  },
  drop: (g) => {
    g.beginPath(); g.moveTo(0, -24); g.bezierCurveTo(6, -10, 16, -3, 16, 8); g.arc(0, 8, 16, 0, Math.PI); g.bezierCurveTo(-16, -3, -6, -10, 0, -24); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.shadowBlur = 0; g.globalAlpha = 0.6; g.lineWidth = 3.5; g.lineCap = 'round'; g.beginPath(); g.arc(0, 8, 10, 1.9, 3.1); g.stroke();
  },
  wind: (g) => { g.lineWidth = 5; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.beginPath(); g.moveTo(-22, 6); g.bezierCurveTo(-6, 10, 8, 6, 12, -2); g.arc(6, -4, 6, 0.2, 4.5, true); g.stroke(); g.beginPath(); g.moveTo(-20, 16); g.lineTo(6, 16); g.stroke(); },
  moon: (g) => { g.beginPath(); g.arc(0, 0, 22, 0.75, 5.0); g.arc(8, -5, 16.5, 4.6, 1.15, true); g.closePath(); g.fill(); },
  star: (g) => { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 9 : 22, a = (i / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); },
};

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;
const TAU = Math.PI * 2;

// ── 방출: 상자에서 쏟아지는 알갱이의 첫 속도. g: 중력(음수면 떠오름), drag: 공기 저항
const EMIT = {
  fire: () => { const a = rnd(0, TAU), r = rnd(0, 0.7); return { v: [Math.cos(a) * r, rnd(2, 5), Math.sin(a) * r], g: -1.5, drag: 1.6, delay: rnd(0, 0.45) }; }, // 불기둥
  sun: (i, n) => { const a = (i % 14) / 14 * TAU, r = 2.6 + Math.floor(i / 14) / (n / 14) * 3.4; return { v: [Math.cos(a) * r, Math.sin(a) * r + 1.6, 0.4], g: 0, drag: 3.2, delay: 0.05 }; }, // 햇살처럼 고르게
  bolt: () => { const a = rnd(0, TAU), r = rnd(1.5, 3.5); return { v: [Math.cos(a) * r, rnd(0.5, 4), Math.sin(a) * r], g: 0, drag: 1.5, delay: rnd(0, 0.3), jag: 0 }; }, // 지그재그
  forest: () => { const a = rnd(0, TAU), r = rnd(0.8, 2.6); return { v: [Math.cos(a) * r, rnd(2.5, 4.5), Math.sin(a) * r], g: 5, drag: 2.4, delay: rnd(0, 0.35) }; }, // 솟았다가 하늘하늘
  water: () => { const a = rnd(0, TAU), r = rnd(0.7, 1.5); return { v: [Math.cos(a) * r, rnd(4, 5.5), Math.sin(a) * r], g: 13, drag: 0.2, delay: rnd(0, 0.4) }; }, // 분수
  wind: (i) => { const a = i * 0.7; return { v: [0, rnd(1.2, 2.6), 0], g: 1, drag: 1, delay: (i % 20) * 0.015, a, r: 0.15 }; }, // 상자를 돌며 넓어짐
  moon: () => { const a = rnd(0, TAU), r = rnd(0.4, 1.3); return { v: [Math.cos(a) * r, rnd(1.2, 2.8), Math.sin(a) * r], g: 0, drag: 1.3, delay: rnd(0, 0.5) }; }, // 느릿느릿 피어오름
};
const emit = (e, i, n) => { const o = EMIT[e.id](i, n); return { ...o, v: new THREE.Vector3(...o.v), ph: rnd(0, TAU) }; };
const OUT_T = 0.75; // 방출되는 시간. 그다음엔 뭉치로 모임

const _to = new THREE.Vector3();
// 방출: 알갱이 하나가 상자 자리(at)에서 솟아 나옴
function outStep(e, p, u, dt, at) {
  const q = p.q;
  p.v.y -= p.g * dt; p.v.multiplyScalar(Math.exp(-dt * p.drag));
  q.addScaledVector(p.v, dt);
  if (e.id === 'bolt' && (p.jag -= dt) < 0) { p.jag = 0.06; q.x += rnd(-0.16, 0.16); q.y += rnd(-0.16, 0.16); q.z += rnd(-0.16, 0.16); }
  if (e.id === 'forest') q.x += Math.sin(u * 9 + p.ph) * dt * 0.9;
  if (e.id === 'wind') { p.a += dt * 11; p.r += dt * 1.3; q.x = at.x + Math.cos(p.a) * p.r; q.z = at.z + Math.sin(p.a) * p.r; }
  if (q.y < 0.1) { q.y = 0.1; p.v.y = Math.abs(p.v.y) * 0.4; }
}
// 흡수: 뭉치가 몰랑이에게 닿은 뒤 w초째. 기운마다 다르게 몸에 스며들고, 가슴(chest)에 닿으면 true
function absorbStep(e, p, w, dt, chest) {
  const q = p.q;
  let speed = 3 + w * 9, side = 0; // side: 옆으로 휘는 세기 (가까워질수록 줄어 꼭 가슴에 닿음)
  _to.copy(chest);
  if (e.id === 'fire') { side = 1.3; if (w < 0.3) _to.y -= 0.45; } // 발밑에서 몸을 감고 타오름
  else if (e.id === 'sun') { if (!p.up) { _to.y += 1.5; speed = 6 + w * 9; if (q.distanceTo(_to) < 0.35) p.up = true; } else speed = 5; } // 머리 위에 해로 모였다가 내리쬠
  else if (e.id === 'bolt') { speed = (p.jag -= dt) < 0 ? 40 : 1; if (p.jag < 0) { p.jag = 0.09; q.x += rnd(-0.2, 0.2); q.y += rnd(-0.2, 0.2); } } // 뚝뚝 끊기며 순식간에
  else if (e.id === 'forest') { side = 0.9; if (w < 0.35) _to.y -= 0.4; } // 바닥에 깔렸다가 뿌리처럼 타고 오름
  else if (e.id === 'water') q.y += Math.sin(w * 14 + p.ph * 0.3) * dt * 1.6; // 물결치며 흘러듦
  else if (e.id === 'wind') side = 2.4; // 크게 맴돌며
  else if (!p.up) { _to.y += 1.1; speed = 2.5 + w * 7; if (q.distanceTo(_to) < 0.5) p.up = true; } else speed = 2.2 + w * 1.5; // 달빛: 위에서 사뿐히 내려앉음
  const goal = _to.y === chest.y;
  _to.sub(q);
  const d = _to.length();
  if (goal && (d < 0.18 || d <= speed * dt)) return true;
  const move = Math.min(d, speed * dt) / (d || 1), k = side * Math.min(1, d) * dt * 3;
  q.x += _to.x * move - _to.z / (d || 1) * k; q.z += _to.z * move + _to.x / (d || 1) * k; q.y += _to.y * move;
  return false;
}

// ── 기운 뭉치 (Neo): 상자가 깨지면 기운이 쏟아져 나와 얼굴 높이에 뭉쳐 떠 있다가, 차례가 되면 몰랑이에게 옮겨 감
//  out 방출 → float 뭉쳐서 떠 있음 → go 이동 → absorb 몸에 스며듦 → done
export const CLUSTER_READY = 1.7; // 깨진 뒤 이만큼은 떠 있다가 출발 (초)
const GRAINS = 60;
// 이동하는 길: s 0~1, side는 옆으로, up은 위로 벗어난 거리
const PATH = {
  fire: (s, t) => ({ up: -0.3 * Math.sin(s * Math.PI) + 0.05 * Math.sin(t * 24) }), // 낮게 깔려 타들어 옴
  sun: (s) => ({ up: 0.9 * Math.sin(s * Math.PI) }), // 해처럼 높이 떴다가 짐
  bolt: (s) => { const n = Math.min(4, Math.floor(s * 5)); return { s: n / 4, side: [0, 0.3, -0.3, 0.2, 0][n] }; }, // 뚝뚝 끊어 건너뜀
  forest: (s) => ({ side: 0.3 * Math.sin(s * Math.PI * 3), up: 0.12 * Math.sin(s * Math.PI * 2) }), // 잎처럼 살랑살랑
  water: (s) => ({ up: 0.2 * Math.sin(s * Math.PI * 4) }), // 물결치며
  wind: (s) => ({ side: 0.4 * Math.sin(s * Math.PI) * Math.cos(s * 13), up: 0.4 * Math.sin(s * Math.PI) * Math.sin(s * 13) }), // 빙글빙글 감아서
  moon: (s) => ({ up: 0.45 * Math.sin(s * Math.PI) }), // 천천히 떠서
};
const coreGeo = new THREE.SphereGeometry(0.17, 24, 16);
export function createCluster({ e, at, faceY, glowTex, blending }) {
  const g = new THREE.Group(), home = new THREE.Vector3(at.x, faceY, at.z), c = home.clone();
  const buf = new Float32Array(GRAINS * 3), geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(buf, 3));
  const grains = new THREE.Points(geo, new THREE.PointsMaterial({ map: e.tex, color: e.color, size: 0.21, transparent: true, depthWrite: false, blending, fog: false }));
  grains.frustumCulled = false;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: e.color, transparent: true, opacity: 0, depthWrite: false, blending, fog: false }));
  const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: e.color, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
  const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: e.tex, transparent: true, depthWrite: false, fog: false }));
  core.userData.shared = true; mark.renderOrder = 7;
  g.add(glow, core, mark, grains); core.visible = mark.visible = false;
  const parts = Array.from({ length: GRAINS }, (_, i) => ({ q: at.clone(), ...emit(e, i, GRAINS), a: i * 2.4, tilt: rnd(-1, 1), rad: rnd(0.2, 0.36), lag: rnd(5, 16) }));
  // 바람 알갱이는 방출할 때 a, r 로 상자를 돎
  if (e.id === 'wind') parts.forEach((p, i) => { p.a = i * 0.7; });
  const from = new THREE.Vector3(), slot = new THREE.Vector3();
  const K = { e, g, at, c, mode: 'out', t: 0, w: 0, dur: 1 };
  let size = 0;
  K.go = (face) => { if (K.mode !== 'float') return; K.mode = 'go'; K.w = 0; from.copy(c); K.dur = clamp(from.distanceTo(face) / 4.5, 0.5, 1.2) * (e.id === 'moon' ? 1.25 : 1); };
  // moving: 지금 몰랑이에게 가는 차례인지. 몰랑이가 다른 일을 당하는 동안에는 그 자리에 떠서 기다림
  K.step = (dt, clock, face, chest, moving) => {
    K.t += dt;
    if (K.mode === 'out' && K.t > OUT_T + 0.35) K.mode = 'float';
    if (K.mode === 'go' && moving) {
      K.w += dt;
      const s = clamp(K.w / K.dur, 0, 1), k = s * s * (3 - 2 * s), o = PATH[e.id](k, clock), kk = o.s ?? k;
      const dx = from.x - face.x, dz = from.z - face.z, d = Math.hypot(dx, dz) || 1, stop = Math.min(0.4, d); // 얼굴 바로 앞까지
      const tx = face.x + dx / d * stop, tz = face.z + dz / d * stop;
      c.set(from.x + (tx - from.x) * kk - dz / d * (o.side || 0), from.y + (face.y - from.y) * kk + (o.up || 0), from.z + (tz - from.z) * kk + dx / d * (o.side || 0));
      if (s >= 1) { K.mode = 'absorb'; K.w = 0; }
    } else if (K.mode === 'float') c.y = home.y + Math.sin(clock * 2.4 + home.x) * 0.05;
    else if (K.mode === 'absorb') K.w += dt;
    const want = K.mode === 'absorb' ? 0 : clamp((K.t - OUT_T * 0.7) / 0.5, 0, 1);
    size += (want - size) * (1 - Math.exp(-dt * 12));
    core.visible = mark.visible = size > 0.03;
    core.position.copy(c); mark.position.copy(c); glow.position.copy(K.mode === 'out' ? (K.t < 0.4 ? at : c) : c);
    const beat = 1 + Math.sin(clock * 5) * 0.06;
    core.scale.setScalar(Math.max(size * beat, 1e-3)); mark.scale.setScalar(Math.max(0.24 * size * beat, 1e-3));
    glow.scale.setScalar(K.t < 0.4 ? 1.4 : 1.25 * beat); glow.material.opacity = K.t < 0.4 ? 0.7 * Math.min(1, K.t / 0.15) : 0.6 * size;
    let left = 0;
    parts.forEach((p, i) => {
      if (K.mode === 'absorb') { if (!p.done && absorbStep(e, p, K.w, dt, chest)) { p.done = true; K.onGrain?.(); } if (!p.done) left++; }
      else if (K.t >= p.delay && K.t - p.delay < OUT_T) outStep(e, p, K.t - p.delay, dt, at);
      else if (K.t > p.delay) {
        // 뭉치 둘레를 돎. 저마다 조금씩 늦게 따라와서 움직일 때 꼬리가 됨
        p.a += dt * e.spin * e.swirl * 0.55;
        slot.set(Math.cos(p.a) * p.rad, p.tilt * p.rad * 0.8 + Math.sin(p.a) * p.tilt * 0.12, Math.sin(p.a) * p.rad).add(c);
        p.q.lerp(slot, 1 - Math.exp(-dt * p.lag));
      }
      const hide = p.done || K.t < p.delay;
      buf[i * 3] = p.q.x; buf[i * 3 + 1] = hide ? -99 : p.q.y; buf[i * 3 + 2] = p.q.z;
    });
    geo.attributes.position.needsUpdate = true;
    if (K.mode === 'absorb' && (!left || K.w > 1.3)) K.mode = 'done';
  };
  K.dispose = () => { g.removeFromParent(); geo.dispose(); for (const o of [grains, glow, core, mark]) o.material.dispose(); };
  return K;
}

// ── 자연의 힘: 회오리가 도는 동안 공간에 일어나는 일
//  불: 불길이 번져 가까운 빈 공이 탐 / 태양: 가장 가까운 기운 상자에 햇살 / 숲: 새싹이 돋고 한동안 체력이 조금씩 참
//  물: 물결이 빈 공을 밀어 냄 / 달빛: 빈 공이 떠오름. (오뚝이 공은 바닥에서 뜨지 않는다는 규칙을 지킴)
export const SUN_T = 7, GROW_T = 20, GROW_HEAL = 0.02; // 햇살이 비추는 초, 새싹이 있는 초, 1초에 차는 체력
export function createNature({ scene, glowTex, tex, sfx, floorR, balls, heft, burn, heal, nextCube }) {
  const additive = [];
  let light = false;
  const mat = (map, color, opts = {}) => { const m = new THREE.SpriteMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, ...opts }); if (m.blending === THREE.AdditiveBlending) additive.push(m); return m; };
  const add = (o) => { o.visible = false; scene.add(o); return o; };
  const free = (b) => !b.heavy && !b.held && !b.falling;

  // 불: 바닥에 둥글게 번지는 불꽃
  const FL = 30;
  const flames = add(new THREE.Group()), flameMats = ['#ff3b30', '#ff7a2a', '#ffc53d'].map((c) => mat(tex.flame, c, { blending: THREE.NormalBlending }));
  for (let i = 0; i < FL; i++) { const s = new THREE.Sprite(flameMats[i % 3]); s.userData.ph = rnd(0, TAU); flames.add(s); }
  let burnT = 0, burnt = 0;

  // 태양: 머리 위의 해와, 상자를 비추는 햇살 기둥
  const sunDisc = add(new THREE.Sprite(mat(tex.sun, '#ffb02e', { blending: THREE.NormalBlending }))), sunGlow = add(new THREE.Sprite(mat(glowTex, '#ff9a2e')));
  const fadeCv = document.createElement('canvas'); fadeCv.width = 1; fadeCv.height = 64;
  { const g = fadeCv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.35, 'rgba(255,255,255,.7)'); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.fillRect(0, 0, 1, 64); }
  const shaftMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fadeCv), color: '#ffc04a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  additive.push(shaftMat);
  const shaft = add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 5, 28, 1, true), shaftMat));
  const shaftSun = add(new THREE.Sprite(mat(tex.sun, '#ffb02e', { blending: THREE.NormalBlending }))); // 햇살 위의 작은 해: 태양 기운이 비추는 빛임을 알아보게
  let shaftT = 0, shaftCube = null, sunDue = false;

  // 숲: 새싹과 일곱 색 꽃
  const SP = 30, ball = (r, sx, sy, sz, x, y, z, rz = 0) => new THREE.SphereGeometry(r, 10, 8).scale(sx, sy, sz).rotateZ(rz).translate(x, y, z);
  const greenGeo = mergeGeometries([new THREE.CylinderGeometry(0.012, 0.018, 0.24, 6).translate(0, 0.12, 0).toNonIndexed(), ball(0.08, 1, 0.35, 0.55, 0.075, 0.1, 0, 0.5).toNonIndexed(), ball(0.08, 1, 0.35, 0.55, -0.075, 0.13, 0, -0.5).toNonIndexed()]);
  const petalGeo = mergeGeometries([0, 1, 2, 3, 4].map((i) => ball(0.042, 1, 1, 0.55, Math.cos(i / 5 * TAU) * 0.05, 0.27 + Math.sin(i / 5 * TAU) * 0.05, 0)));
  const plants = [[greenGeo, '#46c95f'], [petalGeo, '#ffffff'], [ball(0.03, 1, 1, 0.9, 0, 0.27, 0.015), '#fff2b0']].map(([geo, c]) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color: c, emissive: c === '#ffffff' ? '#000000' : c, emissiveIntensity: 0.25 }), SP); m.frustumCulled = false; return add(m); });
  for (let i = 0; i < SP; i++) plants[1].setColorAt(i, new THREE.Color(ENERGIES[i % 7].color).lerp(new THREE.Color('#ffffff'), 0.25));
  const spots = Array.from({ length: SP }, () => ({ x: 0, z: 0, s: 1, at: 0, ph: rnd(0, TAU) }));
  const dummy = new THREE.Object3D();
  let growT = -1;

  // 물: 퍼져 나가는 물마루 세 겹과 물방울
  const crest = new THREE.LatheGeometry([[0.86, 0], [0.93, 0.05], [0.98, 0.17], [1.0, 0.2], [1.01, 0.15], [1.03, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 64);
  const waves = [0, 1, 2].map(() => ({ m: add(new THREE.Mesh(crest, new THREE.MeshToonMaterial({ color: '#4cbcff', emissive: '#1b78d8', emissiveIntensity: 0.55, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }))), r: 0, hit: new Set() }));
  const WAVE_GAP = 0.75, WAVE_V = 3.1;
  const drops = add(new THREE.Group()), dropMat = mat(tex.drop, '#8fdcff', { blending: THREE.NormalBlending, opacity: 0.95 });
  for (let i = 0; i < 24; i++) { const s = new THREE.Sprite(dropMat); s.scale.setScalar(0.13); s.userData.v = new THREE.Vector3(); s.visible = false; drops.add(s); }
  let dropI = 0;

  // 달빛: 머리 위의 초승달과 내려앉는 달 가루
  const moonDisc = add(new THREE.Sprite(mat(tex.moon, '#f3dcff', { blending: THREE.NormalBlending }))), moonGlow = add(new THREE.Sprite(mat(glowTex, '#b04dff')));
  const motes = add(new THREE.Group()), moteMat = mat(tex.star, '#d9a8ff', { blending: THREE.NormalBlending });
  for (let i = 0; i < 36; i++) { const s = new THREE.Sprite(moteMat); s.userData = { a: rnd(0, TAU), r: Math.sqrt(Math.random()) * 4.5, h: rnd(0, 3), ph: rnd(0, TAU) }; s.scale.setScalar(rnd(0.07, 0.15)); motes.add(s); }

  sunDisc.renderOrder = moonDisc.renderOrder = 6; // 회오리에 가리지 않게
  const hideSwirl = () => { for (const o of [flames, sunDisc, sunGlow, moonDisc, moonGlow, motes, ...waves.map((w) => w.m)]) o.visible = false; };
  const overhead = (disc, glow, pos, y, size, k, t) => {
    disc.visible = glow.visible = k > 0.01;
    disc.position.set(pos.x, y, pos.z); glow.position.copy(disc.position);
    disc.scale.setScalar(size * (0.4 + 0.6 * k) * (1 + Math.sin(t * 4) * 0.03)); glow.scale.setScalar(size * 2.6 * k);
    disc.material.opacity = k; glow.material.opacity = 0.7 * k;
  };

  const WORK = {
    fire(dt, t, k, pos) {
      const R = 0.5 + clamp((t - 0.4) / 1.8, 0, 1) * 1.9;
      flames.visible = k > 0.01;
      flameMats.forEach((m) => (m.opacity = Math.min(1, k * 1.5)));
      flames.children.forEach((s, i) => {
        const a = i / FL * TAU + t * 0.5, f = 0.8 + 0.35 * Math.sin(t * 13 + s.userData.ph), r = R + (i % 3 - 1) * 0.16, h = (0.34 + 0.12 * (2 - i % 3)) * f;
        s.scale.set(0.34, h * 1.25, 1); s.position.set(pos.x + Math.cos(a) * r, h * 0.5, pos.z + Math.sin(a) * r);
      });
      // 불길이 지나간 자리의 빈 공이 하나씩 탐 (한 번에 5개까지)
      if ((burnT -= dt) > 0 || t < 0.7 || burnt >= 5) return;
      burnT = 0.4; sfx.crackle(0.35);
      const b = balls().find((o) => free(o) && Math.hypot(o.mesh.position.x - pos.x, o.mesh.position.z - pos.z) < R + 0.3);
      if (b) { burnt++; burn(b); }
    },
    sun(dt, t, k, pos) {
      overhead(sunDisc, sunGlow, pos, Math.max(2.9, pos.y + 1.8), 1.05, k * clamp((t - 0.4) / 0.8, 0, 1), t); sunDisc.material.rotation = t * 0.7;
      sunDue = true; // 햇살은 흡수가 다 끝난 뒤에 비춤 (update)
    },
    forest(dt, t, k, pos) {
      if (growT >= 0) return;
      growT = 0;
      spots.forEach((s, i) => { let n = 0; do { const a = rnd(0, TAU), r = 0.5 + Math.sqrt((i + 1) / SP) * 2.6; s.x = pos.x + Math.cos(a) * r; s.z = pos.z + Math.sin(a) * r; s.at = 0.3 + r * 0.55; } while (Math.hypot(s.x, s.z) > floorR - 0.4 && ++n < 12); s.s = Math.hypot(s.x, s.z) > floorR - 0.4 ? 0 : rnd(0.9, 1.5); });
    },
    water(dt, t, k, pos) {
      waves.forEach((w, i) => {
        const u = t - 0.5 - i * WAVE_GAP; w.r = Math.max(0, u) * WAVE_V;
        const fade = clamp(1 - w.r / 5.2, 0, 1) * k;
        w.m.visible = u > 0 && fade > 0.01; if (!w.m.visible) return;
        w.m.position.set(pos.x, 0.01, pos.z); w.m.scale.set(w.r, 1 + fade, w.r); w.m.material.opacity = 0.85 * Math.min(1, fade * 2.5);
        if (!w.hit.size) { w.hit.add(w); sfx.splash(0.5); }
        for (const b of balls()) {
          const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz) || 1;
          if (d > w.r || w.hit.has(b)) continue;
          w.hit.add(b); if (!free(b)) continue;
          const edge = clamp(1.25 - Math.hypot(b.mesh.position.x, b.mesh.position.z) / floorR, 0.1, 1), p = 1.05 * edge * heft() * Math.min(1.4, 0.3 / b.r); // 가장자리에서는 살살 (다 쓸려 떨어지지 않게)
          b.vx += dx / d * p; b.vz += dz / d * p; b.vy = Math.max(b.vy || 0, 1.3 + fade);
        }
        if (Math.random() < dt * 14) {
          const s = drops.children[dropI++ % drops.children.length], a = rnd(0, TAU);
          s.visible = drops.visible = true; s.position.set(pos.x + Math.cos(a) * w.r, 0.25, pos.z + Math.sin(a) * w.r); s.userData.v.set(Math.cos(a) * 0.8, rnd(1.6, 3), Math.sin(a) * 0.8);
        }
      });
    },
    moon(dt, t, k, pos) {
      const on = k * clamp((t - 0.4) / 0.9, 0, 1);
      overhead(moonDisc, moonGlow, pos, Math.max(3, pos.y + 1.75), 0.95, on, t * 0.5);
      motes.visible = on > 0.01; moteMat.opacity = on;
      for (const s of motes.children) { const u = s.userData; s.position.set(Math.cos(u.a + t * 0.15) * u.r, 3 - (u.h + t * 0.5) % 3, Math.sin(u.a + t * 0.15) * u.r); }
      if (on < 0.15) return;
      for (const b of balls()) {
        if (!free(b)) continue;
        b.lunar ??= rnd(0.3, 1.15);
        const want = b.lunar * on + Math.sin(t * 2 + b.lunar * 9) * 0.06;
        b.y = Math.max(b.y || 0, 0.001); b.vy = clamp((want - b.y) * 3, -1.5, 1.5) + 9 * dt; // 9*dt: 공 중력만큼 받쳐 줌
      }
    },
  };

  return {
    // 밝은 공간에서는 빛을 더하면 하얗게 날아가 색이 안 보이므로 색을 그대로 칠함
    setLight(v) { light = v; for (const m of [...additive, ...ENERGIES.map((e) => e.pointMat)]) { m.blending = v ? THREE.NormalBlending : THREE.AdditiveBlending; m.needsUpdate = true; } },
    get blending() { return light ? THREE.NormalBlending : THREE.AdditiveBlending; },
    begin(e) { hideSwirl(); burnT = 0; burnt = 0; for (const w of waves) w.hit.clear(); if (e.id === 'forest') growT = -1; if (e.id === 'sun') { shaftCube = null; shaftT = 0; shaftSun.visible = false; } },
    // 회오리가 도는 동안 매 프레임. t: 지난 시간, k: 세기 0~1
    step(e, dt, t, k, pos) { WORK[e.id]?.(dt, t, k, pos); },
    end: hideSwirl,
    clear() { hideSwirl(); sunDue = false; shaftT = 0; shaftCube = null; shaft.visible = shaftSun.visible = false; growT = -1; for (const p of plants) p.visible = false; drops.visible = false; },
    // 회오리가 끝난 뒤에도 남는 것: 햇살, 새싹, 튄 물방울
    // calm: 기운을 흡수하는 장면이 아님. 그때 햇살이 시작되어야 무슨 빛인지 보임
    update(dt, t, calm = true) {
      if (sunDue && calm) { sunDue = false; shaftCube = nextCube(); shaftT = shaftCube ? SUN_T : 0; }
      if (shaftCube) {
        shaftT -= dt; if (shaftCube.broken) shaftT = Math.min(shaftT, 0.4);
        const p = shaftCube.g.position; shaft.position.set(p.x, 2.4, p.z);
        shaftMat.opacity = Math.min(1, shaftT, SUN_T - shaftT) * (light ? 0.4 : 0.2 + 0.05 * Math.sin(t * 3)); shaft.visible = shaftMat.opacity > 0;
        shaftSun.position.set(p.x, p.y + 1.15 + Math.sin(t * 3) * 0.06, p.z); shaftSun.scale.setScalar(0.5); shaftSun.material.opacity = Math.min(1, shaftT, SUN_T - shaftT); shaftSun.material.rotation = t * 0.7; shaftSun.visible = shaft.visible;
        if (shaftT <= 0) { shaftCube = null; shaft.visible = shaftSun.visible = false; }
      }
      if (growT >= 0) {
        growT += dt; heal(GROW_HEAL * dt);
        spots.forEach((s, i) => {
          const u = clamp((growT - s.at) / 0.6, 0, 1), up = 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2, k = s.s * (u ? up : 0) * clamp((GROW_T - growT) / 1.5, 0, 1); // 쏙 튀어나왔다가 마지막에 스르르
          dummy.position.set(s.x, 0, s.z); dummy.rotation.set(0, Math.sin(s.ph) * 0.6, Math.sin(t * 2 + s.ph) * 0.12); dummy.scale.setScalar(Math.max(k, 1e-4)); dummy.updateMatrix();
          for (const p of plants) p.setMatrixAt(i, dummy.matrix);
        });
        for (const p of plants) { p.visible = growT < GROW_T; p.instanceMatrix.needsUpdate = true; }
        if (growT >= GROW_T) growT = -1;
      }
      if (drops.visible) {
        let n = 0;
        for (const s of drops.children) { if (!s.visible) continue; s.userData.v.y -= 9 * dt; s.position.addScaledVector(s.userData.v, dt); if (s.position.y < 0.03) s.visible = false; else n++; }
        if (!n) drops.visible = false;
      }
    },
  };
}
