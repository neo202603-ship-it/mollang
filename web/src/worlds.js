import * as THREE from 'three';
import { placeOf, lapOf } from './stages.js';
import { GROUNDED as NEW_GROUNDED, hasShape, makeShape } from './scenery.js';

// 공간 테마: 1~20단계가 모두 다름. 21단계부터는 11~20단계 공간의 색조를 돌려 새 변형을 만듦.
// 순서는 stages.js 의 단계표와 같음
export const THEMES = [
  { name: '보랏빛 의문의 공간', bg: '#1f1a35', fog: 0.085, sun: '#fff3fb', sunI: 2.1, amb: '#8b78d6', ambI: 1.0,
    tiles: ['#4a4176', '#544a86', '#41396a'], floor: 'soft', edge: '#c9b8ff', glow: '#d8c8ff',
    shapes: ['box', 'ico', 'torus', 'octa', 'pyramid'], colors: ['#ffb3c7', '#a8e6cf', '#ffd59e', '#b8c0ff', '#9ee0ff'],
    dust: { color: '#e6dcff', dir: 0.12, size: 0.045 }, frame: '#e8dcff', panel: '#8f7fd0', doorGlow: '#fff2b8' },
  { name: '노을 사막', bg: '#f0a868', fog: 0.06, sun: '#fff0d6', sunI: 2.3, amb: '#ff9f7a', ambI: 0.9,
    tiles: ['#e9b77a', '#f2c48c', '#dfa86a'], floor: 'hex', edge: '#fff1c9', glow: '#fff1c9',
    shapes: ['pyramid', 'cactus', 'sphere', 'cactus'], colors: ['#e8834f', '#7fb069', '#f6d186', '#d96c4f'],
    dust: { color: '#fff3d4', dir: 0.05, size: 0.035, wind: 0.5 }, frame: '#b0684a', panel: '#d98a5a', doorGlow: '#ffffff' },
  { name: '깊은 바다', bg: '#0e3a4d', fog: 0.11, sun: '#d8fbff', sunI: 1.8, amb: '#3fb6c8', ambI: 1.1,
    tiles: ['#1d5f6e', '#246c7c', '#18525f'], floor: 'scale', edge: '#8ff0ff', glow: '#8ff0ff',
    shapes: ['jelly', 'coral', 'sphere', 'jelly'], colors: ['#ff9bd2', '#ffd36e', '#7af0d7', '#b49bff'],
    dust: { color: '#c9fbff', dir: 0.35, size: 0.06 }, frame: '#7af0d7', panel: '#2f8f9f', doorGlow: '#c9fbff' },
  { name: '구름 위 하늘', bg: '#a9dcff', fog: 0.05, sun: '#ffffff', sunI: 2.0, amb: '#cfe9ff', ambI: 1.2,
    tiles: ['#f4f9ff', '#e2efff', '#ffffff'], floor: 'cloud', edge: '#ffffff', glow: '#fffbd1',
    shapes: ['cloud', 'cloud', 'star'], colors: ['#ffffff', '#fff6d1', '#ffe1ef'],
    dust: { color: '#ffffff', dir: 0.08, size: 0.05, wind: 0.3 }, frame: '#ffd36e', panel: '#fff3c2', doorGlow: '#fffbd1' },
  { name: '반딧불 숲', bg: '#0f2a1f', fog: 0.1, sun: '#e9ffd9', sunI: 1.6, amb: '#4f8f63', ambI: 1.0,
    tiles: ['#2f5a3c', '#366545', '#284f34'], floor: 'plank', edge: '#d6ff8a', glow: '#eaff8a',
    shapes: ['tree', 'tree', 'mushroom'], colors: ['#4f9a5b', '#7cc46a', '#e8735a', '#f2e6c9'],
    dust: { color: '#eaff7a', dir: 0.03, size: 0.075, blink: true }, frame: '#8a5a3c', panel: '#5c3b28', doorGlow: '#eaff8a' },
  { name: '사탕 나라', bg: '#ffd3e6', fog: 0.06, sun: '#ffffff', sunI: 2.0, amb: '#ffb6d5', ambI: 1.0,
    tiles: ['#ffe9f3', '#ffc8e0', '#fff6d9'], floor: 'stripe', edge: '#ff7fb6', glow: '#ffffff',
    shapes: ['candy', 'lolli', 'sphere', 'torus'], colors: ['#ff7fb6', '#7fd8ff', '#ffe36e', '#a8f0c6'],
    dust: { color: '#ffffff', dir: 0.1, size: 0.05 }, frame: '#ff7fb6', panel: '#ffc8e0', doorGlow: '#fff6d9' },
  { name: '눈 내리는 밤', bg: '#1b2a4a', fog: 0.09, sun: '#e9f1ff', sunI: 1.9, amb: '#6b86c4', ambI: 1.0,
    tiles: ['#d9e6f7', '#c9d9f0', '#e8f0fb'], floor: 'diamond', edge: '#ffffff', glow: '#fff3c4',
    shapes: ['snowman', 'pine', 'crystal'], colors: ['#ffffff', '#3f7a5c', '#9fd3ff'],
    dust: { color: '#ffffff', dir: -0.45, size: 0.06, wind: 0.15 }, frame: '#c9563c', panel: '#8f3a2a', doorGlow: '#ffe7a3' },
  // 8~20단계 (Neo와 정한 표). floor 바닥 무늬, decor 바닥에 깔린 것, land 먼 풍경 [모양, x, y, z, 크기], dust.kind 날리는 모양 (scenery.js)
  { name: '벚꽃 언덕', bg: '#cfe9fb', fog: 0.05, sun: '#fff6f2', sunI: 2.0, amb: '#ffd3e4', ambI: 1.1,
    tiles: ['#8fc66f', '#a5d67f', '#b9e08f'], floor: 'flower', edge: '#ffd3e4', glow: '#fff1f6',
    shapes: ['tree', 'paperlamp', 'tree', 'stonebridge'], colors: ['#ffb0cb', '#ffc9dc', '#ff94b8', '#ffe1ec'],
    dust: { kind: 'petal', color: '#ff9fc4', dir: -0.35, size: 0.14, wind: 0.5 }, frame: '#a8695c', panel: '#e58fab', doorGlow: '#fff1f6',
    land: [['hill', -5.5, -0.6, -8.5, 1.3], ['tree', -5.8, 0.2, -8.3, 3.2], ['hill', 6, -1, -9.5, 1.5], ['tree', 5.4, -0.1, -9.2, 2.6], ['tree', 7.8, -0.4, -8.6, 2]] },
  { name: '비 오는 연꽃 연못', bg: '#7fa3ad', fog: 0.07, sun: '#e6f6f4', sunI: 1.6, amb: '#8fb9bd', ambI: 1.2,
    tiles: ['#4a7f88', '#5b939b', '#6aa3a8'], floor: 'scale', edge: '#cdeeed', glow: '#d9fff6', decor: ['lilypad', 'puddle'],
    shapes: ['lotus', 'mushroom', 'frog', 'lotus'], colors: ['#ff9fc4', '#8fd18a', '#ffe08a', '#a9d8f0'],
    dust: { kind: 'rain', color: '#e6fbff', dir: -7, size: 0.34, n: 420, opacity: 0.7 }, frame: '#5a7f5f', panel: '#8fbf8a', doorGlow: '#e6fff2',
    land: [['lotus', -5.6, -0.4, -8.4, 4.4], ['lotus', 6.4, -0.8, -9.4, 5.4], ['frog', 5.2, -0.5, -7.2, 2]] },
  { name: '천둥 치는 고원', bg: '#4a4664', fog: 0.075, sun: '#efe9ff', sunI: 1.8, amb: '#7d78a8', ambI: 1.1,
    tiles: ['#4f4a63', '#7c7593', '#6d6785'], floor: 'crack', edge: '#ffe85c', glow: '#fff3a0',
    shapes: ['spire', 'ico', 'rod', 'snag'], colors: ['#ffe066', '#b9a2ff', '#7fd0f5', '#ff9f80'],
    dust: { kind: 'spark', color: '#ffe85c', dir: -0.25, size: 0.09, blink: true }, frame: '#5f5878', panel: '#8d84b0', doorGlow: '#fff3a0',
    land: [['spire', -5.8, -1, -8.6, 3.6], ['spire', 6.2, -1.4, -9.4, 4.6], ['spire', -8.4, -1.6, -7, 3], ['cloud', -3.8, 5.2, -9, 3], ['cloud', 4.6, 5.6, -9.5, 3.6]] },
  { name: '단풍 골짜기', bg: '#f6cf9c', fog: 0.055, sun: '#ffeccc', sunI: 2.1, amb: '#ffb37a', ambI: 1.0,
    tiles: ['#a8683f', '#d98a4a', '#e5a654'], floor: 'leaf', edge: '#ffe0a8', glow: '#fff0c4',
    shapes: ['tree', 'log', 'tree', 'acorn', 'mushroom'], colors: ['#e2553d', '#f29a38', '#f5c542', '#c9452f'],
    dust: { kind: 'leaf', color: '#e8622f', dir: -0.4, size: 0.17, wind: 0.6 }, frame: '#7d4a32', panel: '#c9703d', doorGlow: '#fff0c4',
    land: [['hill', -5.8, -0.8, -8.6, 1.4], ['tree', -6.2, 0, -8.4, 3.2], ['tree', -4.4, -0.2, -9, 2.3], ['hill', 6.2, -1.1, -9.4, 1.6], ['tree', 6.2, -0.2, -9.2, 3.4]] },
  { name: '수정 동굴', bg: '#1d1838', fog: 0.09, sun: '#e4dcff', sunI: 1.7, amb: '#6f63b8', ambI: 1.1,
    tiles: ['#352d5c', '#443a74', '#4e4484'], floor: 'crack', edge: '#7ff0ff', glow: '#b9f4ff',
    shapes: ['crystal', 'cart', 'stalactite', 'mushroom', 'octa'], colors: ['#7fe3ff', '#c79bff', '#ff9bdc', '#9effd8'],
    dust: { kind: 'spark', color: '#b9f4ff', dir: 0.06, size: 0.085, blink: true }, frame: '#6a5da8', panel: '#8f7fd8', doorGlow: '#b9f4ff',
    land: [['crystal', -5.4, 0, -8.4, 4.4], ['crystal', -7.2, -0.6, -7.6, 3], ['crystal', 6, 0, -9, 5], ['crystal', 7.8, -0.8, -8, 3.2], ['stalactite', -3.4, 6, -8.6, 3], ['stalactite', 4, 6.4, -9, 3.6]] },
  { name: '무더운 정글', bg: '#8fc48a', fog: 0.075, sun: '#fff8d6', sunI: 2.0, amb: '#8ed08a', ambI: 1.0,
    tiles: ['#5f4a34', '#6f8a3f', '#7f9c48'], floor: 'cloud', edge: '#e6ff9a', glow: '#f4ffc4', decor: ['puddle'],
    shapes: ['palm', 'bigflower', 'vine', 'mushroom', 'tree'], colors: ['#ff7f9a', '#ffb83d', '#c77dff', '#4fae5c'],
    dust: { kind: 'rain', color: '#f0ffe0', dir: -5.5, size: 0.28, n: 240, opacity: 0.55 }, frame: '#6f4d33', panel: '#4f8f4a', doorGlow: '#f4ffc4',
    land: [['hill', -5.8, -0.8, -8.4, 1.4], ['palm', -5.4, 0, -8.2, 3.4], ['palm', -7.4, -0.2, -8, 2.7], ['hill', 6.4, -1, -9.2, 1.5], ['palm', 6, 0, -9, 3.8], ['bigflower', 4.6, -0.8, -7.4, 2]] },
  { name: '얼음 빙하', bg: '#bfe0f2', fog: 0.065, sun: '#ffffff', sunI: 1.9, amb: '#a9d3f0', ambI: 1.2,
    tiles: ['#9fd0ea', '#bfe6f7', '#d3f0fb'], floor: 'diamond', edge: '#ffffff', glow: '#ffffff', decor: ['icecrack'],
    shapes: ['icepillar', 'penguin', 'crystal', 'igloo', 'snowman'], colors: ['#7fc8f0', '#a8e6ff', '#ff9aa6', '#8fa8f0'],
    dust: { kind: 'flake', color: '#ffffff', dir: -1.1, size: 0.12, wind: 2.2, n: 380 }, frame: '#6f9fc4', panel: '#a5d4ee', doorGlow: '#ffffff',
    land: [['icepillar', -5.6, -0.8, -8.4, 3.8], ['icepillar', 6.2, -1, -9.4, 4.8], ['icepillar', -8, -1.4, -7.4, 3], ['igloo', 4.8, -0.6, -7.4, 2]] },
  { name: '불타는 화산', bg: '#4a2430', fog: 0.075, sun: '#ffd9b8', sunI: 2.0, amb: '#c4604a', ambI: 1.0,
    tiles: ['#d9552b', '#4c363c', '#5a4046'], floor: 'crack', edge: '#ffb13d', glow: '#ffd08a', decor: ['lavacrack'],
    shapes: ['lavapool', 'ico', 'smokerock', 'octa'], colors: ['#ff8a4a', '#ffc24a', '#e8556a', '#a88cff'],
    dust: { kind: 'dot', color: '#ffb04a', dir: 0.7, size: 0.06, wind: 0.25 }, frame: '#6a444a', panel: '#b5503d', doorGlow: '#ffd08a',
    land: [['volcano', -6.4, -1.4, -10, 1.7], ['volcano', 6.6, -1.6, -11, 1.25], ['smokerock', 4.4, -0.8, -7.4, 2]] },
  { name: '김 나는 온천 마을', bg: '#d8cfe0', fog: 0.08, sun: '#fff1dc', sunI: 1.8, amb: '#d9b9c4', ambI: 1.2,
    tiles: ['#8a6248', '#b98a62', '#c99b70'], floor: 'plank', edge: '#fff4dc', glow: '#fff4dc',
    shapes: ['tub', 'pine', 'stonelamp', 'bucket', 'cloud'], colors: ['#ffb3c4', '#8fd8d8', '#ffe08a', '#c9a8e8'],
    dust: { kind: 'puff', color: '#ffffff', dir: 0.35, size: 0.75, n: 110, opacity: 0.5 }, frame: '#7d5240', panel: '#c96f5a', doorGlow: '#fff4dc',
    land: [['hill', -6, -0.9, -8.8, 1.4], ['stonelamp', -5, -0.3, -8.2, 2.4], ['pine', -7, -0.4, -8.8, 3], ['hill', 6.2, -1, -9.4, 1.5], ['pine', 6.8, -0.4, -9.4, 3.4], ['tub', 4.9, -0.7, -8, 2.2]] },
  { name: '태풍 부는 바닷가', bg: '#8197a6', fog: 0.075, sun: '#eef4f4', sunI: 1.7, amb: '#90a8b8', ambI: 1.2,
    tiles: ['#c4ab7f', '#d6bf92', '#cdb487'], floor: 'wave', edge: '#dff6ff', glow: '#e6fbff',
    shapes: ['bentpalm', 'coral', 'shell', 'sphere', 'lighthouse'], colors: ['#ff8f7a', '#ffd06e', '#6fc6d9', '#ffb3c4'],
    dust: { kind: 'rain', color: '#eefaff', dir: -4.5, size: 0.3, wind: 3.5, n: 420, opacity: 0.6 }, frame: '#5f7f94', panel: '#8fb9c9', doorGlow: '#e6fbff',
    land: [['hill', -6.2, -1, -9, 1.3], ['lighthouse', -6.2, -0.6, -9, 4], ['hill', 6.4, -1, -9.4, 1.5], ['bentpalm', 5.8, -0.2, -9.2, 3.4], ['cloud', 3.4, 5.4, -9, 3.4], ['cloud', -2.6, 5.8, -10, 3]] },
  { name: '오로라 설원', bg: '#14203f', fog: 0.07, sun: '#dcebff', sunI: 1.8, amb: '#6a86d0', ambI: 1.1,
    tiles: ['#8fa9dc', '#a9c0ec', '#bdd1f5'], floor: 'cloud', edge: '#8fffd8', glow: '#c4ffe9',
    shapes: ['pine', 'deer', 'crystal', 'icearch', 'star'], colors: ['#8fffd0', '#b99bff', '#8fd0ff', '#ffb3e0'],
    dust: { kind: 'flake', color: '#d6fff0', dir: -0.2, size: 0.1 }, frame: '#5a6fb0', panel: '#7fa0dc', doorGlow: '#c4ffe9',
    land: [['aurora', 0, 5, 0, 1], ['hill', -6, -1, -9, 1.4], ['pine', -6.6, -0.4, -9, 3.4], ['pine', -4.8, -0.6, -8.6, 2.4], ['hill', 6.2, -1.1, -9.4, 1.5], ['pine', 6.4, -0.4, -9.4, 3.8]] },
  { name: '유성 쏟아지는 달', bg: '#0f1024', fog: 0.045, sun: '#fffdf0', sunI: 2.2, amb: '#6d70a8', ambI: 1.0,
    tiles: ['#a3a3b8', '#b8b8ca', '#8f8fa8'], floor: 'crater', edge: '#fff3c4', glow: '#fff3c4', decor: ['footprint'],
    shapes: ['planet', 'rocket', 'star', 'flag', 'ico'], colors: ['#ff9f80', '#8fb8ff', '#c79bff', '#8fe0c4'],
    dust: { kind: 'spark', color: '#fff6d0', dir: -0.05, size: 0.07, blink: true }, frame: '#7f80a8', panel: '#a9aad0', doorGlow: '#fff3c4',
    land: [['earth', -6.2, 4.6, -11, 1.5], ['planet', 6.6, 5.2, -10, 3.6], ['rocket', 6, -0.9, -8.8, 2.6]] },
  { name: '사계절 무지개 성', bg: '#bfdcff', fog: 0.045, sun: '#fffaf0', sunI: 2.0, amb: '#dcd0ff', ambI: 1.1,
    tiles: ['#fffdf8', '#ffffff', '#ffffff'], floor: 'rainbow', edge: '#fff0a8', glow: '#ffffff',
    shapes: ['flagtower', 'star', 'wall', 'cloud', 'lolli', 'crystal'], colors: ['#ff8fa8', '#ffc06a', '#8fdc9a', '#8fc8ff', '#c4a0ff'],
    dust: { kind: 'petal', color: '#ff9fc4', dir: -0.4, size: 0.15, wind: 0.4 }, frame: '#e0b04f', panel: '#c4a0f0', doorGlow: '#fff6d0',
    land: [['rainbow', 0, -0.6, -11.5, 1.25], ['castle', -6.4, -1, -9.6, 1.35], ['castle', 6.8, -1.3, -10.4, 1.1]] },
];

const ROMAN = ['', ' Ⅱ', ' Ⅲ', ' Ⅳ', ' Ⅴ', ' Ⅵ', ' Ⅶ', ' Ⅷ', ' Ⅸ'];

export function themeFor(level) {
  const base = THEMES[placeOf(level)], lap = lapOf(level);
  if (!lap) return base;
  const shift = (lap * 0.17) % 1;
  const hue = (c) => '#' + new THREE.Color(c).offsetHSL(shift, 0, 0).getHexString();
  const t = JSON.parse(JSON.stringify(base));
  for (const k of ['bg', 'amb', 'edge', 'glow', 'frame', 'panel', 'doorGlow']) t[k] = hue(base[k]);
  t.tiles = base.tiles.map(hue);
  t.colors = base.colors.map(hue);
  t.dust.color = hue(base.dust.color);
  t.name = `낯선 ${base.name}${ROMAN[Math.min(lap, ROMAN.length - 1)]}`;
  return t;
}

// 간단한 시드 난수 (공간마다 배치가 달라지되, 같은 공간은 같게)
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// 떠다니거나 바닥에 놓이는 소품들
const GROUNDED = new Set(['cactus', 'tree', 'mushroom', 'snowman', 'pine', 'coral', ...NEW_GROUNDED]);
export function makeProp(kind, colors, chara, rand, assets = {}) {
  if (kind === 'jelly' && assets.jelly) return assets.jelly(colors[Math.floor(rand() * colors.length)], rand() * 6.28);
  // Blender에서 만든 모델이 있으면 그것을 씀
  if (assets.prop && assets.has(kind)) {
    const g = assets.prop(kind, colors, rand);
    g.userData.grounded = GROUNDED.has(kind);
    return g;
  }
  if (hasShape(kind)) { const g = makeShape(kind, colors, chara, rand); g.userData.grounded = GROUNDED.has(kind); return g; }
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
