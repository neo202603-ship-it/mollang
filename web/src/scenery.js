import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// 8~20단계 공간의 소품, 바닥에 깔린 무늬, 먼 풍경, 날리는 것의 모양. 어느 공간에 무엇이 놓이는지는 worlds.js 의 THEMES
// 새 소품: SHAPES 에 하나 더하고 (바닥에 서면 GROUNDED, 떠 있지만 뒤집히면 안 되면 UPRIGHT 에도), play.js 의 PROP_LINE 에 한마디

export const GROUNDED = ['stonebridge', 'lotus', 'frog', 'spire', 'rod', 'snag', 'log', 'acorn', 'cart', 'palm', 'vine', 'bigflower', 'icepillar', 'penguin', 'igloo', 'lavapool', 'smokerock', 'tub', 'bucket', 'stonelamp', 'bentpalm', 'shell', 'lighthouse', 'deer', 'icearch', 'rocket', 'flag', 'wall', 'flagtower'];
const UPRIGHT = ['paperlamp', 'stalactite', 'planet'];

const cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, n = 18) => new THREE.SphereGeometry(r, n, Math.round(n * 0.65));
const dome = (r, n = 22) => new THREE.SphereGeometry(r, n, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const cone = (r, h, n = 14) => new THREE.ConeGeometry(r, h, n);
const pill = (r, h) => new THREE.CapsuleGeometry(r, h, 5, 12);
const box = (x, y, z, r = 0.04) => new RoundedBoxGeometry(x, y, z, 2, Math.min(r, x / 2.1, y / 2.1, z / 2.1));
const ring = (r, t, arc = Math.PI * 2, n = 28) => new THREE.TorusGeometry(r, t, 10, n, arc);
const slab = (pts, depth, hole) => {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); if (hole) s.holes.push(hole);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -depth / 2);
};
// 반원 아치: 바깥 반지름 R, 두께 w
const arch = (R, w, depth) => {
  const s = new THREE.Shape(); s.absarc(0, 0, R, 0, Math.PI); s.absarc(0, 0, R - w, Math.PI, 0, true); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 22 }).translate(0, 0, -depth / 2);
};
const curve = (pts, r, n = 20) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, 10);
const WHITE = '#ffffff', INK = '#3a2b35', BLUSH = '#ffa3b5';

// 같은 색 조각은 한 덩어리로 합침 (휴대폰에서도 가볍게)
function builder(chara) {
  const bins = new Map();
  const add = (geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], glow = false) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s])));
    let g = geo.index ? geo.toNonIndexed() : geo; if (g !== geo) geo.dispose();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal'].includes(n)) g.deleteAttribute(n);
    g.applyMatrix4(m);
    const key = (glow ? '*' : '') + color; if (!bins.has(key)) bins.set(key, { color, glow, list: [] }); bins.get(key).list.push(g);
  };
  add.glow = (geo, color, p, r, s) => add(geo, color, p, r, s, true);
  // 작은 얼굴: 눈 둘, 볼 둘. z 앞을 봄
  add.face = (y, z, w = 0.08, k = 1) => { for (const d of [-1, 1]) { add.glow(ball(0.024 * k, 10), INK, [d * w, y, z]); add.glow(ball(0.008 * k, 8), WHITE, [d * w + 0.008 * k, y + 0.01 * k, z + 0.02 * k]); add.glow(ball(0.024 * k, 10), BLUSH, [d * w * 1.75, y - 0.04 * k, z - 0.02 * k], [0, 0, 0], [1, 0.6, 0.5]); } };
  const build = (fog = true) => {
    const g = new THREE.Group();
    for (const { color, glow, list } of bins.values()) {
      const geo = mergeGeometries(list); list.forEach((x) => x.dispose());
      const m = new THREE.Mesh(geo, glow ? new THREE.MeshBasicMaterial({ color, fog }) : chara.makeToon(color));
      if (!glow) chara.addOutline(m);
      g.add(m);
    }
    return g;
  };
  return { add, build };
}

// a: 조각 더하기, c: 공간 색 고르기, r: 난수
const palmLeaves = (a, x, y, z, col, col2, lean = 0) => {
  for (let i = 0; i < 7; i++) { const t = i / 7 * 6.28, L = 0.42; a(ball(0.5, 12), i % 2 ? col : col2, [x + Math.cos(t) * L * 0.62 + lean, y - 0.02, z + Math.sin(t) * L * 0.62], [0, -t, -0.42], [0.72, 0.1, 0.24]); }
  for (const [dx, dz] of [[0.07, 0.03], [-0.05, 0.07], [0, -0.07]]) a(ball(0.06, 12), '#8a5a3c', [x + dx, y - 0.09, z + dz]);
};
const SHAPES = {
  stonebridge(a) {
    a(arch(0.44, 0.17, 0.4), '#c9c1cf'); for (const z of [-0.2, 0.2]) a(arch(0.52, 0.07, 0.05), '#a99fb3', [0, 0.02, z]);
    for (const x of [-0.47, 0.47]) for (const z of [-0.2, 0.2]) { a(box(0.09, 0.2, 0.09), '#a99fb3', [x, 0.1, z]); a(ball(0.055, 12), '#e8a9bd', [x, 0.24, z]); }
  },
  paperlamp(a, c) {
    const col = c(0); a.glow(ball(0.2), col, [0, 0, 0], [0, 0, 0], [1, 0.86, 1]);
    for (const y of [-0.09, 0, 0.09]) a(ring(Math.sqrt(1 - (y / 0.175) ** 2) * 0.2, 0.008), '#fff4dc', [0, y, 0], [Math.PI / 2, 0, 0]);
    a(cyl(0.09, 0.09, 0.05), '#8a5a4a', [0, 0.18, 0]); a(cyl(0.09, 0.09, 0.05), '#8a5a4a', [0, -0.18, 0]); a(cyl(0.012, 0.03, 0.2, 8), '#ffd36e', [0, -0.3, 0]); a(ring(0.04, 0.01), '#8a5a4a', [0, 0.24, 0]);
  },
  lotus(a) {
    a(cyl(0.4, 0.36, 0.05, 24), '#5fb07a', [0, 0.03, 0]);
    for (const [n, R, y, tilt, s] of [[8, 0.17, 0.13, 0.95, 1], [6, 0.1, 0.18, 0.5, 0.95]]) for (let i = 0; i < n; i++) { const t = i / n * 6.28 + n; a(ball(0.13, 12), n > 6 ? '#ff9fc4' : '#ffd0e2', [Math.cos(t) * R, y, Math.sin(t) * R], [0, -t, -tilt], [0.42 * s, 1.15 * s, 0.75 * s]); }
    a(ball(0.075, 12), '#ffd84d', [0, 0.19, 0]);
  },
  frog(a) {
    const s = '#9fb3a6', d = '#86998d';
    a(box(0.62, 0.12, 0.56, 0.05), '#b9b2bd', [0, 0.06, 0]); a(ball(0.24), s, [0, 0.29, 0], [0, 0, 0], [1.05, 0.85, 1]); a(ball(0.19), s, [0, 0.49, 0.06], [0, 0, 0], [1.2, 0.8, 1]);
    for (const x of [-1, 1]) { a(ball(0.075, 12), s, [x * 0.12, 0.62, 0.08]); a(ball(0.11, 12), d, [x * 0.22, 0.19, 0.06], [0, 0, 0], [0.8, 0.7, 1.3]); a.glow(ball(0.032, 10), INK, [x * 0.12, 0.635, 0.142]); a.glow(ball(0.028, 10), BLUSH, [x * 0.17, 0.48, 0.21], [0, 0, 0], [1, 0.6, 0.4]); }
    a.glow(ring(0.05, 0.008, Math.PI, 12), INK, [0, 0.49, 0.248], [0.1, 0, Math.PI]); a(cyl(0.12, 0.14, 0.04), '#5fb07a', [0.02, 0.69, 0], [0, 0, 0.12]);
  },
  spire(a, c, r) {
    const A = '#6f6a86', B = '#8a84a3';
    for (const [x, z, h, R, t] of [[0, 0, 1.15, 0.24, 0.05], [0.24, 0.06, 0.72, 0.17, -0.16], [-0.2, 0.12, 0.55, 0.16, 0.2], [0.04, -0.2, 0.62, 0.15, 0]]) a(cone(R, h, 5), h > 0.7 ? A : B, [x, h / 2, z], [0, r() * 3, t]);
    a(ball(0.09, 8), B, [0.3, 0.05, 0.24]); a(ball(0.07, 8), A, [-0.3, 0.04, -0.1]);
  },
  rod(a) {
    a(cyl(0.2, 0.27, 0.16, 8), '#7b7594', [0, 0.08, 0]); a(cyl(0.13, 0.17, 0.1, 8), '#9a93b5', [0, 0.2, 0]); a(cyl(0.025, 0.035, 1, 10), '#c98a5a', [0, 0.72, 0]);
    for (const y of [0.6, 0.78]) a(ring(0.07, 0.022), '#fff0dc', [0, y, 0], [Math.PI / 2, 0, 0]);
    a.glow(ball(0.08, 14), '#ffe85c', [0, 1.26, 0]); a(ring(0.13, 0.016), '#ffb93d', [0, 1.26, 0], [0.5, 0, 0]); a(cone(0.03, 0.2, 8), '#c98a5a', [0, 1.42, 0]);
  },
  snag(a) {
    a(cyl(0.12, 0.19, 0.62, 9), '#5d4a52', [0, 0.31, 0]); for (const [x, z, h, t] of [[0.06, 0, 0.26, -0.12], [-0.06, 0.03, 0.18, 0.12], [0, -0.06, 0.32, 0]]) a(cone(0.07, h, 5), '#d9b48a', [x, 0.6 + h / 2, z], [0, 0, t]);
    a(cyl(0.03, 0.055, 0.4, 7), '#5d4a52', [0.22, 0.5, 0], [0, 0, -0.95]); a(cyl(0.02, 0.03, 0.2, 7), '#5d4a52', [0.38, 0.68, 0], [0, 0, -0.2]); a(cyl(0.025, 0.045, 0.28, 7), '#5d4a52', [-0.17, 0.42, 0.03], [0, 0, 1]);
    a.glow(slab([[0.03, 0.17], [-0.05, 0], [0, 0], [-0.03, -0.15], [0.07, 0.03], [0.02, 0.03]], 0.02), '#ffe85c', [0, 0.36, 0.17]);
  },
  log(a) {
    a(cyl(0.21, 0.21, 0.86, 16), '#8a5a3c', [0, 0.21, 0], [0, 0, Math.PI / 2]); for (const x of [-0.44, 0.44]) { a(cyl(0.18, 0.18, 0.03), '#f0cf9c', [x, 0.21, 0], [0, 0, Math.PI / 2]); a(ring(0.1, 0.012), '#b98252', [x * 1.04, 0.21, 0], [0, Math.PI / 2, 0]); }
    a(cyl(0.06, 0.08, 0.2, 10), '#8a5a3c', [0.16, 0.44, 0.03], [0.1, 0, -0.3]); a(ball(0.16, 12), '#8fae4a', [-0.18, 0.4, 0], [0, 0, 0], [1.3, 0.3, 0.9]);
    for (const [x, s] of [[-0.24, 1], [-0.1, 0.7]]) { a(cyl(0.022 * s, 0.03 * s, 0.12 * s, 8), '#fff1da', [x, 0.48, 0.03]); a(dome(0.075 * s, 14), '#e0633e', [x, 0.48 + 0.05 * s, 0.03]); }
  },
  acorn(a) {
    a(ball(0.27), '#d99a55', [0, 0.27, 0], [0, 0, 0], [1, 1.05, 1]); a(dome(0.31), '#8a5a3c', [0, 0.38, 0], [0, 0, 0], [1, 0.75, 1]); a(ring(0.29, 0.035), '#74492f', [0, 0.38, 0], [Math.PI / 2, 0, 0]);
    a(cyl(0.025, 0.035, 0.14, 8), '#74492f', [0.01, 0.66, 0], [0, 0, -0.25]); a.face(0.25, 0.262, 0.075, 1.1);
  },
  stalactite(a, c, r) {
    a(ball(0.36, 12), '#5a5478', [0, 0.16, 0], [0, 0, 0], [1.1, 0.42, 0.9]);
    for (const [x, z, h, R] of [[0, 0, 0.75, 0.15], [0.2, 0.06, 0.45, 0.11], [-0.2, 0.05, 0.52, 0.12], [0.05, -0.18, 0.36, 0.1]]) a(cone(R, h, 7), '#7a729c', [x, 0.12 - h / 2, z], [Math.PI, r() * 3, 0]);
    for (const [x, z] of [[0.13, 0.2], [-0.12, 0.2]]) a.glow(new THREE.OctahedronGeometry(0.06), c(0), [x, 0.02, z], [0, 0, 0.3], [0.7, 1.7, 0.7]);
  },
  cart(a, c) {
    a(slab([[-0.24, 0], [0.24, 0], [0.33, 0.3], [-0.33, 0.3]], 0.4), '#8f6a4c', [0, 0.16, 0]); a(box(0.74, 0.06, 0.5), '#5a5470', [0, 0.46, 0]); a(box(0.5, 0.05, 0.46), '#5a5470', [0, 0.16, 0]);
    for (const x of [-0.17, 0.17]) for (const z of [-0.24, 0.24]) { a(cyl(0.1, 0.1, 0.05, 18), '#48435c', [x, 0.1, z], [Math.PI / 2, 0, 0]); a(cyl(0.04, 0.04, 0.07, 10), '#cfc9e6', [x, 0.1, z], [Math.PI / 2, 0, 0]); }
    for (const [i, x, z, s, t] of [[0, -0.16, 0.03, 1, 0.25], [1, 0.03, -0.05, 1.3, 0], [2, 0.19, 0.05, 0.95, -0.3]]) a(new THREE.OctahedronGeometry(0.12), c(i), [x, 0.55, z], [0, 0.4, t], [s, 1.8 * s, s]);
  },
  palm(a) {
    a(curve([[0, 0, 0], [0.04, 0.4, 0], [0.13, 0.95, 0]], 0.07), '#a9764a'); for (const [x, y] of [[0.01, 0.18], [0.04, 0.4], [0.07, 0.6], [0.105, 0.8]]) a(ring(0.072, 0.018, 6.29, 14), '#8a5a3c', [x, y, 0], [Math.PI / 2, 0.1, 0]);
    palmLeaves(a, 0.14, 0.98, 0, '#3f9e58', '#62bd62');
  },
  bentpalm(a) {
    a(curve([[-0.15, 0, 0], [-0.02, 0.38, 0], [0.24, 0.66, 0], [0.5, 0.74, 0]], 0.065), '#b08a62'); a(cyl(0.12, 0.16, 0.1, 10), '#e2cd9c', [-0.15, 0.04, 0]);
    for (let i = 0; i < 6; i++) { const t = (i / 5 - 0.5) * 2.3; a(ball(0.5, 12), i % 2 ? '#4f9e7c' : '#6cba8a', [0.72, 0.72 + Math.sin(t) * 0.12, Math.sin(t) * 0.17], [0, -t * 0.6, -0.15 + t * 0.1], [0.7, 0.1, 0.2]); }
    for (const z of [-0.06, 0.05]) a(ball(0.055, 12), '#8a5a3c', [0.5, 0.64, z]);
  },
  vine(a, c) {
    a(cyl(0.13, 0.2, 0.95, 10), '#7a5a42', [0, 0.47, 0]); a(cyl(0.11, 0.11, 0.03, 10), '#d9b48a', [0, 0.95, 0]);
    const pts = [...Array(15).keys()].map((i) => { const t = i * 0.95, y = 0.05 + i * 0.066, R = 0.215 - i * 0.0045; return [Math.cos(t) * R, y, Math.sin(t) * R]; });
    a(curve(pts, 0.027, 70), '#4f9a4a'); pts.forEach(([x, y, z], i) => { if (i % 2) a(ball(0.09, 10), i % 4 === 1 ? '#6cc05a' : '#4f9a4a', [x * 1.25, y, z * 1.25], [0.5, -Math.atan2(z, x), 0.5], [1, 0.3, 0.7]); });
    pts.filter((_, i) => i % 5 === 3).forEach(([x, y, z]) => { a(ball(0.055, 10), c(0), [x * 1.45, y + 0.05, z * 1.45]); a(ball(0.028, 8), '#ffe36e', [x * 1.62, y + 0.06, z * 1.62]); });
  },
  bigflower(a, c) {
    const col = c(0); a(curve([[0, 0, -0.06], [0.03, 0.3, -0.04], [0, 0.6, 0]], 0.04), '#4f9a4a'); for (const x of [-1, 1]) a(ball(0.22, 12), '#5fb055', [x * 0.2, 0.13, 0], [0, 0, x * 0.5], [1, 0.22, 0.5]);
    for (let i = 0; i < 7; i++) { const t = i / 7 * 6.28; a(ball(0.17, 12), col, [Math.cos(t) * 0.24, 0.72 + Math.sin(t) * 0.24, 0.02], [0, 0, t], [1, 0.72, 0.35]); }
    a(ball(0.17), '#ffd84d', [0, 0.72, 0.05], [0, 0, 0], [1, 1, 0.55]); a.face(0.74, 0.14, 0.058, 0.95);
  },
  icepillar(a, c, r) {
    for (const [x, z, h, R, t] of [[0, 0, 1.05, 0.17, 0.03], [0.21, 0.07, 0.66, 0.13, -0.16], [-0.19, 0.08, 0.5, 0.12, 0.2], [0.02, -0.18, 0.75, 0.12, 0.05]]) { a(cyl(R * 0.86, R, h, 6), h > 0.7 ? '#bfe8fb' : '#93d2f2', [x, h / 2, z], [0, r(), t]); a(cone(R * 0.86, R * 1.4, 6), '#eefaff', [x - Math.sin(t) * h * 0.5, h + R * 0.62, z], [0, r(), t]); }
    a(ball(0.36, 14), WHITE, [0, 0.02, 0.02], [0, 0, 0], [1, 0.22, 1]);
  },
  penguin(a) {
    a(box(0.6, 0.12, 0.54, 0.05), '#bfe3f5', [0, 0.06, 0]); a(ball(0.25), '#4c5f86', [0, 0.38, 0], [0, 0, 0], [0.95, 1.15, 0.92]); a(ball(0.21), WHITE, [0, 0.35, 0.065], [0, 0, 0], [0.88, 1.1, 0.88]); a(ball(0.2), '#4c5f86', [0, 0.68, 0], [0, 0, 0], [1.05, 0.95, 1]);
    for (const x of [-1, 1]) { a(ball(0.09, 12), WHITE, [x * 0.07, 0.67, 0.13], [0, 0, 0], [0.95, 1.1, 0.8]); a(ball(0.16, 12), '#4c5f86', [x * 0.25, 0.4, 0], [0, 0, x * 0.35], [0.3, 1, 0.6]); a(ball(0.08, 12), '#ffab4a', [x * 0.1, 0.14, 0.16], [0, 0, 0], [1, 0.45, 1.3]); }
    a(cone(0.045, 0.1, 10), '#ffab4a', [0, 0.65, 0.23], [Math.PI / 2, 0, 0]); a.face(0.7, 0.198, 0.075, 0.9);
    a(ring(0.17, 0.045), '#ff7f86', [0, 0.55, 0], [Math.PI / 2, 0, 0]); a(box(0.09, 0.18, 0.05), '#ff7f86', [0.12, 0.45, 0.19], [-0.2, 0, 0.1]);
  },
  igloo(a) {
    a(dome(0.46), '#f3fbff'); for (const [y, n] of [[0.02, 0], [0.17, 1], [0.31, 2]]) a(ring(Math.sqrt(0.46 ** 2 - y * y) + 0.004, 0.01), '#a9d5ec', [0, y, 0], [Math.PI / 2, 0, n]);
    a(cyl(0.21, 0.21, 0.24, 20), '#f3fbff', [0, 0.12, 0.42], [Math.PI / 2, 0, 0], [1, 1, 1.15]); a.glow(cyl(0.145, 0.145, 0.02, 20), '#5f83ad', [0, 0.115, 0.545], [Math.PI / 2, 0, 0], [1, 1, 1.15]); a(ball(0.05, 10), '#ff7f86', [0, 0.49, 0]);
  },
  lavapool(a, c, r) {
    a(cyl(0.3, 0.5, 0.3, 11), '#5b4148', [0, 0.15, 0]); for (let i = 0; i < 8; i++) { const t = i / 8 * 6.28; a(ball(0.1 + r() * 0.05, 7), i % 2 ? '#6d5058' : '#4c353c', [Math.cos(t) * 0.3, 0.3, Math.sin(t) * 0.3]); }
    a.glow(cyl(0.27, 0.27, 0.03, 20), '#ff8a2b', [0, 0.32, 0]); a.glow(cyl(0.15, 0.15, 0.035, 16), '#ffd24a', [0.03, 0.325, 0.02]); a.glow(ball(0.05, 10), '#ffe88a', [-0.12, 0.35, 0.09]);
    for (const t of [0.7, 2.5, 4.4]) a.glow(pill(0.032, 0.17), '#ff8a2b', [Math.cos(t) * 0.43, 0.17, Math.sin(t) * 0.43], [Math.sin(t) * 0.58, 0, -Math.cos(t) * -0.58]);
  },
  smokerock(a) {
    a(new THREE.DodecahedronGeometry(0.34), '#54404a', [0, 0.24, 0], [0.3, 0.4, 0]); a(new THREE.DodecahedronGeometry(0.2), '#6d5058', [0.3, 0.13, 0.12], [0, 1, 0.4]); a(new THREE.DodecahedronGeometry(0.16), '#6d5058', [-0.3, 0.1, 0.12]);
    for (const [x, y, z, l, t] of [[0.02, 0.3, 0.3, 0.16, 0.5], [-0.12, 0.17, 0.3, 0.12, -0.7]]) a.glow(pill(0.018, l), '#ff8a2b', [x, y, z], [0, 0, t]);
    for (const [x, y, s] of [[0, 0.68, 0.11], [0.08, 0.84, 0.14], [-0.03, 1.02, 0.1]]) a(ball(s, 12), '#b5a3a8', [x, y, 0]);
  },
  tub(a) {
    a(cyl(0.44, 0.4, 0.36, 24), '#d6a26a', [0, 0.18, 0]); for (const y of [0.09, 0.27]) a(ring(0.43 - (0.27 - y) * 0.12, 0.022), '#8a5a3c', [0, y, 0], [Math.PI / 2, 0, 0]); a(ring(0.42, 0.04), '#ecc48e', [0, 0.37, 0], [Math.PI / 2, 0, 0]);
    a.glow(cyl(0.39, 0.39, 0.02, 24), '#8fe3e3', [0, 0.35, 0]); a.glow(ring(0.17, 0.012), '#d8fbf8', [0.08, 0.365, 0.05], [Math.PI / 2, 0, 0]);
    a(ball(0.1, 14), '#ffd84d', [-0.12, 0.42, 0.06], [0, 0, 0], [1.1, 0.85, 1]); a(ball(0.065, 12), '#ffd84d', [-0.05, 0.52, 0.08]); a(cone(0.028, 0.06, 8), '#ff9a3c', [0.01, 0.51, 0.1], [0, 0, -1.57]);
    for (const [x, y, s] of [[0.14, 0.62, 0.07], [0.08, 0.76, 0.09], [0.17, 0.9, 0.06]]) a(ball(s, 12), WHITE, [x, y, -0.08]);
  },
  bucket(a) {
    for (const [x, y, z] of [[-0.18, 0, 0], [0.2, 0, 0.02], [0.01, 0.25, 0]]) { a(cyl(0.18, 0.15, 0.24, 18), '#e0b27c', [x, y + 0.12, z]); a(ring(0.17, 0.016), '#8a5a3c', [x, y + 0.14, z], [Math.PI / 2, 0, 0]); a.glow(cyl(0.15, 0.15, 0.01, 18), '#b98252', [x, y + 0.241, z]); }
    a(box(0.32, 0.05, 0.16, 0.02), '#ffb3c4', [0.01, 0.51, 0], [0, 0.3, 0]); a(box(0.3, 0.05, 0.15, 0.02), WHITE, [0.01, 0.56, 0], [0, 0.1, 0]);
  },
  stonelamp(a) {
    const s = '#b3adb9', d = '#938c9c';
    a(cyl(0.23, 0.27, 0.1, 6), d, [0, 0.05, 0]); a(cyl(0.09, 0.12, 0.34, 10), s, [0, 0.26, 0]); a(cyl(0.22, 0.13, 0.09, 6), d, [0, 0.47, 0]); a.glow(cyl(0.13, 0.13, 0.18, 6), '#ffe08a', [0, 0.6, 0]);
    for (let i = 0; i < 6; i++) { const t = i / 6 * 6.28; a(box(0.04, 0.2, 0.04, 0.01), s, [Math.sin(t) * 0.15, 0.6, Math.cos(t) * 0.15]); }
    a(cone(0.33, 0.2, 6), d, [0, 0.79, 0]); a(ball(0.06, 10), s, [0, 0.92, 0]); a(ball(0.2, 12), WHITE, [0, 0.83, 0], [0, 0, 0], [1, 0.32, 1]);
  },
  shell(a, c) {
    const col = c(0); for (let i = 0; i < 7; i++) { const t = (i - 3) * 0.33; a(ball(0.24, 12), i % 2 ? col : '#fff3e6', [Math.sin(t) * 0.24, 0.1 + Math.cos(t) * 0.24, 0], [0, 0, -t], [0.36, 1.05, 0.5]); }
    a(ball(0.09, 12), '#fff3e6', [0, 0.07, 0.03], [0, 0, 0], [1.8, 0.8, 1]); a.face(0.24, 0.115, 0.075, 1);
  },
  lighthouse(a) {
    a(cyl(0.34, 0.4, 0.12, 9), '#9a8f92', [0, 0.06, 0]); for (let i = 0; i < 4; i++) a(cyl(0.25 - i * 0.035 - 0.035, 0.25 - i * 0.035, 0.2, 18), i % 2 ? '#ff6f6f' : WHITE, [0, 0.22 + i * 0.2, 0]);
    a(cyl(0.18, 0.15, 0.05, 18), '#5d6788', [0, 0.94, 0]); a.glow(cyl(0.1, 0.1, 0.16, 14), '#fff09a', [0, 1.04, 0]); a(cone(0.17, 0.16, 18), '#ff6f6f', [0, 1.2, 0]); a(ball(0.03, 8), WHITE, [0, 1.3, 0]); a.glow(box(0.09, 0.14, 0.03, 0.02), '#5d6788', [0, 0.23, 0.236]);
  },
  deer(a) {
    const b = '#c79a78', d = '#8a6450';
    a(cyl(0.34, 0.38, 0.1, 20), '#dcecff', [0, 0.05, 0]); a(ball(0.2), b, [0, 0.43, -0.04], [0, 0, 0], [0.85, 0.85, 1.3]); for (const x of [-1, 1]) for (const z of [-0.19, 0.12]) a(cyl(0.035, 0.03, 0.26, 8), d, [x * 0.1, 0.22, z]);
    a(cyl(0.075, 0.11, 0.26, 12), b, [0, 0.6, 0.17], [0.35, 0, 0]); a(ball(0.135), b, [0, 0.77, 0.24], [0, 0, 0], [0.95, 0.92, 1.12]); a(ball(0.075, 12), '#f3dcc6', [0, 0.73, 0.35]); a.glow(ball(0.032, 10), '#ff5f6a', [0, 0.755, 0.42]);
    for (const x of [-1, 1]) { a(ball(0.055, 10), b, [x * 0.15, 0.84, 0.18], [0, 0, x * -0.7], [1.3, 0.5, 0.6]); a(curve([[x * 0.05, 0.87, 0.2], [x * 0.13, 1, 0.17], [x * 0.2, 1.17, 0.2]], 0.02), d); a(curve([[x * 0.13, 1, 0.17], [x * 0.24, 1.03, 0.2]], 0.016, 6), d); }
    a.face(0.8, 0.352, 0.066, 0.75); a(ball(0.05, 10), WHITE, [0, 0.5, -0.29]); a(ring(0.105, 0.035), '#6fa8ff', [0, 0.57, 0.15], [Math.PI / 2 + 0.35, 0, 0]);
  },
  icearch(a) { a(arch(0.52, 0.17, 0.24), '#a8dcf5', [0, 0.12, 0], [0, 0, 0], [1, 1.35, 1]); for (const x of [-0.435, 0.435]) a(box(0.26, 0.24, 0.32), '#e6f7ff', [x, 0.12, 0]); a(ball(0.2, 12), WHITE, [0, 0.82, 0], [0, 0, 0], [1.5, 0.35, 0.95]); for (const [x, h] of [[-0.12, 0.13], [0.03, 0.19], [0.15, 0.11]]) a(cone(0.03, h, 7), '#e6f7ff', [x, 0.56 - h / 2, 0], [Math.PI, 0, 0]); },
  planet(a, c) { a(ball(0.24), c(0)); a(ball(0.09, 12), c(1), [0.12, 0.1, 0.145], [0, 0, 0], [1, 1, 0.6]); a(ball(0.06, 12), c(1), [-0.12, -0.05, 0.18], [0, 0, 0], [1, 1, 0.5]); a(ring(0.36, 0.035, 6.29, 36), '#ffe3a1', [0, 0, 0], [1.25, 0.25, 0], [1, 1, 0.45]); },
  rocket(a) {
    a(ball(0.23), WHITE, [0, 0.56, 0], [0, 0, 0], [1, 1.75, 1]); a(dome(0.205), '#ff6f7d', [0, 0.72, 0], [0, 0, 0], [1, 1.4, 1]); a(ball(0.03, 8), '#ffd84d', [0, 1.02, 0]);
    a(ring(0.085, 0.022), '#8f97c4', [0, 0.6, 0.215]); a.glow(cyl(0.08, 0.08, 0.02, 18), '#8fdcff', [0, 0.6, 0.222], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++) { const t = i / 3 * 6.28 + Math.PI; a(ball(0.17, 12), '#ff6f7d', [Math.sin(t) * 0.24, 0.2, Math.cos(t) * 0.24], [0, t, 0], [0.24, 1.2, 0.75]); } a(cyl(0.12, 0.16, 0.12, 14), '#8f97c4', [0, 0.16, 0]);
  },
  flag(a) { a(ball(0.24, 12), '#a7a6bd', [0, 0.02, 0], [0, 0, 0], [1, 0.4, 1]); a(cyl(0.02, 0.022, 1.02, 8), '#e6e6f2', [0, 0.52, 0]); a(ball(0.04, 10), '#ffd84d', [0, 1.05, 0]); a(box(0.5, 0.3, 0.03, 0.02), '#ff8fb1', [0.27, 0.85, 0]); a(slab([...Array(10).keys()].map((i) => { const t = i / 10 * 6.28 + 1.57, R = i % 2 ? 0.045 : 0.1; return [Math.cos(t) * R, Math.sin(t) * R]; }), 0.05), '#fff3a6', [0.27, 0.85, 0]); },
  wall(a, c) {
    const s = '#f1e3f7', d = '#d3bde6'; a(box(0.92, 0.5, 0.26), s, [0, 0.25, 0]); for (const x of [-0.36, -0.12, 0.12, 0.36]) a(box(0.15, 0.16, 0.28), s, [x, 0.56, 0]); a(box(0.96, 0.08, 0.3), d, [0, 0.05, 0]); a(box(0.96, 0.06, 0.3), d, [0, 0.46, 0]);
    [[-0.28, 0.2], [0.05, 0.33], [0.3, 0.18]].forEach(([x, y], i) => a(box(0.16, 0.09, 0.02, 0.01), c(i), [x, y, 0.135]));
  },
  flagtower(a, c) {
    a(cyl(0.21, 0.24, 0.72, 18), '#f7ecfb', [0, 0.36, 0]); a(cyl(0.27, 0.22, 0.12, 18), '#d3bde6', [0, 0.76, 0]); a(cone(0.29, 0.42, 18), c(0), [0, 1.02, 0]); a(cyl(0.013, 0.013, 0.3, 6), '#ffd36e', [0, 1.34, 0]); a(slab([[0, 0], [0.24, -0.075], [0, -0.15]], 0.02), c(1), [0.02, 1.47, 0]);
    a.glow(pill(0.05, 0.09), '#ffe9a0', [0, 0.5, 0.2]); a(box(0.16, 0.24, 0.05, 0.03), '#a9785a', [0, 0.13, 0.225]);
  },
};
export const hasShape = (kind) => !!SHAPES[kind];
export function makeShape(kind, colors, chara, rand) {
  const { add, build } = builder(chara), k = Math.floor(rand() * colors.length);
  SHAPES[kind](add, (i) => colors[(i + k) % colors.length], rand);
  const g = build(); g.userData.upright = UPRIGHT.includes(kind);
  return g;
}

// ── 풍향계: 기둥 위에서 닭과 화살표가 도는 모양. step(dt, t, wind) 가 바람(play.js 의 wind)을 따라 돌림
export function makeVane(chara) {
  const g = new THREE.Group(), base = builder(chara), top = builder(chara), S = 1.25;
  base.add(cyl(0.17, 0.22, 0.1, 18), '#8f7fb8', [0, 0.05, 0]); base.add(cyl(0.032, 0.042, 1.36, 12), '#fff6e6', [0, 0.75, 0]); base.add(ball(0.06, 14), '#ffd84d', [0, 1.45, 0]);
  const a = top.add, red = '#ff5f6d';
  a(cyl(0.024, 0.024, 0.86, 10), '#ffd84d', [0, 0, 0], [0, 0, Math.PI / 2]); a(slab([[0.16, 0], [-0.08, 0.15], [-0.08, -0.15]], 0.05), red, [0.5, 0, 0]);
  a(slab([[-0.18, 0.13], [0.04, 0.13], [0.12, 0], [0.04, -0.13], [-0.18, -0.13], [-0.1, 0]], 0.04), red, [-0.42, 0, 0]);
  a(ball(0.13, 16), WHITE, [-0.02, 0.17, 0], [0, 0, 0.25], [1.25, 0.9, 0.7]); a(ball(0.085, 14), WHITE, [0.12, 0.31, 0]); a(cone(0.03, 0.08, 10), '#ff9a3c', [0.22, 0.3, 0], [0, 0, -Math.PI / 2]);
  for (const [x, y] of [[0.08, 0.4], [0.13, 0.41]]) a(ball(0.032, 10), red, [x, y, 0]);
  for (const [r, y] of [[2.5, 0.3], [2.1, 0.24]]) a(ball(0.09, 12), '#8fc8ff', [-0.19, y, 0], [0, 0, r], [1.25, 0.45, 0.5]);
  for (const z of [-1, 1]) a.glow(ball(0.016, 8), INK, [0.15, 0.33, z * 0.072]);
  const head = top.build(); head.position.y = 1.5; g.add(base.build(), head);
  const lamps = ['#7be08a', '#ffd84d', '#ff6a5f'].map((c, i) => { const m = new THREE.Mesh(ball(0.07, 14), new THREE.MeshBasicMaterial({ color: '#4a4166', fog: false })); m.position.set(0, 0.55 + i * 0.2, 0.05); m.scale.z = 0.7; chara.addOutline(m); g.add(m); return { m, on: new THREE.Color(c) }; });
  const off = new THREE.Color('#4a4166'); let v = 0; head.rotation.y = 0.6; g.scale.setScalar(S);
  g.userData.step = (dt, t, wind) => {
    const want = Math.atan2(-wind.z, wind.x), d = Math.atan2(Math.sin(want - head.rotation.y), Math.cos(want - head.rotation.y));
    if (wind.lv) v += (d * 22 - v * 4.5) * dt; else v += (Math.sin(t * 0.7) * 0.12 - v) * Math.min(1, dt * 2); // 바람이 오면 홱 돌아서고, 잔잔하면 느긋하게 흔들
    head.rotation.y += v * dt + (wind.k ? Math.sin(t * 17) * 0.02 * wind.lv : 0);
    const lit = wind.lv && (wind.k || Math.sin(t * 10) > -0.2); // 불기 전에는 깜박깜박
    lamps.forEach((l, i) => l.m.material.color.copy(lit && i < wind.lv ? l.on : off));
  };
  return g;
}

// ── 바닥에 납작하게 깔린 것: 공과 몰랑이가 그냥 지나감
const flat = (geo, color, o = 1) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false })); m.rotation.x = -Math.PI / 2; return m; };
export function makeDecor(kind, rand) {
  const g = new THREE.Group(), s = 0.7 + rand() * 0.6;
  if (kind === 'lilypad') { const n = 0.35; g.add(flat(new THREE.CircleGeometry(0.42 * s, 30, n, 6.28 - n * 1.6), '#4f9f70'), flat(new THREE.CircleGeometry(0.36 * s, 30, n * 1.1, 6.28 - n * 1.9), '#6fbf83')); }
  else if (kind === 'puddle') g.add(flat(new THREE.CircleGeometry(0.5 * s, 26).scale(1.25, 0.8, 1), '#ffffff', 0.16), flat(new THREE.RingGeometry(0.2 * s, 0.22 * s, 26), '#ffffff', 0.3));
  else if (kind === 'icecrack') for (let i = 0; i < 5; i++) { const m = flat(new THREE.PlaneGeometry(0.018, 0.5 * s * (0.6 + rand() * 0.6)).translate(0, 0.25 * s, 0), '#ffffff', 0.75); m.rotation.z = i * 1.26 + rand() * 0.5; g.add(m); }
  else if (kind === 'lavacrack') for (let i = 0; i < 4; i++) { const m = flat(new THREE.PlaneGeometry(0.035, 0.6 * s).translate(0, 0.28 * s, 0), i % 2 ? '#ffb13d' : '#ff7a2b', 0.9); m.rotation.z = i * 1.57 + rand() * 0.6; g.add(m); }
  else if (kind === 'footprint') for (let i = 0; i < 4; i++) { const x = i % 2 ? 0.09 : -0.09, z = i * 0.24; for (const [y, w, h] of [[0, 0.06, 0.085], [0.12, 0.045, 0.04]]) { const m = flat(new THREE.CircleGeometry(1, 16).scale(w, h, 1), '#6f6d88', 0.6); m.position.set(x, 0, z + y); g.add(m); } }
  // 층이 겹쳐도 깜박이지 않게 위에 있는 것을 나중에
  g.children.forEach((m, i) => { m.position.y = i * 0.0009; m.renderOrder = 1; });
  return g;
}

// ── 별 바깥 먼 풍경
function aurora(colors) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const p = cv.getContext('2d');
  for (let x = 0; x < 512; x++) {
    const u = x / 512 * Math.PI * 2, y0 = 52 + Math.sin(u * 2) * 16 + Math.sin(u * 5) * 7, a = 0.45 + 0.35 * Math.sin(u * 7 + Math.sin(u * 3) * 2), mix = new THREE.Color(colors[0]).lerp(new THREE.Color(colors[1]), 0.5 + 0.5 * Math.sin(u * 3)), rgb = `${Math.round(mix.r * 255)},${Math.round(mix.g * 255)},${Math.round(mix.b * 255)}`;
    const G = p.createLinearGradient(0, y0 - 48, 0, y0 + 44); G.addColorStop(0, `rgba(${rgb},0)`); G.addColorStop(0.75, `rgba(${rgb},${a})`); G.addColorStop(1, `rgba(${rgb},0)`); p.fillStyle = G; p.fillRect(x, 0, 1, 128);
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 9, 64, 1, true), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.BackSide, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
}
const LANDS = {
  volcano(a) {
    a(new THREE.LatheGeometry([[2.3, 0], [1.5, 0.7], [0.95, 1.6], [0.62, 2.5], [0.5, 2.6], [0.36, 2.42]].map(([x, y]) => new THREE.Vector2(x, y)), 14), '#6a4650'); a.glow(cyl(0.44, 0.44, 0.04, 18), '#ffb13d', [0, 2.47, 0]);
    for (const [t, h] of [[1.3, 1.35], [2, 0.95], [0.5, 0.8]]) a.glow(curve([[Math.cos(t) * 0.56, 2.6, Math.sin(t) * 0.56], [Math.cos(t) * 0.7, 2.45, Math.sin(t) * 0.7], [Math.cos(t) * 1.02, 2.6 - h, Math.sin(t) * 1.02]], 0.09), '#ff7a2b');
    for (const [x, y, s] of [[0, 3, 0.36], [0.35, 3.45, 0.48], [0, 3.95, 0.4]]) a(ball(s, 14), '#8d727a', [x, y, 0]);
  },
  hill(a, c, r, th) { a(ball(1.6, 22), th.tiles[1], [0, -0.35, 0], [0, 0, 0], [1.25, 0.42, 1]); a(ball(1, 18), th.tiles[2], [1.3, -0.25, 0.2], [0, 0, 0], [1.2, 0.42, 1]); },
  earth(a) { a(ball(1.5, 30), '#5fb4f0'); for (const [x, y, z, s] of [[-0.5, 0.6, 1.2, 0.62], [0.7, -0.2, 1.22, 0.55], [-0.2, -0.85, 1.12, 0.42], [0.55, 1, 0.85, 0.34]]) a(ball(s, 14), '#7ccf7a', [x, y, z * 0.9], [0, 0, 0], [1, 0.85, 0.4]); for (const [x, y, z] of [[-0.75, -0.1, 1.25], [0.2, 0.42, 1.42]]) a(ball(0.36, 12), WHITE, [x, y, z], [0, 0, 0], [1.5, 0.3, 0.3]); },
  castle(a, c) {
    const s = '#f7ecfb', d = '#d3bde6'; a(box(2.4, 1, 0.9, 0.06), s, [0, 0.5, 0]); for (let i = 0; i < 7; i++) a(box(0.2, 0.2, 0.94), s, [-1.05 + i * 0.35, 1.06, 0]); a(box(1.1, 1.7, 0.9, 0.06), s, [0, 1.1, -0.1]);
    [[-1.25, 1.7, 0.36], [1.25, 1.7, 0.36], [-0.45, 2.5, 0.27], [0.45, 2.3, 0.27], [0, 3.1, 0.32]].forEach(([x, h, R], i) => { a(cyl(R, R * 1.08, h, 18), s, [x, h / 2, i > 1 ? -0.15 : 0.1]); a(cyl(R * 1.2, R, 0.16, 18), d, [x, h, i > 1 ? -0.15 : 0.1]); a(cone(R * 1.3, R * 2.3, 18), c(i), [x, h + 0.08 + R * 1.15, i > 1 ? -0.15 : 0.1]); a.glow(pill(0.07, 0.14), '#ffe9a0', [x, h - 0.4, (i > 1 ? -0.15 : 0.1) + R * 1.02]); });
    a(box(0.5, 0.7, 0.1, 0.05), '#a9785a', [0, 0.36, 0.47]);
  },
  rainbow(a) { ['#ff8f98', '#ffbd7a', '#fff08a', '#9fe6a6', '#8fd4f7', '#b3a7f5'].forEach((c, i) => a.glow(ring(5.4 - i * 0.24, 0.125, Math.PI, 60), c)); },
};
export function makeLand(kind, th, chara, rand, assets) {
  if (kind === 'aurora') return aurora(['#5fffc0', '#b98cff']);
  if (assets.has(kind)) return assets.prop(kind, th.colors, rand);
  const { add, build } = builder(chara), k = Math.floor(rand() * th.colors.length);
  (LANDS[kind] || SHAPES[kind])(add, (i) => th.colors[(i + k) % th.colors.length], rand, th);
  return build();
}

// ── 날리는 것의 모양 (점 하나에 붙이는 그림). 하얗게 그리고 색은 공간이 정함
export function dustTexture(kind) {
  if (!kind) return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const p = cv.getContext('2d'); p.fillStyle = p.strokeStyle = '#fff'; p.translate(32, 32);
  if (kind === 'petal') { p.rotate(0.6); p.beginPath(); p.moveTo(0, 26); p.bezierCurveTo(-26, 6, -18, -26, -3, -22); p.lineTo(0, -15); p.lineTo(3, -22); p.bezierCurveTo(18, -26, 26, 6, 0, 26); p.fill(); }
  else if (kind === 'leaf') { p.rotate(0.7); p.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 - 1.57, R = i % 2 ? 11 : 26; p.lineTo(Math.cos(a) * R, Math.sin(a) * R); } p.fill(); p.fillRect(-2, 8, 4, 22); }
  else if (kind === 'rain') { p.rotate(0.12); const g = p.createLinearGradient(0, -30, 0, 30); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, '#fff'); p.fillStyle = g; p.fillRect(-1.6, -30, 3.2, 60); }
  else if (kind === 'flake') { p.lineWidth = 5; p.lineCap = 'round'; for (let i = 0; i < 3; i++) { p.rotate(Math.PI / 3); p.beginPath(); p.moveTo(0, -24); p.lineTo(0, 24); p.stroke(); } }
  else if (kind === 'puff') { const g = p.createRadialGradient(0, 0, 2, 0, 0, 31); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); p.fillStyle = g; p.fillRect(-32, -32, 64, 64); }
  else if (kind === 'spark') { p.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, R = i % 2 ? 7 : 29; p.lineTo(Math.cos(a) * R, Math.sin(a) * R); } p.fill(); }
  else { p.beginPath(); p.arc(0, 0, 26, 0, 7); p.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 사계절 공간에서 계절마다 바뀌는 햇빛, 바닥 빛깔, 날리는 것
export const SEASONS = {
  spring: { sun: '#fff0f4', floor: '#fff3f7', dust: { kind: 'petal', color: '#ff9fc4', dir: -0.4, size: 0.15, wind: 0.4 } },
  summer: { sun: '#fff3c4', floor: '#f6ffe6', dust: { kind: 'spark', color: '#fff3a0', dir: 0.12, size: 0.11 } },
  autumn: { sun: '#ffdfb8', floor: '#ffe6c8', dust: { kind: 'leaf', color: '#ff9440', dir: -0.45, size: 0.17, wind: 0.5 } },
  winter: { sun: '#e2efff', floor: '#e3f0ff', dust: { kind: 'flake', color: '#ffffff', dir: -0.5, size: 0.13, wind: 0.15 } },
};
