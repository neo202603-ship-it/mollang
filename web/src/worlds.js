import * as THREE from 'three';

// 공간 테마: 매번 다른 분위기. 7개를 다 돌면 색조를 돌려 새 변형을 만듦.
export const THEMES = [
  { name: '보랏빛 의문의 공간', bg: '#1f1a35', fog: 0.085, sun: '#fff3fb', sunI: 2.1, amb: '#8b78d6', ambI: 1.0,
    tiles: ['#4a4176', '#544a86', '#41396a'], edge: '#c9b8ff', glow: '#d8c8ff',
    shapes: ['box', 'ico', 'torus', 'octa', 'pyramid'], colors: ['#ffb3c7', '#a8e6cf', '#ffd59e', '#b8c0ff', '#9ee0ff'],
    dust: { color: '#e6dcff', dir: 0.12, size: 0.045 }, frame: '#e8dcff', panel: '#8f7fd0', doorGlow: '#fff2b8' },
  { name: '노을 사막', bg: '#f0a868', fog: 0.06, sun: '#fff0d6', sunI: 2.3, amb: '#ff9f7a', ambI: 0.9,
    tiles: ['#e9b77a', '#f2c48c', '#dfa86a'], edge: '#fff1c9', glow: '#fff1c9',
    shapes: ['pyramid', 'cactus', 'sphere', 'cactus'], colors: ['#e8834f', '#7fb069', '#f6d186', '#d96c4f'],
    dust: { color: '#fff3d4', dir: 0.05, size: 0.035, wind: 0.5 }, frame: '#b0684a', panel: '#d98a5a', doorGlow: '#ffffff' },
  { name: '깊은 바다', bg: '#0e3a4d', fog: 0.11, sun: '#d8fbff', sunI: 1.8, amb: '#3fb6c8', ambI: 1.1,
    tiles: ['#1d5f6e', '#246c7c', '#18525f'], edge: '#8ff0ff', glow: '#8ff0ff',
    shapes: ['jelly', 'coral', 'sphere', 'jelly'], colors: ['#ff9bd2', '#ffd36e', '#7af0d7', '#b49bff'],
    dust: { color: '#c9fbff', dir: 0.35, size: 0.06 }, frame: '#7af0d7', panel: '#2f8f9f', doorGlow: '#c9fbff' },
  { name: '구름 위 하늘', bg: '#a9dcff', fog: 0.05, sun: '#ffffff', sunI: 2.0, amb: '#cfe9ff', ambI: 1.2,
    tiles: ['#f4f9ff', '#e2efff', '#ffffff'], edge: '#ffffff', glow: '#fffbd1',
    shapes: ['cloud', 'cloud', 'star'], colors: ['#ffffff', '#fff6d1', '#ffe1ef'],
    dust: { color: '#ffffff', dir: 0.08, size: 0.05, wind: 0.3 }, frame: '#ffd36e', panel: '#fff3c2', doorGlow: '#fffbd1' },
  { name: '반딧불 숲', bg: '#0f2a1f', fog: 0.1, sun: '#e9ffd9', sunI: 1.6, amb: '#4f8f63', ambI: 1.0,
    tiles: ['#2f5a3c', '#366545', '#284f34'], edge: '#d6ff8a', glow: '#eaff8a',
    shapes: ['tree', 'tree', 'mushroom'], colors: ['#4f9a5b', '#7cc46a', '#e8735a', '#f2e6c9'],
    dust: { color: '#eaff7a', dir: 0.03, size: 0.075, blink: true }, frame: '#8a5a3c', panel: '#5c3b28', doorGlow: '#eaff8a' },
  { name: '사탕 나라', bg: '#ffd3e6', fog: 0.06, sun: '#ffffff', sunI: 2.0, amb: '#ffb6d5', ambI: 1.0,
    tiles: ['#ffe9f3', '#ffc8e0', '#fff6d9'], edge: '#ff7fb6', glow: '#ffffff',
    shapes: ['candy', 'lolli', 'sphere', 'torus'], colors: ['#ff7fb6', '#7fd8ff', '#ffe36e', '#a8f0c6'],
    dust: { color: '#ffffff', dir: 0.1, size: 0.05 }, frame: '#ff7fb6', panel: '#ffc8e0', doorGlow: '#fff6d9' },
  { name: '눈 내리는 밤', bg: '#1b2a4a', fog: 0.09, sun: '#e9f1ff', sunI: 1.9, amb: '#6b86c4', ambI: 1.0,
    tiles: ['#d9e6f7', '#c9d9f0', '#e8f0fb'], edge: '#ffffff', glow: '#fff3c4',
    shapes: ['snowman', 'pine', 'crystal'], colors: ['#ffffff', '#3f7a5c', '#9fd3ff'],
    dust: { color: '#ffffff', dir: -0.45, size: 0.06, wind: 0.15 }, frame: '#c9563c', panel: '#8f3a2a', doorGlow: '#ffe7a3' },
];

const ROMAN = ['', ' Ⅱ', ' Ⅲ', ' Ⅳ', ' Ⅴ', ' Ⅵ', ' Ⅶ', ' Ⅷ', ' Ⅸ'];

export function themeFor(level) {
  const base = THEMES[level % THEMES.length];
  const cycle = Math.floor(level / THEMES.length);
  if (cycle === 0) return base;
  const shift = (cycle * 0.17) % 1;
  const hue = (c) => '#' + new THREE.Color(c).offsetHSL(shift, 0, 0).getHexString();
  const t = JSON.parse(JSON.stringify(base));
  for (const k of ['bg', 'amb', 'edge', 'glow', 'frame', 'panel', 'doorGlow']) t[k] = hue(base[k]);
  t.tiles = base.tiles.map(hue);
  t.colors = base.colors.map(hue);
  t.dust.color = hue(base.dust.color);
  t.name = `낯선 ${base.name}${ROMAN[Math.min(cycle, ROMAN.length - 1)]}`;
  return t;
}

// 간단한 시드 난수 (공간마다 배치가 달라지되, 같은 공간은 같게)
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// 떠다니거나 바닥에 놓이는 소품들
const GROUNDED = new Set(['cactus', 'tree', 'mushroom', 'snowman', 'pine', 'coral']);
export function makeProp(kind, colors, chara, rand, assets = {}) {
  if (kind === 'jelly' && assets.jelly) return assets.jelly(colors[Math.floor(rand() * colors.length)], rand() * 6.28);
  // Blender에서 만든 모델이 있으면 그것을 씀
  if (assets.prop && assets.has(kind)) {
    const g = assets.prop(kind, colors, rand);
    g.userData.grounded = GROUNDED.has(kind);
    return g;
  }
  const g = new THREE.Group();
  const c = (i) => colors[(i + Math.floor(rand() * colors.length)) % colors.length];
  const part = (geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => {
    const m = new THREE.Mesh(geo, chara.makeToon(color));
    m.position.set(...p); m.rotation.set(...r); m.scale.set(...s);
    chara.addOutline(m);
    g.add(m);
    return m;
  };
  switch (kind) {
    case 'box': part(new THREE.BoxGeometry(0.5, 0.5, 0.5), c(0)); break;
    case 'ico': part(new THREE.IcosahedronGeometry(0.32, 0), c(0)); break;
    case 'torus': part(new THREE.TorusGeometry(0.28, 0.09, 12, 32), c(0)); break;
    case 'octa': part(new THREE.OctahedronGeometry(0.34, 0), c(0)); break;
    case 'pyramid': part(new THREE.ConeGeometry(0.3, 0.5, 4), c(0)); break;
    case 'sphere': part(new THREE.SphereGeometry(0.26, 20, 14), c(0)); break;
    case 'crystal': part(new THREE.OctahedronGeometry(0.22, 0), c(0), [0, 0, 0], [0, 0, 0], [1, 2.2, 1]); break;
    case 'star': {
      const sh = new THREE.Shape();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.13 : 0.3, a = (i / 10) * Math.PI * 2 + Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      part(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), '#ffe36e');
      break;
    }
    case 'cloud':
      for (const [x, y, r] of [[0, 0, 0.32], [0.3, -0.05, 0.24], [-0.3, -0.06, 0.22], [0.12, 0.16, 0.22], [-0.14, 0.12, 0.2]]) part(new THREE.SphereGeometry(r, 18, 12), '#ffffff', [x, y, 0]);
      break;
    case 'cactus': {
      const green = '#6fae5c';
      part(new THREE.CapsuleGeometry(0.13, 0.5, 6, 12), green, [0, 0.38, 0]);
      part(new THREE.CapsuleGeometry(0.07, 0.18, 4, 10), green, [0.17, 0.42, 0], [0, 0, -0.9]);
      part(new THREE.CapsuleGeometry(0.07, 0.14, 4, 10), green, [-0.16, 0.34, 0], [0, 0, 0.9]);
      part(new THREE.SphereGeometry(0.05, 10, 8), '#ff8fb1', [0, 0.72, 0]);
      break;
    }
    case 'tree':
      part(new THREE.CylinderGeometry(0.06, 0.08, 0.4, 10), '#7a5136', [0, 0.2, 0]);
      part(new THREE.SphereGeometry(0.32, 18, 12), c(0), [0, 0.62, 0]);
      part(new THREE.SphereGeometry(0.22, 16, 10), c(1), [0.15, 0.82, 0.05]);
      break;
    case 'mushroom':
      part(new THREE.CylinderGeometry(0.08, 0.1, 0.3, 12), '#f2e6c9', [0, 0.15, 0]);
      part(new THREE.SphereGeometry(0.24, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#e8735a', [0, 0.28, 0]);
      for (const [x, z] of [[0.1, 0.12], [-0.12, 0.06], [0.02, -0.14]]) part(new THREE.SphereGeometry(0.035, 8, 6), '#fff6e6', [x, 0.42, z]);
      break;
    case 'jelly': {
      part(new THREE.SphereGeometry(0.26, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), c(0));
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; part(new THREE.CapsuleGeometry(0.025, 0.3, 4, 6), c(1), [Math.cos(a) * 0.14, -0.2, Math.sin(a) * 0.14], [Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2]); }
      break;
    }
    case 'coral':
      for (const [x, h, rz] of [[0, 0.6, 0], [0.12, 0.4, -0.5], [-0.12, 0.45, 0.5], [0.05, 0.3, -0.9]]) part(new THREE.CapsuleGeometry(0.05, h, 4, 8), c(0), [x + Math.sin(-rz) * h * 0.4, h / 2 + 0.05, 0], [0, 0, rz]);
      break;
    case 'candy':
      part(new THREE.SphereGeometry(0.18, 16, 12), c(0));
      part(new THREE.ConeGeometry(0.11, 0.18, 8), c(1), [0.26, 0, 0], [0, 0, Math.PI / 2]);
      part(new THREE.ConeGeometry(0.11, 0.18, 8), c(1), [-0.26, 0, 0], [0, 0, -Math.PI / 2]);
      break;
    case 'lolli':
      part(new THREE.CylinderGeometry(0.26, 0.26, 0.07, 24), c(0), [0, 0.2, 0], [Math.PI / 2, 0, 0]);
      part(new THREE.TorusGeometry(0.15, 0.035, 8, 24), c(1), [0, 0.2, 0.04]);
      part(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), '#ffffff', [0, -0.2, 0]);
      break;
    case 'snowman':
      part(new THREE.SphereGeometry(0.26, 18, 12), '#ffffff', [0, 0.25, 0]);
      part(new THREE.SphereGeometry(0.18, 18, 12), '#ffffff', [0, 0.6, 0]);
      part(new THREE.ConeGeometry(0.035, 0.16, 8), '#ff9a3c', [0, 0.62, 0.22], [Math.PI / 2, 0, 0]);
      part(new THREE.TorusGeometry(0.15, 0.04, 8, 20), '#c9563c', [0, 0.45, 0], [Math.PI / 2, 0, 0]);
      break;
    case 'pine':
      part(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 8), '#6b4a33', [0, 0.1, 0]);
      for (const [y, r] of [[0.35, 0.34], [0.6, 0.26], [0.82, 0.18]]) part(new THREE.ConeGeometry(r, 0.36, 12), '#3f7a5c', [0, y, 0]);
      part(new THREE.ConeGeometry(0.16, 0.06, 12), '#ffffff', [0, 0.98, 0]);
      break;
    default: part(new THREE.BoxGeometry(0.4, 0.4, 0.4), c(0));
  }
  g.userData.grounded = GROUNDED.has(kind);
  return g;
}
