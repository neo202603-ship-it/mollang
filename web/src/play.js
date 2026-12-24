import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { setupFullscreen } from './fullscreen.js';
import { selectCharacter, closeSelect, firstCharacter, loadCharacter, remember, forgetCharacter, CHARACTERS } from './select.js';
import { BASE, BEST, createCloset, createClosetScreen, MAGIC_LIST, RARITY, SLOTS, MAGIC_MAX, magicTier, HAT } from './closet.js';
import { COINS } from './bags.js';
import { clearXp, HAND_XP, levelStats, recLevel, shortfall } from './hero-level.js';
import { createGoods, GOODS, GOODS_BY_ID, GOODS_LEVEL, GUARD_DEF } from './goods.js';
import goodsBytes from './goods.glb';
import jellyBytes from './jellyfish.glb';
import propsBytes from './props.glb';
import vortexBytes from './vortex.glb';
import boltBytes from './bolt.glb';
import windBytes from './wind.glb';
import magicBytes from './magic.glb';
import drinkBytes from './drink.glb';
import pestBytes from './pests.glb';
import heaterBytes from './heater.glb';
import { createSfx } from './sfx.js';
import { createBgm } from './bgm.js';
import { themeFor, rng, makeProp } from './worlds.js';
import { makeVane, makeLand, makeDecor, dustTexture, SEASONS } from './scenery.js';
import { stageFor, GUST, RAIN, CHILL_STOP, SEASON_T } from './stages.js';
import { createPests } from './pests.js';
import { createObstacles } from './obstacles.js';
import { ENERGIES, SHAPES, createCluster, createNature, orbitClusters } from './energies.js';

// 의문의 공간: 몰랑이가 떨어지고 → 일어나 두리번거리고 → WASD로 걷는다

async function start() {
  const canvas = document.querySelector('#view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const sfx = createSfx();
  for (const ev of ['pointerdown', 'pointerup', 'click']) window.addEventListener(ev, () => sfx.unlock(), true); // 아이폰은 손을 뗄 때부터 소리를 허락함
  // 배경 음악 켜기/끄기: 설정의 체크 상자와 음표 버튼이 같은 값을 씀 (다음에 열어도 기억, 소리 버튼과는 따로)
  const bgm = createBgm(sfx), bgmBox = document.querySelector('#bgm'), bgmQ = document.querySelector('#bgmq');
  function setBgm(on) {
    bgm.set(on); bgmBox.checked = on; localStorage.setItem('mollang-bgm', on ? '1' : '0');
    bgmQ.setAttribute('aria-pressed', String(on)); bgmQ.setAttribute('aria-label', on ? '배경 음악 끄기' : '배경 음악 켜기');
  }
  bgmBox.addEventListener('change', () => setBgm(bgmBox.checked));
  bgmQ.addEventListener('click', () => { bgmQ.blur(); setBgm(!bgm.on); });
  setBgm(localStorage.getItem('mollang-bgm') !== '0');
  const fullHelp = setupFullscreen();
  const closet = await createCloset(CHARACTERS.map((c) => c.id), firstCharacter());
  let { chara, name: charaName, id: charaId } = await selectCharacter(renderer, canvas, closet);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#1f1a35', 0.085);
  const sun = new THREE.DirectionalLight('#fff3fb', 2.1);
  sun.position.set(2, 5, 3);
  scene.add(sun);
  const amb = new THREE.AmbientLight('#8b78d6', 1.0);
  scene.add(amb);

  scene.add(chara.root);
  window.__chara = chara;
  window.__dbg = { bgm, sfx };

  // ── Blender에서 만든 해파리: 갓이 오므렸다 펴며 헤엄치고, 촉수는 셰이더로 물결침
  const jellyGltf = await new GLTFLoader().parseAsync(jellyBytes.buffer.slice(jellyBytes.byteOffset, jellyBytes.byteOffset + jellyBytes.byteLength), '');
  const jellyTemplate = jellyGltf.scene.getObjectByName('Jellyfish') || jellyGltf.scene;
  const jellyTime = { value: 0 };
  const waveMat = (color) => {
    const m = new THREE.MeshToonMaterial({ color, emissive: new THREE.Color(color).multiplyScalar(0.4) });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = jellyTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float k = clamp(-position.y / 0.7, 0.0, 1.0);
          float ang = atan(position.z, position.x);
          transformed.x += sin(position.y * 9.0 + uTime * 2.6 + ang * 3.0) * 0.05 * k;
          transformed.z += cos(position.y * 8.0 + uTime * 2.2 + ang * 2.0) * 0.05 * k;`);
    };
    m.customProgramCacheKey = () => 'jelly-wave';
    return m;
  };
  function makeJelly(tint, phase) {
    const j = jellyTemplate.clone(true);
    const bellTint = new THREE.Color('#b8e4ff').lerp(new THREE.Color(tint), 0.45).lerp(new THREE.Color('#ffffff'), 0.15);
    j.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.shared = true; // 지오메트리는 원본과 공유
      const n = o.material.name;
      if (n.startsWith('Jelly_bell')) {
        o.material = chara.makeToon('#' + bellTint.getHexString());
        o.material.transparent = true;
        o.material.opacity = 0.82;
        o.material.emissive = bellTint.clone().multiplyScalar(0.45); // 바닷속에서 은은히 빛남
        chara.addOutline(o);
        o.children.forEach((c) => (c.userData.shared = false));
      } else if (n.startsWith('Jelly_inner')) { o.material = chara.makeToon('#ffb6d9'); o.material.emissive = new THREE.Color('#ff7fb8').multiplyScalar(0.5); }
      else if (n.startsWith('Jelly_tentacle')) o.material = waveMat('#' + bellTint.clone().lerp(new THREE.Color('#ffffff'), 0.35).getHexString());
      else if (n.startsWith('Jelly_arm')) o.material = waveMat('#ffc4e4');
      else o.material = new THREE.MeshBasicMaterial({ color: o.material.color });
    });
    const bell = ['bell', 'inner', 'spot_0', 'spot_1', 'spot_2', 'spot_3', 'spot_4', 'spot_5', 'eye_L', 'eye_R', 'eye_hi_L', 'eye_hi_R', 'blush_L', 'blush_R']
      .map((n) => j.getObjectByName(n)).filter(Boolean);
    const g = new THREE.Group();
    g.add(j);
    g.userData.jelly = (t, base) => {
      const p = Math.pow(Math.max(0, Math.sin(t * 1.7 + phase)), 2); // 오므림
      for (const b of bell) b.scale.set(1 + 0.09 * p, 1 - 0.14 * p, 1 + 0.09 * p);
      g.position.y = base + Math.sin(t * 0.45 + phase) * 0.35 + p * 0.06;
      g.rotation.y += 0.002;
      g.rotation.z = Math.sin(t * 0.6 + phase) * 0.08;
    };
    g.scale.setScalar(1.1);
    return g;
  }
  // ── Blender에서 만든 소품들 (props.glb): 재질 Prop_c0~c2 는 공간 색으로 물들임
  const propsGltf = await new GLTFLoader().parseAsync(propsBytes.buffer.slice(propsBytes.byteOffset, propsBytes.byteOffset + propsBytes.byteLength), '');
  const magicGltf = await new GLTFLoader().parseAsync(magicBytes.buffer.slice(magicBytes.byteOffset, magicBytes.byteOffset + magicBytes.byteLength), ''); // 마법서 조각
  const drinkGltf = await new GLTFLoader().parseAsync(drinkBytes.buffer.slice(drinkBytes.byteOffset, drinkBytes.byteOffset + drinkBytes.byteLength), ''); // 에너지 음료
  const pestGltf = await new GLTFLoader().parseAsync(pestBytes.buffer.slice(pestBytes.byteOffset, pestBytes.byteOffset + pestBytes.byteLength), ''); // 방해꾼
  const goodsGltf = await new GLTFLoader().parseAsync(goodsBytes.buffer.slice(goodsBytes.byteOffset, goodsBytes.byteOffset + goodsBytes.byteLength), ''); // 가게에서 파는 카드와 아이템
  const heaterGltf = await new GLTFLoader().parseAsync(heaterBytes.buffer.slice(heaterBytes.byteOffset, heaterBytes.byteOffset + heaterBytes.byteLength), ''); // 온풍기
  const propTpl = (kind) => propsGltf.scene.getObjectByName(`prop_${kind}`) || magicGltf.scene.getObjectByName(`prop_${kind}`) || drinkGltf.scene.getObjectByName(`prop_${kind}`) || goodsGltf.scene.getObjectByName(`prop_${kind}`) || pestGltf.scene.getObjectByName(`prop_${kind}`) || heaterGltf.scene.getObjectByName(`prop_${kind}`);
  function fromTemplate(kind, colors, rand, override = {}) {
    const g = propTpl(kind).clone(true);
    g.position.set(0, 0, 0);
    const i0 = Math.floor(rand() * colors.length);
    const mats = new Map();
    g.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.shared = true;
      const name = o.material.name;
      if (!mats.has(name)) {
        let m;
        const slot = /^Prop_c(\d)/.exec(name);
        if (/^Prop_(eye|blush)/.test(name)) m = new THREE.MeshBasicMaterial({ color: o.material.color });
        else {
          const col = override[name] ?? (slot ? colors[(i0 + Number(slot[1])) % colors.length] : '#' + o.material.color.getHexString(THREE.SRGBColorSpace));
          m = chara.makeToon(col);
          if (/^Prop_(c0|c1|c2|gold)/.test(name) && override.flatGem && /gem|crystal/.test(o.name)) m.flatShading = true;
        }
        mats.set(name, m);
      }
      o.material = mats.get(name);
    });
    // 외곽선은 모델에서 끈 부분(얼굴, 뿌린 설탕 등)을 빼고
    const meshes = [];
    g.traverse((o) => o.isMesh && meshes.push(o));
    for (const o of meshes) if (!o.userData.no_outline && !(o.material.isMeshBasicMaterial)) {
      chara.addOutline(o);
      o.children.forEach((c) => c.userData.isOutline && (c.userData.shared = false));
    }
    return g;
  }
  const assets = { jelly: makeJelly, prop: fromTemplate, has: (k) => !!propTpl(k) };

  const glowMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending });
  const FLOOR_R = 6;

  // ── 공간(테마) 만들기: 레벨이 바뀔 때마다 통째로 새로 지음
  let env = null;
  function disposeTree(o) {
    o.traverse((n) => {
      if (n.geometry && !n.userData.shared) n.geometry.dispose();
      if (n.userData.shared) return;
      if (n.material && !n.userData.isOutline) { if (n.material.map) n.material.map.dispose(); n.material.dispose(); }
    });
  }
  // 단계마다 나오는 것과 기후는 stages.js
  // 제한 시간: 모든 단계 5분 (Neo). 못 깨는 단계가 없게, 아무것도 안 입은 자동 진행이 이 안에 끝나야 함.
  // 오래 걸리는 단계가 생기면 시간이 아니라 난이도를 낮춤
  const LIMIT_MIN = 5, LIMIT = LIMIT_MIN * 60;
  let stage = stageFor(0);
  // ── 문 위의 시계 모양: 기운 칸 위에 다리 두 개로 선 전광판. 숫자와 줄어드는 막대
  const CLOCK = { w: 0.86, h: 0.36, y: 2.43 };
  function makeClock(frame) {
    const g = new THREE.Group(), mat = chara.makeToon(frame);
    const part = (geo, x, y) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0); chara.addOutline(m); g.add(m); };
    const body = new THREE.Shape(), w = CLOCK.w / 2, h = CLOCK.h / 2, r = 0.09;
    body.moveTo(-w + r, -h); body.lineTo(w - r, -h); body.absarc(w - r, -h + r, r, -Math.PI / 2, 0); body.lineTo(w, h - r); body.absarc(w - r, h - r, r, 0, Math.PI / 2);
    body.lineTo(-w + r, h); body.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); body.lineTo(-w, -h + r); body.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
    part(new THREE.ExtrudeGeometry(body, { depth: 0.1, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -0.05), 0, CLOCK.y);
    for (const x of [-0.24, 0.24]) part(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 10), x, CLOCK.y - h - 0.03);
    const cv = document.createElement('canvas'); cv.width = 384; cv.height = 144;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(CLOCK.w - 0.07, CLOCK.h - 0.07), new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false }));
    face.position.set(0, CLOCK.y, 0.056); g.add(face);
    return { g, cv, tex, face, shown: '' };
  }
  function buildWorld(level) {
    if (env) { scene.remove(env.group); disposeTree(env.group); }
    const th = themeFor(level);
    const rand = rng(level + 7);
    const group = new THREE.Group();
    scene.add(group);
    scene.background = new THREE.Color(th.bg);
    scene.fog.color.set(th.bg);
    scene.fog.density = th.fog;
    sun.color.set(th.sun); sun.intensity = th.sunI;
    amb.color.set(th.amb); amb.intensity = th.ambI;

    // 바닥 타일
    const tc = document.createElement('canvas');
    tc.width = tc.height = 256;
    const tg = tc.getContext('2d');
    // 공간마다 다른 바닥 무늬 (모두 이음새 없이 반복되게 256 칸 안에서 그림)
    const floorPat = th.floor;
    const [T0, T1, T2] = th.tiles;
    const wrap = (fn) => { for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { tg.save(); tg.translate(ox, oy); fn(); tg.restore(); } };
    tg.fillStyle = T0; tg.fillRect(0, 0, 256, 256);
    if (floorPat === 'soft') {
      tg.fillStyle = T1; for (const [x, y] of [[0, 0], [128, 128]]) { tg.beginPath(); tg.roundRect(x + 6, y + 6, 116, 116, 22); tg.fill(); }
      tg.fillStyle = T2; for (const [x, y] of [[128, 0], [0, 128]]) { tg.beginPath(); tg.roundRect(x + 6, y + 6, 116, 116, 22); tg.fill(); }
    } else if (floorPat === 'hex') {
      // 벌집 타일
      const R = 37, w = Math.sqrt(3) * R; // 가로로 w, 세로로 1.5R 간격 → 256 안에 맞추려 살짝 늘림
      const sx = 256 / 4 / w, sy = 256 / 4 / (1.5 * R);
      tg.save(); tg.scale(sx, sy);
      for (let row = -1; row < 6; row++) for (let col = -1; col < 6; col++) {
        const cx = col * w + (row % 2 ? w / 2 : 0), cy = row * 1.5 * R;
        tg.fillStyle = [T1, T2, T1][(col + row * 2 + 9) % 3];
        tg.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; tg.lineTo(cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4)); } tg.closePath(); tg.fill();
      }
      tg.restore();
    } else if (floorPat === 'scale') {
      // 물고기 비늘
      for (let row = 9; row >= -1; row--) for (let col = -1; col < 5; col++) {
        const cx = col * 64 + (row % 2 ? 32 : 0), cy = row * 32;
        tg.fillStyle = row % 2 ? T1 : T2; tg.beginPath(); tg.arc(cx, cy, 30, 0, Math.PI); tg.fill();
        tg.strokeStyle = T0; tg.lineWidth = 3; tg.beginPath(); tg.arc(cx, cy, 30, 0, Math.PI); tg.stroke();
      }
    } else if (floorPat === 'cloud') {
      // 몽글몽글 구름 방울
      wrap(() => { for (const [x, y, r, c] of [[64, 64, 40, T1], [92, 80, 28, T1], [40, 84, 24, T1], [192, 192, 40, T2], [220, 208, 28, T2], [168, 212, 24, T2], [200, 60, 18, T1], [60, 200, 18, T2]]) { tg.fillStyle = c; tg.beginPath(); tg.arc(x, y, r, 0, 7); tg.fill(); } });
    } else if (floorPat === 'plank') {
      // 나무 마루
      for (let i = 0; i < 4; i++) {
        tg.fillStyle = i % 2 ? T1 : T2; tg.fillRect(0, i * 64 + 3, 256, 58);
        tg.fillStyle = T0; const off = (i * 97) % 256; tg.fillRect(off, i * 64, 5, 64); tg.fillRect((off + 128) % 256, i * 64, 5, 64);
        tg.strokeStyle = T0; tg.globalAlpha = 0.35; tg.lineWidth = 2; tg.beginPath(); tg.moveTo(0, i * 64 + 22 + (i % 2) * 8); tg.bezierCurveTo(80, i * 64 + 14, 170, i * 64 + 40, 256, i * 64 + 22 + (i % 2) * 8); tg.stroke(); tg.globalAlpha = 1;
      }
    } else if (floorPat === 'stripe') {
      // 사탕 줄무늬 + 점
      tg.save(); tg.beginPath(); tg.rect(0, 0, 256, 256); tg.clip();
      for (let k = -8; k < 8; k++) { tg.fillStyle = k % 2 ? T1 : T2; tg.beginPath(); tg.moveTo(k * 64, 0); tg.lineTo(k * 64 + 32, 0); tg.lineTo(k * 64 + 32 + 256, 256); tg.lineTo(k * 64 + 256, 256); tg.fill(); }
      tg.restore();
      tg.fillStyle = T0; for (const [x, y] of [[48, 208], [176, 80]]) { tg.beginPath(); tg.arc(x, y, 9, 0, 7); tg.fill(); }
    } else if (floorPat === 'diamond') {
      // 마름모 격자
      wrap(() => { for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) for (const [dx, dy, c] of [[0, 0, T1], [32, 32, T2]]) {
        const x = col * 64 + dx, y = row * 64 + dy; tg.fillStyle = c; tg.beginPath(); tg.moveTo(x, y - 28); tg.lineTo(x + 28, y); tg.lineTo(x, y + 28); tg.lineTo(x - 28, y); tg.closePath(); tg.fill(); } });
    } else if (floorPat === 'brick') {
      // 벽돌 길
      for (let row = 0; row < 8; row++) for (let col = -1; col < 5; col++) {
        const x = col * 64 + (row % 2 ? 32 : 0), y = row * 32;
        tg.fillStyle = (col + row) % 3 ? T1 : T2; tg.beginPath(); tg.roundRect(x + 3, y + 3, 58, 26, 6); tg.fill();
      }
    } else if (floorPat === 'wave') {
      // 물결 줄
      for (let i = 0; i < 8; i++) {
        tg.fillStyle = i % 2 ? T1 : T2; tg.beginPath(); tg.moveTo(0, i * 32);
        for (let x = 0; x <= 256; x += 8) tg.lineTo(x, i * 32 + Math.sin(x / 256 * Math.PI * 4) * 7);
        for (let x = 256; x >= 0; x -= 8) tg.lineTo(x, i * 32 + 32 + Math.sin(x / 256 * Math.PI * 4) * 7);
        tg.closePath(); tg.fill();
      }
    } else if (floorPat === 'flower') {
      // 작은 꽃 타일
      tg.fillStyle = T1; for (const [x, y] of [[0, 0], [128, 128]]) { tg.beginPath(); tg.roundRect(x + 4, y + 4, 120, 120, 14); tg.fill(); }
      tg.fillStyle = T2; for (const [x, y] of [[128, 0], [0, 128]]) { tg.beginPath(); tg.roundRect(x + 4, y + 4, 120, 120, 14); tg.fill(); }
      for (const [x, y, c] of [[64, 64, T2], [192, 192, T2], [192, 64, T1], [64, 192, T1]]) {
        tg.fillStyle = c; for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; tg.beginPath(); tg.arc(x + Math.cos(a) * 16, y + Math.sin(a) * 16, 11, 0, 7); tg.fill(); }
        tg.fillStyle = T0; tg.beginPath(); tg.arc(x, y, 8, 0, 7); tg.fill();
      }
    } else if (floorPat === 'crack') {
      // 갈라진 땅: 울퉁불퉁한 조각들. 틈은 T0
      const n = 4, s = 256 / n, at = (i, j) => { const k = ((i % n + n) % n) * 7 + ((j % n + n) % n) * 13; return [i * s + Math.sin(k * 2.3) * 15, j * s + Math.cos(k * 1.7) * 15]; };
      for (let i = -1; i <= n; i++) for (let j = -1; j <= n; j++) {
        const c = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], mx = c.reduce((a, p) => a + p[0], 0) / 4, my = c.reduce((a, p) => a + p[1], 0) / 4;
        tg.fillStyle = tg.strokeStyle = (((i + n) % n) * 3 + (j + n) % n) % 2 ? T1 : T2; tg.lineJoin = 'round'; tg.lineWidth = 6;
        tg.beginPath(); for (const [x, y] of c) tg.lineTo(mx + (x - mx) * 0.82, my + (y - my) * 0.82); tg.closePath(); tg.fill(); tg.stroke();
      }
    } else if (floorPat === 'leaf') {
      // 낙엽이 깔린 길
      wrap(() => { for (let i = 0; i < 22; i++) { const x = (i * 97 + Math.sin(i * 5) * 40 + 256) % 256, y = (i * 47 + Math.cos(i * 3) * 50 + 256) % 256, a = i * 2.4; tg.save(); tg.translate(x, y); tg.rotate(a); tg.fillStyle = i % 2 ? T1 : T2; tg.beginPath(); tg.ellipse(0, 0, 21, 11, 0, 0, 7); tg.fill(); tg.strokeStyle = T0; tg.lineWidth = 2; tg.beginPath(); tg.moveTo(-19, 0); tg.lineTo(24, 0); tg.stroke(); tg.restore(); } });
    } else if (floorPat === 'crater') {
      // 달 표면의 크고 작은 구덩이
      wrap(() => { for (const [x, y, r] of [[60, 62, 34], [190, 80, 22], [120, 180, 28], [222, 206, 36], [30, 200, 14], [128, 36, 11], [160, 128, 9]]) { tg.fillStyle = T2; tg.beginPath(); tg.arc(x, y, r, 0, 7); tg.fill(); tg.fillStyle = T1; tg.beginPath(); tg.arc(x + r * 0.14, y + r * 0.14, r * 0.78, 0, 7); tg.fill(); } });
    } else if (floorPat === 'rainbow') {
      // 무지개 타일: 칸마다 일곱 색이 돌아가며
      const C7 = ['#ffb3b8', '#ffd2a6', '#fff0a8', '#bdeec0', '#b0e3f7', '#bcc4fa', '#dfc0f5', '#ffc6e6'];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { tg.fillStyle = C7[(i + j * 2) % 8]; tg.beginPath(); tg.roundRect(i * 64 + 4, j * 64 + 4, 56, 56, 12); tg.fill(); }
    }
    const tileTex = new THREE.CanvasTexture(tc);
    tileTex.colorSpace = THREE.SRGBColorSpace;
    tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
    tileTex.repeat.set(7, 7);
    group.userData.floorPat = floorPat;
    const floorMat = chara.makeToon('#ffffff');
    floorMat.map = tileTex;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(FLOOR_R, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor); group.userData.tileMat = floorMat;
    const edge = new THREE.Mesh(new THREE.RingGeometry(FLOOR_R, FLOOR_R + 0.06, 96), new THREE.MeshBasicMaterial({ color: th.edge }));
    edge.rotation.x = -Math.PI / 2; edge.position.y = 0.003;
    group.add(edge);

    // 착지 지점의 빛나는 원과 빛기둥
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.62, 64), glowMat(th.glow, 0.7));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004;
    group.add(ring);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.83, 64), glowMat(th.glow, 0.35));
    ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.004;
    group.add(ring2);
    // 시작할 때만 보이는 빛기둥: 몰랑이가 바닥에 내려오면 스르르 사라짐
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 9, 40, 1, true), glowMat(th.glow, 0.07));
    beam.position.y = 4.5;
    group.add(beam); group.userData.beam = beam;

    // 바닥 아래는 반구: 공간 하나하나가 허공에 뜬 작은 별처럼 보이게
    {
      const base = new THREE.Color(th.tiles[2]).lerp(new THREE.Color(th.edge), 0.35);
      const bowlMat = chara.makeToon('#' + base.getHexString());
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(FLOOR_R + 0.04, 72, 28, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), bowlMat);
      bowl.scale.y = 0.62; bowl.position.y = -0.01;
      chara.addOutline(bowl);
      group.add(bowl);
      // 별 표면의 크레이터와 작은 돌기
      const craterMat = chara.makeToon('#' + base.clone().lerp(new THREE.Color('#ffffff'), 0.35).getHexString());
      const dotMat = chara.makeToon('#' + base.clone().multiplyScalar(0.78).getHexString());
      for (let i = 0; i < 22; i++) {
        const az = rand() * Math.PI * 2, el = 0.18 + rand() * 1.15; // 위에서부터 아래로 내려간 각도
        const R = FLOOR_R + 0.04, x = Math.cos(az) * Math.sin(Math.PI / 2 - el + Math.PI / 2) * R;
        const n = new THREE.Vector3(Math.cos(az) * Math.cos(el), -Math.sin(el), Math.sin(az) * Math.cos(el)); // 표면 방향 (찌그러뜨리기 전)
        const p = new THREE.Vector3(n.x * R, n.y * R * 0.62, n.z * R);
        const big = i < 12;
        const m = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.35 + rand() * 0.45 : 0.12 + rand() * 0.14, 16, 10), big ? craterMat : dotMat);
        m.position.copy(p).addScaledVector(n, big ? -0.1 : 0.02);
        m.scale.set(1, big ? 0.25 : 0.6, 1);
        m.lookAt(p.clone().add(new THREE.Vector3(n.x, n.y * 1.6, n.z)));
        m.rotateX(Math.PI / 2);
        group.add(m);
        void x;
      }
      // 아래로 반짝이는 작은 별가루
      const sg = new THREE.BufferGeometry(), sp = new Float32Array(60 * 3);
      for (let i = 0; i < 60; i++) { const a2 = rand() * Math.PI * 2, rr = rand() * FLOOR_R * 1.1; sp.set([Math.cos(a2) * rr, -1 - rand() * 5, Math.sin(a2) * rr], i * 3); }
      sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      group.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: th.glow, size: 0.08, transparent: true, opacity: 0.8, depthWrite: false })));
    }

    // 문: 공간마다 다른 자리, 가운데를 바라봄
    // 문: 화면 가운데(정면 안쪽)에 고정
    const door = new THREE.Group();
    door.position.set(0, 0, -4.3);
    door.lookAt(0, 0, 0);
    door.scale.setScalar(1.6); // 몰랑이 머리가 넉넉히 들어가는 크기
    // Blender로 만든 문(문틀, 문지방, 문짝, 손잡이, 창)을 공간 색으로 물들여 씀
    const doorModel = fromTemplate('door', th.colors, rand, {
      Prop_frame: th.frame,
      Prop_panel: th.panel,
      Prop_panel2: '#' + new THREE.Color(th.panel).multiplyScalar(0.82).getHexString(),
    });
    door.add(doorModel);
    // 문짝 위 다이아몬드 창이 아래 무늬 판과 같은 깊이로 겹쳐 깜박이지 않게 (무늬 판도 문짝 면에서 띄움) 살짝 앞으로 띄우고 먼저 그려지게
    doorModel.traverse((o) => {
      if (!/^door_(window|inset)/.test(o.name) || /outline/.test(o.name)) return; // 테두리는 부모(판)를 따라 움직이므로 따로 옮기지 않음
      o.position.z += /window/.test(o.name) ? 0.03 : 0.012; // 다이아몬드 창은 무늬 판(같은 깊이)보다 더 앞으로
    });
    const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 1.64), glowMat(th.doorGlow, 0.15));
    doorGlow.position.set(0, 0.83, -0.02);
    door.add(doorGlow);
    const hinge = doorModel.getObjectByName('door_hinge');
    const doorBeam = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 3.5), glowMat(th.doorGlow, 0));
    doorBeam.position.set(0, 1.4, 0.3);
    door.add(doorBeam);
    // 문 위의 기운 칸 5개: 기운을 받을 때마다 하나씩 그 색으로 채워짐
    const plateMat = chara.makeToon(th.frame);
    const nHole = stageFor(level).need, hGap = nHole > 6 ? 0.21 : 0.25;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(hGap * nHole + 0.1, 0.34, 0.1), plateMat);
    plate.position.set(0, 2.0, 0);
    chara.addOutline(plate);
    door.add(plate);
    const sockets = [];
    for (let i = 0; i < nHole; i++) {
      const hole = new THREE.Mesh(new THREE.SphereGeometry(nHole > 6 ? 0.09 : 0.105, 20, 14), new THREE.MeshBasicMaterial({ color: '#1a1426' }));
      hole.scale.z = 0.5;
      hole.position.set((i - (nHole - 1) / 2) * hGap, 2.0, 0.055);
      door.add(hole);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      glow.scale.setScalar(0.6);
      glow.position.set((i - (nHole - 1) / 2) * hGap, 2.0, 0.12);
      door.add(glow);
      // 채워지면 칸 위에 그 기운의 상징이 뜸
      const mark = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }));
      mark.position.set((i - (nHole - 1) / 2) * hGap, 2.0, 0.16); mark.renderOrder = 6; mark.visible = false;
      door.add(mark);
      sockets.push({ hole, glow, mark, pop: 1 });
    }
    group.add(door);
    // 문 위의 시계: 이 단계의 남은 시간. 문이 반투명해져도 시계는 또렷하게 따로 둠
    const clockSign = makeClock(th.frame);
    clockSign.g.position.copy(door.position); clockSign.g.quaternion.copy(door.quaternion); clockSign.g.scale.copy(door.scale);
    group.add(clockSign.g);
    // 바람이 부는 공간에는 문 옆에 풍향계. 화살표가 바람이 불어 가는 쪽을 가리키고, 기둥의 등이 세기만큼 켜짐
    const airs = stageFor(level).climate, vane = airs.gust || airs.seasons ? makeVane(chara) : null;
    if (vane) { vane.position.set(-1.72, 0, -4.35); group.add(vane); }

    // 소품
    const floaters = [];
    const count = 12;
    for (let i = 0; i < count; i++) {
      const kind = th.shapes[i % th.shapes.length];
      const m = makeProp(kind, th.colors, chara, rand, assets);
      m.userData.kind = kind;
      let a, r, tries = 0;
      do {
        a = rand() * Math.PI * 2;
        r = m.userData.grounded ? 4.3 + rand() * 1.4 : 3.2 + rand() * 3;
        tries++;
      } while (tries < 20 && Math.hypot(Math.cos(a) * r - door.position.x, Math.sin(a) * r - door.position.z) < 1.4);
      if (m.userData.grounded) {
        m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        m.rotation.y = rand() * 6.28;
        m.scale.setScalar(0.9 + rand() * 0.6);
      } else {
        const front = Math.sin(a) > 0.2;
        m.position.set(Math.cos(a) * r, (front ? 3.2 : 0.9) + rand() * 2.2, Math.sin(a) * r);
      }
      m.userData.base = m.position.y;
      m.userData.s0 = m.scale.x; m.userData.vis = 1;
      m.userData.spin = new THREE.Vector3(0.2 + rand() * 0.4, 0.2 + rand() * 0.4, 0.1);
      m.userData.phase = rand() * 6;
      group.add(m);
      floaters.push(m);
    }

    // 날리는 입자 (빛가루, 모래, 거품, 반딧불, 눈…)
    const N = th.dust.n || 260;
    const dust = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 7;
      dust.set([Math.cos(a) * r, rand() * 6, Math.sin(a) * r], i * 3);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    const dustMat = new THREE.PointsMaterial({ color: th.dust.color, size: th.dust.size, transparent: true, opacity: th.dust.opacity ?? 0.85, depthWrite: false, map: dustTexture(th.dust.kind) });
    group.add(new THREE.Points(dustGeo, dustMat));
    // 바닥에 납작하게 깔린 것(연잎, 발자국)과 별 바깥 먼 풍경. 부딪히지 않음
    for (const kind of th.decor || []) for (let i = 0; i < 7; i++) { const m = makeDecor(kind, rand); const a = i / 7 * 6.28 + rand() * 0.7, d = 1.6 + rand() * 3.8; m.position.set(Math.cos(a) * d, 0.006 + i * 0.0008, Math.sin(a) * d); m.rotation.y = rand() * 6.28; group.add(m); }
    for (const [kind, x, y, z, s] of th.land || []) { const m = makeLand(kind, th, chara, rand, assets); m.position.set(x, y, z); m.scale.setScalar(s); group.add(m); }

    // 바닥에 뒹구는 공 (줄무늬 비치볼)
    const balls = [];
    // 크기가 제각각인 공을 단계표의 수만큼 (그 사이에 기운 상자가 숨어 있음)
    const st = stageFor(level);
    // 바닥이 꽉 차면 남은 공은 위에서 쏟아져 내려옴 → 밀치락달치락하다 일부는 가장자리 밖으로 흘러내림
    let fails = 0;
    for (let i = 0; i < 700 && balls.length < st.balls; i++) {
      const u = rand();
      const r = u < 0.5 ? 0.14 + rand() * 0.14 : u < 0.88 ? 0.28 + rand() * 0.14 : 0.42 + rand() * 0.12;
      // Blender 비치볼(반지름 0.25)을 크기에 맞춰 줄이고 공간 색으로 물들임
      const mesh = fromTemplate('ball', [th.colors[i % th.colors.length], th.colors[(i + 1) % th.colors.length]], () => 0);
      mesh.scale.setScalar(r / 0.25);
      mesh.position.y = r;
      let x, z, ok = false;
      for (let tries = 0; tries < 30 && !ok; tries++) {
        const a = rand() * Math.PI * 2, d = 1.0 + Math.sqrt(rand()) * (FLOOR_R - 1.0 - r - 0.1);
        x = Math.cos(a) * d; z = Math.sin(a) * d;
        ok = Math.hypot(x - door.position.x, z - (door.position.z + 1.0)) > 1.4 + r // 문 앞은 비워 둠
          && balls.every((o) => Math.hypot(o.mesh.position.x - x, o.mesh.position.z - z) > o.r + r + 0.04);
      }
      let pour = false;
      if (!ok) {
        if (++fails < 25) continue;
        // 빈자리가 없음: 아무 데나 공중에서 떨어뜨림 (문 앞만 피함)
        pour = true;
        for (let tries = 0; tries < 20; tries++) {
          const a = rand() * Math.PI * 2, d = 1.0 + Math.sqrt(rand()) * (FLOOR_R - 1.4);
          x = Math.cos(a) * d; z = Math.sin(a) * d;
          if (Math.hypot(x - door.position.x, z - (door.position.z + 1.0)) > 1.4 + r) break;
        }
      }
      mesh.position.set(x, r, z);
      mesh.quaternion.setFromEuler(new THREE.Euler(rand() * 6, rand() * 6, rand() * 6));
      group.add(mesh);
      const y0 = pour ? 1.2 + rand() * 3.5 : 0;
      mesh.position.y = r + y0;
      balls.push({ mesh, r, vx: 0, vz: 0, y: y0, vy: 0, cool: 0, pour });
    }

    env = { group, theme: th, ring, door, clockSign, vane, doorGlow, doorBeam, hinge, floaters, dustGeo, dustMat, dust: th.dust, open: 0, balls, sockets, cubes: [], shards: [], capsules: [] };
    return th;
  }

  // ── 인형뽑기 집게: 체인 고리를 잡고 내려왔다가 놓아줌
  const claw = new THREE.Group();
  const clawMat = chara.makeToon('#f2c6dc');
  const rodMat = chara.makeToon('#cfd3e6');
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 12, 10), rodMat);
  rod.position.y = 6.15;
  claw.add(rod);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.16, 20), clawMat);
  hub.position.y = 0.1;
  chara.addOutline(hub);
  claw.add(hub);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), chara.makeToon('#ffd59e'));
  cap.position.y = 0.2;
  chara.addOutline(cap);
  claw.add(cap);
  const prongs = [];
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i / 3) * Math.PI * 2;
    const hinge = new THREE.Group();
    hinge.position.set(0, 0.03, 0.085);
    arm.add(hinge);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.035), rodMat);
    upper.position.set(0, -0.08, 0);
    chara.addOutline(upper);
    hinge.add(upper);
    const knee = new THREE.Group();
    knee.position.set(0, -0.16, 0);
    knee.rotation.x = 0.75; // 끝이 안쪽으로 굽음
    hinge.add(knee);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.035), rodMat);
    lower.position.set(0, -0.06, 0);
    chara.addOutline(lower);
    knee.add(lower);
    claw.add(arm);
    prongs.push(hinge);
  }
  const setClaw = (open) => prongs.forEach((h) => (h.rotation.x = -0.15 - open * 0.75));
  setClaw(0);
  scene.add(claw);

  // ── 에너지 기운: 하나씩 나타나고, 닿으면 회오리로 몰랑이를 띄움
  const shapeTex = (draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.translate(32, 32);
    g.fillStyle = '#fff';
    g.shadowColor = '#fff'; g.shadowBlur = 8;
    draw(g);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const glowTex = shapeTex((g) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.shadowBlur = 0; g.fillStyle = gr; g.fillRect(-32, -32, 64, 64);
  });
  const symbolTex = Object.fromEntries(Object.entries(SHAPES).map(([k, draw]) => [k, shapeTex(draw)]));
  for (const e of ENERGIES) {
    e.tex = symbolTex[e.shape];
    e.pointMat = new THREE.PointsMaterial({ map: e.tex, color: e.color, size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  }

  // 떠 있는 기운 구슬
  const orb = new THREE.Group();
  const orbCore = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }));
  orb.add(orbCore);
  const orbHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  orbHalo.scale.setScalar(0.9);
  orb.add(orbHalo);
  const orbBits = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3)), null);
  orb.add(orbBits);
  const orbRing = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 48), glowMat('#ffffff', 0.6));
  orbRing.rotation.x = -Math.PI / 2;
  orbRing.position.y = -0.69;
  orb.add(orbRing);
  orb.visible = false;
  scene.add(orb);
  let orbEnergy = null, orbAppear = 0, energyIndex = 0, nextOrbAt = -1, fxPending = null;

  function spawnOrb() {
    orbEnergy = order[spawned++ % order.length];
    let x, z;
    do {
      const a = Math.random() * Math.PI * 2, r = 1.6 + Math.random() * 2.6;
      x = Math.cos(a) * r; z = Math.sin(a) * r;
    } while (Math.hypot(x - pos.x, z - pos.z) < 1.6);
    orb.position.set(x, 0.7, z);
    orbCore.material.color.set(orbEnergy.color).lerp(new THREE.Color('#ffffff'), 0.55);
    orbHalo.material.color.set(orbEnergy.color);
    orbRing.material.color.set(orbEnergy.color);
    orbBits.material = orbEnergy.pointMat;
    orb.visible = true;
    orbAppear = 0;
    sfx.appear(orbEnergy.shape);
    reveal(orb.position, 2.6);
    gaze(orb.position, 2.6);
    if (!autoMode) say(`저기 ${orbEnergy.name}이 나타났어!`);
    else say(`${orbEnergy.name}이다, 가 보자!`);
  }

  // 회오리 효과: 퍼지는 고리 + 감아 오르는 입자 + 줄무늬 원뿔
  const SW = 160;
  const swirlGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(SW * 3), 3));
  const swirlPts = new THREE.Points(swirlGeo, ENERGIES[0].pointMat);
  swirlPts.frustumCulled = false;
  swirlPts.visible = false;
  scene.add(swirlPts);
  const seeds = Array.from({ length: SW }, (_, i) => ({ a: (i / SW) * Math.PI * 2 * 3, h: Math.random(), r: 0.8 + Math.random() * 0.6, sp: 0.7 + Math.random() * 0.6 }));
  const burst = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64), glowMat('#ffffff', 0.8));
  burst.rotation.x = -Math.PI / 2;
  burst.visible = false;
  scene.add(burst);
  const stripeTex = shapeTex((g) => {
    g.shadowBlur = 0;
    g.clearRect(-32, -32, 64, 64);
    for (let i = -4; i < 6; i++) {
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.beginPath(); g.moveTo(i * 16 - 32, 32); g.lineTo(i * 16 - 26, 32); g.lineTo(i * 16 + 6, -32); g.lineTo(i * 16, -32); g.fill();
    }
  });
  stripeTex.wrapS = stripeTex.wrapT = THREE.RepeatWrapping;
  stripeTex.repeat.set(3, 1);
  const tornado = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.3, 3.2, 40, 1, true),
    new THREE.MeshBasicMaterial({ map: stripeTex, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  tornado.visible = false;
  scene.add(tornado);
  // Blender에서 만든 회오리 (vortex.glb): 띠 6줄 + 깔때기 껍질 2겹 + 바닥 소용돌이
  const vortexGltf = await new GLTFLoader().parseAsync(vortexBytes.buffer.slice(vortexBytes.byteOffset, vortexBytes.byteOffset + vortexBytes.byteLength), '');
  const vortex = vortexGltf.scene;
  const vU = { uTime: { value: 0 }, uColor: { value: new THREE.Color('#ffffff') }, uOpacity: { value: 0 }, uGrow: { value: 0 }, uLight: { value: 0 } };
  const V_BODY = {
    // 띠: 길이 방향으로 빛 덩어리가 빠르게 흘러 오름, 가장자리는 부드럽게
    band: `float edge = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
      float flow = fract(vUv.x * 3.0 - uTime * 1.6);
      float streak = smoothstep(0.0, 0.25, flow) * smoothstep(1.0, 0.45, flow);
      float grow = smoothstep(uGrow, uGrow - 0.12, vUv.x);
      a = edge * (0.15 + 0.85 * streak) * grow;`,
    // 껍질: 비스듬한 줄무늬가 돌아감, 위아래로 옅어짐
    shell: `float s = fract(vUv.x * 7.0 + vUv.y * 2.2 - uTime * 0.9);
      float stripe = smoothstep(0.0, 0.18, s) * smoothstep(0.55, 0.3, s);
      float fadeY = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
      float grow = smoothstep(uGrow, uGrow - 0.1, vUv.y);
      a = stripe * fadeY * 0.22 * grow;`,
    // 바닥: 나선 팔 4개가 안쪽으로 빨려 들어감
    base: `float arm = fract(vUv.x * 4.0 + vUv.y * 1.6 + uTime * 1.2);
      float spiral = smoothstep(0.0, 0.2, arm) * smoothstep(0.6, 0.3, arm);
      float ring = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.5, vUv.y);
      a = spiral * ring * 0.7;`,
  };
  const vMat = (kind) => new THREE.ShaderMaterial({
    uniforms: vU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uOpacity; uniform float uGrow; uniform float uLight; varying vec2 vUv;
      void main(){
        float a = 0.0;
        ${V_BODY[kind]}
        vec3 c = mix(uColor, vec3(1.0), 0.25 * a * a);
        // 어두운 공간은 빛을 더하고, 밝은 공간은 색을 덮어 칠함
        gl_FragColor = uLight > 0.5 ? vec4(mix(uColor * 0.8, c, a), min(a * uOpacity * 1.3, 0.85)) : vec4(c * a * uOpacity * 0.85, 1.0);
      }`,
  });
  const vMats = { band: vMat('band'), shell: vMat('shell'), base: vMat('base') };
  vortex.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.name.includes('band') ? vMats.band : o.name.includes('shell') ? vMats.shell : vMats.base;
    o.frustumCulled = false; o.renderOrder = 5;
  });
  vortex.visible = false;
  scene.add(vortex);
  // ── 번개 기운: Blender에서 만든 갈래 번개(bolt_0~3)와 짧은 전기 줄기(arc_0~2)
  const boltGltf = await new GLTFLoader().parseAsync(boltBytes.buffer.slice(boltBytes.byteOffset, boltBytes.byteOffset + boltBytes.byteLength), '');
  const boltCoreMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const boltGlowMat = new THREE.MeshBasicMaterial({ color: '#f7ff6b', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const boltTpl = [], arcTpl = [];
  for (const r of [...boltGltf.scene.children]) {
    r.position.set(0, 0, 0);
    r.traverse((o) => { if (o.isMesh) { o.material = o.name.includes('_core') ? boltCoreMat : boltGlowMat; o.frustumCulled = false; o.renderOrder = 6; } });
    (r.name.startsWith('bolt') ? boltTpl : arcTpl).push(r);
  }
  const zaps = []; // 지금 번쩍이는 번개들
  const flashEl = document.createElement('div');
  flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:#fffbe0;opacity:0;mix-blend-mode:screen';
  document.body.appendChild(flashEl);
  let flash = 0, lastFlash = -9;
  function zap(kind, at, opts = {}) {
    const tpl = kind === 'bolt' ? boltTpl : arcTpl;
    const m = tpl[Math.floor(Math.random() * tpl.length)].clone(true);
    m.position.copy(at);
    if (kind === 'bolt') {
      m.rotation.y = Math.random() * 6.28;
      m.scale.setScalar(0.8 + Math.random() * 0.5);
    } else {
      // 줄기는 at → opts.to 로 늘려서 이음
      const d = opts.to.clone().sub(at), L = d.length();
      m.scale.set(L, 1 + Math.random() * 0.5, 1 + Math.random() * 0.5);
      m.rotation.set(0, Math.atan2(-d.z, d.x), Math.asin(THREE.MathUtils.clamp(d.y / L, -1, 1)), 'YZX');
      m.rotateX(Math.random() * 6.28);
    }
    scene.add(m);
    zaps.push({ m, life: kind === 'bolt' ? 0.22 : 0.14, max: kind === 'bolt' ? 0.22 : 0.14 });
  }
  // 입으로 부는 바람: 입에서 나와 피리를 타고 앞으로 퍼지는 바람 덩이와 바람 줄기
  const winds = []; let windAcc = 0;
  const windPuffMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ffffff', transparent: true, depthWrite: false, fog: false });
  const windLineGeo = new THREE.PlaneGeometry(0.34, 0.025);
  function mouthWorld() {
    const v = new THREE.Vector3(-0.01, 0.18, 0.4);
    return chara.joints.head.localToWorld(v);
  }
  function blowWind(strength) {
    const o = mouthWorld();
    // 머리가 바라보는 쪽(피리가 뻗은 쪽)으로
    const hd = chara.joints.head.localToWorld(new THREE.Vector3(-0.01, 0.08, 1.4)).sub(o).normalize();
    const fx_ = hd.x / (Math.hypot(hd.x, hd.z) || 1), fz_ = hd.z / (Math.hypot(hd.x, hd.z) || 1);
    const sp = 2.2 + Math.random() * 1.2;
    const side = (Math.random() - 0.5), up = (Math.random() - 0.5);
    const vel = new THREE.Vector3(fx_ * sp + fz_ * side * 0.5, up * 0.4, fz_ * sp - fx_ * side * 0.5);
    if (Math.random() < 0.6) {
      const m = new THREE.Sprite(windPuffMat.clone());
      m.position.copy(o); m.scale.setScalar(0.08);
      scene.add(m);
      winds.push({ m, vel, life: 0.7, max: 0.7, grow: 0.5 + strength * 0.4, kind: 'puff' });
    } else {
      const m = new THREE.Mesh(windLineGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.position.copy(o).addScaledVector(vel, 0.08);
      m.rotation.set(0, Math.atan2(-vel.z, vel.x), 0);
      m.rotateX(Math.random() * 3.14);
      scene.add(m);
      winds.push({ m, vel: vel.multiplyScalar(1.3), life: 0.45, max: 0.45, kind: 'line', wig: Math.random() * 6 });
    }
  }
  function updatePellets(dt) {
    for (let i = pellets.length - 1; i >= 0; i--) {
      const p = pellets[i];
      p.life -= dt;
      p.vel.y -= (p.bounced ? 9 : 1.5) * dt;
      p.m.position.addScaledVector(p.vel, dt);
      { const h = pushFromProps(p.m.position, 0.04, p.m.position.y); if (h) { const vn = p.vel.x * h.nx + p.vel.z * h.nz; if (vn < 0) { p.vel.x -= 1.6 * vn * h.nx; p.vel.z -= 1.6 * vn * h.nz; p.vel.multiplyScalar(0.5); p.bounced = true; sfx.bonk(0.2, 0.1); } } }
      const b = p.target;
      if (!p.bounced && b && env.balls.includes(b) && p.m.position.distanceTo(b.mesh.position) < b.r + 0.05) {
        const dir = b.mesh.position.clone().sub(p.m.position); dir.y = 0; dir.normalize();
        if (damage(b, b.cap ? 0 : b.heavy ? ATK.gunHard : ATK.gun, !!b.cap)) {
          // HP가 다 닳으면 펑!
          popBall(b, { noKick: true }); sfx.bonk(0.35, 0.03);
          p.vel.set(-dir.x * 1.2, 1.5, -dir.z * 1.2); p.bounced = true;
        } else if (b.heavy) {
          // 캡슐이 든 공은 단단해서 구슬이 팅 튕겨 나옴
          p.vel.set(-dir.x * 3, 2.5, -dir.z * 3); p.bounced = true;
          sfx.bonk(0.3, 0.14); b.vy = Math.max(b.vy || 0, 0.4); // 단단한 공: 낮고 둥근 '통'
          if (clock - lastFallSay > 2) { lastFallSay = clock; say('팅! 저 공은 단단하네'); }
        } else {
          // 빈 공은 퐁! 튕겨 날아감
          const k = Math.min(1.6, 0.3 / b.r) * heft();
          b.vx += dir.x * 6.5 * k + p.vel.x * 0.05; b.vz += dir.z * 6.5 * k + p.vel.z * 0.05; b.vy = Math.max(b.vy || 0, 2.2 + 1.5 * k);
          sfx.bonk(0.35, 0.03);
          p.vel.set(-dir.x * 1.2, 1.5, -dir.z * 1.2); p.bounced = true;
        }
      }
      if (p.m.position.y < 0.04 && p.vel.y < 0) { p.m.position.y = 0.04; p.vel.y *= -0.4; p.vel.x *= 0.6; p.vel.z *= 0.6; p.bounced = true; }
      if (p.life <= 0) { scene.remove(p.m); pellets.splice(i, 1); }
    }
  }
  function updateWinds(dt) {
    for (let i = winds.length - 1; i >= 0; i--) {
      const w = winds[i];
      w.life -= dt;
      const k = 1 - w.life / w.max;
      w.m.position.addScaledVector(w.vel, dt);
      w.vel.multiplyScalar(1 - dt * 1.2);
      if (w.kind === 'puff') { w.m.scale.setScalar(0.08 + k * w.grow); w.m.material.opacity = 0.75 * (1 - k); }
      else { w.m.position.y += Math.sin(w.wig + k * 12) * dt * 0.3; w.m.scale.x = 0.6 + k * 1.4; w.m.material.opacity = 0.85 * (1 - k); }
      if (w.life <= 0) { scene.remove(w.m); w.m.material.dispose(); winds.splice(i, 1); }
    }
  }
  function updateZaps(dt) {
    for (let i = zaps.length - 1; i >= 0; i--) {
      const z = zaps[i];
      z.life -= dt;
      z.m.visible = z.life > 0 && (Math.random() < 0.8); // 지직지직 깜박임
      if (z.life <= 0) { scene.remove(z.m); zaps.splice(i, 1); }
    }
    flash = Math.max(0, flash - dt * 0.9);
    flashEl.style.opacity = flash.toFixed(3);
  }
  // ── 바람 기운: Blender에서 만든 끝이 돌돌 말린 바람 띠(gust_0~2)와 바람 줄기(streak_0~1)
  const windGltf = await new GLTFLoader().parseAsync(windBytes.buffer.slice(windBytes.byteOffset, windBytes.byteOffset + windBytes.byteLength), '');
  const windTpl = ['gust_0', 'gust_1', 'gust_2', 'streak_0', 'streak_1'].map((n) => windGltf.scene.getObjectByName(n)).filter(Boolean);
  const gusts = [];
  let gustT = 0, galeSayT = 0;
  function spawnGust(color) {
    const tpl = windTpl[Math.floor(Math.random() * windTpl.length)];
    const m = new THREE.Mesh(tpl.geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    const a = Math.random() * Math.PI * 2, rr = 0.8 + Math.random() * (FLOOR_R - 0.6);
    m.position.set(pos.x * 0.3 + Math.cos(a) * rr, 0.15 + Math.random() * 1.6, pos.z * 0.3 + Math.sin(a) * rr);
    m.userData = { a, rr, h: m.position.y, life: 1.3 + Math.random() * 0.6, t: 0, sp: 2.4 + Math.random() * 1.5, s: 0.5 + Math.random() * 0.6 };
    scene.add(m); gusts.push(m);
  }
  function updateGusts(dt) {
    for (let i = gusts.length - 1; i >= 0; i--) {
      const m = gusts[i], u = m.userData;
      u.t += dt;
      const k = u.t / u.life;
      // 공간 가운데를 빙 돌며 흘러감 (반시계 방향), 조금씩 바깥으로
      u.a += (u.sp / u.rr) * dt; u.rr += dt * 0.5;
      m.position.set(Math.cos(u.a) * u.rr, u.h + Math.sin(u.t * 3) * 0.08, Math.sin(u.a) * u.rr);
      m.rotation.set(0, -u.a - Math.PI, 0); // 흘러가는 방향(접선)으로 눕힘
      m.scale.set(u.s * (0.3 + Math.min(k * 2.2, 1) * 0.9), u.s, u.s);
      m.material.opacity = 0.85 * Math.min(k * 5, 1) * Math.min((1 - k) * 3, 1);
      if (k >= 1) { scene.remove(m); m.material.dispose(); gusts.splice(i, 1); }
    }
  }
  // 바람 기운이 회오리칠 때: 공간 전체에 바람이 휘몰아쳐 빈 공이 날아감 (캡슐 든 공은 버팀)
  function galeStep(dt, strength, color) {
    gustT -= dt;
    while (gustT < 0) { gustT += 0.05 + Math.random() * 0.06; spawnGust(color); }
    for (const b of env.balls) {
      if (b.heavy || b.held || b.falling) continue;
      const x = b.mesh.position.x, z = b.mesh.position.z, r = Math.hypot(x, z) || 1;
      const tx = -z / r, tz = x / r; // 반시계 접선
      const k = strength * Math.min(1.5, (0.25 / b.r) ** 0.8) * (0.6 + r / FLOOR_R);
      b.vx += (tx * 0.8 + (x / r) * 0.25) * k * dt;
      b.vz += (tz * 0.8 + (z / r) * 0.25) * k * dt;
      if (Math.random() < dt * 1.2 * strength) b.vy = Math.max(b.vy || 0, 1.2 + Math.random() * 1.8); // 붕 떠오름
    }
    galeSayT -= dt;
    if (galeSayT < 0) { galeSayT = 1.2; sfx.whoosh(0.6 + strength * 0.4); }
  }
  // 번개 기운이 회오리칠 때: 공간 곳곳에 내리치고, 몰랑이와 공 사이로 전기가 뻗침
  let zapT = 0;
  function stormStep(dt, strength) {
    zapT -= dt;
    if (zapT > 0) return;
    zapT = 0.09 + Math.random() * 0.22 * (1.2 - strength);
    // 모든 번개는 기운의 원점(몰랑이를 감싼 회오리 중심)으로 모여듦
    const core = new THREE.Vector3(pos.x, pos.y + 0.5, pos.z);
    if (Math.random() < 0.5) {
      // 하늘에서 회오리 중심으로 내리꽂힘
      const at = new THREE.Vector3(pos.x + (Math.random() - 0.5) * 0.3, 0, pos.z + (Math.random() - 0.5) * 0.3);
      zap('bolt', at);
      if (clock - lastFlash > 0.7) { flash = Math.min(0.16, flash + 0.12 * strength); lastFlash = clock; }
      sfx.zap(0.6 + Math.random() * 0.4);
      vShake = Math.max(vShake, 0.08 * strength);
    }
    // 공간 곳곳의 공에서 원점으로 전기가 빨려 듦 (멀리 있는 공은 가까운 공을 거쳐 이어짐)
    const near = env.balls.filter((b) => !b.falling && b.mesh.position.distanceTo(core) < 5.5).sort(() => Math.random() - 0.5).slice(0, 3);
    for (const b of near) {
      const bp = b.mesh.position.clone();
      // 전기가 너무 세게 통한 빈 공은 펑! 터져 버림 (캡슐 든 단단한 공은 안 터짐)
      if (!b.heavy && !b.held && Math.random() < 0.2 * strength) {
        zap('arc', bp, { to: core });
        if (damage(b, ATK.bolt)) { popBall(b, { noKick: true }); continue; }
      }
      const d = bp.distanceTo(core);
      // 중간에 가까운 공이 있으면 그 공을 거쳐서
      const hop = d > 2.4 && env.balls.find((o) => o !== b && !o.falling && o.mesh.position.distanceTo(core) < d - 0.8 && o.mesh.position.distanceTo(bp) < 2.2);
      if (hop) { const hp = hop.mesh.position.clone(); zap('arc', bp, { to: hp }); zap('arc', hp, { to: core }); hop.vy = Math.max(hop.vy || 0, 1.2); }
      else zap('arc', bp, { to: core });
      b.vy = Math.max(b.vy || 0, 1.2 + Math.random()); // 전기가 빠져나가며 공이 펄쩍
    }
    if (near.length) sfx.crackle(0.5);
  }
  // 불, 태양, 숲, 물, 달빛의 힘 (번개와 바람은 바로 위)
  const nature = createNature({
    scene, glowTex, tex: symbolTex, sfx, floorR: FLOOR_R, balls: () => env.balls, heft: () => heft(),
    burn: (b) => { b.vy = Math.max(b.vy || 0, 1.2); if (damage(b, ATK.fire)) popBall(b, { noKick: true }); },
    heal: (k) => { if (phase === 'play' && !down) gain(k); },
  });
  // 체력을 깎는 방해꾼: 규칙과 수치는 pests.js
  let pestKx = 0, pestKz = 0, pestEyes = 0;
  const pests = createPests({
    sfx, floorR: FLOOR_R, env: () => env, get pos() { return pos; }, hopY: () => hopY,
    say: (l) => say(l), tell: (l) => tell(l), hurt: (n) => hurt(n * lack().pain), damage: (o, d) => damage(o, d),
    free: () => phase === 'play' && !down && env.open < 1,
    hittable: () => !down && (['play', 'breakCube', 'jumpBreak', 'openCapsule'].includes(phase) || phase === 'useItem' && sitT === null),
    calm: () => ['doorScene', 'enter', 'timeUp'].includes(phase) || filled.length >= stage.need,
    napping: () => down, late: () => timeLeft < LIMIT * 0.4,
    umbrella: () => equipped === 'umbrella' || !!umbUp,
    ouch: (from) => { // 폴짝 놀라며 두어 걸음 밀려남
      const dx = pos.x - from.x, dz = pos.z - from.z, d = Math.hypot(dx, dz) || 1;
      pestKx = dx / d * 1.8; pestKz = dz / d * 1.8; pestEyes = 0.7; chara.poke(1.4); if (phase === 'play') hopV = Math.max(hopV, 2); sfx.bonk(0.9, 0.2);
    },
    quake: (x, z, r) => { for (const b of env.balls) { if (b.held || b.falling) continue; const dx = b.mesh.position.x - x, dz = b.mesh.position.z - z, d = Math.hypot(dx, dz); if (d < r && d > 1e-3) { const k = (r - d) * 1.6 * heft(); b.vx += dx / d * k; b.vz += dz / d * k; b.vy = Math.max(b.vy || 0, k * 0.8); } } },
    ring: (...a) => impactRing(...a), shards: (...a) => shardsAt(...a), sparkle: (...a) => sparkle(...a), coins: (p) => dropCoins(p, COINS.ball),
    bolt: (p) => zap('bolt', p), arc: (a, b) => zap('arc', a, { to: b }),
    model: (k) => { const g = fromTemplate(k, ['#ffffff'], () => 0); g.userData.kind = k; return g; },
    addProp: (kind, x, y, z, s) => {
      const m = makeProp(kind, kind === 'cactus' ? ['#7fb069', '#ff9bb0', '#f6d186'] : env.theme.colors, chara, Math.random, assets), u = m.userData;
      m.position.set(x, y, z); u.kind = kind; u.base = y; u.vis = 1; u.phase = Math.random() * 6; u.spin = new THREE.Vector3(); m.scale.setScalar(s * (kind === 'jelly' ? 1.1 : 1)); u.s0 = m.scale.x;
      if (u.grounded) clearBalls(x, z, propCol(m).r + 0.05);
      env.group.add(m); env.floaters.push(m); return m;
    },
    findSpot: (...a) => findSpot(...a), clearBalls: (...a) => clearBalls(...a), pushFromProps: (...a) => pushFromProps(...a), propR: (m) => propCol(m).r,
  });
  window.__dbg.pests = pests;
  // 길을 막는 장식물 부수기, 녹이기, 터뜨리기: 규칙은 obstacles.js
  const obst = createObstacles({
    sfx, floorR: FLOOR_R, env: () => env, say: (l) => say(l), damage: (...a) => damage(...a), col: (m) => propCol(m), push: (x, z, k) => magicPush(x, z, k),
    ring: (...a) => impactRing(...a), shards: (...a) => shardsAt(...a), puff: (...a) => puff(...a),
    water: (x, z, drops, wet, y = 0.4) => { // 물이 사방으로 튀고 웅덩이가 번졌다가 마름
      spawnWater(x, y, z); const s = surprises[surprises.length - 1]; s.t = 1.3; s.wet = wet;
      for (let i = 0; i < drops; i++) { const a = Math.random() * 6.28, sp = 0.6 + Math.random() * 2; waterDrop(s, x + Math.cos(a) * 0.15, y + Math.random() * 0.3, z + Math.sin(a) * 0.15, Math.cos(a) * sp, 2 + Math.random() * 2.5, Math.sin(a) * sp); }
    },
  });
  window.__dbg.obst = obst;
  // 장식물에 쓸 도구: 손에 든 레이저와 온풍기 먼저, 그다음 망치와 호미. 없으면 null (구경만)
  function propTool(m) {
    if (!m.userData.grounded || !obst.here(m)) return null;
    const ty = obst.type(m), can = { heater: ty === 'snow' && (ammo.heater ?? 0) > 0, laser: obst.soft(m) && (ammo.laser ?? 0) > 0 };
    if (can[equipped] && inv.includes(equipped)) return equipped;
    return chopTool() || ['heater', 'laser'].find((k) => can[k] && inv.includes(k)) || null;
  }
  // 망치질이 닿는 바로 앞의 장식물
  function propInFront() {
    let best = null, bd = 0.75;
    for (const m of solidProps()) { const dx = m.position.x - pos.x, dz = m.position.z - pos.z, d = Math.hypot(dx, dz) || 1e-3, gap = d - propCol(m).r; if (gap < bd && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d > 0.5 && obst.here(m)) { bd = gap; best = m; } }
    return best;
  }
  const chopProp = (m) => { tire(chopTool() === 'homi' ? TIRE.homi : TIRE.swing); sfx.thud(0.5); chara.poke(0.5); return obst.hit(m, chopTool() === 'homi' ? ATK.homi : ATK.hammer); };
  let aimProp = null; // 레이저와 온풍기를 이 장식물에 씀
  // 손에 든 도구로 방해꾼을 때림 (맨손이면 발로 뻥)
  const pestTool = () => (['hammer', 'homi', 'awl', 'bat'].includes(equipped) ? equipped : chopTool() || (inv.includes('awl') ? 'awl' : null));
  let fx = null; // 진행 중인 기운
  let fxSound = 0;
  window.__dbg.orb = orb;
  window.__dbg.hpBars = () => hpBars; window.__dbg.hit = (o, d) => damage(o, d);
  window.__dbg.sendBack = (o) => sendBack(o); window.__dbg.back = () => back;

  // ── 말풍선 (? 와 !)
  const bubble = (text) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.font = '900 96px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 14; g.strokeStyle = '#3a2a2e'; g.strokeText(text, 64, 70);
    g.fillStyle = '#ffffff'; g.fillText(text, 64, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false }));
    s.scale.setScalar(0.38);
    s.visible = false;
    s.renderOrder = 10;
    scene.add(s);
    return s;
  };
  const qMark = bubble('?');
  const exMark = bubble('!');

  // ── 카메라 (뒤쪽 위에서 따라감)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
  const CAM_OFFSET = new THREE.Vector3(0, 2.1, 4.4).multiplyScalar(1.4); // 문 전체가 온전히 들어오는 거리로 고정
  const camLook = new THREE.Vector3(0, 0.6, 0);
  camera.position.copy(CAM_OFFSET);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    chara.setResolution(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    camera.aspect = w / h;
    // 휴대폰 세로 화면에서는 시야를 넓혀서 주변이 보이게
    camera.fov = camera.aspect < 1 ? Math.min(38 + (1 - camera.aspect) * 34, 62) : 42; // 가로 화면(1024×768 기준): 문 위 기운 칸까지 기본 구도에 들어오게
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // ── 소리
  // 소리 켜기/끄기: 설정의 체크 상자와 배속 옆 버튼이 같은 값을 씀 (다음에 열어도 기억)
  const soundBox = document.querySelector('#sound'), soundQ = document.querySelector('#soundq');
  function setSound(on) {
    sfx.setMuted(!on); soundBox.checked = on; localStorage.setItem('mollang-sound', on ? '1' : '0');
    if (soundQ) { soundQ.textContent = on ? '🔊' : '🔇'; soundQ.setAttribute('aria-pressed', String(on)); soundQ.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기'); }
  }
  soundBox.addEventListener('change', (e) => { setSound(e.target.checked); sfx.unlock(); });
  if (soundQ) soundQ.addEventListener('click', (e) => { e.currentTarget.blur(); setSound(!soundBox.checked); sfx.unlock(); });
  setSound(localStorage.getItem('mollang-sound') !== '0');

  // ── 입력
  const keys = new Set();
  let lastInput = 0; // 마지막 키 입력 시각
  let clock = 0;
  // 문구는 두 가지 (Neo): say = 주인공이 하는 말(머리 위 말풍선), tell = 게임이 알려 주는 정보(화면 아래 안내).
  // 새 문구를 더할 때: 주인공의 느낌, 혼잣말, 소리는 say. 숫자, 얻은 것, 조작 방법은 tell이고 '~해요'로 씀
  const status = document.querySelector('#status'), speechEl = document.querySelector('#speech'), speechText = speechEl.querySelector('span');
  const readTime = (t) => Math.min(5200, 1700 + t.length * 95); // 읽을 시간 (밀리초)
  const speech = { until: 0, w: 0, h: 0, side: false };
  let statusUntil = 0;
  function say(t) {
    if (speechText.textContent !== t || !speechEl.classList.contains('on')) {
      speechText.textContent = t; speech.w = 0; // 크기는 다음 프레임에 다시 잼
      speechEl.classList.remove('on'); void speechEl.offsetWidth; speechEl.classList.add('on');
    }
    speech.until = performance.now() + readTime(t);
  }
  function tell(t) { status.textContent = t; status.classList.add('on'); statusUntil = performance.now() + readTime(t) + 1300; }
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['z', 'w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    keys.add(k);
    sfx.unlock();
    lastInput = clock; byHand = true;
    if (k === ' ' && phase === 'play') { chara.poke(1); sfx.thud(0.5); }
    if (k === 'r') drop();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  // 화면 버튼: X Y Z 축 표시(3D 툴처럼). 누른 채 끌면 회전, 두 손가락 벌리기/오므리기(PC는 휠)로 확대·축소, 떼면 원래 화면으로
  const peekBtn = document.querySelector('#peek');
  const gz = { on: false, az: 0, el: 0.5, dist: 8, center: new THREE.Vector3(), pts: new Map(), pinch0: 0, dist0: 8, cv: null };
  if (peekBtn) {
    peekBtn.textContent = '';
    peekBtn.setAttribute('aria-label', '누른 채 끌면 돌려 보기, 두 손가락으로 확대·축소');
    const cv = document.createElement('canvas'); cv.width = cv.height = 152;
    Object.assign(cv.style, { width: '100%', height: '100%', display: 'block', pointerEvents: 'none' });
    peekBtn.appendChild(cv); gz.cv = cv;
    const pinchLen = () => { const a = [...gz.pts.values()]; return a.length < 2 ? 0 : Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); };
    const start = (e) => {
      e.preventDefault(); sfx.unlock();
      if (!gz.on) {
        gz.on = true; peekBtn.classList.add('on');
        gz.center.copy(camLook);
        const d = camera.position.clone().sub(gz.center); gz.dist = d.length();
        gz.az = Math.atan2(d.x, d.z); gz.el = Math.asin(THREE.MathUtils.clamp(d.y / gz.dist, -1, 1));
      }
      gz.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gz.pts.size === 2) { gz.pinch0 = pinchLen(); gz.dist0 = gz.dist; }
    };
    peekBtn.addEventListener('pointerdown', (e) => { peekBtn.setPointerCapture && peekBtn.setPointerCapture(e.pointerId); start(e); });
    // 둘러보는 동안 다른 손가락은 화면 이동이 아니라 확대·축소에 씀
    canvas.addEventListener('pointerdown', (e) => { if (gz.on) { e.stopImmediatePropagation(); start(e); } }, true);
    window.addEventListener('pointermove', (e) => {
      const p = gz.pts.get(e.pointerId); if (!p || !gz.on) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (gz.pts.size >= 2) { const l = pinchLen(); if (gz.pinch0 > 0 && l > 0) gz.dist = THREE.MathUtils.clamp(gz.dist0 * gz.pinch0 / l, 2.5, 24); }
      else { gz.az -= dx * 0.012; gz.el = THREE.MathUtils.clamp(gz.el + dy * 0.008, 0.06, 1.48); }
    }, true);
    const end = (e) => {
      if (!gz.pts.delete(e.pointerId)) return;
      if (gz.pts.size === 1) { gz.pinch0 = 0; }
      if (gz.pts.size === 0) { gz.on = false; peekBtn.classList.remove('on'); }
    };
    window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
    window.addEventListener('wheel', (e) => { if (!gz.on) return; e.stopImmediatePropagation(); e.preventDefault(); gz.dist = THREE.MathUtils.clamp(gz.dist * Math.exp(e.deltaY * 0.0015), 2.5, 24); }, { passive: false });
  }
  // X Y Z 축 그림: 지금 카메라 방향대로 돌아감
  const gzAxes = [[new THREE.Vector3(1, 0, 0), '#ff6b7d', 'X'], [new THREE.Vector3(0, 1, 0), '#7ee08a', 'Y'], [new THREE.Vector3(0, 0, 1), '#6fa8ff', 'Z']];
  const gzQ = new THREE.Quaternion();
  function drawGizmo() {
    if (!gz.cv) return;
    const g = gz.cv.getContext('2d'), W = gz.cv.width, c = W / 2, R = W * 0.33;
    g.clearRect(0, 0, W, W);
    gzQ.copy(camera.quaternion).invert();
    const list = [];
    for (const [v, col, lab] of gzAxes) {
      const a = v.clone().applyQuaternion(gzQ), b = a.clone().negate();
      list.push({ p: a, col, lab, pos: true }, { p: b, col, lab, pos: false });
    }
    list.sort((u, v) => u.p.z - v.p.z);
    for (const it of list) {
      const x = c + it.p.x * R, y = c - it.p.y * R;
      if (it.pos) { g.strokeStyle = it.col; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(c, c); g.lineTo(x, y); g.stroke(); }
      g.fillStyle = it.pos ? it.col : it.col + '66';
      g.beginPath(); g.arc(x, y, it.pos ? 17 : 11, 0, Math.PI * 2); g.fill();
      if (it.pos) { g.fillStyle = '#1b1530'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(it.lab, x, y + 1); }
    }
  }
  // 마우스로 몰랑이 누르기: 꾹 눌리고 → 계속 누르면 밀리다가 → 꽈당 넘어짐
  let pressing = false, knocked = false, pressPart = 'body', hopY = 0, hopV = 0;
  // 누른 부위: 메시 이름으로 구분
  const partOf = (name) =>
    /^(hair|bang_|tuft|ear_|head_)/.test(name) ? 'head'
    : /^(face|eye|mouth|nose|blush)/.test(name) ? 'cheek'
    : /^(pocket|tummy|banana)/.test(name) ? 'tummy'
    : /_L(_mesh)?$/.test(name) && /^(hand|sleeve|arm)/.test(name) ? 'armL'
    : /^(hand|sleeve|arm)/.test(name) ? 'armR'
    : /^(leg_|pants)/.test(name) ? 'leg'
    : /^(chain|clasp|fabric_loop|split_ring)/.test(name) ? 'key'
    : /^tag/.test(name) ? 'tag'
    : 'body';
  // 마시멜로는 머리와 몸통이 한 덩어리씩이라, 정수리와 배는 누른 높이로 구분
  const partOfHit = (hit) => {
    const part = partOf(hit.object.name);
    if (hit.object.material.name !== 'Plush_marsh') return part;
    const y = hit.object.worldToLocal(hit.point.clone()).y;
    if (part === 'cheek' && y > 0.1) return 'head';
    if (part === 'body' && y < 0.02) return 'tummy';
    return part;
  };
  const PART_LINE = {
    head: '헤헤, 쓰담쓰담~', cheek: '앗, 볼은… 말랑~', tummy: '히히, 간지러워!', armL: '안녕~!', armR: '하이파이브!',
    leg: '앗, 발! 콩!', key: '대롱대롱~', tag: '택은 떼면 안 돼!', body: '꾹!',
  };
  const pushDir = new THREE.Vector3();
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function startPress(part = 'body') {
    if (phase !== 'play') return false;
    pressing = true; phase = 'pressed'; pt = 0; pressPart = part;
    pushDir.set(pos.x - camera.position.x, 0, pos.z - camera.position.z).normalize();
    if (part === 'body') { chara.poke(1.2); sfx.thud(0.45); }
    else { chara.poke(part === 'tummy' || part === 'leg' ? 0.8 : 0.4); sfx.part(part.startsWith('arm') ? 'arm' : part); }
    if (part === 'leg') hopV = 2.6;
    chara.setState('idle');
    say(PART_LINE[part]);
    lastInput = clock;
    if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
    return true;
  }
  function endPress() { pressing = false; }
  // ── 확대·축소: 마우스 휠, 트랙패드(두 손가락 스크롤·벌리기), 화면을 두 손가락으로 벌리기/오므리기
  let userZoom = THREE.MathUtils.clamp(Number(localStorage.getItem("mollang-zoom")) || 1, 0.6, 2.2);
  const setZoom = (z) => { userZoom = THREE.MathUtils.clamp(z, 0.6, 2.2); localStorage.setItem('mollang-zoom', userZoom.toFixed(3)); };
  window.__dbg.zoom = (z) => { if (z != null) setZoom(z); return userZoom; };
  canvas.addEventListener('wheel', (e) => {
    if (gz.on) return;
    e.preventDefault();
    const k = e.ctrlKey ? 0.01 : 0.0015; // 트랙패드 벌리기는 ctrl+휠로 들어옴
    setZoom(userZoom * Math.exp(e.deltaY * k));
  }, { passive: false });
  const touches = new Map(); let pinch0 = 0, zoom0 = 1;
  const pinchLen2 = () => { const a = [...touches.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); };
  canvas.addEventListener('pointerdown', (e) => {
    if (gz.on || e.pointerType === 'mouse') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { pinch0 = pinchLen2(); zoom0 = userZoom; endPress(); e.stopImmediatePropagation(); } // 두 번째 손가락: 톡으로 치지 않음
  }, true);
  canvas.addEventListener('pointermove', (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && pinch0 > 0) { setZoom(zoom0 * pinch0 / Math.max(20, pinchLen2())); e.stopImmediatePropagation(); }
  }, true);
  const tEnd = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0; };
  canvas.addEventListener('pointerup', tEnd, true); canvas.addEventListener('pointercancel', tEnd, true);
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(chara.pickables(), false)[0];
    if (hit && startPress(partOfHit(hit))) {
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (!hit) tapWorld();
  });
  // 공간을 톡: 공, 물건, 기운, 문, 바닥 순으로 찾아서 그쪽으로 감
  function rootOf(o, list) { while (o && !list.includes(o)) o = o.parent; return o; }
  function tapWorld() {
    if (phase !== 'play' || !env) return;
    const ballMeshes = env.balls.map((b) => b.mesh);
    const cubeGroups = env.cubes.filter((c) => !c.broken).map((c) => c.g);
    const capGroups = env.capsules.filter((c) => !c.opened && !c.inBall && !c.away && !c.falling).map((c) => c.g);
    const itemGroups = floorItems.map((f) => f.m);
    const pestGroups = pests.groups();
    const cands = [...pestGroups, ...itemGroups, ...capGroups, ...cubeGroups, ...ballMeshes, ...env.floaters, env.door];
    const h = ray.intersectObjects(cands, true).find((x) => !x.object.userData.isOutline || true);
    let g = null;
    if (h) {
      const r = rootOf(h.object, cands);
      if (pestGroups.includes(r) || r.userData.pest) g = { kind: 'pest', pest: pests.pestOf(r) };
      else if (itemGroups.includes(r)) g = { kind: 'item', it: floorItems.find((f) => f.m === r) };
      else if (capGroups.includes(r)) g = { kind: 'capsule', cap: env.capsules.find((c) => c.g === r) };
      else if (cubeGroups.includes(r)) g = { kind: 'cube', cube: env.cubes.find((c) => c.g === r) };
      else if (ballMeshes.includes(r)) g = { kind: 'ball', ball: env.balls[ballMeshes.indexOf(r)] };
      else if (r === env.door) g = { kind: 'door' };
      else if (r === orb) g = { kind: 'orb' };
      else if (r) g = { kind: 'prop', obj: r, name: r.userData.kind };
    }
    if (!g) {
      const pt3 = new THREE.Vector3();
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pt3)) return;
      const rr = Math.hypot(pt3.x, pt3.z), maxR = FLOOR_R - 0.5;
      if (rr > maxR) pt3.multiplyScalar(maxR / rr);
      g = { kind: 'floor', x: pt3.x, z: pt3.z };
    }
    wish = null; // 다른 곳을 누르면 기다리던 마법은 그만둠
    setGoal(g);
  }
  const tapMark = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.18, 32),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
  tapMark.rotation.x = -Math.PI / 2;
  let tapMarkT = 9;
  let goal = null, ballAct = 0, propTold = false;
  const PROP_LINE = {
    box: '선물상자네? 뭐가 들었을까', ico: '반짝반짝 보석이다!', octa: '반짝이는 수정 조각이네', torus: '도넛…? 맛있겠다', pyramid: '계단 모양 피라미드네',
    sphere: '고리 달린 행성이야!', crystal: '수정이 반짝반짝 빛나…', star: '별이 날 보고 웃고 있어!', cloud: '푹신한 구름이다~',
    cactus: '선인장! 만지면 따끔하겠지?', tree: '나무다~ 그늘이 시원해', mushroom: '버섯이 날 보고 웃네?', coral: '산호가 살랑살랑',
    stonebridge: '작은 돌다리네. 건너 볼까?', paperlamp: '종이 등이 은은해', lotus: '연꽃이 활짝 피었어!', frog: '개구리 돌상이다. 개굴?', spire: '뾰족뾰족한 바위야', rod: '번개를 부르는 막대인가 봐', snag: '번개 맞은 나무네…', log: '통나무다! 앉아 보고 싶어', acorn: '커다란 도토리! 귀여워', stalactite: '거꾸로 자라는 돌이야', cart: '수정이 가득 실린 수레다!',
    palm: '야자수다! 시원한 그늘', vine: '덩굴이 빙글빙글 감겼어', bigflower: '꽃이 날 보고 웃네?', icepillar: '얼음 기둥이야. 차가워!', penguin: '펭귄 친구 안녕!', igloo: '얼음집이다. 똑똑, 누구 있어요?', lavapool: '앗 뜨거워! 용암이 부글부글', smokerock: '바위에서 연기가 나…', tub: '따끈따끈 온천이다~', bucket: '나무 물통에 수건까지!', stonelamp: '돌등에 불이 켜졌어',
    bentpalm: '바람에 휘어 버렸네', shell: '조개 안녕! 바다 소리가 들려', lighthouse: '등대가 길을 비춰 줘', deer: '순록이다! 코가 반짝여', icearch: '얼음으로 만든 문이네', planet: '고리가 있는 별이다!', rocket: '로켓이다! 타 볼까?', flag: '누가 꽂아 둔 깃발이지?', wall: '튼튼한 성벽이야', flagtower: '깃발이 펄럭이는 탑이다!',
    candy: '사탕이다! 달콤해 보여', lolli: '막대사탕! 빙글빙글 무늬', snowman: '눈사람 친구 안녕!', pine: '전나무에 눈이 소복소복',
    jelly: '해파리가 둥실둥실…',
  };
  const FLOOR_LINES = ['뭐할까?', '여긴 뭐가 있으려나…', '도착! 이제 뭐하지?', '흐음… 여기도 신기하다'];
  function goalPoint() {
    if (!goal) return null;
    if (goal.kind === 'floor') return [goal.x, goal.z, 0.08];
    if (goal.kind === 'ball') {
      const b = goal.ball, bp = b.mesh.position;
      if (goal.sp && Math.hypot(goal.sp.bx - bp.x, goal.sp.bz - bp.z) < 0.5) return [goal.sp.x, goal.sp.z, goal.sp.rad ?? 0.3];
      if (b.cap) {
        // 캡슐 든 공을 찌를 땐 화면 쪽 비스듬한 자리에 서서 찌름 (공 뒤에 가려 찌르는 모습이 안 보이지 않게)
        let nx = camera.position.x - bp.x, nz = camera.position.z - bp.z; const n = Math.hypot(nx, nz) || 1; nx /= n; nz /= n;
        const side = Math.sign((pos.x - bp.x) * nz - (pos.z - bp.z) * nx) || 1, a = 0.85 * side;
        const rx = nx * Math.cos(a) - nz * Math.sin(a), rz = nx * Math.sin(a) + nz * Math.cos(a), R = b.r + 0.3;
        let x = bp.x + rx * R, z = bp.z + rz * R; const rr = Math.hypot(x, z); if (rr > FLOOR_R - 0.4) { x *= (FLOOR_R - 0.4) / rr; z *= (FLOOR_R - 0.4) / rr; }
        if (solidProps().some((m) => Math.hypot(m.position.x - x, m.position.z - z) < propCol(m).r + 0.3)) { const at = standAt(b, bp, R); if (at) { x = at.x; z = at.z; } } // 장식물에 막힌 자리면 닿을 수 있는 자리로
        goal.sp = { x, z, bx: bp.x, bz: bp.z }; // 자리는 한 번 정하면 공이 크게 움직이기 전까진 그대로
        return [x, z, 0.3];
      }
      return [bp.x, bp.z, b.r + 0.32];
    }
    if (goal.kind === 'pest') { const o = goal.pest, p = (o.mesh || o.m).position; return [p.x, p.z, o.kind === 'storm' ? 1.2 : o.kind === 'jelly' ? 0.95 : 0.78]; }
    if (goal.kind === 'orb') return [orb.position.x, orb.position.z, 0.0];
    if (goal.kind === 'cube') return [goal.cube.g.position.x, goal.cube.g.position.z, goal.cube.float ? 0.3 : 0.55];
    if (goal.kind === 'capsule' || goal.kind === 'item') { const o = goal.cap || goal.it, at = standAt(o, (o.g || o.m).position, goal.cap ? 0.45 : 0.3); if (at) return [at.x, at.z, 0.12]; }
    if (goal.kind === 'capsule') return [goal.cap.g.position.x, goal.cap.g.position.z, 0.45];
    if (goal.kind === 'item') return [goal.it.m.position.x, goal.it.m.position.z, 0.3];
    if (goal.kind === 'door') {
      const dp = env.door.position, n = Math.hypot(dp.x, dp.z);
      return [dp.x - (dp.x / n) * 1.2, dp.z - (dp.z / n) * 1.2, 0.1];
    }
    const o = goal.obj.position;
    return [o.x, o.z, goal.obj.userData.grounded ? propCol(goal.obj).r + (goal.tool === 'laser' ? 1.8 : goal.tool === 'heater' ? 1.1 : 0.45) : 0.5];
  }
  function setGoal(g) {
    goal = { ...g, stage: 'look', t: 0 }; if (g.kind === 'prop') goal.tool = propTool(g.obj);
    const [x, z] = goalPoint();
    gaze({ x, z }, 0.7);
    tapMark.position.set(g.kind === 'floor' ? g.x : x, 0.02, g.kind === 'floor' ? g.z : z);
    tapMarkT = 0;
    if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
    lastInput = clock; byHand = true;
    if (g.kind === 'floor') say('저기…?');
    else if (g.kind === 'ball') say('공이다!');
    else if (g.kind === 'pest') say(g.pest.kind === 'storm' ? '저 심술쟁이 구름!' : g.pest.kind === 'jelly' ? '저리 가, 해파리!' : '밤송이 녀석!');
    else if (g.kind === 'prop') say(!goal.tool ? '어? 저건…' : goal.tool === 'heater' ? '따뜻하게 녹여 볼까?' : goal.tool === 'laser' ? '레이저로 치워 볼까?' : '길을 막고 있네. 치워 볼까?');
    else if (g.kind === 'orb') say(`${orbEnergy.name}이다!`);
    else if (g.kind === 'cube') say(g.cube.seen ? `${g.cube.label}!` : '저 무늬 상자는…?');
    else if (g.kind === 'capsule') say('가챠 캡슐이다!');
    else if (g.kind === 'item') { const n = ITEMS[g.it.k].name; say(`${n}${(n.charCodeAt(n.length - 1) - 0xac00) % 28 ? '이' : ''}다!`); }
    else if (g.kind === 'door') say(env.open >= 1 ? '문이다!' : '문이네…?');
    chara.poke(0.3);
  }
  const release = () => { endPress(); canvas.style.cursor = ''; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointermove', (e) => {
    if (pressing) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    canvas.style.cursor = phase === 'play' && ray.intersectObjects(chara.pickables(), false).length ? 'grab' : '';
  });
  window.addEventListener('blur', () => keys.clear());
  document.querySelector('#stepped').addEventListener('change', (e) => (chara.state.stepped = e.target.checked));
  document.querySelector('#again').addEventListener('click', (e) => { e.currentTarget.blur(); drop(); });
  document.querySelector('#restart').addEventListener('click', (e) => { e.currentTarget.blur(); level = 0; setLives(LIVES); forgetVitals(); drop(); });

  // ── 연출 상태
  const pos = new THREE.Vector3();
  window.__dbg.pos = pos;
  window.__dbg.env = () => env;
  window.__dbg.setLevel = (n) => { level = n; drop(); };
  let vy = 0, yaw = 0, phase = 'fall', pt = 0, autoMode = false;
  let stuckX = 0, stuckZ = 0, stuckT = 0, unstickUntil = -1, unstickSide = 1;
  // 진행: 공간 번호(저장됨), 채운 기운, 문
  const SAVE_KEY = 'mollang-level';
  let level = Number(localStorage.getItem(SAVE_KEY) || 0) || 0;
  let filled = [], spawned = 0, order = ENERGIES, doorOpening = false, openAt = -1;
  const holesEl = document.querySelector('#holes');
  // ── 제한 시간과 라이프 (Neo): 시간 안에 못 깨면 라이프가 하나 줄고 같은 단계를 다시, 세 개를 다 잃으면 1단계부터.
  // 레벨, 꾸미기, 금화, 가방, 마법 조각은 언제나 그대로 남음
  const LIVES = 3, LIFE_KEY = 'mollang-lives', HURRY = 30; // HURRY: 시계가 빨개지는 남은 초
  const savedLives = Number(localStorage.getItem(LIFE_KEY));
  let lives = Number.isInteger(savedLives) && savedLives >= 1 && savedLives <= LIVES ? savedLives : LIVES;
  let timeLeft = 0, ticking = false; // ticking: 조작을 시작한 뒤부터 흐름
  const livesEl = document.querySelector('#lives'), clockEl = livesEl.querySelector('b');
  function setLives(n) {
    lives = n; localStorage.setItem(LIFE_KEY, String(n || LIVES)); // 다 잃은 순간 창을 닫아도 다음엔 세 개로 시작
    [...livesEl.querySelectorAll('svg')].forEach((h, i) => h.classList.toggle('off', i >= n));
    livesEl.setAttribute('aria-label', `라이프 ${n}개`);
  }
  setLives(lives);
  const clockText = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  function drawClock(t) {
    const C = env.clockSign, sec = Math.ceil(timeLeft), hurry = sec <= HURRY && filled.length < stage.need;
    const key = sec + (hurry ? '!' : '');
    if (C.shown !== key) {
      C.shown = key;
      const g = C.cv.getContext('2d'), W = C.cv.width, H = C.cv.height, k = Math.min(1, timeLeft / LIMIT), ink = hurry ? '#ff6b7d' : '#ffe9b0';
      g.clearRect(0, 0, W, H); g.fillStyle = '#1a1426'; g.beginPath(); g.roundRect(0, 0, W, H, 32); g.fill();
      g.fillStyle = ink; g.font = '900 96px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(clockText(sec), W / 2, 60);
      g.fillStyle = '#4a4176'; g.beginPath(); g.roundRect(36, 114, W - 72, 14, 7); g.fill();
      if (k > 0) { g.fillStyle = ink; g.beginPath(); g.roundRect(36, 114, Math.max(14, (W - 72) * k), 14, 7); g.fill(); }
      C.tex.needsUpdate = true;
      clockEl.textContent = clockText(sec); livesEl.classList.toggle('hurry', hurry);
    }
    C.face.scale.setScalar(hurry && ticking ? 1 + 0.05 * Math.max(0, Math.cos(t * Math.PI * 2)) : 1);
  }
  // 문 위 시계가 화면 밖이거나 버튼에 가려지면 라이프 옆에 남은 시간을 대신 보여 줌
  const CLOCK_COVER = ['#stage', '#lives', '#giftbar', '#purse', '#gauges', '#side'].map((q) => document.querySelector(q));
  let clockLook = 0;
  function watchClock(dt) {
    clockLook -= dt; if (clockLook > 0) return; clockLook = 0.2;
    const v = canvas.getBoundingClientRect(), g = env.clockSign.g, p = new THREE.Vector3();
    let l = Infinity, r = -Infinity, top = Infinity, b = -Infinity, back = false;
    for (const x of [-0.3, 0.3]) for (const y of [-0.4, 0.4]) { // 숫자가 있는 자리만
      g.localToWorld(p.set(x * CLOCK.w, CLOCK.y + y * CLOCK.h, 0)).project(camera); back ||= p.z > 1;
      const sx = v.left + (p.x + 1) / 2 * v.width, sy = v.top + (1 - p.y) / 2 * v.height;
      l = Math.min(l, sx); r = Math.max(r, sx); top = Math.min(top, sy); b = Math.max(b, sy);
    }
    const seen = !back && l >= v.left && r <= v.right && top >= v.top && b <= v.bottom
      && !CLOCK_COVER.some((el) => { const c = el.getBoundingClientRect(); return c.left < r && c.right > l && c.top < b && c.bottom > top; });
    livesEl.classList.toggle('timed', !seen);
  }
  // 깨진 상자의 기운이 아직 몸에 들어오는 중이면 끝까지 받고 나서 판정 (마지막 기운을 아슬아슬하게 깨면 성공)
  const energyComing = () => !!(spill || fxPending || spillQueue.length);
  function updateClock(dt, t) {
    updateClimate(dt);
    if (ticking && filled.length < stage.need && phase !== 'timeUp' && !window.__dbg.noTime) {
      const before = Math.ceil(timeLeft); timeLeft = Math.max(0, timeLeft - dt); const now = Math.ceil(timeLeft);
      if (now !== before && now <= HURRY && now > 0) {
        if (now === HURRY) { livesEl.classList.add('hurry'); if (phase === 'play') { tell(`${HURRY}초 남았어요`); say('서두르자!'); }; }
        sfx.tick(now <= 10);
      }
    }
    drawClock(t);
  }
  // why: 'time' 시간이 다 됨, 'fall' 체력이 모자란 채로 밖으로 떨어짐
  let lifeWhy = 'time';
  function loseLife(why) {
    lifeWhy = why; dropHeld(); goal = null; sitT = null; if (why !== 'fall') standUp(); kbX = kbZ = 0; awlSpree = 0; scare = null; ex.press = 0;
    if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
    forgetVitals(); phase = 'timeUp'; pt = 0; ticking = false; exMark.visible = qMark.visible = false; chara.setState('idle');
    setLives(lives - 1); tries.lost++; localStorage.setItem(TRIES_KEY, JSON.stringify(tries));
    if (!lives) localStorage.setItem(SAVE_KEY, '0');
    livesEl.classList.remove('lose'); void livesEl.offsetWidth; livesEl.classList.add('lose');
    sfx.timeUp(); chara.poke(1); if (why === 'fall') say('더는 못 버티겠어…'); else { tell('시간이 다 됐어요'); say('앗, 벌써…?'); }
    showBanner(lives ? `${why === 'fall' ? '체력이 바닥났어!' : '시간 끝!'}\n라이프가 ${lives}개 남았어\n${level + 1}단계를 다시 해 보자` : '라이프를 다 썼어!\n레벨, 꾸미기, 금화는 그대로 있어\n1단계부터 다시 가 보자');
  }
  // 고개를 푹 숙이고 있다가 화면이 하얘지고, 다시 공간으로 떨어짐
  function timeUpStep(dt) {
    const k = Math.min(pt / 0.4, 1);
    if (lifeWhy === 'fall') lieFlat(1, 1);
    else { ex.headTilt = 0; ex.tilt = 0.16 * k; ex.press = 0.22 * k; ex.eyes = 1 - 0.75 * k; ex.headYaw = Math.sin(pt * 5) * 0.18 * k * Math.exp(-pt * 0.6); }
    if (pt > 2.8) fadeEl.classList.add('on');
    if (pt > 3.8) { standUp(); if (!lives) { level = 0; setLives(LIVES); } fallIn(); }
  }
  // ── 공간 선물: 기운 상자를 직접 깰수록 별이 늘고, 별이 많을수록 귀한 꾸미기가 나옴
  let byHand = false; // 마지막으로 움직이게 한 것이 사람인지 (자동 진행이 켜지면 false)
  let handCount = 0, gift = null, cardUntil = 0;
  const giftBar = document.querySelector('#giftbar'), closetBtn = document.querySelector('#closetq'), giftCard = document.querySelector('#giftcard');
  // 0개에서 시작: 처음 직접 깨면 1개, 절반이면 2개, 80%면 3개. 0개여도 기본 선물은 나옴
  const giftStars = () => (handCount > 0 ? 1 : 0) + (handCount >= Math.ceil(stage.need / 2) ? 1 : 0) + (handCount >= Math.ceil(stage.need * 0.8) ? 1 : 0);
  function drawStars() {
    const n = giftStars();
    [...giftBar.querySelectorAll('.star')].forEach((s, i) => s.classList.toggle('on', i < n));
    giftBar.setAttribute('aria-label', `이 공간의 선물 별 ${n}개. 상자를 직접 깨면 늘어나요`);
  }
  function addHand() {
    const before = giftStars(); handCount++; drawStars();
    if (giftStars() > before) { giftBar.classList.remove('up'); void giftBar.offsetWidth; giftBar.classList.add('up'); sfx.part('key'); }
  }
  giftBar.addEventListener('click', (e) => { e.currentTarget.blur(); tell(giftStars() < 3 ? '상자를 직접 깨면 선물 별이 늘어나요' : '별 3개! 귀한 선물이 나와요'); });
  function giftBox() {
    const g = new THREE.Group();
    g.add(assets.prop('box', ['#ff8fb0', '#fff0c9', '#ffd84d'], () => 0));
    // 모델 크기와 상관없이 몰랑이 머리만 하게, 바닥에 놓이게
    const b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3()), k = 0.5 / Math.max(s.x, s.y, s.z);
    g.children[0].scale.multiplyScalar(k); g.children[0].position.y -= b.min.y * k;
    return g;
  }
  // 문이 열리면 선물이 통통 튀어나와 몰랑이 앞에서 펑 열림. GIFT 는 문 장면이 시작된 뒤의 시각(초)
  const GIFT = { out: 1.5, land: 2.4, open: 3.3, end: 5.4 };
  function giftStep(dt) {
    const dp = env.door.position;
    if (!gift && pt > GIFT.out) {
      const back = new THREE.Vector3(pos.x - dp.x, 0, pos.z - dp.z); if (back.length() < 0.5) back.set(0, 0, 1); back.normalize();
      // 화면 쪽 앞에 내려앉아서 몰랑이가 화면을 보고 열게 함
      const to = new THREE.Vector3(pos.x, 0, pos.z).addScaledVector(back, 0.85).add(new THREE.Vector3(back.z * 0.3, 0, -back.x * 0.3));
      gift = { g: giftBox(), from: new THREE.Vector3(dp.x * 0.93, 0.5, dp.z * 0.93), to, back, item: closet.award(giftStars()), done: false };
      env.group.add(gift.g); sfx.toss(); say('문에서 뭔가 나온다!');
    }
    if (!gift || gift.done) return;
    if (pt < GIFT.land) {
      const k = (pt - GIFT.out) / (GIFT.land - GIFT.out);
      gift.g.position.lerpVectors(gift.from, gift.to, k).setY(gift.from.y * (1 - k) + Math.sin(k * Math.PI) * 1.9);
      gift.g.rotation.y = k * 6.28;
    } else if (pt < GIFT.open) {
      if (pt - dt < GIFT.land) { sfx.thud(0.6); chara.poke(0.6); say('선물이다!'); }
      const u = pt - GIFT.land, w = Math.sin(u * 26) * 0.12 * Math.min(1, u * 2);
      gift.g.position.copy(gift.to).setY(Math.abs(Math.sin(u * 9)) * 0.16 * Math.exp(-u * 3)); gift.g.rotation.set(0, 0, w);
      gift.g.scale.set(1 + Math.abs(w), 1 - Math.abs(w), 1 + Math.abs(w));
    } else {
      gift.done = true; gift.g.visible = false;
      spawnConfetti(gift.to.x, gift.to.z); sfx.fill(4, 'star'); sfx.pop(0.3);
      closet.refresh(); chara.poke(1.2); chara.setState('wave');
      const it = gift.item;
      say(!it ? '꾸미기를 전부 모았어!' : it.held ? '가방이 꽉 찼네… 가게에 맡겨 두자!' : it.auto ? `${eul(it.name)} 입었다! 어때?` : `우와, ${it.name}!`);
      showGiftCard(it);
    }
  }
  function showGiftCard(it) {
    const pic = giftCard.querySelector('.pic'), name = giftCard.querySelector('.name'), sub = giftCard.querySelector('.sub'), btn = giftCard.querySelector('.wear');
    pic.replaceChildren(); giftCard.className = it ? `r${it.rare}` : '';
    if (it) { pic.append(closet.picture(it.id, renderer, chara)); giftCard.dataset.id = it.id; } else pic.textContent = '🎉';
    name.textContent = it ? it.name : '전부 모았어요!';
    sub.textContent = it ? `${RARITY[it.rare]} ${SLOTS.find((s) => s.id === it.slot).name} · 체력 +${it.hp} 공격력 +${it.atk} 방어력 +${it.def}${it.id === RAIN.coat ? ' · 비를 막아 줘요' : ''} · ${closet.save.owned.length}/${closet.list.length}` : '가방에서 마음껏 골라 입어요';
    if (it?.held) {
      name.textContent = '가방이 꽉 찼어요!'; giftCard.classList.add('full');
      const n = closet.save.held.length;
      sub.textContent = `${it.name}, 자리가 없어 가게에 맡겼어요${n > 1 ? ` (모두 ${n}개)` : ''}. 더 큰 가방을 사면 들어와요`;
      closetBtn.classList.remove('hop'); void closetBtn.offsetWidth; closetBtn.classList.add('hop'); sfx.part('tag');
    }
    giftCard.querySelector('.look').hidden = !it?.held;
    giftCard.querySelector('.go').textContent = it?.held ? '가방 가게' : '가방';
    btn.hidden = !it || it.held || closet.wearing(it.id);
    giftCard.dataset.shop = it?.held ? '1' : '';
    bannerEl.classList.remove('show'); // 글자가 카드와 겹치지 않게
    giftCard.hidden = false; cardUntil = performance.now() + 7000;
  }
  giftCard.querySelector('.wear').addEventListener('click', () => { closet.wear(giftCard.dataset.id); chara.poke(0.8); sfx.part('tummy'); giftCard.hidden = true; });
  giftCard.querySelector('.look').addEventListener('click', () => { giftCard.hidden = true; closetScreen.show(clock, 'all'); });
  // 마법서 조각을 배움. 가방이 꽉 차서 꾸미기 하나가 가게로 갔으면 바로 알림
  function learnMagic(k) {
    const moved = closet.learn(k);
    if (moved) { showGiftCard({ ...moved, held: true }); setTimeout(() => tell('가방이 꽉 차서 가게에 맡겼어요'), 1600); }
  }
  giftCard.querySelector('.go').addEventListener('click', () => { const id = giftCard.dataset.id; giftCard.hidden = true; closetScreen.show(clock, giftCard.dataset.shop ? 'bag' : closet.list.find((it) => it.id === id)?.slot); });
  // ── 금화: 공이 터지거나 상자가 깨지면 튀어나와 바닥에 깔렸다가, 자석에 끌리듯 화면의 금화 칸으로 빨려 들어감
  // 지갑에는 바로 저장되고, 화면의 숫자는 금화가 칸에 닿을 때마다 올라감
  const purse = document.querySelector('#purse'), purseN = purse.querySelector('b');
  const coinGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.026, 20).rotateX(Math.PI / 2);
  const COIN_FLOOR = [new THREE.MeshToonMaterial({ color: '#ffd23f', emissive: '#b87c00' }), new THREE.MeshBasicMaterial({ color: '#3a2a2e', side: THREE.BackSide })];
  const coinsOut = []; // 아직 금화 칸에 닿지 않은 것. n: 이 하나가 뜻하는 금화 수
  // 날아가는 모습은 화면 맨 위 캔버스에 그림: 빛 꼬리, 점점 커지는 금화, 칸에 닿을 때 반짝
  const COIN_TIME = 0.9, fxEl = document.querySelector('#coinfx'), pen = fxEl.getContext('2d'), purseIcon = purse.querySelector('svg'), gainEl = purse.querySelector('.gain');
  const coinPops = [], coinV = new THREE.Vector3();
  let fxOn = false, tally = 0, gainUntil = 0; // tally: 이번에 이어서 모은 수
  function toScreen(p, v) { coinV.copy(p).project(camera); return { x: (coinV.x + 1) / 2 * v.width, y: (1 - coinV.y) / 2 * v.height }; }
  // 제자리에서 둥실 떠올랐다가 휘어지며 점점 빠르게 칸으로
  function coinPath(c, u, to) {
    const lift = Math.min(1, u / 0.3), k = Math.max(0, (u - 0.18) / 0.82) ** 2.2, x0 = c.at.x, y0 = c.at.y - 46 * lift * (2 - lift);
    const cx = x0 + (to.x - x0) * 0.25 + c.bend, cy = Math.min(y0, to.y) + Math.abs(y0 - to.y) * 0.35, q = 1 - k;
    return { x: q * q * x0 + 2 * q * k * cx + k * k * to.x, y: q * q * y0 + 2 * q * k * cy + k * k * to.y };
  }
  function drawCoin(c, u, to) {
    const big = Math.max(c.r0, 15), r = (c.r0 + (big - c.r0) * Math.min(1, u / 0.25)) * (1 - 0.25 * Math.max(0, u - 0.8) / 0.2), at = coinPath(c, u, to);
    pen.lineCap = 'round';
    const tail = []; for (let n = 0; n <= 9; n++) tail.push(coinPath(c, Math.max(0, u - n * 0.02), to));
    for (const [col, wide] of [['#b8480055', 1.9], ['#ff9d1fcc', 1.35], ['#fff2a8', 0.6]]) for (let n = 9; n > 0; n--) {
      if (Math.hypot(tail[n].x - at.x, tail[n].y - at.y) < r * 0.6) continue;
      pen.strokeStyle = col; pen.lineWidth = Math.max(0.5, r * wide * (1 - n / 10));
      pen.beginPath(); pen.moveTo(tail[n].x, tail[n].y); pen.lineTo(tail[n - 1].x, tail[n - 1].y); pen.stroke();
    }
    const g = pen.createRadialGradient(at.x, at.y, r * 0.8, at.x, at.y, r * 2.1); g.addColorStop(0, '#ffe066cc'); g.addColorStop(1, '#ffb52e00');
    pen.fillStyle = g; pen.beginPath(); pen.arc(at.x, at.y, r * 2.1, 0, 7); pen.fill();
    const turn = Math.cos(c.fly * 13 + c.bend), w = 0.32 + 0.68 * Math.abs(turn); // 빙글빙글: 폭만 좁아졌다 넓어짐
    pen.save(); pen.translate(at.x, at.y); pen.scale(w, 1);
    pen.fillStyle = '#3a2a2e'; pen.beginPath(); pen.arc(0, 0, r + 2.5, 0, 7); pen.fill();
    pen.fillStyle = '#fff0a0'; pen.beginPath(); pen.arc(0, 0, r, 0, 7); pen.fill();
    pen.fillStyle = '#ffc52b'; pen.beginPath(); pen.arc(0, 0, r * 0.82, 0, 7); pen.fill();
    pen.fillStyle = '#d07d12'; starPath(r * 0.52); pen.fill();
    pen.restore();
  }
  function starPath(R) { pen.beginPath(); for (let n = 0; n < 10; n++) { const a = n * Math.PI / 5 - Math.PI / 2, d = n % 2 ? R * 0.48 : R; pen.lineTo(Math.cos(a) * d, Math.sin(a) * d); } pen.closePath(); }
  function drawPop(s, to) {
    const e = 1 - (1 - s.t) ** 2, fade = 1 - s.t;
    pen.save(); pen.translate(to.x, to.y); pen.globalAlpha = fade;
    pen.lineWidth = 5 * fade + 1; pen.strokeStyle = '#ffb52e'; pen.beginPath(); pen.arc(0, 0, 12 + 26 * e, 0, 7); pen.stroke();
    pen.lineCap = 'round'; pen.strokeStyle = '#fff2a8'; pen.lineWidth = 3;
    for (let n = 0; n < 6; n++) { const a = s.a + n * Math.PI / 3, x = Math.cos(a), y = Math.sin(a); pen.beginPath(); pen.moveTo(x * (14 + 20 * e), y * (14 + 20 * e)); pen.lineTo(x * (18 + 30 * e), y * (18 + 30 * e)); pen.stroke(); }
    pen.restore();
  }
  let coinDing = 0;
  const drawPurse = () => {
    const n = closet.bags.coins - coinsOut.reduce((sum, c) => sum + c.n, 0);
    purseN.textContent = n.toLocaleString('ko-KR'); purse.setAttribute('aria-label', `금화 ${n}개, 가방 가게 열기`); purse.classList.toggle('fresh', closet.bags.canGrow || closet.bags.goodsNew); purse.dataset.n = '!';
  };
  function dropCoins(at, n, xp = true) {
    closet.bags.earn(n); if (xp) gainXp(byHand ? n * HAND_XP : n);
    const show = Math.min(n, Math.max(1, 90 - coinsOut.length));
    for (let i = 0; i < show; i++) {
      const m = new THREE.Mesh(coinGeo, COIN_FLOOR[0]), edge = new THREE.Mesh(coinGeo, COIN_FLOOR[1]); edge.scale.setScalar(1.24); m.add(edge);
      m.position.copy(at); m.position.y = Math.max(0.15, at.y);
      const a = (i + Math.random()) / show * Math.PI * 2, sp = 0.6 + Math.random() * 1.1;
      env.group.add(m);
      coinsOut.push({ m, n: i ? 1 : n - show + 1, vx: Math.cos(a) * sp, vy: 2.4 + Math.random() * 1.6, vz: Math.sin(a) * sp, spin: 7 + Math.random() * 8, rest: -1, wait: 0.8 + i * 0.09 + Math.random() * 0.05, fly: -1, at: null, r0: 8, bend: (Math.random() - 0.5) * 90 });
    }
    drawPurse();
  }
  function updateCoins(dt) {
    coinDing -= dt;
    gainUntil -= dt;
    if (!coinsOut.length && !coinPops.length && gainUntil <= 0) {
      if (fxOn) { fxOn = false; pen.clearRect(0, 0, fxEl.width, fxEl.height); tally = 0; gainEl.classList.remove('on'); purse.classList.remove('gather'); }
      return;
    }
    fxOn = true;
    let got = false, moved = false;
    const r = purseIcon.getBoundingClientRect(), v = canvas.getBoundingClientRect(), pr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(v.width * pr), H = Math.round(v.height * pr);
    if (fxEl.width !== W || fxEl.height !== H) { fxEl.width = W; fxEl.height = H; }
    pen.setTransform(pr, 0, 0, pr, 0, 0); pen.clearRect(0, 0, v.width, v.height);
    const to = { x: r.left + r.width / 2 - v.left, y: r.top + r.height / 2 - v.top };
    for (let i = coinsOut.length - 1; i >= 0; i--) {
      const c = coinsOut[i], p = c.m.position;
      if (c.m.parent !== env.group) { coinsOut.splice(i, 1); moved = true; continue; } // 다음 공간으로 넘어감
      if (c.rest < 0) { // 튀어나와 통통 튀다가 납작 눕기
        c.vy -= 11 * dt; p.x += c.vx * dt; p.y += c.vy * dt; p.z += c.vz * dt; c.m.rotation.x += c.spin * dt; c.m.rotation.y += c.spin * 0.6 * dt;
        const d = Math.hypot(p.x, p.z), R = FLOOR_R - 0.15; if (d > R) { p.x *= R / d; p.z *= R / d; }
        if (p.y < 0.03 && c.vy < 0) {
          p.y = 0.03; c.vx *= 0.5; c.vz *= 0.5;
          if (c.vy < -1.2) c.vy *= -0.36; else { c.rest = 0; c.m.rotation.set(Math.PI / 2, 0, Math.random() * 6); }
        }
        continue;
      }
      if (c.fly < 0) { // 바닥에 깔려 있기. 끌려가기 직전에 들썩
        c.rest += dt;
        if (c.rest > c.wait - 0.25) { p.y = 0.03 + 0.07 * Math.abs(Math.sin(c.rest * 32)); c.m.rotation.x = Math.PI / 2 + Math.sin(c.rest * 40) * 0.35; }
        if (c.rest > c.wait) { // 여기서부터는 화면 위 그림(#coinfx)으로 바뀌어, 물건이나 버튼에 가려지지 않음
          c.fly = 0; c.at = toScreen(p, v);
          c.r0 = Math.max(7, 0.1 / p.distanceTo(camera.position) / Math.tan(camera.fov * Math.PI / 360) * v.height / 2);
          c.m.visible = false;
        }
        continue;
      }
      c.fly += dt / COIN_TIME;
      const u = Math.min(1, c.fly);
      if (u < 1) { drawCoin(c, u, to); continue; }
      env.group.remove(c.m); coinsOut.splice(i, 1); got = true; tally += c.n; gainUntil = 1.3; coinPops.push({ t: 0, a: Math.random() * 6 });
      if (coinDing <= 0) { coinDing = 0.07; sfx.coin(Math.min(tally, 14)); purse.classList.remove('up'); void purse.offsetWidth; purse.classList.add('up'); }
    }
    for (let i = coinPops.length - 1; i >= 0; i--) { const s = coinPops[i]; s.t += dt / 0.4; if (s.t >= 1) coinPops.splice(i, 1); else drawPop(s, to); }
    purse.classList.toggle('gather', coinsOut.some((c) => c.fly > 0.3) || gainUntil > 0.7);
    if (got) { gainEl.textContent = `+${tally}`; gainEl.classList.add('on'); gainEl.classList.remove('bump'); void gainEl.offsetWidth; gainEl.classList.add('bump'); }
    if (gainUntil <= 0 && tally) { tally = 0; gainEl.classList.remove('on'); }
    if (got || moved) drawPurse();
  }
  closet.onChange(drawPurse);
  // 옷장 버튼의 동그라미: 아직 안 본 새 꾸미기 수. 새로 생기면 통통 튀고, 옷장에서 보면 사라짐
  const drawFresh = () => {
    const n = closet.save.fresh.length + closet.save.freshMagic.length, before = Number(closetBtn.dataset.n || 0);
    closetBtn.classList.toggle('fresh', n > 0); closetBtn.dataset.n = n;
    closetBtn.setAttribute('aria-label', n ? `가방 열기, 새것 ${n}개` : '가방 열기');
    if (n > before) { closetBtn.classList.remove('hop'); void closetBtn.offsetWidth; closetBtn.classList.add('hop'); }
  };
  // 가방 버튼 글자: 꽉 차면 "꽉 참!"으로 바뀜
  const drawFull = () => {
    const full = closet.used >= closet.bags.capacity();
    closetBtn.classList.toggle('full', full); closetBtn.querySelector('.nm').textContent = full ? '꽉 참!' : '가방';
    if (full) closetBtn.setAttribute('aria-label', '가방 열기, 가방이 꽉 찼어요');
  };
  closet.onChange(drawFresh); drawFresh(); closet.onChange(drawFull); drawFull();
  const closetScreen = createClosetScreen({ closet, chara, renderer, canvas, name: charaName, magicIcon: (k) => itemIcon(k), onClose: () => { lastInput = clock; keys.clear(); },
    onBuy: () => { sfx.fill(3, 'star'); drawPurse(); } });
  purse.addEventListener('click', (e) => { e.currentTarget.blur(); sfx.unlock(); endPress(); giftCard.hidden = true; closetScreen.show(clock, 'bag'); });
  closetBtn.addEventListener('click', (e) => { e.currentTarget.blur(); sfx.unlock(); endPress(); giftCard.hidden = true; closetScreen.show(clock); });

  const levelEl = document.querySelector('#level');
  const bannerEl = document.querySelector('#banner');
  const fadeEl = document.querySelector('#fade');
  function updateHoles() {
    if (holesEl) [...holesEl.children].forEach((h, i) => {
      const e = filled[i];
      h.classList.toggle('filled', !!e);
      h.style.setProperty('--c', e ? e.color : 'transparent');
    });
    env.sockets.forEach((sk, i) => {
      const e = filled[i];
      if (e && !sk.e) sk.pop = 0;
      sk.e = e;
      sk.hole.material.color.set(e ? e.color : '#1a1426');
      sk.glow.material.color.set(e ? e.color : '#ffffff');
      sk.mark.visible = !!e; if (e) { sk.mark.material.map = e.tex; sk.mark.material.needsUpdate = true; }
    });
  }
  // 기운 상자: 5개를 한꺼번에 흩어 둠. 찾아가서 두드려 깨면 기운을 받음
  const cubeGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  const crackGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.51, 0.51, 0.51));
  // 상자 무늬: 줄무늬, 사선, 점박이, 체크, 지그재그, 물방울 (상자마다 다름. 안에 뭐가 들었는지는 깨 봐야 앎)
  const PATTERNS = ['stripe', 'diag', 'dots', 'check', 'zigzag', 'bigdots'];
  const PLABEL = { stripe: '줄무늬', diag: '사선 무늬', dots: '점박이', check: '체크무늬', zigzag: '지그재그', bigdots: '물방울 무늬' };
  function patternTex(kind, color) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const base = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.8), ink = new THREE.Color(color).multiplyScalar(0.82);
    g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, 128, 128);
    g.fillStyle = g.strokeStyle = '#' + ink.getHexString();
    if (kind === 'stripe') { for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 14); }
    else if (kind === 'diag') { g.lineWidth = 13; for (let k = -128; k < 256; k += 36) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 128, 128); g.stroke(); } }
    else if (kind === 'dots') { for (let y = 16; y < 128; y += 32) for (let x = Math.floor(y / 32) % 2 ? 32 : 16; x < 128; x += 32) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } }
    else if (kind === 'check') { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { if ((x + y) % 2) g.fillRect(x * 32, y * 32, 32, 32); } }
    else if (kind === 'zigzag') { g.lineWidth = 10; for (let y = 16; y < 128; y += 40) { g.beginPath(); for (let x = 0; x <= 128; x += 16) g.lineTo(x, y + ((x / 16) % 2 ? 12 : -12)); g.stroke(); } }
    else { for (const [x, y, rr] of [[34, 36, 18], [94, 30, 11], [70, 88, 20], [20, 100, 10], [110, 104, 9]]) { g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); } }
    g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  // 빈자리 찾기: 문 앞, 다른 상자·캡슐과는 절대 겹치지 않게. 공은 될 수 있으면 피하고, 못 피하면 옆으로 밀어 냄
  // ── 바닥에 놓인 장식물(버섯, 나무, 눈사람…)은 단단한 물체: 둥근 기둥으로 보고 부딪힘
  const _pb = new THREE.Box3(), _ps = new THREE.Vector3();
  function propCol(m) {
    if (!m.userData.col || m.userData.colS !== m.userData.s0) {
      const s0 = m.scale.x; m.scale.setScalar(m.userData.s0 || s0);
      m.updateMatrixWorld(true); _pb.setFromObject(m); _pb.getSize(_ps); m.scale.setScalar(s0);
      m.userData.col = { r: THREE.MathUtils.clamp(Math.max(_ps.x, _ps.z) * 0.4, 0.28, 1.1), h: Math.max(0.4, _ps.y) };
      m.userData.colS = m.userData.s0;
    }
    return m.userData.col;
  }
  const solidProps = () => env.floaters.filter((m) => m.userData.grounded);
  // 원(x, z, rad)이 장식물에 박혔으면 밖으로 밀어 냄. 밀린 방향(법선)을 돌려줌
  // 혼자 다니다 막혔을 때: 몸에 바짝 붙어 길을 막은 장식물
  const blockedBy = () => solidProps().filter((m) => obst.here(m) && Math.hypot(m.position.x - pos.x, m.position.z - pos.z) < propCol(m).r + 0.5).sort((a, b) => a.position.distanceTo(pos) - b.position.distanceTo(pos))[0] || null;
  let exact = false; // 딱 정해진 자리로 가는 중: 그 자리 너머의 장식물은 피하지 않음
  let ghostUntil = -1, wedgeX = 0, wedgeZ = 0, wedgeT = 0; // 장식물 사이에 갇혔을 때 폴짝 넘어 나오는 동안
  function pushFromProps(p, rad, y = 0) {
    if (p === pos && clock < ghostUntil) return null;
    let hit = null;
    for (const m of solidProps()) {
      const c = propCol(m); if (y > c.h) continue;
      const dx = p.x - m.position.x, dz = p.z - m.position.z, d = Math.hypot(dx, dz), min = c.r + rad;
      if (d < min) {
        const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
        p.x = m.position.x + nx * min; p.z = m.position.z + nz * min; hit = { nx, nz, m };
      }
    }
    return hit;
  }
  // 장식물 곁이나 사이에 낀 가챠: 곧장 걸어가 팔을 뻗으면 닿을 빈자리를 돌려줌. 곁에 장식물이 없으면 null (그냥 다가가면 됨)
  function standAt(o, p, base) {
    const c = o.stand, n = env.floaters.length;
    if (c && c.n === n && clock < c.until && Math.hypot(c.tx - p.x, c.tz - p.z) < 0.1) return c.at;
    const L = solidProps(), near = L.filter((m) => Math.hypot(m.position.x - p.x, m.position.z - p.z) < propCol(m).r + 2); let at = null;
    if (near.some((m) => Math.hypot(m.position.x - p.x, m.position.z - p.z) < propCol(m).r + 0.35 + base)) {
      let best = 1e9;
      for (let d = base; d < 1.5; d += 0.08) for (let i = 0; i < 32; i++) {
        const a = i / 32 * 6.2832, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        if (Math.hypot(x, z) > FLOOR_R - 0.55 || near.some((m) => Math.hypot(m.position.x - x, m.position.z - z) < propCol(m).r + 0.33)) continue;
        // 가까운 자리, 팔을 덜 뻗는 자리, 가는 길이 트인 자리가 좋음
        const dx = x - pos.x, dz = z - pos.z, q = dx * dx + dz * dz || 1;
        const shut = L.some((m) => { const u = THREE.MathUtils.clamp(((m.position.x - pos.x) * dx + (m.position.z - pos.z) * dz) / q, 0, 1); return Math.hypot(pos.x + dx * u - m.position.x, pos.z + dz * u - m.position.z) < propCol(m).r + 0.28; });
        const cost = Math.sqrt(q) + (d - base) * 1.5 + (shut ? 3 : 0); if (cost < best) { best = cost; at = { x, z }; }
      }
    }
    o.stand = { at, n, tx: p.x, tz: p.z, until: clock + 4 }; return at;
  }
  // 두 점 사이를 장식물이 가리는지 (레이저·구슬 과녁 고를 때)
  function propBetween(a, b) {
    for (const m of solidProps()) {
      const c = propCol(m);
      const abx = b.x - a.x, abz = b.z - a.z, L2 = abx * abx + abz * abz || 1;
      const t = THREE.MathUtils.clamp(((m.position.x - a.x) * abx + (m.position.z - a.z) * abz) / L2, 0, 1);
      if (t <= 0.02 || t >= 0.98) continue;
      if (Math.hypot(a.x + abx * t - m.position.x, a.z + abz * t - m.position.z) < c.r) return m;
    }
    return null;
  }
  function findSpot(r, { rMin = 1.5, gapCube = 1.4, gapCap = 1.2, ballPad = 0.35 } = {}) {
    let best = null, bestScore = -1e9;
    for (let tries = 0; tries < 400; tries++) {
      const a = r() * Math.PI * 2, d = rMin + Math.sqrt(r()) * (FLOOR_R - 0.7 - rMin);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.hypot(x - env.door.position.x, z - env.door.position.z) < 1.8) continue;
      const dc = Math.min(9, ...env.cubes.map((c) => Math.hypot(c.g.position.x - x, c.g.position.z - z) - gapCube));
      const dk = Math.min(9, ...env.capsules.map((c) => Math.hypot(c.g.position.x - x, c.g.position.z - z) - gapCap));
      const db = Math.min(9, ...env.balls.map((b) => Math.hypot(b.mesh.position.x - x, b.mesh.position.z - z) - b.r - ballPad));
      const dp = Math.min(9, ...solidProps().map((m) => Math.hypot(m.position.x - x, m.position.z - z) - propCol(m).r - 0.75));
      if (dc >= 0 && dk >= 0 && db >= 0 && dp >= 0) return [x, z];
      // 상자·캡슐 간격을 가장 중요하게, 그다음 공
      const score = Math.min(dc, dk, dp, 0) * 10 + Math.min(db, 0);
      if (score > bestScore) { bestScore = score; best = [x, z]; }
    }
    return best;
  }
  // 자리에 걸친 공은 바깥쪽으로 밀어 냄
  function clearBalls(x, z, pad) {
    for (const b of env.balls) {
      const dx = b.mesh.position.x - x, dz = b.mesh.position.z - z, d = Math.hypot(dx, dz) || 1e-3;
      const need = b.r + pad;
      if (d < need) { b.mesh.position.x = x + dx / d * need; b.mesh.position.z = z + dz / d * need; }
    }
  }
  function buildCube(r, i, e, empty, float, surprise) {
    const g = new THREE.Group();
    // 상자 색은 공간마다 섞인 무늬 색 (기운 색과 상관없이 골고루), 속의 구슬은 보이지 않음
    const palette = ['#ff8fc7', '#7fd6ff', '#ffd84d', '#7dffb0', '#c39bff', '#ffb36b'];
    const glassMat = chara.makeToon('#ffffff');
    const pk = PATTERNS[(i + Math.floor(r() * 6)) % PATTERNS.length];
    glassMat.map = patternTex(pk, palette[Math.floor(r() * palette.length)]);
    glassMat.transparent = true; glassMat.opacity = 0.93; glassMat.depthWrite = true;
    const glass = new THREE.Mesh(cubeGeo, glassMat);
    glass.userData.shared = true; glassMat.userData = {};
    chara.addOutline(glass);
    g.add(glass);
    const rim = new THREE.LineSegments(crackGeo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 }));
    rim.userData.shared = true;
    g.add(rim);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), chara.makeToon(new THREE.Color(e.color).multiplyScalar(0.8)));
    core.visible = false; // 안내 구슬은 보이지 않게 (깨면 기운이 나옴)
    g.add(core);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: e.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.setScalar(0.7);
    halo.visible = false; // 깨기 전엔 빛이 새어 나오지 않음
    g.add(halo);
    const bits = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3), 3)), e.pointMat);
    bits.userData.shared = true; bits.geometry.userData = {};
    bits.visible = false;
    g.add(bits);
    // 공 사이 빈자리에 둠 (상자끼리는 절대 안 겹침)
    const [x, z] = findSpot(r, { rMin: 1.6, gapCube: 1.4, gapCap: 0, ballPad: 0.38 });
    if (!float) clearBalls(x, z, 0.4);
    // 공중에 둥실: 스프링으로 뛰어올라 망치로
    const y0 = float ? 1.6 : 0.275; // 바닥면이 바닥과 겹쳐 깜박이지 않게 살짝 띄움
    g.position.set(x, y0, z);
    g.rotation.y = r() * Math.PI;
    env.group.add(g);
    if (float) {
      // 바닥에 그림자 고리를 그려서 '저 위에 있다'는 걸 알려 줌
      const sh = new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.set(x, 0.012, z);
      env.group.add(sh); g.userData.shadow = sh;
    }
    if (empty) halo.material.color.set('#9a9aa8');
    const c = { label: PLABEL[pk] + ' 상자', g, glass, rim, core, halo, bits, e, empty, hp: 3, shake: 0, broken: false, seen: false, float, y0, surprise };
    env.cubes.push(c);
    return c;
  }
  function placeCubes(r) {
    const C = env.cubes;
    // 공중 상자가 있는 단계엔 물벼락 꽝 상자를 하나 더 띄움 (필요한 기운 수와는 별개)
    const water = stage.water;
    const total = stage.need + stage.empty;
    // 공중 상자와 꽝 상자를 어느 칸에 둘지 정함 (꽝 상자는 땅에만)
    const idx = [...Array(total).keys()].sort(() => r() - 0.5);
    const floatSet = new Set(idx.slice(0, stage.floats)), emptySet = new Set(idx.slice(stage.floats, stage.floats + stage.empty));
    let surpN = r() < 0.5 ? 0 : 1; // 꽝 상자마다 깜짝: 스프링 뱀 / 종이 가루 번갈아
    if (water) { floatSet.add(total); emptySet.add(total); }
    for (let i = 0; i < total + water; i++) {
      const empty = emptySet.has(i);
      // 꽝 상자도 겉보기엔 진짜 같음 (속에 기운처럼 보이는 구슬이 있지만 비어 있음)
      const e = empty ? order[Math.floor(r() * stage.need)] : order[i - [...emptySet].filter((j) => j < i).length];
      buildCube(r, i, e, empty, floatSet.has(i), i >= total ? 'water' : empty ? ['snake', 'confetti'][surpN++ % 2] : null);
    }
    if (stage.laser) C.push(makeSkyBall(r));
  }
  // ── 공중에 뜬 반짝 공: 속에 레이저 총이 보임. 스프링으로 뛰어올라 망치로 깨면 총이 바닥으로 툭
  function makeSkyBall(r) {
    const e = ENERGIES.find((x) => x.id === 'sun');
    const g = new THREE.Group();
    const glassMat = chara.makeToon('#ffe066');
    glassMat.transparent = true; glassMat.opacity = 0.9; glassMat.depthWrite = false;
    glassMat.emissive = new THREE.Color('#ffb300'); glassMat.emissiveIntensity = 0.5;
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 20), glassMat);
    chara.addOutline(glass);
    g.add(glass);
    // 무지개 띠 두 줄
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.04, 8, 40), chara.makeToon('#b57bff'));
    ringA.rotation.x = Math.PI / 2 - 0.35; g.add(ringA);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.03, 8, 40), chara.makeToon('#3fd9b0'));
    ringB.rotation.x = Math.PI / 2 + 0.5; ringB.rotation.y = 0.6; g.add(ringB);
    const rim = new THREE.Group(); rim.material = { opacity: 1 }; // 망치 코드와 맞추려고 둔 자리
    const core = itemModel('laser'); core.scale.setScalar(1.7); core.position.y = -0.18; core.rotation.x = Math.PI / 2; g.add(core);
    core.visible = false; // 속에 든 레이저 총은 터지기 전엔 보이지 않게 (터지면 바닥으로 떨어짐)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffd84d', transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.setScalar(1.8); g.add(halo);
    const bits = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3), 3)), new THREE.PointsMaterial({ color: '#fff6c0', size: 0.14, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    bits.geometry.userData = {};
    g.add(bits);
    const [x, z] = findSpot(r, { rMin: 1.8, gapCube: 1.4, gapCap: 0, ballPad: -9 });
    const y0 = 1.75;
    g.position.set(x, y0, z);
    env.group.add(g);
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(x, 0.012, z);
    env.group.add(sh); g.userData.shadow = sh;
    return { label: '반짝이는 공', sky: true, prize: 'laser', g, glass, rim, core, halo, bits, e, empty: false, hp: 3, shake: 0, broken: false, seen: false, float: true, y0, rings: [ringA, ringB] };
  }
  const cubesLeft = () => env.cubes.filter((c) => !c.broken);
  function nearestCube() {
    if (filled.length >= stage.need || doorOpening) return null;
    let best = null, bd = 1e9;
    const canJump = !!chopTool() && inv.includes('springs'), canPoke = inv.includes('awl') && inv.includes('springs');
    for (const c of env.cubes) if (!c.broken && (!c.float || (c.sky ? canPoke : canJump))) { const d = Math.hypot(c.g.position.x - pos.x, c.g.position.z - pos.z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  let breaking = null, hammerSwing = false;
  function gotCube(c) {
    if (phase === 'timeUp') return; // 시간이 끝난 뒤 날아가던 것에 깨진 상자
    if (c.prize) {
      // 반짝 공 속 레이저 총이 바닥으로 툭
      const m = itemModel(c.prize); m.scale.setScalar(ITEM_SCALE[c.prize] || 0.85);
      m.position.copy(c.g.position); m.rotation.set(Math.PI / 2, Math.random() * 6.28, 0, 'YXZ');
      env.group.add(m);
      floorItems.push({ k: c.prize, m, ammo: CHARGES[c.prize], vy: 0, dropping: true });
      if (c.g.userData.shadow) c.g.userData.shadow.visible = false;
      sfx.part('key'); say('반짝 공 속에서 레이저 총이 툭 떨어졌다! 주워 보자');
      return;
    }
    if (!c.empty) { if (byHand) addHand(); startSpill(c); return; }
    // 꽝! 기운은 없고 깜짝 장난감이 튀어나옴: 스프링 뱀 또는 종이 가루
    c.halo.visible = false; c.core.visible = false;
    const cx = c.g.position.x, cz = c.g.position.z;
    if (c.surprise === 'snake') spawnSnake(cx, cz); else if (c.surprise === 'water') spawnWater(cx, c.g.position.y, cz); else spawnConfetti(cx, cz);
    scare = { x: cx, z: cz, kind: c.surprise || 'confetti' };
    if (scare.kind !== 'water') hurt(TIRE[scare.kind]);
    if (scare.kind === 'water') {
      // 물줄기 바로 아래에 있을 때만 흠뻑 젖음. 멀리서 깼으면 물은 상자 아래 바닥에만 쏟아짐
      scare.wet = Math.hypot(pos.x - cx, pos.z - cz) < 0.55;
      phase = 'scared'; pt = 0; chara.setState('idle'); sfx.splash(1.4);
      if (scare.wet) { hurt(TIRE.water); chara.poke(1.2); say('촤아아—! 으악, 물벼락!!'); } else say('촤아아—! 어? 물이 쏟아진다!');
      return;
    }
    phase = 'scared'; pt = 0; chara.setState('idle');
    if (scare.kind === 'snake') { sfx.spring(1.4); sfx.horn && sfx.horn(); chara.poke(1.6); hopV = Math.max(hopV, 3.4); say('으아악!! 뱀이다!!'); }
    else { sfx.pop(0.5); sfx.pop(0.3); chara.poke(1.2); hopV = Math.max(hopV, 1.8); say('펑! 우왓?!'); }
  }
  // ── 깨진 상자의 기운은 얼굴 높이에 뭉치로 떠 있다가 몰랑이에게 옮겨 감 → 닿으면 게이지가 차고 회오리(기운 연출) 시작
  // 여러 상자가 함께 깨지면 머리 높이로 떠올라 몰랑이 둘레를 빙글빙글 돌다가 깨진 순서대로 하나씩 흡수됨 (Neo)
  let spill = null; // 지금 차례인 뭉치
  const spillQueue = []; // 떠서 차례를 기다리는 뭉치들
  let rescueCheck = 0, lastRelease = -9;
  const FACE_Y = 0.75; // 서 있는 주인공의 얼굴 높이
  function startSpill(c) {
    const e = c.e, K = createCluster({ e, at: c.g.position.clone(), faceY: FACE_Y, glowTex, blending: nature.blending });
    K.onGrain = () => chara.poke(0.05);
    env.group.add(K.g);
    if (clock - lastRelease > 0.15) { sfx.appear(e.shape); sfx.spread(e.shape); } // 한꺼번에 깨질 때 소리가 겹쳐 커지지 않게
    lastRelease = clock;
    // 번개 기운이 나오면 쥐고 있던 레이저 총도 완충 (마지막 충전으로 깼어도 버리기 전에 채워짐)
    if (e.storm && inv.includes('laser')) {
      ammo.laser = CHARGES.laser; laserTick = -1; renderItems(); sfx.zap && sfx.zap(0.5);
      setTimeout(() => tell('레이저 총이 완전히 충전됐어요'), 900);
    }
    if (spill || fxPending || phase === 'energy' || phase === 'drop') { spillQueue.push(K); tell(`기운 뭉치 ${spillQueue.length + (spill ? 1 : 0)}개가 주위를 돌아요`); } else takeSpill(K);
  }
  function takeSpill(K) {
    spill = K; phase = 'spill'; pt = 0; chara.setState('idle');
    say(K.t < 0.1 ? K.e.out : `이번엔 ${K.e.name}!`);
  }
  // 차례인 뭉치를 바라보며 기다렸다가 받음 (둘레를 도는 동안에는 따라 돌지 않음)
  function spillStep(dt, t) {
    const S = spill, near = S.mode === 'absorb';
    if (!near && (!S.ring || S.mode === 'go')) yaw += wrap(angTo(S.c.x, S.c.z) - yaw) * (1 - Math.exp(-dt * 6));
    const k = 1 - Math.exp(-dt * 8), arms = S.mode === 'go' || near ? 1.6 : 0.5;
    ex.armL += (arms - ex.armL) * k; ex.armR += (arms - ex.armR) * k; ex.eyes += (1.35 - ex.eyes) * k; ex.headTilt += (-0.15 - ex.headTilt) * k;
    if (receive(S)) { ex.armL = ex.armR = 0; ex.eyes = 1; ex.headTilt = 0; phase = 'play'; pt = 0; lastInput = t; } // 이어서 회오리, 번개, 바람 연출
  }
  // 차례인 뭉치를 출발시키고, 닿으면 게이지를 채움. 몸에 다 스며들면 true
  function receive(S) {
    if (S.ready()) { S.go(new THREE.Vector3(pos.x, pos.y + FACE_Y, pos.z)); sfx.whoosh(0.5); }
    if (S.mode === 'absorb' && !S.touched) { S.touched = true; startSurge(S.e, 0.2); chara.poke(0.5); sfx.touch(S.e.shape); } // 닿는 순간부터 게이지가 차오름
    if (S.mode !== 'done') return false;
    S.dispose(); spill = null; fxPending = S.e;
    return true;
  }
  function updateClusters(dt, t) {
    if (!spill && !spillQueue.length) return;
    const face = new THREE.Vector3(pos.x, pos.y + FACE_Y, pos.z), chest = new THREE.Vector3(pos.x, pos.y + 0.55, pos.z);
    const waiting = [spill, ...spillQueue].filter((K) => K && (K.mode === 'out' || K.mode === 'float'));
    // 둘 이상이거나, 이미 떠서 흡수하는 중이거나, 돌던 것이 하나 남았으면 둘레를 돎
    if (waiting.length && (waiting.length > 1 || phase === 'energy' || waiting[0].ring)) orbitClusters(waiting, pos, t, dt);
    if (spill) spill.step(dt, t, face, chest, phase === 'spill' || phase === 'energy');
    for (const K of spillQueue) K.step(dt, t, face, chest, false);
  }
  function clearClusters() { for (const K of [spill, ...spillQueue]) K?.dispose(); spill = null; spillQueue.length = 0; }
  // ── 회오리: 몰랑이를 감아 띄움. 받을 뭉치가 더 있으면 내려오지 않고 떠 있는 채로 이어서 받고, 다 받으면 한 번만 내려옴 (Neo)
  let aloft = false, swirlEnd = 3.4; // aloft: 이미 떠 있는 채로 이어진 회오리인지, swirlEnd: 회오리가 사라지기 시작하는 때(초)
  const NEXT_LEAD = 1.6; // 회오리가 사라지기 이만큼 전에 다음 뭉치가 출발 (초)
  function beginSwirl(chained) {
    fx = fxPending; fxPending = null; aloft = chained; swirlEnd = chained ? 2.9 : 3.4; // 떠오르는 시간이 빠진 만큼 짧게
    swirlPts.material = fx.pointMat;
    burst.material.color.set(fx.color);
    tornado.material.color.set(fx.color);
    vU.uColor.value.set(fx.color);
    const bg = scene.background, light = bg && (bg.r * 0.3 + bg.g * 0.59 + bg.b * 0.11) > 0.55;
    vU.uLight.value = light ? 1 : 0;
    for (const m of Object.values(vMats)) { m.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending; m.needsUpdate = true; }
    phase = 'energy'; pt = 0; fxSound = 0; nature.begin(fx);
    if (!chained) { chara.setState('idle'); exMark.visible = true; }
    chara.poke(0.8);
    say(chained ? fx.cry : `${fx.name}이다!`);
    sfx.touch(fx.shape);
    sfx.spread(fx.shape);
  }
  // 받은 기운으로 문 위 칸을 채움
  function fillHole() { filled.push(fx); updateHoles(); sfx.fill(filled.length - 1, fx.shape); }
  // ── 깜짝 장난감들
  let scare = null;
  const surprises = [];
  function spawnSnake(x, z) {
    const m = fromTemplate('snake', env.theme.colors, () => 0);
    m.scale.setScalar(2.0); m.position.set(x, 0.08, z);
    m.rotation.y = Math.atan2(pos.x - x, pos.z - z);
    env.group.add(m);
    surprises.push({ room: env.group, kind: 'snake', m, spring: m.getObjectByName('snake_spring'), top: m.getObjectByName('snake_top'), t: 0 });
  }
  // 물벼락: 상자에서 물줄기가 쏟아지고, 바닥에 물웅덩이가 번졌다가 마름
  const dropGeo = new THREE.SphereGeometry(0.035, 8, 6);
  function spawnWater(x, y, z) {
    const mat = new THREE.MeshBasicMaterial({ color: '#8fd8ff', transparent: true, opacity: 0.85, depthWrite: false });
    const g = new THREE.Group(); env.group.add(g);
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: '#7cc8f0', transparent: true, opacity: 0.0, depthWrite: false }));
    puddle.rotation.x = -Math.PI / 2; puddle.position.set(x, 0.015, z); puddle.scale.setScalar(0.05); g.add(puddle);
    surprises.push({ room: env.group, kind: 'water', g, mat, puddle, drops: [], x, y, z, t: 0, acc: 0 });
  }
  function waterDrop(s, x, y, z, vx, vy, vz) {
    const m = new THREE.Mesh(dropGeo, s.mat); m.position.set(x, y, z); m.scale.set(1, 1.6, 1); s.g.add(m);
    s.drops.push({ m, vx, vy, vz });
  }
  const confGeo = new THREE.PlaneGeometry(0.07, 0.04);
  function spawnConfetti(x, z) {
    const cols = ['#ff6f91', '#ffd84d', '#7fe0c8', '#7fc8ff', '#c49bff', '#ffa45c', '#ffffff'];
    const mats = cols.map((c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true }));
    const g = new THREE.Group(); env.group.add(g);
    const bits = [];
    for (let i = 0; i < 110; i++) {
      const m = new THREE.Mesh(confGeo, mats[i % mats.length]);
      const a = Math.random() * 6.28, sp = 0.6 + Math.random() * 2.2;
      m.position.set(x + Math.cos(a) * 0.1, 0.5, z + Math.sin(a) * 0.1);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      g.add(m);
      bits.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 3.5 + Math.random() * 3.5, sx: (Math.random() - 0.5) * 14, sy: (Math.random() - 0.5) * 14, ph: Math.random() * 6.28, down: false });
    }
    surprises.push({ room: env.group, kind: 'confetti', g, bits, mats, t: 0 });
  }
  function updateSurprises(dt) {
    // 떨어지는 바닥 물건 (반짝 공에서 나온 레이저 총)
    for (const fi of floorItems) {
      if (!fi.dropping) continue;
      fi.vy -= 12 * dt; fi.m.position.y += fi.vy * dt; fi.m.rotation.y += dt * 6;
      if (fi.m.position.y <= 0.05) {
        fi.m.position.y = 0.05;
        if (fi.vy < -2) { fi.vy = -fi.vy * 0.3; sfx.bonk(0.5, 0.1); } else { fi.vy = 0; fi.dropping = false; }
      }
    }
    for (let i = surprises.length - 1; i >= 0; i--) {
      const s = surprises[i]; s.t += dt; const t = s.t;
      if (s.room !== env.group) { surprises.splice(i, 1); continue; } // 다음 공간으로 가면 정리
      if (s.kind === 'water') {
        // 1.3초 동안 물줄기가 쏟아짐 → 바닥에 튀며 웅덩이가 번짐
        if (t < 1.3) { s.acc += dt * 90; while (s.acc > 1) { s.acc--; const a = Math.random() * 6.28, rr = Math.random() * 0.16; waterDrop(s, s.x + Math.cos(a) * rr, s.y - 0.2, s.z + Math.sin(a) * rr, Math.cos(a) * 0.3, -1 - Math.random(), Math.sin(a) * 0.3); } }
        if (s.wring) { s.wring = false; for (let k = 0; k < 26; k++) { const a = Math.random() * 6.28, sp = 1.2 + Math.random() * 1.6; waterDrop(s, pos.x + Math.cos(a) * 0.2, 0.45 + Math.random() * 0.3, pos.z + Math.sin(a) * 0.2, Math.cos(a) * sp, 1 + Math.random() * 1.5, Math.sin(a) * sp); } }
        for (let k = s.drops.length - 1; k >= 0; k--) {
          const d = s.drops[k]; d.vy -= 9.8 * dt;
          d.m.position.x += d.vx * dt; d.m.position.y += d.vy * dt; d.m.position.z += d.vz * dt;
          // 몰랑이 머리에 맞으면 사방으로 튐
          const hx = d.m.position.x - pos.x, hz = d.m.position.z - pos.z;
          if (!d.hit && d.vy < 0 && Math.hypot(hx, hz) < 0.3 && d.m.position.y < pos.y + hopY + 0.95 && d.m.position.y > pos.y + hopY + 0.5) { d.hit = true; const a = Math.atan2(hz, hx); d.vx = Math.cos(a) * 1.4; d.vz = Math.sin(a) * 1.4; d.vy = 0.8; }
          if (d.m.position.y < 0.03) { s.g.remove(d.m); s.drops.splice(k, 1); s.wet = (s.wet || 0) + 1; }
        }
        const pr = Math.min(0.95, 0.15 + (s.wet || 0) * 0.008);
        s.puddle.scale.setScalar(s.puddle.scale.x + (pr - s.puddle.scale.x) * (1 - Math.exp(-dt * 4)));
        s.puddle.material.opacity = Math.min(0.45, (s.wet || 0) * 0.01) * (t > 6 ? Math.max(0, 1 - (t - 6) / 2) : 1);
        if (t > 8.2) { env.group.remove(s.g); s.mat.dispose(); s.puddle.material.dispose(); s.puddle.geometry.dispose(); surprises.splice(i, 1); }
        continue;
      }
      if (s.kind === 'snake') {
        // 뿅! 튀어 올라 보잉보잉 흔들리다가, 한참 뒤 스르르 들어감
        let k = t < 0.1 ? 0.05 + (t / 0.1) * 1.55 : 1 + 0.6 * Math.exp(-2.6 * (t - 0.1)) * Math.cos(17 * (t - 0.1));
        if (t > 6) k *= Math.max(0, 1 - (t - 6) / 0.6);
        k = Math.max(k, 0.04);
        if (s.spring) s.spring.scale.set(1, k, 1);
        if (s.top) {
          s.top.position.y = 0.5 * k;
          s.top.rotation.z = 0.4 * Math.exp(-1.6 * t) * Math.sin(13 * t) + Math.sin(t * 3) * 0.06;
          s.top.rotation.x = -0.25 * Math.exp(-2 * t) * Math.sin(11 * t + 1);
          s.top.scale.setScalar(t > 6 ? Math.max(0.001, 1 - (t - 6) / 0.6) : 1);
        }
        s.m.rotation.y += Math.sin(t * 2.2) * dt * 0.3;
        if (t > 6.6) { env.group.remove(s.m); surprises.splice(i, 1); }
      } else {
        // 종이 가루: 펑 솟았다가 하늘하늘 떨어져 바닥에 깔림, 잠시 뒤 사라짐
        for (const b of s.bits) {
          if (b.down) continue;
          b.vy -= 7 * dt;
          if (b.vy < -0.75) b.vy += (-0.75 - b.vy) * (1 - Math.exp(-dt * 6)); // 종이라서 천천히
          const drag = Math.exp(-dt * 1.6); b.vx *= drag; b.vz *= drag;
          b.m.position.x += (b.vx + Math.sin(t * 7 + b.ph) * 0.35) * dt;
          b.m.position.z += (b.vz + Math.cos(t * 6 + b.ph) * 0.35) * dt;
          b.m.position.y += b.vy * dt;
          b.m.rotation.x += b.sx * dt; b.m.rotation.y += b.sy * dt;
          if (b.m.position.y <= 0.012) {
            if (Math.hypot(b.m.position.x, b.m.position.z) > FLOOR_R) { b.m.visible = false; b.down = true; continue; }
            b.m.position.y = 0.012 + Math.random() * 0.004; b.m.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28); b.down = true;
          }
        }
        if (t > 7) for (const m of s.mats) m.opacity = Math.max(0, 1 - (t - 7) / 1.5);
        if (t > 8.5) { env.group.remove(s.g); for (const m of s.mats) m.dispose(); surprises.splice(i, 1); }
      }
    }
  }
  function startBreak(c) {
    if (!c || c.broken || phase !== 'play') return;
    if (c.float) {
      goal = null;
      // 공중 상자는 망치로, 반짝 공은 송곳으로만 (공이니까 콕 찔러야 터짐)
      const tool = c.sky ? 'awl' : (chopTool() || 'hammer'); // 호미로도 뛰어서 콕 (다섯 번)
      const hasH = inv.includes(tool), hasS = inv.includes('springs');
      if (!hasH || !hasS) {
        if (clock < (c.denyUntil || 0)) return;
        c.denyUntil = clock + 5; c.seen = true;
        breaking = c; phase = 'deniedHigh'; pt = 0;
        c.tried = (hasH ? 'h' : '') + (hasS ? 's' : '');
        chara.setState('idle');
        if (c.sky) say(!hasS && !hasH ? '반짝 공이다! 너무 높고… 찌를 것도 없어' : !hasS ? '송곳은 있는데… 너무 높아! 높이 뛸 수 있으면' : inv.includes('hammer') ? '공은 망치로 치면 퉁 튕기기만 할 거야… 송곳이 있으면 콕!' : '높이 뛸 순 있는데… 찌를 게 없네');
        else say(!hasS && !hasH ? '너무 높아… 손도 안 닿고, 깰 것도 없어' : !hasS ? '망치는 있는데… 너무 높아! 높이 뛸 수 있으면 좋을 텐데' : '높이 뛸 순 있는데… 손으로는 못 깨겠지');
        return;
      }
      equip('springs'); equip(tool);
      breaking = c; phase = 'jumpBreak'; pt = 0;
      chara.setState('idle');
      say(c.sky ? '좋아… 스프링으로 뛰어서 송곳으로 콕!' : '좋아… 스프링으로 뛰어서 쾅!');
      return;
    }
    if (!chopTool()) {
      // 망치가 없으면: 송곳이 있으면 송곳으로, 없으면 손으로 한 번 해 보고 → 다른 캡슐을 찾으러 감
      const key = inv.includes('awl') ? 'awl' : 'hand';
      if (clock < (c.denyUntil || 0)) return;
      c.denyUntil = clock + 5; c.tried = key; // 같은 방법으로는 다시 시도하지 않음
      breaking = c; phase = 'denied'; pt = 0; goal = null;
      deniedWith = key;
      if (key === 'awl') equip('awl');
      chara.setState('idle');
      say(key === 'awl' ? '송곳으로 콕 찔러 볼까?' : c.seen ? '역시 손으로는 안 깨져…' : `${c.label}…? 안에 뭐가 들었을까`);
      c.seen = true;
      return;
    }
    breakWith = chopTool(); equip(breakWith);
    breaking = c; phase = 'breakCube'; pt = 0; goal = null;
    chara.setState('idle');
    const tn = breakWith === 'homi' ? '호미로 콕콕 찍어' : '망치로 깨';
    say(c.seen ? `${c.label}${c.sky ? '이' : ''}다! ${tn} 보자` : `${c.label}…? ${tn} 보자!`);
    c.seen = true;
    qMark.visible = false; exMark.visible = true;
    if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
  }
  function shatter(c) {
    c.broken = true; c.g.visible = false;
    dropCoins(c.g.position, COINS.box);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(c.e.color).lerp(new THREE.Color('#ffffff'), 0.6), transparent: true, opacity: 0.9 });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.06 + Math.random() * 0.06), mat);
      m.position.copy(c.g.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.3) * 0.3, (Math.random() - 0.5) * 0.3));
      const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 1.6;
      env.group.add(m);
      env.shards.push({ m, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 2, vz: Math.sin(a) * sp, life: 1.4, spin: Math.random() * 10 });
    }
  }
  let bannerUntil = 0; // 큰 안내 글자가 떠 있는 시각까지
  function showBanner(text) {
    bannerUntil = performance.now() + 4500;
    const [head, ...rest] = text.split('\n');
    bannerEl.textContent = head;
    for (const line of rest) { const d = document.createElement('div'); d.className = 'sub'; d.textContent = line; bannerEl.appendChild(d); }
    bannerEl.classList.remove('show'); void bannerEl.offsetWidth; bannerEl.classList.add('show');
  }
  // ── 단계가 바뀌어도 이어지는 몸 상태 (Neo): 체력, 방어력, 공격력(기운으로 오른 효과까지), 마나를 그대로 가지고 다음 단계로 감.
  // 단계에 들어설 때의 상태를 저장해 두어서, 창을 닫았다 열거나 "다시"를 눌러도 그 상태로 그 단계를 시작함.
  // 1단계를 새로 시작할 때와 라이프를 잃고 다시 할 때만 처음 값(체력 50%, 방어력 가득, 마나 0). 저장된 단계가 지금 단계와 다르면 처음 값
  const VITALS_KEY = 'mollang-vitals';
  function saveVitals() { localStorage.setItem(VITALS_KEY, JSON.stringify({ level, energy, guard, mana, cool, down, atk: [boost.atk, boostHold.atk], def: [boost.def, boostHold.def] })); }
  // 이 단계에서 잃은 라이프 수: 잃을 때마다 레벨이 모자라 생긴 어려움이 줄어듦. 다른 단계로 가면 0부터
  const TRIES_KEY = 'mollang-tries';
  let tries = { level: -1, lost: 0 };
  try { const v = JSON.parse(localStorage.getItem(TRIES_KEY)); if (v && Number.isInteger(v.level) && v.lost >= 0) tries = { level: v.level, lost: Math.min(v.lost, LIVES) }; } catch (e) { /* 저장이 없거나 깨짐 */ }
  function forgetVitals() { localStorage.removeItem(VITALS_KEY); }
  function loadVitals() {
    let v = null; try { v = JSON.parse(localStorage.getItem(VITALS_KEY)); } catch { /* 망가진 저장은 버림 */ }
    if (!v || v.level !== level) v = {};
    const num = (x, max, or) => (Number.isFinite(x) ? THREE.MathUtils.clamp(x, 0, max) : or);
    energy = num(v.energy, 1, START_HP); guard = num(v.guard, 1, 1); mana = num(v.mana, MANA.max, 0); manaPour = 0; down = energy < 0.5 && (energy <= 0 || !!v.down);
    for (const k of ['atk', 'def']) { boost[k] = num(v[k]?.[0], 1, 0); boostHold[k] = num(v[k]?.[1], BOOST_HOLD, 0); }
    for (const k of MAGIC) { cool[k] = num(v.cool?.[k], COOL, 0); if (!cool[k]) delete cool[k]; }
  }
  // carry: 앞 단계를 깨고 문으로 들어옴 → 지금 상태 그대로
  function startLevel(carry = false) {
    if (tries.level !== level) { tries = { level, lost: 0 }; localStorage.setItem(TRIES_KEY, JSON.stringify(tries)); }
    if (carry && surge) fillSurge(1); // 차오르던 게이지는 끝까지 채우고 넘어감
    endSurge();
    stage = stageFor(level);
    pests.clear(); const th = buildWorld(level);
    localStorage.setItem(SAVE_KEY, String(level));
    const shopOpens = closet.bags.reach(level + 1) && level + 1 === GOODS_LEVEL; drawPurse(); goods.clear();
    if (!closet.bags.guarded(level)) closet.bags.setGuard(-1); // 방패는 쓴 단계에서만
    handCount = 0; gift = null; guardWait = 0; guardSay = false; clearBack(); drawStars();
    filled = []; spawned = 0; doorOpening = false; openAt = -1; reachedFront = false;
    timeLeft = LIMIT; ticking = false; clockLook = 0;
    const r = rng(level * 31 + 5);
    // 기운 순서는 공간마다 다름. 번개 기운은 4단계부터 한 번 꼭 들어가고, 모자라면 색이 겹침
    { const calm = ENERGIES.filter((e) => !e.storm && !e.gale).sort(() => r() - 0.5), bolt = ENERGIES.find((e) => e.storm), gale = ENERGIES.find((e) => e.gale);
      const special = [stage.storm && bolt, stage.wind && gale].filter(Boolean);
      order = [];
      for (let i = 0; order.length < stage.need - special.length; i++) order.push(calm[i % calm.length]);
      for (const e of special) order.splice(Math.floor(r() * (order.length + 1)), 0, e); }
    // 새 공간에 오면 전에 찾은 도구는 모두 사라짐 (마법서 조각은 가방에 남음)
    if (held) { held.parent.remove(held); held = null; }
    for (const r_ of [restR, restL]) if (r_) r_.m.parent && r_.m.parent.remove(r_.m);
    restR = restL = null;
    if (springModel) { springModel.parent.remove(springModel); springModel = null; }
    for (const k of Object.keys(worn)) unwear(k); hoops.length = 0; balloonY = null; laserInf = false;
    ex.splay = 0; ex.legSwing = 1; junkFly = [];
    for (const a of arrows) scene.remove(a.m); arrows.length = 0; bowToss = false; clearClusters(); rescueCheck = 2; equipped = null; autoDemo = []; specialWait = {}; magicAt = 0;
    const cans = DRINKS.filter((k) => ammo[k]).map((k) => [k, ammo[k]]); // 안 마신 음료는 다음 공간에도 가져감
    inv = MAGIC.filter((k) => closet.knows(k)); ammo = {}; // 모은 마법은 다음 공간에서도 그대로
    for (const [k, n] of cans) { inv.push(k); ammo[k] = n; }
    hornUses = 0; floorItems = []; renderItems();
    clearMagic(); if (!carry) loadVitals(); if (!hasSpell()) mana = 0; saveVitals(); manaOn = false; showMana(true); // 몸 상태는 앞 단계에서 이어짐
    nature.clear(); { const bg = scene.background; nature.setLight(!!bg && bg.r * 0.3 + bg.g * 0.59 + bg.b * 0.11 > 0.55); }
    placeCubes(r);
    placeCapsules(r);
    placeMagic(r); placeMana(); placeHeater(); aimProp = null; obst.clear();
    pests.spawn(level, stage.pests); startClimate(); pestKx = pestKz = pestEyes = 0;
    updateHoles();
    levelEl.textContent = `${level + 1}단계 · ${th.name} · 기운 ${stage.need}개`; renderItems();
    const { short } = lack(), rec = `권장 레벨 ${recLevel(level + 1)}` + (tries.lost ? ' · 조금 쉬워졌어' : short ? ` · 지금 레벨 ${closet.hero.now().level}` : '');
    showBanner(`${level + 1}단계 · ${th.name}\n${rec}\n${LIMIT_MIN}분 안에 ${stage.intro}\n${shopOpens ? '가게에 마법 카드와 특수 아이템이 들어왔어!' : env.capsules.some((c) => MAGIC.includes(c.kind)) ? '반짝이는 캡슐에 마법서 조각이 들어 있어!' : stage.tip}`);
  }
  let ex = chara.extra;
  const ease = (x) => x * x * (3 - 2 * x);
  const easeOutBack = (x) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2);

  const HANG_LIFT = 0.12; // character.js 의 매달기 높이와 같음
  const CLAW_START = 9, CLAW_STOP = 3.7;
  let clawY = CLAW_START, clawOpen = 0;
  const pivotOffset = () => (chara.top ?? 1.59) + HANG_LIFT; // root → 체인 꼭대기

  // ── 공 굴리기: 몰랑이에 걸리면 데구르르
  const prevPos = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const qr = new THREE.Quaternion();
  // ── 기후: 단계표(stages.js)의 climate. 바람은 GUST.every 초마다 잠깐 불고, 사계절 공간은 SEASON_T 초마다 바뀜
  let climate = {}, airT = 0, season = -1, airTold = false;
  // 바람: k 지금 세기(0이면 잔잔), lv 이번 바람의 세기 단계, hold 바람에 밀린 공을 바닥 끝에서 붙잡는 시간, spill 떨어져도 되는 공의 수
  const wind = { t: 0, n: 0, lv: 0, k: 0, x: 1, z: 0, hold: 0, spill: 0, told: false };
  const WAY = ['오른쪽', '앞쪽', '왼쪽', '문 쪽']; // 화면에서 보이는 방향 (카메라는 늘 문을 바라봄)
  const calmWind = () => { wind.k = wind.lv = wind.spill = 0; wind.told = false; };
  const dress = (d) => { const m = env.dustMat; m.map?.dispose(); m.map = dustTexture(d.kind); m.color.set(d.color); m.size = d.size; m.opacity = d.opacity ?? 0.85; m.needsUpdate = true; env.dust = d; };
  function startClimate() { climate = stage.climate; airT = 0; rain.t = 0; rain.coat = null; season = -1; airTold = false; Object.assign(wind, { t: 0, n: 0, hold: 0 }); calmWind(); if (climate.seasons) turnSeason(0); }
  function turnSeason(i) { season = i; climate = stage.climate.seasons[i]; airTold = false; wind.t = 0; calmWind(); const S = SEASONS[climate.id]; dress(S.dust); sun.color.set(S.sun); env.group.userData.tileMat.color.set(S.floor); }
  function updateClimate(dt) {
    if (!ticking || filled.length >= stage.need) { calmWind(); wind.hold = 0; return; }
    airT += dt;
    if (stage.climate.seasons) { const i = Math.floor(airT / SEASON_T) % stage.climate.seasons.length; if (i !== season) turnSeason(i); }
    if (phase === 'play') {
      if (climate.heal) gain(climate.heal * dt);
      if (climate.chill && energy > CHILL_STOP) energy = Math.max(CHILL_STOP, energy - climate.chill * dt);
    }
    if (climate.rain) updateRain(dt);
    if (climate.gust) updateWind(dt); else wind.hold = 0;
    if (!airTold && climate.tell && (stage.climate.seasons || airT > (climate.rain ? 8 : 5)) && performance.now() > bannerUntil) { airTold = true; tell(climate.tell); }
  }
  // 비: 우비를 안 입었으면 RAIN.every 초마다 방어력이 RAIN.def 씩 줄어듦. 기운을 받는 연출 동안에는 쉼
  const rain = { t: 0, coat: null }, wet = () => !!climate.rain && !closet.wearing(RAIN.coat) && !umbUp;
  let umbUp = null; // 비 오는 공간에서 머리 위로 펴 든 꼬마 우산 모델 (updateUmbrella)
  function updateRain(dt) {
    const coat = !wet();
    if (coat !== rain.coat && airT > 2 && performance.now() > bannerUntil) { rain.coat = coat; tell(!coat ? '비에 방어력이 줄어요. 우비나 우산을 써요' : umbUp ? '우산을 펴서 비를 맞지 않아요' : '우비를 입어서 비를 맞아도 괜찮아요'); }
    if (coat) { rain.t = 0; return; }
    if (['spill', 'energy', 'drop', 'doorScene'].includes(phase)) return;
    rain.t += dt; if (rain.t < RAIN.every) return;
    rain.t -= RAIN.every; if (guard <= 0) return;
    guard = Math.max(0, guard - RAIN.def / heroStats().def); if (guard < 0.005) guard = 0;
    gaugeHit('def'); gaugeEl.def.classList.remove('wet'); void gaugeEl.def.offsetWidth; gaugeEl.def.classList.add('wet');
    if (!guard) { sfx.crackle(0.3); guardSay = true; }
  }
  // 꼬마 우산 (Neo): 비 오는 공간에서는 두 손 가운데 하나로 들고 있는 동안 저절로 펴져서 비를 막음. 다른 손의 도구는 그대로 씀. 내려놓거나 넘어지면 못 막음
  let umbT = 0, umbArm = null;
  function updateUmbrella(dt) {
    const right = held ? held.userData.k === 'umbrella' : restR?.k === 'umbrella', m = right ? held || restR.m : restL?.k === 'umbrella' ? restL.m : null;
    const up = m && stage.climate.rain && !down && sitT === null && phase !== 'rest' ? m : null;
    if (m && stage.climate.rain) m.visible = !!up; // 넘어져 누워 있는 동안에는 접어 둠
    if (umbArm && (!up || phase !== 'play' || umbArm !== (right ? 'R' : 'L'))) { ex['fwd' + umbArm] = ex['arm' + umbArm] = 0; umbArm = null; }
    if (up) {
      const s = right ? -1 : 1, head = chara.joints.head;
      if (!umbUp) { umbT = 0; sfx.umbrella(); chara.poke(0.4); say('펑! 우산을 펴니 뽀송뽀송해!'); }
      if (m.parent !== head) { m.userData.headS ??= ITEM_SCALE.umbrella * holderR.getWorldScale(new THREE.Vector3()).x / head.getWorldScale(new THREE.Vector3()).x; head.add(m); }
      m.scale.setScalar(m.userData.headS * 1.7); m.position.set(0.5 * s, -0.2, 0.05); m.rotation.set(0, 0, 0.33 * s); // 우산 지붕이 머리 위를 덮게
      umbT = Math.min(1, umbT + dt / 0.25); const o = easeOutBack(umbT), cn = m.getObjectByName('umb_canopy');
      if (cn) cn.scale.set(0.25 + 0.75 * o, 0.25 + 0.75 * o, 1.6 - 0.6 * o);
      if (phase === 'play') { umbArm = right ? 'R' : 'L'; ex['fwd' + umbArm] = 1.5; ex['arm' + umbArm] = 1.0; }
    }
    umbUp = up;
  }
  function updateWind(dt) {
    wind.t += dt; wind.hold = Math.max(0, wind.hold - dt);
    const w = wind.t % GUST.every, at = GUST.from, end = at + GUST.len;
    if (w < at - GUST.warn || w >= end) { if (wind.lv) { calmWind(); wind.hold = 3; } return; }
    if (!wind.lv) { // 곧 바람이 옴: 앞의 바람과 많이 다른 쪽으로
      const L = GUST.levels, turn = wind.n ? (Math.PI / 2 + Math.random() * Math.PI) : Math.random() * 6.28, a = Math.atan2(wind.z, wind.x) + turn;
      wind.x = Math.cos(a); wind.z = Math.sin(a);
      wind.lv = L[wind.n < L.length ? wind.n : L.length - 4 + (wind.n - L.length) % 4]; wind.n++;
      wind.spill = wind.lv === 3 ? GUST.spill(climate.gust) : 0;
    }
    if (!wind.told && performance.now() > bannerUntil) { wind.told = true; airTold = true;
      tell(`${WAY[Math.round((Math.atan2(wind.z, wind.x) + 6.2832) / (Math.PI / 2)) % 4]}으로 ${climate.gust >= 2 && wind.lv === 3 ? '태풍이' : ['', '살랑바람이', '바람이', '센 바람이'][wind.lv]} 불어요`); }
    if (w < at) { wind.k = 0; return; }
    if (!wind.k) sfx.whoosh(0.35 + wind.lv * 0.3);
    // 서서히 세졌다가 잦아들고, 그 사이에도 넘실거림. k 는 공이 떠밀려 가는 빠르기 (m/초)
    const u = (w - at) / GUST.len;
    wind.k = Math.max(0.01, (0.35 + 0.45 * climate.gust) * GUST.power[wind.lv] * Math.sqrt(Math.sin(Math.PI * u)) * (0.85 + 0.15 * Math.sin(wind.t * 4)));
    wind.hold = 3;
  }
  window.__dbg.climate = () => ({ ...climate, airT, season, wind: wind.k > 0, windLv: wind.lv, windN: wind.n, dir: [wind.x, wind.z] });
  window.__dbg.windTo = (n) => { wind.n = n; wind.t = Math.floor(wind.t / GUST.every) * GUST.every + GUST.from - GUST.warn; calmWind(); }; // n번째 바람을 곧바로 부름
  // 바람 줄기: 바닥 위를 바람 방향으로 스치는 하얀 줄. 불기 전에는 가늘게, 불 때는 세기만큼 많이
  const streaks = [...Array(22)].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.035), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; m.renderOrder = 5; scene.add(m); return { m, t: 1, T: 1 }; });
  function updateStreaks(dt) {
    const n = !wind.lv ? 0 : wind.k ? 6 + wind.lv * 5 : 5, v = wind.k ? 3 + wind.k * 3.5 : 2.2;
    streaks.forEach((s, i) => {
      s.t += dt / s.T;
      if (s.t >= 1) {
        s.m.visible = i < n; if (!s.m.visible) return;
        const side = (Math.random() - 0.5) * 9, back = -1 - Math.random() * 4; s.t = 0; s.T = 0.7 + Math.random() * 0.6; s.vx = wind.x * v; s.vz = wind.z * v; s.o = wind.k ? 0.75 : 0.45;
        s.m.position.set(wind.x * back - wind.z * side, 0.7 + Math.random() * 1.6, wind.z * back + wind.x * side); s.m.rotation.set(0, Math.atan2(-wind.z, wind.x), 0); s.len = 0.7 + v * 0.22;
      }
      const f = Math.sin(Math.PI * s.t); s.m.position.x += s.vx * dt; s.m.position.z += s.vz * dt; s.m.position.y += Math.cos(s.t * 7 + i) * 0.15 * dt; s.m.scale.set(s.len * (0.4 + 0.6 * f), 1, 1); s.m.material.opacity = s.o * f;
    });
  }
  function updateBalls(dt, dvx, dvz) {
    const B = env.balls;
    const DOLL_R = 0.27, w = heft(); let drag = 0; // 이번 프레임에 받은 공의 저항
    for (const b of B) {
      b.cool -= dt;
      if (b.held || b.falling) continue;
      // 몰랑이와 부딪힘 (바닥 가까이 있을 때만)
      if (pos.y < 0.35) {
        const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z;
        const d = Math.hypot(dx, dz), min = b.r + DOLL_R;
        if (d < min && d > 1e-4) {
          const nx = dx / d, nz = dz / d;
          b.mesh.position.x = pos.x + nx * min;
          b.mesh.position.z = pos.z + nz * min;
          const push = Math.max(0, dvx * nx + dvz * nz);
          const rel = (b.vx - dvx) * nx + (b.vz - dvz) * nz;
          if (b.ice > 0) { b.vx = nx * (0.4 + push * 1.5); b.vz = nz * (0.4 + push * 1.5); } // 얼음 카드: 저항도 튀어 오름도 없이 스르르 비켜남
          else if (rel < 0) {
            const kick = (1.1 + push * 1.6) * Math.min(1, (0.25 / b.r) ** 1.3) * w;
            b.vx += nx * kick - rel * nx * 0.5;
            b.vz += nz * kick - rel * nz * 0.5;
            if (push > 0.05) b.byHero = 1.5; // 몰랑이가 민 공은 바람이 불어도 밖으로 떨어뜨릴 수 있음
            if (push > 0.4) b.vy = (1.2 + push * 0.6) * w; // 통 튀어 오름
            if (push > 0.05) drag += push * Math.min(3, b.r / 0.3) * (b.cap ? 1.5 : 1) / w; // 크고 무거울수록, 세게 밀수록 큼
            if (b.cool <= 0) { sfx.bonk(Math.min(1, 0.4 + push * 0.5), b.r); b.cool = 0.25; chara.poke(0.25); }
          }
        }
      }
    }
    if (drag > 0 && phase === 'play') dragTire(drag);
    // 공끼리
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], c = B[j];
      if (a.held || c.held || a.falling || c.falling) continue;
      const dx = c.mesh.position.x - a.mesh.position.x, dz = c.mesh.position.z - a.mesh.position.z;
      const d = Math.hypot(dx, dz), min = a.r + c.r;
      if (d < min && d > 1e-4) {
        const nx = dx / d, nz = dz / d, over = (min - d) / 2;
        a.mesh.position.x -= nx * over; a.mesh.position.z -= nz * over;
        c.mesh.position.x += nx * over; c.mesh.position.z += nz * over;
        const rel = (c.vx - a.vx) * nx + (c.vz - a.vz) * nz;
        if (rel < 0) {
          const ma = a.r ** 3, mc = c.r ** 3, j2 = (-1.8 * rel) / (1 / ma + 1 / mc);
          a.vx -= (j2 / ma) * nx; a.vz -= (j2 / ma) * nz;
          c.vx += (j2 / mc) * nx; c.vz += (j2 / mc) * nz;
          if (-rel > 0.6 && a.cool <= 0) { sfx.bonk(Math.min(1, -rel * 0.3), (a.r + c.r) / 2); a.cool = 0.2; }
        }
      }
    }
    const gone = [];
    for (const b of B) {
      if (b.held) continue;
      // 굴러가며 서서히 멈춤
      const sp = Math.hypot(b.vx, b.vz);
      const fr = Math.max(0, 1 - dt * (b.ice > 0 ? 2.2 : climate.roll ?? 0.5)); // 잘 굴러가게 (밀린 공이 금방 서지 않음)
      if (b.byHero > 0) b.byHero -= dt;
      if (wind.k && !b.cap && !b.falling) { // 바람 빠르기까지만 밀림. 바닥 끝에 가까우면 약해져서 공이 끝에 눌리지 않음
        const p = b.mesh.position, out = p.x * wind.x + p.z * wind.z > 0 ? THREE.MathUtils.clamp((FLOOR_R - b.r - Math.hypot(p.x, p.z)) / 1.2, wind.spill ? 0.35 : 0, 1) : 1;
        const k = Math.max(0, wind.k - b.vx * wind.x - b.vz * wind.z) * Math.min(1, 1.8 * dt / Math.max(0.6, b.r / 0.25)) * out; b.vx += wind.x * k; b.vz += wind.z * k;
      }
      b.vx *= fr; b.vz *= fr;
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.z += b.vz * dt;
      // 통통 튀기 (바닥 밖으로 나간 공은 받쳐 줄 바닥이 없어 그대로 떨어짐)
      const offFloor = b.falling && Math.hypot(b.mesh.position.x, b.mesh.position.z) > FLOOR_R + b.r * 0.2;
      if (b.cap && !b.falling && !b.held) { b.y = 0; b.vy = 0; } // 오뚝이 공은 늘 바닥에 붙어서 기우뚱 (뜨거나 다른 공 위에 얹히지 않음)
      if (b.y > 0 || b.vy > 0 || offFloor) {
        b.vy -= 9 * dt; b.y += b.vy * dt;
        if (!offFloor && b.y < 0) { b.y = 0; if (b.boing && b.vy < -1) { sfx.bonk(Math.min(1, -b.vy * 0.16), b.r); b.vy *= -b.boing; b.boing = b.boing > 0.5 ? b.boing * 0.88 : 0; } else b.vy = b.vy < -1 ? -b.vy * 0.45 : 0; }
      }
      if (b.falling) {
        // 가장자리를 넘어가는 중엔 바깥으로 계속 굴러가고, 아래로 기울며 떨어짐
        const rr = Math.hypot(b.mesh.position.x, b.mesh.position.z) || 1;
        const vn = (b.vx * b.mesh.position.x + b.vz * b.mesh.position.z) / rr;
        if (vn < 0.7) { b.vx += (b.mesh.position.x / rr) * (0.7 - vn); b.vz += (b.mesh.position.z / rr) * (0.7 - vn); }
        if (b.y < -9) gone.push(b);
      }
      b.mesh.position.y = b.r + b.y;
      // 기운 상자에 부딪히면 튕김
      for (const c of env.cubes) {
        if (c.broken || c.sky) continue;
        const dx = b.mesh.position.x - c.g.position.x, dz = b.mesh.position.z - c.g.position.z, d = Math.hypot(dx, dz), min = b.r + 0.33;
        if (d < min && d > 1e-4) {
          const nx = dx / d, nz = dz / d;
          b.mesh.position.x = c.g.position.x + nx * min; b.mesh.position.z = c.g.position.z + nz * min;
          const vn = b.vx * nx + b.vz * nz;
          if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vz -= 1.6 * vn * nz; }
          // 불꽃 슛이 상자에 꽝: 내구력이 크게 깎임
          if (b.fire > 0 && !c.float && (phase === 'play' || phase === 'useItem')) {
            b.fire = 0; c.shake = 1; sfx.thud(0.9); sfx.bonk(1, 0.1); chara.poke(0.4);
            for (let k = 0; k < 8; k++) flamePuff(c.g.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, Math.random() * 0.5, (Math.random() - 0.5) * 0.5)), 0.5);
            if (damage(c, ATK.kick)) breakCubeNow(c, '불꽃 슛! 상자가 와장창!'); else say('불꽃 슛! 쾅!! 금이 갔다');
          }
        }
      }
      for (const c of env.capsules) {
        if (c.opened || c.inBall || c.away || c.falling) continue; // 공 속에 숨은 캡슐은 아직 없는 것과 같음
        const dx = b.mesh.position.x - c.g.position.x, dz = b.mesh.position.z - c.g.position.z, d = Math.hypot(dx, dz), min = b.r + 0.22;
        if (d < min && d > 1e-4) {
          const nx = dx / d, nz = dz / d;
          b.mesh.position.x = c.g.position.x + nx * min; b.mesh.position.z = c.g.position.z + nz * min;
          const vn = b.vx * nx + b.vz * nz;
          if (vn < 0 && c !== opening) { const k = 0.35 * w * Math.min(1, b.r / 0.35); c.vx = (c.vx || 0) + vn * nx * k; c.vz = (c.vz || 0) + vn * nz * k; } // 가챠도 조금 밀림
          if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vz -= 1.6 * vn * nz; }
        }
      }
      // 장식물에 부딪히면 튕김
      if (!b.falling) {
        const h = pushFromProps(b.mesh.position, b.r * 0.9, b.y || 0);
        if (h) { const vn = b.vx * h.nx + b.vz * h.nz; if (vn < 0) { b.vx -= 1.6 * vn * h.nx; b.vz -= 1.6 * vn * h.nz; if (-vn > 1 && (b.cool || 0) <= 0) { sfx.bonk(Math.min(0.6, -vn * 0.15), b.r); b.cool = 0.2; } } }
      }
      // 바닥 가장자리: 보이지 않는 벽 없음. 테두리가 둥글게 깎여 있어서
      // 가장자리에 닿은 공은 바깥으로 기울어 굴러가다가, 중심이 넘어가면 떨어짐
      if (b.cap && !b.falling) keepIn(b, b.mesh.position, FLOOR_R - b.r - 0.05, dt);
      else if ((wind.hold || b.rim) && !b.falling && !b.windOut) {
        // 바람에 밀려 끝에 닿은 공(rim)은 몰랑이가 밀거나 마법, 폭발처럼 세게 밀리기 전까지 떨어지지 않음. 바람이 그치면 살짝 안쪽으로 굴러 돌아옴
        const p = b.mesh.position, lim = FLOOR_R - b.r - 0.05, d = Math.hypot(p.x, p.z) || 1, vn = (b.vx * p.x + b.vz * p.z) / d;
        if (b.byHero > 0 || (!wind.k && vn > 1.6)) b.rim = false;
        else {
          if (d > lim) { if (wind.k && wind.spill > 0) { wind.spill--; b.windOut = true; b.rim = false; } else { b.rim = true; b.keepT = 1; keepIn(b, p, lim, dt); } }
          if (b.rim && !wind.k) { if (d < lim - 0.3) b.rim = false; else { b.vx -= p.x / d * 0.5 * dt; b.vz -= p.z / d * 0.5 * dt; } }
        }
      }
      const r = Math.hypot(b.mesh.position.x, b.mesh.position.z), maxR = FLOOR_R - b.r - 0.05;
      if (r > maxR && !b.falling && b.heavy) {
        // 오뚝이 공: 경사에 저절로 끌려가지는 않고, 중심이 넘어갈 만큼 밀리면 떨어짐 (잠시 뒤 가운데로 돌아옴)
        if (r > FLOOR_R - b.r * 0.25) { b.falling = true; b.vy = 0; lastFallSay = clock; say('앗, 가챠 공이 떨어졌다!'); sfx.fallAway(b.r); }
      } else if (r > maxR && !b.falling) {
        const nx = b.mesh.position.x / r, nz = b.mesh.position.z / r;
        const vn = b.vx * nx + b.vz * nz;
        // 테두리 경사: 바깥쪽으로 갈수록 세게 끌려감 (안쪽으로 굴러오는 중이면 조금 약하게)
        const k = Math.min((r - maxR) / (b.r + 0.05), 1);
        const pull = (1.2 + 5 * k) * (vn < 0 ? 0.6 : 1);
        b.vx += nx * pull * dt; b.vz += nz * pull * dt;
        if (r > FLOOR_R - b.r * 0.25) {
          b.falling = true;
          if (clock - lastFallSay > 4) { lastFallSay = clock; say(['앗, 공이 떨어졌다!', '잘 가~ 공아!', '데구르르… 툭!'][Math.floor(Math.random() * 3)]); }
          sfx.fallAway(b.r);
        }
      }
      // 캡슐이 든 공: 오뚝이. 밀리면 기우뚱했다가 흔들흔들 일어서는데, 설 자리도 민 쪽으로 조금씩 옮겨 감
      if (b.cap && !b.falling) {
        if (!b.home) { b.home = { x: b.mesh.position.x, z: b.mesh.position.z }; b.tx = 0; b.tz = 0; b.tvx = 0; b.tvz = 0; }
        { const mx = b.mesh.position.x - b.home.x, mz = b.mesh.position.z - b.home.z;
          if (b.ice > 0) { b.home.x = b.mesh.position.x; b.home.z = b.mesh.position.z; }
          else if (Math.hypot(mx, mz) > 0.06) { const k = 1 - Math.exp(-dt * 2.6 * w); b.home.x += mx * k; b.home.z += mz * k; } }
        const ox = b.mesh.position.x - b.home.x, oz = b.mesh.position.z - b.home.z;
        b.vx -= ox * 24 * dt; b.vz -= oz * 24 * dt;          // 제자리로 끌어당김
        const dmp = Math.exp(-dt * 2.4); b.vx *= dmp; b.vz *= dmp; // 몇 번 흔들리다 멈춤
        // 기울기: 밀린 쪽으로 기우뚱 → 스프링처럼 반대로 넘어갔다 돌아옴
        const wantX = THREE.MathUtils.clamp(oz * 1.4 + b.vz * 0.12, -0.7, 0.7), wantZ = THREE.MathUtils.clamp(-ox * 1.4 - b.vx * 0.12, -0.7, 0.7);
        b.tvx += ((wantX - b.tx) * 60 - b.tvx * 5) * dt; b.tvz += ((wantZ - b.tz) * 60 - b.tvz * 5) * dt;
        b.tx += b.tvx * dt; b.tz += b.tvz * dt;
        b.mesh.rotation.set(b.tx, 0, b.tz);
        const dd = Math.hypot(b.mesh.position.x - pos.x, b.mesh.position.z - pos.z);
        if (dd < 2.2 && !b.said && Math.hypot(ox, oz) > 0.15) { b.said = true; say(inv.includes('awl') ? '어? 오뚝이처럼 다시 돌아오네… 속에 뭔가 묵직한 게 들었어!' : '오뚝이처럼 돌아오는 공… 속에 뭔가 있는데, 터뜨릴 게 없네'); }
      }
      // 호미에 콕 눌린 공: 잠깐 납작해졌다가 통 하고 돌아옴
      if (b.squashT != null) {
        b.squashT += dt; const u = b.squashT, s0 = b.s0 ?? (b.s0 = b.mesh.scale.x);
        const k = u < 0.08 ? u / 0.08 : Math.max(0, 1 - (u - 0.08) / 0.25) * Math.cos((u - 0.08) * 20);
        b.mesh.scale.set(s0 * (1 + 0.25 * k), s0 * (1 - 0.35 * k), s0 * (1 + 0.25 * k));
        if (u > 0.4) { b.mesh.scale.setScalar(s0); b.squashT = null; }
      }
      // 구르는 회전: 이동 방향에 수직인 축으로 거리/반지름 만큼
      if (sp > 1e-3 && !b.cap) {
        axis.set(b.vz, 0, -b.vx).normalize();
        qr.setFromAxisAngle(axis, (sp * dt) / b.r);
        b.mesh.quaternion.premultiply(qr);
      }
    }
    // 저 아래로 사라진 공은 정리
    for (const b of gone) {
      if (b.cap) { sendBack(b); continue; } // 가챠를 품은 공은 가운데로 돌아옴
      const i = B.indexOf(b); if (i >= 0) B.splice(i, 1);
      env.group.remove(b.mesh);
      if (goal && goal.kind === 'ball' && goal.ball === b) goal = null;
      if (spreeTarget === b) spreeTarget = null;
    }
  }
  // 마법 바람을 맞은 뒤 잠깐은 가챠(캡슐, 오뚝이 공)가 바닥 끝에서 멈춤. 바람을 쓸 때마다 가챠가 떨어져 빛기둥이 열리지 않게
  const KEEP_T = 3.5;
  function keepIn(o, p, lim, dt) {
    if (!(o.keepT > 0)) return;
    o.keepT -= dt; const r = Math.hypot(p.x, p.z); if (r <= lim) return;
    const nx = p.x / r, nz = p.z / r, vn = o.vx * nx + o.vz * nz; p.x = nx * lim; p.z = nz * lim;
    if (vn > 0) { o.vx -= vn * nx; o.vz -= vn * nz; }
  }
  // ── 바닥의 가챠 캡슐: 밀리면 조금 미끄러지고, 밖으로 나가면 떨어짐
  function updateCaps(dt) {
    const L = env.capsules.filter((c) => !c.opened && !c.inBall && !c.away && c !== opening);
    for (const c of L) {
      const p = c.g.position; c.vx ??= 0; c.vz ??= 0;
      if (c.falling) {
        const r = Math.hypot(p.x, p.z) || 1; c.vy -= 9 * dt;
        p.x += (p.x / r) * 0.8 * dt; p.z += (p.z / r) * 0.8 * dt; p.y += c.vy * dt; c.g.rotation.x += dt * 4;
        if (p.y < -9) sendBack(c);
        continue;
      }
      const sp = Math.hypot(c.vx, c.vz);
      if (sp > 1.5) { c.vx *= 1.5 / sp; c.vz *= 1.5 / sp; }
      const k = Math.exp(-dt * 3); c.vx *= k; c.vz *= k;
      p.x += c.vx * dt; p.z += c.vz * dt;
      pushFromProps(p, 0.2);
      const apart = (q, min) => { const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d < min) { const a = d > 1e-3 ? 1 / d : 0; p.x = q.x + (a ? dx * a : 1) * min; p.z = q.z + dz * a * min; } };
      for (const q of env.cubes) if (!q.broken && !q.float) apart(q.g.position, 0.48);
      for (const q of L) if (q !== c && !q.falling) apart(q.g.position, 0.44);
      keepIn(c, p, FLOOR_R - 0.3, dt);
      if (Math.hypot(p.x, p.z) > FLOOR_R - 0.12) {
        c.falling = true; c.vy = 0; if (goal && goal.cap === c) goal = null;
        lastFallSay = clock; say('앗, 가챠가 떨어졌다!'); sfx.fallAway(0.25);
      }
    }
  }
  // ── 떨어진 가챠(오뚝이 공, 캡슐)가 돌아오는 길: 가운데에 빛기둥이 열리고 → 위에서 툭 → 빛이 닫힘. 한 번에 하나씩
  const backQueue = [], BACK_Y = 2.4; let back = null; // BACK_Y: 빛 속에서 떨어지기 시작하는 높이 (화면 안)
  const backLight = (() => {
    const g = new THREE.Group(), mk = (geo, o) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#fff2c4', transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false })); m.userData.o = o; g.add(m); return m; };
    mk(new THREE.CylinderGeometry(0.75, 0.75, 9, 40, 1, true), 0.22).position.y = 4.5;
    mk(new THREE.CylinderGeometry(0.45, 0.45, 9, 40, 1, true), 0.25).position.y = 4.5;
    const disc = mk(new THREE.CircleGeometry(0.8, 40), 0.55); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.012;
    g.visible = false; scene.add(g); return g;
  })();
  const lightOpen = (k) => { backLight.visible = k > 0.01; backLight.scale.set(Math.max(k, 0.01), 1, Math.max(k, 0.01)); backLight.children.forEach((m) => (m.material.opacity = m.userData.o * k)); };
  function clearBack() { backQueue.length = 0; back = null; lightOpen(0); }
  function sendBack(o) {
    const m = o.mesh || o.g;
    if (o.mesh) { o.held = true; o.falling = false; if (goal && goal.ball === o) goal = null; if (spreeTarget === o) spreeTarget = null; }
    else { o.away = true; o.falling = false; }
    o.vx = o.vz = o.vy = 0; m.visible = false; m.position.set(0, 9, 0);
    backQueue.push(o);
  }
  function updateBack(dt) {
    if (!back) {
      while (backQueue.length && (backQueue[0].mesh ? !env.balls.includes(backQueue[0]) : backQueue[0].opened)) backQueue.shift(); // 기다리는 동안 사라진 것은 빛을 열지 않음
      if (!backQueue.length || heroOut || phase !== 'play') return; // 다른 장면 중에는 기다렸다가, 볼 수 있을 때 빛을 엶
      back = { o: backQueue.shift(), t: 0, y: BACK_Y, vy: 0, landed: -1 };
      tell(back.o.mesh ? '밖으로 떨어졌던 가챠 공이 빛을 타고 돌아와요' : '밖으로 떨어졌던 가챠 캡슐이 빛을 타고 돌아와요');
      sfx.part('tag');
      if (phase === 'play' && !goal) gaze({ x: 0, z: 0 }, 1.6);
    }
    const o = back.o, m = o.mesh || o.g, base = o.mesh ? o.r : 0;
    back.t += dt;
    lightOpen(back.landed < 0 ? ease(Math.min(back.t / 0.6, 1)) : 1 - ease(THREE.MathUtils.clamp((back.t - back.landed - 0.35) / 0.6, 0, 1)));
    if (back.landed >= 0) {
      if (back.hop) hopAway(back, o, m, base, dt);
      if (back.t > back.landed + 0.95 && !back.hop) { back = null; lightOpen(0); }
      return;
    }
    if (o.mesh ? !env.balls.includes(o) : o.opened) { back.landed = back.t; return; } // 오는 길에 터졌으면 빛만 닫음
    // 빛이 열릴 때부터 무엇이 오는지 빛 속에 떠 있는 것이 보임
    m.visible = true; m.rotation.set(0, back.t * 2, 0);
    if (back.t < 0.6) { m.position.set(0, base + BACK_Y + 0.5 * (1 - ease(back.t / 0.6)), 0); return; }
    back.vy -= 14 * dt; back.y = Math.max(0, back.y + back.vy * dt);
    m.position.set(0, base + back.y, 0);
    if (back.y > 0) return;
    back.landed = back.t;
    // 가운데 딱 멈추지 않고 통통 튀며 빈 쪽으로 굴러감 (Neo). 바닥 안쪽에서만, 상자·몰랑이는 피함
    let best = 0, bs = -1e9;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 + Math.random() * 0.4, ex = Math.sin(a) * 2, ez = Math.cos(a) * 2;
      let sc = Math.random() * 0.6 - 1.5 / (0.3 + Math.hypot(ex - pos.x, ez - pos.z));
      for (const c of env.cubes) if (!c.broken && !c.float) sc -= 1.2 / (0.2 + Math.hypot(ex - c.g.position.x, ez - c.g.position.z));
      if (sc > bs) { bs = sc; best = a; }
    }
    const sp = 1.4 + Math.random() * 0.6;
    back.hop = { vx: Math.sin(best) * sp, vz: Math.cos(best) * sp, vy: Math.min(-back.vy * 0.5, 5), y: 0, n: 0 };
    back.vy = 0;
    sfx.thud(0.8); if (Math.hypot(pos.x, pos.z) < 1) chara.poke(0.8);
    say('툭! 가챠가 돌아왔다!');
    nudgeAround(0, 0);
  }
  function nudgeAround(x, z) {
    for (const b of env.balls) {
      if (b.heavy || b.held || b.falling) continue;
      const dx = b.mesh.position.x - x, dz = b.mesh.position.z - z, d = Math.hypot(dx, dz);
      if (d < 1.2 && d > 1e-3) { const k = (1.2 - d) * 2.5; b.vx += dx / d * k; b.vz += dz / d * k; }
    }
  }
  function hopOverlap(o, x, z, myR) {
    for (const b of env.balls) if (b !== o && !b.held && !b.falling && (b.heavy || b.cap) && Math.hypot(x - b.mesh.position.x, z - b.mesh.position.z) < myR + b.r - 0.04) return true;
    for (const c of env.capsules) if (c !== o && !c.opened && !c.away && !c.inBall && c.g.visible && Math.hypot(x - c.g.position.x, z - c.g.position.z) < myR + 0.28) return true;
    for (const c of env.cubes) if (!c.broken && !c.float && Math.hypot(x - c.g.position.x, z - c.g.position.z) < myR + 0.38) return true;
    for (const m of solidProps()) if (Math.hypot(x - m.position.x, z - m.position.z) < propCol(m).r + myR - 0.04) return true;
    return false;
  }
  const HOP_R = FLOOR_R - 1.6; // 튀어도 이 안쪽에서 멈춤 (다시 밖으로 떨어지지 않게)
  function hopAway(bk, o, m, base, dt) {
    const h = bk.hop;
    h.vy -= 14 * dt; h.y += h.vy * dt;
    let x = m.position.x + h.vx * dt, z = m.position.z + h.vz * dt;
    const r = Math.hypot(x, z);
    if (r > HOP_R) { x *= HOP_R / r; z *= HOP_R / r; h.vx *= 0.3; h.vz *= 0.3; }
    for (const c of env.cubes) { // 상자에 부딪히면 튕겨 나옴
      if (c.broken || c.float) continue;
      const dx = x - c.g.position.x, dz = z - c.g.position.z, d = Math.hypot(dx, dz), need = (o.r || 0.3) + 0.4;
      if (d < need && d > 1e-3) { x = c.g.position.x + dx / d * need; z = c.g.position.z + dz / d * need; const vn = (h.vx * dx + h.vz * dz) / d; if (vn < 0) { h.vx -= 1.6 * vn * dx / d; h.vz -= 1.6 * vn * dz / d; } }
    }
    // 다른 물체와 부딪힘 (Neo: 겹쳐 놓이면 안 됨). 가벼운 빈 공은 밀어 내고, 무거운 공·캡슐·장식물·몰랑이에는 튕겨 나옴
    const myR = o.mesh ? o.r : 0.3, low = h.y < 0.6;
    const bounceOff = (nx, nz) => { const vn = h.vx * nx + h.vz * nz; if (vn < 0) { h.vx -= 1.7 * vn * nx; h.vz -= 1.7 * vn * nz; } };
    if (low) {
      for (const b of env.balls) {
        if (b === o || b.held || b.falling) continue;
        const bp = b.mesh.position, dx = x - bp.x, dz = z - bp.z, d = Math.hypot(dx, dz), need = myR + b.r;
        if (d >= need) continue;
        const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, over = need - d;
        if (!b.heavy && !b.cap && b.r < myR * 1.6) { // 가벼운 공은 툭 밀려남
          bp.x -= nx * over; bp.z -= nz * over; b.vx = (b.vx || 0) - nx * (1.2 + Math.hypot(h.vx, h.vz)); b.vz = (b.vz || 0) - nz * (1.2 + Math.hypot(h.vx, h.vz));
          h.vx *= 0.85; h.vz *= 0.85;
        } else { x += nx * over; z += nz * over; bounceOff(nx, nz); }
      }
      for (const c of env.capsules) {
        if (c === o || c.opened || c.away || c.inBall || !c.g.visible) continue;
        const dx = x - c.g.position.x, dz = z - c.g.position.z, d = Math.hypot(dx, dz), need = myR + 0.32;
        if (d < need) { const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0; x = c.g.position.x + nx * need; z = c.g.position.z + nz * need; bounceOff(nx, nz); }
      }
      { const dx = x - pos.x, dz = z - pos.z, d = Math.hypot(dx, dz), need = myR + 0.35;
        if (d < need) { const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0; x = pos.x + nx * need; z = pos.z + nz * need; bounceOff(nx, nz); chara.poke(0.4); } }
    }
    { const q = { x, z }, hit = pushFromProps(q, myR, h.y); if (hit) { x = q.x; z = q.z; bounceOff(hit.nx, hit.nz); } }
    { const r2 = Math.hypot(x, z); if (r2 > HOP_R) { x *= HOP_R / r2; z *= HOP_R / r2; } }
    if (h.y <= 0) {
      h.y = 0;
      if (h.vy < -1.2 && h.n < 3) { h.vy = -h.vy * 0.45; h.n++; sfx.bonk(0.4, 0.05); nudgeAround(x, z); }
      else { h.vy = 0; const k = Math.exp(-dt * 5); h.vx *= k; h.vz *= k; }
    }
    m.position.set(x, base + h.y, z);
    if (h.y === 0 && h.n > 0 && Math.hypot(h.vx, h.vz) < 0.12 && hopOverlap(o, x, z, myR)) { // 아직 겹치면 빈 쪽으로 조금 더 굴러감
      const a = Math.random() * Math.PI * 2; h.vx = Math.sin(a) * 0.8; h.vz = Math.cos(a) * 0.8; h.tries = (h.tries || 0) + 1;
      if (h.tries > 12) { const sp = findSpot(Math.random, { rMin: 1, gapCube: myR + 0.5, gapCap: myR + 0.4, ballPad: myR }); if (sp) { const k = Math.min(1, HOP_R / Math.hypot(sp[0], sp[1])); x = sp[0] * k; z = sp[1] * k; clearBalls(x, z, myR); m.position.set(x, base, z); } h.vx = h.vz = 0; h.tries = -1e9; }
    }
    if (h.y === 0 && h.n > 0 && Math.hypot(h.vx, h.vz) < 0.12) { // 다 굴렀으면 평소처럼 돌려 놓음
      if (o.mesh) { o.held = false; o.y = 0; o.vx = o.vz = o.vy = 0; o.home = { x, z }; o.tx = o.tz = 0; o.tvx = h.vx * 6 + 1.2; o.tvz = h.vz * 6 + 0.8; } else o.away = false;
      bk.hop = null;
    }
  }
  // ── 주인공이 바닥 끝 밖으로 떨어짐 (Neo): 가운데 빛기둥에서 툭 떨어져 체력과 방어력이 함께 줄고, 아래 물체를 밀어내며 철푸덕 자빠짐
  // 떨어진 값 (Neo): 바닥에 닿는 순간 전체 체력의 30%. 남은 체력이 30%보다 적으면 라이프가 하나 사라짐. 방어력은 가득의 절반이 줄고, 보호막으로 체력을 막지 못함
  const FALL_HP = 0.3, FALL_GUARD = 0.5;
  function fallHurt() {
    const dead = energy < FALL_HP - 1e-6;
    hpLag = energy; hpLagWait = 0.45; // 줄어든 만큼이 잠깐 밝게 남았다가 스르르 사라짐
    energy = dead ? 0 : Math.max(0, energy - FALL_HP); if (energy < 0.005) { energy = 0; down = true; }
    guard = Math.max(0, guard - FALL_GUARD); guardWait = GUARD_WAIT; gaugeHit('hp'); gaugeHit('def');
    ouchEl.classList.remove('on'); void ouchEl.offsetWidth; ouchEl.classList.add('on');
    spillHearts(dead ? 12 : 7); sfx.part('key');
    return dead;
  }
  let heroOut = null, touchedAt = -99; // touchedAt: 사람이 마지막으로 화면이나 키를 누른 때
  for (const ev of ['pointerdown', 'pointerup', 'keydown', 'keyup']) window.addEventListener(ev, () => { touchedAt = clock; }, true);
  function edgeOut(vx, vz) {
    const r = Math.hypot(pos.x, pos.z);
    if (r < FLOOR_R - 0.52 || (vx * pos.x + vz * pos.z) / (r || 1) < 0.3) return false; // 끝에서 바깥쪽으로 밀릴 때만
    // 기운을 다 모은 뒤에는 떨어지지 않음. 10초 넘게 아무도 만지지 않아 혼자 움직이는 중에 체력이 모자라면 끝에서 버팀 (안 보는 사이에 라이프를 잃지 않게)
    const careful = clock - touchedAt > 10 && !pressing && energy < FALL_HP;
    if (careful || heroOut || env.open >= 1 || doorOpening || filled.length >= stage.need || ['fall', 'descend', 'land', 'enter', 'doorScene', 'drop', 'release', 'timeUp'].includes(phase)) {
      const m = (FLOOR_R - 0.5) / r; pos.x *= m; pos.z *= m;
      if (careful && clock - lastFallSay > 4) { lastFallSay = clock; say('으앗, 떨어질 뻔했다!'); }
      return false;
    }
    const nx = pos.x / r, nz = pos.z / r, out = Math.max(1.2, vx * nx + vz * nz);
    dropHeld(); goal = null; sitT = null; standUp(); kbX = kbZ = 0; awlSpree = 0; scare = null; ex.press = 0; ex.tilt = 0;
    if (dizzyStars.length) { dizzyStars.forEach((st) => scene.remove(st)); dizzyStars = []; }
    heroOut = { st: 'off', vx: nx * out, vz: nz * out, vy: 1.6, y: 0, lt: 0, land: 0 };
    phase = 'heroOut'; pt = 0; chara.setState('fall'); hopV = 0;
    sfx.part('arm'); say(['으아아— 떨어진다!', '앗, 발이 허공에—!', '히익, 바닥이 없어!'][Math.floor(Math.random() * 3)]);
    return true;
  }
  function heroOutStep(dt, t) {
    const h = heroOut; if (!h) { phase = 'play'; return; }
    if (h.st === 'off') { // 바닥 밖으로 휙 떨어짐
      h.vy -= 14 * dt; h.y += h.vy * dt; pos.x += h.vx * dt; pos.z += h.vz * dt; pos.y = h.y;
      ex.armL = ex.armR = 2.6; ex.kickL = ex.kickR = 0.4 + Math.sin(pt * 18) * 0.3; ex.eyes = 0.2;
      if (pt > 1.0) { h.st = 'wait'; chara.root.visible = false; pos.set(0, 9, 0); ex.armL = ex.armR = ex.kickL = ex.kickR = 0; say('어… 어디로 떨어지려나?'); }
      return;
    }
    if (h.st === 'wait') { if (back && pt < 6) return; /* 먼저 돌아오던 물건을 기다리되, 오래는 안 기다림 */ h.st = 'light'; h.lt = 0; sfx.part('tag'); }
    if (h.st === 'light') { // 가운데에 빛기둥이 열림
      h.lt += dt; lightOpen(ease(Math.min(h.lt / 0.6, 1)));
      if (h.lt > 0.6) { h.st = 'drop'; h.y = 8; h.vy = 0; chara.root.visible = true; yaw = Math.random() * Math.PI * 2; }
      return;
    }
    if (h.st === 'drop') {
      h.vy -= 14 * dt; h.y = Math.max(0, h.y + h.vy * dt); pos.set(0, h.y, 0);
      ex.armL = ex.armR = 2.2; ex.eyes = 0.2;
      if (h.y > 0) return;
      // 철푸덕! 아래 공은 튕겨 나가고, 상자·캡슐·장식물에 걸리면 옆으로 밀려나 자빠짐
      shockwave(1.6); sfx.thud(1.1); chara.poke(1.4); pos.y = 0;
      for (const c of env.cubes) if (!c.broken && !c.float) { const dx = pos.x - c.g.position.x, dz = pos.z - c.g.position.z, d = Math.hypot(dx, dz); if (d < 0.75) { const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0; pos.x = c.g.position.x + nx * 0.75; pos.z = c.g.position.z + nz * 0.75; c.shake = 1; } }
      for (const c of env.capsules) if (!c.opened && !c.away && !c.inBall && c.g.visible) { const dx = c.g.position.x - pos.x, dz = c.g.position.z - pos.z, d = Math.hypot(dx, dz); if (d < 0.7) { const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0; c.g.position.x = pos.x + nx * 0.7; c.g.position.z = pos.z + nz * 0.7; } }
      pushFromProps(pos, 0.3);
      chara.setState('idle'); h.st = 'flat'; h.land = 0;
      h.dead = fallHurt();
      say(['철푸덕!', '쿵! 아이고…', '털썩—!'][Math.floor(Math.random() * 3)]); tell(h.dead ? '체력이 모자라서 라이프가 하나 사라져요' : '떨어져서 체력이 30% 줄었어요');
      return;
    }
    if (h.st === 'flat') { // 바로 철푸덕 누움 → 별이 빙글 → 영차
      h.land += dt; const hold = 1.6;
      if (h.dead && h.land > 0.12 + hold - 0.1) { lightOpen(0); heroOut = null; loseLife('fall'); return; } // 누운 채로 화면이 하얘지고 다시 시작
      if (down && h.land > 0.12 + hold - 0.1) { lightOpen(0); heroOut = null; phase = 'rest'; pt = 0.3; restUp = 0; lieFlat(1, 1); say('힘이 다 빠졌다…'); return; } // 체력이 바닥났으면 누운 채로 쪽잠
      const a = Math.min(h.land / 0.12, 1), up = h.land > 0.12 + hold ? Math.min((h.land - 0.12 - hold) / 0.3, 1) : 0;
      lieFlat(a * (1 - up), h.land > 0.12 && up < 1 ? 1 - up : 0);
      lightOpen(1 - ease(THREE.MathUtils.clamp((h.land - 0.3) / 0.6, 0, 1)));
      if (up >= 1) { standUp(); lightOpen(0); heroOut = null; phase = 'play'; pt = 0; lastInput = t; hopV = Math.max(hopV, 1.4); say('휴… 다시 돌아왔다!'); }
    }
  }
  function shockwave(strength) {
    // 몰랑이가 뚝 떨어지면 근처 공들이 밀려남
    for (const b of env.balls) {
      const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.6 && d > 1e-3) {
        const k = (1.6 - d) * strength;
        b.vx += (dx / d) * k * 1.8; b.vz += (dz / d) * k * 1.8; b.vy += k * 1.5;
      }
    }
  }

  // 발견한 대상과 몰랑이를 한 화면에 담도록 잠깐 줌 아웃
  let revealUntil = -1;
  const revealTarget = new THREE.Vector3();
  // 발견한 곳을 바라보기: 몸을 돌려 쳐다봄 (걷는 중이면 고개만)
  let gazeUntil = -1;
  const gazeTarget = new THREE.Vector3();
  function gaze(target, seconds) {
    gazeTarget.set(target.x, 0, target.z);
    gazeUntil = clock + seconds;
  }
  const angTo = (tx, tz) => Math.atan2(tx - pos.x, tz - pos.z);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let reachedFront = false;
  function reveal(target, seconds) {
    revealTarget.set(target.x, 0, target.z);
    revealUntil = clock + seconds;
  }

  function dropHeld() {
    const b = goal && goal.held;
    if (!b) return;
    b.held = false; b.y = Math.max(0, b.mesh.position.y - b.r); b.vy = 0;
  }
  // 도착해서 하는 행동
  function actGoal(dt, t) {
    const g = goal, k = g.t;
    const face = (x, z) => { yaw += wrap(angTo(x, z) - yaw) * (1 - Math.exp(-dt * 8)); };
    if (g.kind === 'floor') {
      if (!g.said) { g.said = true; say(FLOOR_LINES[Math.floor(Math.random() * FLOOR_LINES.length)]); ex.headTilt = 0.2; chara.poke(0.5); }
      if (k > 0.4 && k < 1.6) ex.headYaw = Math.sin((k - 0.4) * 4) * 0.6; // 두리번
      if (k > 1.6) goal = null;
    } else if (g.kind === 'prop') {
      const o = g.obj.position; face(o.x, o.z);
      if (g.tool) { // 도구가 있으면 치움: 망치와 호미는 부서질 때까지 쾅쾅, 레이저와 온풍기는 겨눠서 씀
        if (g.end) { if (k > g.end) { ex.tilt = 0; goal = null; } else hammerPose(dt, g.u += dt, 0.5); return; }
        if (!obst.here(g.obj) || !inv.includes(g.tool)) { ex.tilt = 0; goal = null; return; }
        if (g.tool === 'laser' || g.tool === 'heater') { if (k > 0.25) { goal = null; aimProp = g.obj; startUse(g.tool); } return; }
        if (!g.said) { g.said = true; equip(g.tool); }
        const P = g.tool === 'homi' ? 0.75 : 0.95, u = k % P; g.u = u; hammerPose(dt, u, 0.5);
        if (u >= 0.5 && u - dt < 0.5) { if (chopProp(g.obj)) g.end = k + 0.4; else say(['쾅!', '쾅쾅!', '한 번 더!'][Math.min(2, g.n = (g.n ?? -1) + 1)]); }
        return;
      }
      if (!g.said) { g.said = true; say('이게 뭐지?'); qMark.visible = true; ex.headTilt = 0.25; }
      if (k > 1.0 && !g.said2) {
        g.said2 = true; qMark.visible = false;
        say(PROP_LINE[g.name] || '신기하게 생겼다!'); if (g.obj.userData.grounded && !propTold) { propTold = true; tell('망치나 호미가 있으면 길을 막는 것을 부술 수 있어요'); }
        chara.poke(g.name === 'cactus' ? 1.4 : 0.6);
        if (g.name === 'cactus') sfx.part('tag'); else sfx.part('cheek');
        if (g.obj.userData.grounded) ex.armR = 1.6; // 손 뻗어 만져 봄
        else ex.armL = ex.armR = 2.2; // 손 뻗어 보기
      }
      if (k > 2.4) goal = null;
    } else if (g.kind === 'pest') {
      const o = g.pest, p = (o.mesh || o.m).position; face(p.x, p.z);
      if (o.kind === 'storm') { // 너무 높음: 바람이 있으면 바람으로
        if (inv.includes('fan') && (ammo.fan ?? 0) > 0) { yaw = angTo(p.x, p.z); goal = null; equip('fan'); startUse('fan'); return; }
        if (inv.includes('gust') && magicOk('gust')) { goal = null; startUse('gust'); return; }
        if (!g.said) { g.said = true; ex.armR = 2.4; say('너무 높아! 바람으로 날려 버리면 좋겠는데…'); }
        if (k > 1.4) goal = null;
        return;
      }
      if (!g.said) { g.said = true; g.tool = pestTool(); if (g.tool) equip(g.tool); }
      if (g.tool) hammerPose(dt, k, 0.5); else ex.kickR = k < 0.32 ? -0.6 : k < 0.7 ? 1.1 : 0;
      if (k > 0.5 && !g.hit) {
        g.hit = true; const d = Math.hypot(p.x - pos.x, p.z - pos.z) || 1;
        if (pests.strike(pos.x + (p.x - pos.x) / d * 0.6, pos.z + (p.z - pos.z) / d * 0.6, 0.45, g.tool ? ATK.hammer : 0)) { if (g.tool) tire(TIRE.awl); say(g.tool ? '에잇! 저리 가!' : '뻥! 저리 가!'); } else say('앗, 도망갔다!');
      }
      if (k > 1.15) { ex.tilt = 0; ex.kickR = 0; goal = null; }
    } else if (g.kind === 'door') {
      const dp = env.door.position; face(dp.x, dp.z);
      if (!g.said) { g.said = true; ex.armR = 1.4; if (filled.length >= stage.need) say('곧 열릴 것 같아!'); else { say('문 위 칸을 기운으로 다 채우면 열릴 것 같아'); tell(`문 위 기운 칸 ${filled.length}/${stage.need}`); } }
      if (k > 1.8) goal = null;
    } else if (g.kind === 'orb') {
      goal = null; // 닿으면 기운 효과가 알아서 시작됨
    } else if (g.kind === 'cube') {
      const c = g.cube; goal = null; c.denyUntil = 0; startBreak(c);
    } else if (g.kind === 'capsule') {
      const c = g.cap; goal = null; startOpen(c);
    } else if (g.kind === 'item') {
      const it = g.it; goal = null; pickUp(it);
    } else if (g.kind === 'ball') {
      const b = g.ball, bp = b.mesh.position;
      if (!g.mode && equipped === 'awl') {
        // 팔이 닿을 만큼 붙지 않았으면 (장식물·가장자리에 밀려 덜 다가간 경우) 공 쪽으로 바로 한 발 더
        const gap = Math.hypot(bp.x - pos.x, bp.z - pos.z) - b.r;
        if (gap > 0.45 && (g.tries = (g.tries || 0) + 1) < 4) { const d = gap + b.r; g.sp = { x: bp.x - (bp.x - pos.x) / d * (b.r + 0.25), z: bp.z - (bp.z - pos.z) / d * (b.r + 0.25), bx: bp.x, bz: bp.z, rad: 0.08 }; g.t = 0; return; }
        face(bp.x, bp.z); if (k > 0.25) { goal = null; awlTarget = b; startUse('awl'); } return;
      }
      if (!g.mode && equipped === 'fan') { face(bp.x, bp.z); if (k > 0.25) { goal = null; startUse('fan'); } return; }
      if (!g.mode) { g.mode = ballAct++ % 2 ? 'throw' : 'kick'; if (b.r > 0.42) g.mode = 'kick'; g.big = b.r > 0.42; }
      const dir = new THREE.Vector3(bp.x - pos.x, 0, bp.z - pos.z);
      if (dir.lengthSq() < 1e-6) dir.set(Math.sin(yaw), 0, Math.cos(yaw));
      dir.normalize();
      if (g.mode === 'kick') {
        face(bp.x, bp.z);
        if (!g.said) { g.said = true; say(g.big ? '으읏, 너무 커서 못 들겠다… 차 볼까?' : '차 볼까?'); }
        if (k > 0.35 && k < 0.55) ex.kickR = -0.6; // 발 뒤로
        if (k > 0.55 && !g.kicked) {
          g.kicked = true; ex.kickR = 1.1; // 뻥!
          const kk = Math.min(1, (0.3 / b.r) ** 1.2) * heft();
          b.vx += dir.x * 3.4 * kk; b.vz += dir.z * 3.4 * kk; b.vy = 1.8 * kk;
          sfx.bonk(1, b.r); chara.poke(0.8); say('뻥!');
        }
        if (k > 1.6) { say('와, 잘 굴러간다~'); goal = null; }
      } else {
        // 들어 올려서 → 던지기
        if (!g.held && !g.thrown) { face(bp.x, bp.z); if (!g.said) { g.said = true; say('영차! 들어 볼까?'); } }
        if (k > 0.4 && !g.held && !g.thrown) { g.held = b; b.held = true; b.vx = b.vz = b.vy = 0; chara.poke(0.6); }
        if (g.held) {
          const up = Math.min((k - 0.4) / 0.5, 1);
          ex.armL = ex.armR = 2.7 * up;
          const top = 1.35 + b.r;
          bp.x += (pos.x - bp.x) * (1 - Math.exp(-dt * 10));
          bp.z += (pos.z - bp.z) * (1 - Math.exp(-dt * 10));
          bp.y += (pos.y + b.r + (top - b.r) * up - bp.y) * (1 - Math.exp(-dt * 10));
          if (k > 1.0 && !g.said2) { g.said2 = true; say('던져 보자~'); }
          if (k > 1.6) {
            g.held = null; g.thrown = true; b.held = false;
            const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
            b.vx = fwd.x * 3.0; b.vz = fwd.z * 3.0; b.vy = 3.2; b.y = bp.y - b.r;
            bp.addScaledVector(fwd, 0.25);
            ex.armL = ex.armR = 1.2; chara.poke(1.0); sfx.part('arm'); say('휙!');
          }
        }
        if (g.thrown && k > 2.6) { say('멀리 날아갔다!'); goal = null; }
      }
    }
  }

  // ── 가챠 캡슐과 도구
  // 받침에 따라 을/를
  const eul = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? '을' : '를'); };
  const ITEMS = {
    hammer: { name: '망치', short: '망치', icon: '🔨', line: '망치다! 이걸로 기운 상자를 깰 수 있겠어' },
    awl: { name: '송곳', short: '송곳', icon: '📌', line: '뾰족한 송곳! 공을 찌르면… 펑?' },
    fan: { name: '작은 송풍기', short: '송풍기', icon: '🌀', line: '작은 송풍기! 바람으로 공을 날려 볼까' },
    springs: { name: '스프링 신발', short: '스프링', icon: '🦘', line: '스프링 신발! 높이 뛸 수 있겠다' },
    gun: { name: '구슬공기총', short: '공기총', icon: '🔫', line: '구슬공기총! 구슬이 15발 들어 있어' },
    heater: { name: '온풍기', short: '온풍기', icon: '🔥', line: '온풍기다! 눈이랑 얼음을 녹일 수 있겠어' },
    laser: { name: '레이저 총', short: '레이저', icon: '⚡', line: '레이저 총! 뭐든 녹여 버릴 수 있어. 충전은 상자 두 개쯤' },
    // 마법서 조각: 조각마다 마법이 하나씩 (종류가 다름)
    lift: { name: '둥실 쿵 마법서 조각', short: '둥실 쿵', icon: '📜', line: '물건을 둥실 들어 올렸다가 쿵! 떨어뜨리는 마법이래' },
    squash: { name: '쪼글 펑 마법서 조각', short: '쪼글 펑', icon: '📜', line: '물건을 쪼글쪼글 쪼그라트려 펑! 터뜨리는 마법이래' },
    gust: { name: '휘휘 쏴아 마법서 조각', short: '쏴아', icon: '📜', line: '머리 위에 모은 바람을 쏴아 쏟아서 퍼뜨리는 마법이래' },
    manadrink: { name: '마나 음료', short: '마나', icon: '🧪', line: '마나 음료다! 마시면 마나가 가득 차' },
    drink: { name: '에너지 음료', short: '음료', icon: '🥤', line: '에너지 음료다! 지칠 때 마시면 힘이 나겠어' },
    // 쓸모없는 것들
    duck: { name: '고무 오리', short: '오리', icon: '🦆', line: '고무 오리…? 이걸 어디다 쓰지' },
    umbrella: { name: '꼬마 우산', short: '우산', icon: '☂️', line: '꼬마 우산! …여기 비 와?' },
    horn: { name: '파티 피리', short: '피리', icon: '🎉', line: '파티 피리다! 뭔가 대단한 일이…?' },
    car: { name: '미니 자동차', short: '자동차', icon: '🚗', line: '미니 자동차다! 뒤로 당겼다 놓으면… 부웅?' },
    trumpet: { name: '고무 트럼펫', short: '트럼펫', icon: '🎺', line: '고무 트럼펫! 꾹 누르면 소리가 나겠지?' },
    homi: { name: '호미', short: '호미', icon: '⛏️', line: '호미다! 상자를 콕콕 찍으면 금이 가겠어' },
    bow: { name: '활과 화살', short: '활', icon: '🏹', line: '활과 화살! 화살은 3발, 맞히기만 하면 뭐든 한 방!' },
    // 스페셜: 스포츠 공 속에만 숨어 있음
    bat: { name: '홈런 방망이', short: '방망이', icon: '🏏', line: '홈런 방망이! 크게 휘두르면 공들이 날아가겠어' },
    balloons: { name: '풍선 다발', short: '풍선', icon: '🎈', line: '풍선 다발! 꼭 쥐면 둥실 떠오르겠다' },
    hoop: { name: '블랙홀 골대', short: '골대', icon: '🌀', line: '블랙홀 골대! 세우면 공을 빨아들인대' },
    boots: { name: '황금 축구화', short: '축구화', icon: '👟', line: '황금 축구화! 공을 차면 불꽃 슛!' },
    helmet: { name: '돌진 헬멧', short: '헬멧', icon: '🪖', line: '돌진 헬멧! 쓰고 달리면 다 비켜!' },
    battery: { name: '무한 배터리', short: '배터리', icon: '🔋', line: '레이저 총에 끼우면 충전이 끝없이!' },
  };
  // 스포츠 공 → 속에 든 스페셜 가챠 (하나씩 쉽게 바꿀 수 있게 여기 한곳에)
  const SPORT = { baseball: 'bat', volley: 'balloons', basket: 'hoop', soccer: 'boots', football: 'helmet' };
  const SPECIALS = Object.values(SPORT);
  const MAGIC = MAGIC_LIST.map((m) => m.id); // 조각마다 다른 마법. 한 번 얻으면 가방에 남음. 새 마법을 더하려면: closet.js MAGIC_LIST, ITEMS, MANA, 단계표 magic, build_magic.py, updateMagic
  const DRINKS = ['drink', 'manadrink']; // 마시는 것: 에너지 음료(체력 30%), 마나 음료(마나 가득). 안 마시면 다음 공간에도 가져감
  const WEAR = ['springs', 'boots', 'helmet', 'battery', ...DRINKS, ...MAGIC]; // 몸에 입거나 주머니에 넣는 것: 두 손 제한에 안 들어감
  const USELESS = ['duck', 'umbrella', 'horn', 'car', 'trumpet'];
  const ITEM_SCALE = { bow: 1.5, bat: 1.25, balloons: 1.1, hoop: 1.4, boots: 1.0, helmet: 1.0, hammer: 1.15, duck: 1.6, umbrella: 2.3, horn: 2.6, gun: 1.5, laser: 1.5, heater: 1.05, car: 1.7, trumpet: 1.5, homi: 1.25, drink: 1.25, manadrink: 1.25 };
  const chopTool = () => (inv.includes('hammer') ? 'hammer' : inv.includes('homi') ? 'homi' : null); // 상자 깨는 도구: 망치 먼저, 없으면 호미
  // 쓸 수 있는 횟수가 정해진 도구 (다 쓰면 버림)
  const CHARGES = { bow: 3, gun: 15, fan: 3, heater: 3, laser: 100, bat: 5, balloons: 1, hoop: 1, boots: 5, helmet: 2 }; // 레이저는 % (초당 25%, 상자 하나 1.5초)
  // 두 손에 두 가지만 들 수 있음 (스프링 신발은 발에 신으니 따로). 나머지는 바닥에 내려놓고, 다시 집을 수 있음
  const handItems = () => inv.filter((k) => !WEAR.includes(k));
  let floorItems = [];
  // 송풍기 방향: 앞쪽 부채꼴 안에 빈 공이 가장 많은 쪽
  function bestFanYaw() {
    let best = yaw, bn = -1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, fx = Math.sin(a), fz = Math.cos(a);
      let n = 0;
      for (const b of env.balls) {
        if (b.heavy || b.falling) continue;
        const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz);
        if (d < 0.3 || d > 6) continue;
        if ((dx * fx + dz * fz) / d > 0.8) n++;
      }
      if (n > bn) { bn = n; best = a; }
    }
    return best;
  }
  const snowLeft = () => solidProps().filter((m) => obst.type(m) === 'snow' && obst.here(m));
  function keepScore(k) {
    if (k === 'umbrella' && stage.climate.rain && !closet.wearing(RAIN.coat)) return 5; // 비 오는 공간에서는 쓸모가 있음
    if (USELESS.includes(k)) return 0;
    if (k === 'hammer') return env.cubes.some((c) => !c.broken) && filled.length < stage.need ? 9 : 1;
    if (k === 'awl') return hiddenCaps().length ? 7 : 2;
    if (k === 'homi') return inv.includes('hammer') ? 2 : env.cubes.some((c) => !c.broken) && filled.length < stage.need ? 8.5 : 1;
    if (k === 'laser') return 8;
    if (k === 'bow') return (ammo.bow ?? 0) > 0 ? 7 : 0;
    if (SPECIALS.includes(k)) return (ammo[k] ?? 0) > 0 ? 20 : 0; // 스페셜은 다 쓸 때까지 가장 먼저 손에 듦
    if (k === 'fan') return (ammo.fan ?? 0) > 0 ? 6.5 : 0; // 쓸 수 있는 송풍기는 쉽게 내려놓지 않음
    if (k === 'heater') return (ammo.heater ?? 0) > 0 && snowLeft().length ? 4 : 0;
    return 3 + (ammo[k] || 0) * 0.01;
  }
  function putDown(k) {
    inv = inv.filter((x) => x !== k);
    autoDemo = autoDemo.filter((x) => x !== k);
    if (k === 'awl') awlSpree = 0;
    if (equipped === k) equipped = null;
    if (held && held.userData.k === k) { held.parent.remove(held); held = null; }
    { const rm = takeRest(k); if (rm) rm.parent && rm.parent.remove(rm); }
    const m = itemModel(k);
    m.scale.setScalar(ITEM_SCALE[k] || 0.85);
    const side = floorItems.length % 2 ? 1 : -1, a = yaw + side * 1.2;
    let x = pos.x + Math.sin(a) * 0.55, z = pos.z + Math.cos(a) * 0.55;
    const rr = Math.hypot(x, z); if (rr > FLOOR_R - 0.5) { x *= (FLOOR_R - 0.5) / rr; z *= (FLOOR_R - 0.5) / rr; }
    m.position.set(x, 0.05, z); m.rotation.set(Math.PI / 2, Math.random() * 6.28, 0, 'YXZ');
    env.group.add(m);
    floorItems.push({ k, m, ammo: ammo[k] });
    delete ammo[k];
    sfx.bonk(0.3, 0.06);
    renderItems();
  }
  // 새로 손에 들 자리 만들기: 손이 차 있으면 덜 중요한 것 하나를 내려놓음
  function makeRoom(newK) {
    if (WEAR.includes(newK)) return null;
    const hs = handItems().filter((k) => k !== newK);
    if (hs.length < 2) return null;
    const drop = hs.slice().sort((a, b) => keepScore(a) - keepScore(b))[0];
    putDown(drop);
    // 스페셜 때문에 잠깐 내려놓은 도구는 스페셜을 다 쓰고 나서 다시 집음
    if (SPECIALS.includes(newK) && keepScore(drop) > 0) { const fi = floorItems.find((f) => f.k === drop); if (fi) fi.back = true; }
    return drop;
  }
  function pickUp(fi) {
    const i = floorItems.indexOf(fi); if (i < 0) return;
    const dropped = makeRoom(fi.k);
    floorItems.splice(i, 1); env.group.remove(fi.m);
    if (!inv.includes(fi.k)) inv.push(fi.k);
    if (fi.ammo != null) ammo[fi.k] = fi.ammo;
    if (fi.k === 'fan' && (fi.ammo ?? 0) > 0) for (let i = 0; i < fi.ammo; i++) autoDemo.push('fan'); // 다시 집은 송풍기도 남은 횟수를 다 쓰고 버림
    equipped = null; equip(fi.k);
    chara.poke(0.5); sfx.part('arm');
    tell(dropped ? `${ITEMS[dropped].name} 대신 ${eul(ITEMS[fi.k].name)} 집었어요` : `${eul(ITEMS[fi.k].name)} 다시 집었어요`);
    if (fi.k === 'laser' && inv.includes('battery') && !laserInf && phase === 'play') startUse('battery'); // 갖고 있던 무한 배터리를 바로 끼움
  }
  let downSaid = false, restUp = 0;
  let sitT = null; // 엉덩방아 진행 시간
  const FLAT_TILT = 1.45, FLAT_LIFT = 0.0; // 뒤로 자빠질 때 기울기·높이
  let flatLift = 0.2, flatFix = 0; // flatFix: 누운 높이를 맞춘 횟수 (몇 번만 맞추고 고정해야 덜덜 떨지 않음)
  // 누운 인형(옷·모자 포함)의 가장 낮은 점 높이 (바닥 = 0). 꼭짓점을 듬성듬성만 봄
  const _lv = new THREE.Vector3();
  function dollLowest() {
    let lo = Infinity; const skip = new Set();
    for (const g of chara.gear()) g.traverse((o) => skip.add(o)); // 손에 든 도구·스프링 신발은 빼고 몸과 옷만
    chara.root.updateWorldMatrix(true, true);
    chara.root.traverse((o) => {
      if (!o.isMesh || !o.visible || skip.has(o) || o === chara.shadow || o.userData.isOutline || o.material?.transparent) return;
      const pa = o.geometry.attributes.position; if (!pa) return; const step = Math.max(1, Math.floor(pa.count / 60));
      for (let k = 0; k < pa.count; k += step) { _lv.fromBufferAttribute(pa, k); if (o.isSkinnedMesh) o.applyBoneTransform(k, _lv); o.localToWorld(_lv); if (_lv.y < lo) lo = _lv.y; }
    });
    return lo === Infinity ? null : lo; // 바닥은 y = 0
  }
  const AWL_HIT = 0.48; // 송곳이 닿는 순간
  const SIT_HOLD = () => (awlSpree > 0 ? 0.7 : 1.5); // 엉덩방아 후 얼떨떨한 시간
  let ammo = {}, hornUses = 0, hornPushed = 0, dizzyStars = [];
  const pellets = []; // 날아가는 구슬
  // ── HP: 상자와 공마다 체력이 있고, 도구마다 공격력만큼 깎임. 맞은 것 위에만 HP 막대와 깎인 숫자가 뜸
  // 상자 30 (1단계에서 망치 세 번), 공중 상자도 30 (뛰어서 내려치면 더 세서 두 번), 빈 공은 크기만큼 5~16, 캡슐 든 공 20 (송곳 두 번), 반짝 공 10
  // 도구 수치는 단계 방어력이 가장 높을 때(두 배)까지 보고 맞춤: 망치 3 → 5번, 뛰어 치기 2 → 4번, 송곳은 작은 공이면 언제나 한 번
  const ATK = { kick: 16, homi: 8, hammer: 12, hammerJump: 18, homiJump: 12, lift: 35, liftHard: 14, squash: 45, squashHard: 24, gust: 24, gustHard: 12, awl: 12, gun: 4, gunHard: 2, laser: 20, heater: 24, bolt: 32, fire: 32, hand: 0 };
  const hpMax = (o) => (o.hpMax ??= o.mesh ? (o.heavy ? 14 : Math.round(THREE.MathUtils.clamp(o.r * 32, 5, 16))) : o.sky ? 10 : 30);
  const hpOf = (o) => (o.hpNow ??= hpMax(o));
  const hpBars = new Map();
  function hpAnchor(o) {
    if (o.prop) return o.prop.position.clone().add(new THREE.Vector3(0, Math.min(propCol(o.prop).h, 1.3) + 0.2, 0));
    return o.mesh ? o.mesh.position.clone().add(new THREE.Vector3(0, o.r + 0.28, 0)) : o.g.position.clone().add(new THREE.Vector3(0, o.sky ? 0.8 : 0.58, 0));
  }
  function drawHpBar(e, o) {
    const g = e.ctx, W = 256, H = 64, max = hpMax(o), now = Math.max(0, hpOf(o)), k = now / max;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(58,42,74,0.85)'; g.beginPath(); g.roundRect(4, 14, W - 8, 40, 20); g.fill();
    g.fillStyle = k > 0.5 ? '#7ee07a' : k > 0.25 ? '#ffc94d' : '#ff5f6b';
    if (k > 0) { g.beginPath(); g.roundRect(10, 20, Math.max(28, (W - 20) * k), 28, 14); g.fill(); }
    e.tex.needsUpdate = true;
  }
  function showHp(o, dmg) {
    let e = hpBars.get(o);
    if (!e) {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      sp.scale.set(0.7, 0.175, 1); sp.renderOrder = 20;
      scene.add(sp);
      e = { sp, ctx: cv.getContext('2d'), tex, until: 0, shown: -1 };
      hpBars.set(o, e);
    }
    if (e.shown !== Math.ceil(hpOf(o))) { e.shown = Math.ceil(hpOf(o)); drawHpBar(e, o); }
  }
  const dmgPops = [];
  function spawnDmg(at, dmg) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
    const g = cv.getContext('2d');
    g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = 'rgba(60,20,40,0.9)'; g.fillStyle = dmg > 0 ? '#ffe14d' : '#cfd6e6';
    const txt = dmg > 0 ? `-${Math.round(dmg)}` : '0';
    g.strokeText(txt, 64, 34); g.fillText(txt, 64, 34);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    sp.scale.set(0.5, 0.25, 1); sp.renderOrder = 21;
    sp.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.12, 0));
    scene.add(sp); dmgPops.push({ sp, life: 0.9 });
  }
  // 맞힘: 공격력만큼 깎고, 0이 되면 true
  // 실제로 깎이는 양 = 도구 공격력 × (몰랑이 공격력 / 10) ÷ 단계 방어력. 방어력은 단계표(stages.js)의 def, 0.84배에서 20단계 2배까지
  // 캐릭터 레벨이 권장 레벨보다 낮으면 그만큼 더 단단함 (hero-level.js shortfall)
  const lack = () => shortfall(level + 1, closet.hero.now().level, tries.lost);
  const defense = () => stage.def * lack().tough;
  const power = () => heroStats().atk / BASE.atk / defense();
  // 공 무게: 방어력과 함께 무거워져 덜 밀리고, 공격력이 높으면 다시 수월해짐. 0.45 아래로는 안 내려가서 언제나 밀림
  const heft = () => THREE.MathUtils.clamp(power(), 0.45, 1.15);
  function damage(o, dmg, quiet) {
    dmg *= power();
    hpOf(o); o.hpNow = Math.max(0, o.hpNow - dmg);
    showHp(o, quiet ? null : dmg);
    if (o.hpNow < 0.05) o.hpNow = 0; // 소수점 찌꺼기 때문에 한 번 더 때리지 않게
    return o.hpNow <= 0;
  }
  // ── 몰랑이 체력과 방어력. 방어력은 보호막 (Neo): 맞으면 방어력이 먼저 깎이고, 0이 되면 그때부터 체력이 빠짐.
  // 도구질과 공 밀기처럼 힘쓰는 일은 데미지가 아니라서 체력에서 바로 조금씩. 다 닳으면 자빠져서 반쯤 찰 때까지 쉼. 제한 시간은 쉬는 동안에도 흐름
  const TIRE = { swing: 4, homi: 2, jump: 6, awl: 3, snake: 20, water: 15, confetti: 10, knock: 25, burst: 18 };
  const REST_T = 5.4, BREATH = 0.9; // 바닥에서 절반까지 차는 시간, 짧은 숨 한 번
  let breathT = 0;
  // 배가 오르내리는 것이 보이게 화면에 비스듬히 옆으로 누움
  function lieSideways(dt) {
    const front = Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z), side = wrap(yaw - front) < 0 ? -1.15 : 1.15;
    yaw += wrap(front + side - yaw) * (1 - Math.exp(-dt * 9));
  }
  // 체력 0%: 쪽잠 (Neo). 눈을 꼭 감고 짧게 새근새근 숨 쉬는 동안 머리 위로 z z z. 자는 동안 체력이 참
  let zTexes = null, zN = 0;
  function napLying(dt) {
    lieSideways(dt);
    const n0 = Math.floor(breathT / BREATH); breathT += dt; const u = breathT % BREATH / BREATH, w = 0.5 - 0.5 * Math.cos(u * Math.PI * 2); // w: 0 다 내쉼 ~ 1 가득 들이쉼
    ex.press = 0.42 * w;
    if (Math.floor(breathT / BREATH) > n0 || breathT <= dt) { sfx.snooze(); if (breathT <= dt || zN % 3 === 0) say(breathT <= dt ? '꾸벅… 쪽잠 좀 잘게…' : '새근… 새근…'); zUp(); }
    gain(0.5 * dt / REST_T);
    if (!down) { breathT = 0; ex.press = 0; napped = true; }
  }
  // z 하나가 머리에서 흔들흔들 커지며 떠오름 (작은 z, 중간 z, 큰 Z 차례로)
  function zUp() {
    zTexes ??= ['z', 'z', 'Z'].map((c) => bubble(c).material.map);
    const i = zN++ % 3, m = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTexes[i], color: '#cfe6ff', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    m.renderOrder = 21; env.group.add(m);
    const at = chara.joints.head.localToWorld(new THREE.Vector3(0, 0.55, 0.35));
    magicBits.push({ m, zzz: at, size: 0.24 + i * 0.07, life: 2.2, max: 2.2 });
  }
  // 깨어나면 기지개 (Neo): 두 팔을 머리 위로 쭈욱, 발끝으로 서서 좌우로 기우뚱 → 부르르 털고 끝
  const STRETCH_T = 1.9, NAP_DIST = 3.5; // NAP_DIST: 쪽잠 자는 동안 카메라 거리
  let napped = false, stretchT = null;
  function stretch(dt) {
    if (stretchT === 0) { sfx.yawn(); say('흐아아암~ 쭈우욱!'); }
    stretchT += dt; const u = Math.min(stretchT / STRETCH_T, 1), up = ease(Math.min(u / 0.28, 1)) * (1 - ease(THREE.MathUtils.clamp((u - 0.74) / 0.14, 0, 1)));
    const front = Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z); yaw += wrap(front - yaw) * (1 - Math.exp(-dt * 8)); // 화면을 보고
    ex.armL = ex.armR = 2.15 * up; ex.tilt = -0.16 * up; ex.headTilt = -0.2 * up; ex.press = -0.6 * up; ex.headYaw = Math.sin(u * Math.PI * 3) * 0.3 * up;
    ex.eyes = u < 0.74 ? 0.12 : 1;
    if (u > 0.82) ex.headYaw = Math.sin(stretchT * 38) * 0.22 * (1 - u) / 0.18; // 도리도리
    if (u < 1) return false;
    stretchT = null; napped = false; standUp(); return true;
  }
  let down = false; // 체력이 바닥나 누워 쉬어야 하는지
  const START_HP = 0.5; // 1단계를 새로 시작하거나 라이프를 잃고 다시 할 때의 체력 (Neo: 50%부터). 방어력은 가득. 단계를 깨고 넘어갈 때는 그대로 이어짐
  let energy = START_HP; // 0~1 (꾸미기를 바꿔 입어도 비율은 그대로)
  const lifeBar = (() => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    sp.scale.set(0.8, 0.2, 1); sp.renderOrder = 22; sp.visible = false; scene.add(sp);
    return { sp, g: cv.getContext('2d'), tex, shown: -1 };
  })();
  // 주인공 말풍선: 체력 막대 바로 위를 따라다님. 쪽잠 땐 zzz를 피해 왼쪽으로 치우치고, 바람 덩이가 떠 있으면 머리 왼쪽 옆으로 감
  const _sp = new THREE.Vector3(), _su = new THREE.Vector3(), SPEECH_AVOID = ['#top', '#gauges', '#side', '#dock', '#status'].map((q) => document.querySelector(q));
  let avoidBoxes = [], avoidAt = 0;
  window.addEventListener('resize', () => { speech.w = 0; avoidAt = 0; });
  function placeSpeech() {
    const now = performance.now();
    if (now > statusUntil) status.classList.remove('on');
    if (now > speech.until) { speechEl.classList.remove('on'); return; }
    speechEl.classList.toggle('away', !chara.root.visible || !!lvFx); // 레벨 업 글자가 떠 있는 동안에는 잠깐 비켜 줌
    const W = canvas.clientWidth, H = canvas.clientHeight, side = !!airOrb;
    if (side !== speech.side) { speech.side = side; speechEl.classList.toggle('side', side); }
    if (!speech.w) { speech.w = speechEl.offsetWidth; speech.h = speechEl.offsetHeight; }
    if (now > avoidAt) { avoidAt = now + 250; avoidBoxes = SPEECH_AVOID.map((el) => el.getBoundingClientRect()); }
    const { w, h } = speech, up = _su.setFromMatrixColumn(camera.matrixWorld, side ? 0 : 1);
    if (side) chara.joints.head.localToWorld(_sp.set(0, 0.3, 0)).addScaledVector(up, -0.55); else _sp.copy(lifeBar.sp.position).addScaledVector(up, 0.12);
    _sp.project(camera);
    const ax = (_sp.x + 1) / 2 * W, ay = (1 - _sp.y) / 2 * H, clamp = THREE.MathUtils.clamp;
    let x = clamp(side ? ax - w - 12 : ax - w * (down ? 0.85 : 0.5), 8, W - w - 8), y = side ? ay - h / 2 : ay - h - 12;
    // 버튼과 게이지를 가리지 않게: 위쪽 것은 그 아래로, 아래쪽 것은 그 위로
    let lo = 8, hi = H - h - 8;
    for (const b of avoidBoxes) if (b.left < x + w && b.right > x) { if (b.top < H / 2) lo = Math.max(lo, b.bottom + 6); else hi = Math.min(hi, b.top - h - 14); }
    y = clamp(y, lo, Math.max(lo, hi));
    speechEl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    speechEl.style.setProperty('--tail', `${clamp(ax - x, 18, w - 18).toFixed(1)}px`); // 꼬리는 늘 머리 쪽
  }
  // 떨어져서 체력이 줄어드는 효과 (Neo): 막대에서 줄어든 만큼이 밝게 남았다가 사라지고, 화면 가장자리가 붉어지고, 몸에서 하트가 쏟아짐
  let hpLag = 0, hpLagWait = 0, heartTex = null; // hpLag: 줄어들기 전 체력에서 지금 체력까지 따라 내려옴
  const hearts = [], ouchEl = document.querySelector('#ouch'), hpTrack = document.querySelector('#gauges .hp i');
  function spillHearts(n) {
    if (!heartTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
      g.beginPath(); g.moveTo(32, 54); g.bezierCurveTo(2, 34, 6, 10, 20, 10); g.bezierCurveTo(27, 10, 32, 16, 32, 20); g.bezierCurveTo(32, 16, 37, 10, 44, 10); g.bezierCurveTo(58, 10, 62, 34, 32, 54); g.closePath();
      g.lineWidth = 6; g.strokeStyle = '#3a2a2e'; g.stroke(); g.fillStyle = '#ff5f8a'; g.fill();
      g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); g.moveTo(32, 18); g.lineTo(26, 28); g.lineTo(37, 34); g.lineTo(31, 46); g.stroke(); // 금 간 하트
      heartTex = new THREE.CanvasTexture(c); heartTex.colorSpace = THREE.SRGBColorSpace;
    }
    for (let i = 0; i < n; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })), a = (i / n) * Math.PI * 2 + Math.random() * 0.5, sp = 0.9 + Math.random() * 0.7;
      m.renderOrder = 23; m.scale.setScalar(0.2 + Math.random() * 0.08); m.position.set(pos.x, 0.45, pos.z); scene.add(m);
      hearts.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 2.6 + Math.random() * 1.2, t: 0 });
    }
  }
  function updateHearts(dt) {
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i]; h.t += dt; h.vy -= 6.5 * dt;
      h.m.position.x += h.vx * dt; h.m.position.z += h.vz * dt; h.m.position.y = Math.max(0.1, h.m.position.y + h.vy * dt);
      h.m.material.opacity = THREE.MathUtils.clamp((1.5 - h.t) / 0.5, 0, 1); h.m.material.rotation = Math.sin(h.t * 7 + i) * 0.3;
      if (h.t > 1.5) { scene.remove(h.m); h.m.material.dispose(); hearts.splice(i, 1); }
    }
    if (hpLag > energy) { if (hpLagWait > 0) hpLagWait -= dt; else hpLag -= dt * 0.45; }
    if (hpLag < energy) hpLag = energy;
  }
  function tire(n) { energy = Math.max(0, energy - n / closet.stats().hp); if (energy <= 0) down = true; }
  // 보호막: 방어력 1이 데미지 GUARD_HP 만큼 막음. 맞고 나서 GUARD_WAIT 초 쉬면 GUARD_T 초에 걸쳐 가득까지 다시 참
  const GUARD_HP = 3, GUARD_WAIT = 4, GUARD_T = 20;
  let guard = 1, guardWait = 0; // guard: 0~1, 남은 방어력 (꾸미기를 바꿔 입어도 비율은 그대로)
  function hurt(n) {
    const max = heroStats().def * GUARD_HP, had = guard * max, block = Math.min(n, had);
    guard = Math.max(0, (had - block) / max); if (guard < 0.005) guard = 0;
    guardWait = GUARD_WAIT;
    if (block > 0) gaugeHit('def');
    if (n > block) { tire(n - block); gaugeHit('hp'); }
    if (had > 0 && !guard) { sfx.crackle(0.5); guardSay = true; }
  }
  let guardSay = false; // 방어력이 막 바닥남 → 자빠졌다 일어난 뒤에 말함
  function gaugeHit(k) { const el = gaugeEl[k]; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
  // 공을 밀고 헤쳐 나갈 때의 저항: 닿을 때마다 조금씩 닳음. 1초에 DRAG_MAX까지만 닳아서 공이 빽빽해도 금세 쓰러지지 않음
  const DRAG = 0.16, DRAG_MAX = 4;
  let dragRoom = DRAG_MAX;
  function dragTire(n) { const k = Math.min(DRAG * n, dragRoom); if (k <= 0) return; dragRoom -= k; dragSum += k; tire(k); }
  let dragSum = 0;
  function gain(k) { energy = Math.min(1, energy + k); if (energy >= 0.5) down = false; }
  // 뒤로 벌렁 누운 자세 (k: 0 서 있음 ~ 1 누움). 머리 위로 별이 빙글
  function lieFlat(k, w) {
    if (k >= 1 && flatFix < 4) { const lo = dollLowest(); if (lo != null) flatLift = THREE.MathUtils.clamp(flatLift - lo, 0, 0.6); flatFix++; } // 다 누운 뒤 몇 번만 맞추고 고정: 머리·모자·가방까지 바닥에 딱 닿게
    ex.tilt = -FLAT_TILT * k; ex.lift = (FLAT_LIFT + flatLift + 0.05 * ex.press) * k; ex.kickL = ex.kickR = 0.25 * k; ex.splay = 0.3 * k;
    ex.armL = ex.armR = 1.2 * k;
    if (w <= 0) return;
    ex.headYaw = 0; ex.headTilt = -0.12 * w; ex.eyes = 1 - (down ? 0.9 : 0.75) * w; // 철푸덕 누운 채 가만히 (고개도 흔들지 않음)
    if (down) { dizzyStars.forEach((st) => scene.remove(st)); dizzyStars = []; return; } // 쪽잠 자는 동안은 별 없이
    if (!dizzyStars.length) dizzyStars = [0, 1, 2].map(() => { const b = bubble('★'); b.scale.setScalar(0.22); b.visible = true; b.material.color.set('#ffe066'); return b; });
    const hp = chara.joints.head.localToWorld(new THREE.Vector3(0, 0.62, 0));
    dizzyStars.forEach((st, i) => { const an = clock * 5 + i * 2.09; st.position.set(hp.x + Math.cos(an) * 0.3, hp.y + Math.sin(clock * 3 + i) * 0.04, hp.z + Math.sin(an) * 0.3); });
  }
  function standUp() {
    stretchT = null; napped = false;
    if (dizzyStars.length) { dizzyStars.forEach((st) => scene.remove(st)); dizzyStars = []; }
    flatLift = 0.2; flatFix = 0; ex.press = ex.puff = 0; breathT = 0; ex.tilt = ex.lift = 0; ex.kickL = ex.kickR = 0; ex.splay = 0; ex.armL = ex.armR = 0; ex.headYaw = 0; ex.headTilt = 0; ex.eyes = 1;
  }
  // 화면 왼쪽 위 게이지: 체력과 방어력은 지금 남은 만큼, 공격력은 가장 좋은 차림에 견준 만큼
  const gaugeEl = Object.fromEntries(['hp', 'atk', 'def'].map((k) => [k, document.querySelector(`#gauges .${k}`)]));
  const gaugeNow = {};
  // 기운 흡수: 기운 종류마다 두 가지 게이지가 가득 차오름 (마나는 언제나 함께).
  // 공격력과 방어력은 차림으로 정해진 값이라, 차오르면 잠깐 가장 좋은 차림만큼 강해졌다가 천천히 제 값으로 돌아옴
  const SURGE_T = 1.2, BOOST_HOLD = 10, BOOST_FADE = 20, gaugesEl = document.querySelector('#gauges');
  const STAT_NAME = { hp: '체력', atk: '공격력', def: '방어력' };
  const boost = { atk: 0, def: 0 }, boostHold = { atk: 0, def: 0 }; // 0~1, 남은 유지 시간(초)
  function heroStats() {
    const st = closet.stats();
    for (const k of ['atk', 'def']) if (boost[k] > 0) st[k] += Math.max(BEST[k] - st[k], st[k] * 0.3) * boost[k]; // 이미 가장 좋은 차림이어도 30%는 강해짐
    if (closet.bags.guarded(level)) st.def += GUARD_DEF; // 가게에서 산 방패: 이 단계 동안 보호막이 두꺼워짐
    return st;
  }
  let surge = null; // { e, t, from }
  const surgeAt = (i) => ease(THREE.MathUtils.clamp((surge.t - i * 0.18) / (SURGE_T - 0.36), 0, 1));
  function startSurge(e, delay) { if (surge) fillSurge(1); endSurge(); surge = { e, t: -delay, from: null }; }
  function endSurge() { surge = null; gaugesEl.classList.remove('surge'); for (const k in gaugeEl) gaugeEl[k].classList.remove('up'); }
  function fillSurge(done) {
    const from = surge.from ?? { hp: energy, atk: boost.atk, def: boost.def, guard }, at = (i) => done || surgeAt(i);
    surge.e.fill.forEach((k, i) => {
      const v = from[k] + (1 - from[k]) * at(i);
      if (k === 'hp') { energy = Math.max(energy, v); if (energy >= 0.5) down = false; } else { boost[k] = v; boostHold[k] = BOOST_HOLD; if (k === 'def') guard = Math.max(guard, from.guard + (1 - from.guard) * at(i)); }
    });
  }
  function updateSurge(dt) {
    // 기운 연출을 보는 동안에는 줄지 않음
    // 문으로 들어가 다음 단계에 떨어지는 동안에도 줄지 않아서, 오른 효과가 그대로 이어짐
    if (!surge && ticking && !doorOpening && !['spill', 'energy', 'drop', 'doorScene'].includes(phase)) for (const k in boost) { if (boostHold[k] > 0) boostHold[k] -= dt; else boost[k] = Math.max(0, boost[k] - dt / BOOST_FADE); }
    if (!surge) return;
    surge.t += dt;
    if (surge.t < 0) return;
    if (surge.from === null) {
      surge.from = { hp: energy, atk: boost.atk, def: boost.def, guard };
      gaugesEl.classList.add('surge');
      for (const k of surge.e.fill) gaugeEl[k].classList.add('up');
      tell(`${surge.e.name}: ${STAT_NAME[surge.e.fill[0]]}과 ${STAT_NAME[surge.e.fill[1]]}이 차올라요`);
    }
    fillSurge(0);
    for (let i = 0; i < 3; i++) { const at = SURGE_T - 0.36 + i * 0.18; if (surge.t >= at && surge.t - dt < at) sfx.fill(i * 2, 'star'); }
    if (surge.t > SURGE_T + 0.5) { fillSurge(1); endSurge(); }
  }
  function drawGauges() {
    const st = heroStats(), v = { hp: energy, atk: Math.min(1, st.atk / BEST.atk), def: guard };
    for (const k in boost) gaugeEl[k].classList.toggle('boost', boost[k] > 0.02);
    gaugeEl.def.classList.toggle('armored', closet.bags.guarded(level)); // 방패를 쓰면 막대도 두꺼워짐
    { const lag = Math.round(hpLag > energy ? hpLag * 100 : 0); if (lag !== gaugeNow.lag) { gaugeNow.lag = lag; hpTrack.style.setProperty('--lag', lag + '%'); } } // 막 줄어든 만큼
    for (const k in v) { const n = Math.round(v[k] * 100); if (n === gaugeNow[k]) continue; gaugeNow[k] = n; gaugeEl[k].querySelector('b').style.width = n + '%'; if (k !== 'atk') gaugeEl[k].classList.toggle('low', n <= 25); }
  }
  // ── 캐릭터 레벨 (hero-level.js): 경험치는 바로 저장되고, 레벨 업 축하는 다른 연출이 끝난 뒤에 함
  const lvEl = gaugesEl.querySelector('.lvl'), LVUP_T = 2.4;
  let shownHero = closet.hero.now().level, lvFx = null; // shownHero: 축하까지 마친 레벨, lvFx: 축하하는 중 { pillar, text, t, spark, low }. low: 위에 선물 카드가 있으면 글자를 발아래에
  // 레벨 옆의 주인공 얼굴: 꾸미기를 바꾸면 얼굴 그림도 새로 찍음
  const faceEl = lvEl.querySelector('.face'); let faceWear = null;
  function drawFace() {
    const wear = charaId + JSON.stringify(closet.save.wear); if (wear === faceWear) return;
    faceWear = wear; faceEl.src = closet.face(renderer, chara);
  }
  closet.onChange(drawFace); drawFace();
  function drawXp() {
    const h = closet.hero.now(), full = h.level > shownHero; // 축하를 기다리는 동안에는 가득 찬 채로
    lvEl.querySelector('span').textContent = `레벨 ${shownHero}${h.max && !full ? ' 만렙' : ''}`; lvEl.querySelector('b').style.width = `${full ? 100 : h.have / h.need * 100}%`;
    gaugesEl.setAttribute('aria-label', `레벨 ${shownHero}, 체력, 공격력, 방어력, 마나`);
  }
  function gainXp(n) {
    closet.hero.earn(n); drawXp();
    lvEl.classList.remove('got'); void lvEl.offsetWidth; lvEl.classList.add('got');
  }
  const pillarGeo = new THREE.CylinderGeometry(0.62, 0.62, 3.4, 36, 1, true).translate(0, 1.7, 0);
  const pillarTex = (() => { // 아래는 밝고 위로 갈수록 사라지는 빛
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 128;
    const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgba(255,226,120,.95)'); gr.addColorStop(0.45, 'rgba(255,214,90,.45)'); gr.addColorStop(1, 'rgba(255,214,90,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  function levelText(n) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 224;
    const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = '#3a2a2e';
    const put = (s, y, size, color) => { g.font = `900 ${size}px "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif`; g.lineWidth = size * 0.26; g.strokeText(s, 256, y); g.fillStyle = color; g.fillText(s, 256, y); };
    put('레벨 업!', 72, 104, '#ffd83d'); put(`레벨 ${n}`, 176, 62, '#ffffff');
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    sp.renderOrder = 24; return sp;
  }
  function endLevelUp() {
    if (!lvFx) return;
    scene.remove(lvFx.pillar, lvFx.text); lvFx.pillar.material.dispose(); lvFx.text.material.map.dispose(); lvFx.text.material.dispose(); lvFx = null;
  }
  function startLevelUp() {
    const was = shownHero, from = levelStats(was); shownHero = closet.hero.now().level; const to = levelStats(shownHero);
    drawXp(); lvEl.classList.remove('up'); void lvEl.offsetWidth; lvEl.classList.add('up');
    const pillar = new THREE.Mesh(pillarGeo, new THREE.MeshBasicMaterial({ map: pillarTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false }));
    pillar.renderOrder = 5; lvFx = { pillar, text: levelText(shownHero), t: 0, spark: 0, low: !giftCard.hidden }; scene.add(pillar, lvFx.text);
    sfx.levelUp(); chara.poke(1.4); if (phase === 'play') hopV = Math.max(hopV, 3.4);
    impactRing(pos.x, pos.z, '#ffd83d', 1.6);
    const more = Object.keys(STAT_NAME).filter((k) => to[k] > from[k]).map((k) => `${STAT_NAME[k]} +${to[k] - from[k]}`).join(', ');
    renderItems();
    const grown = magicTier(shownHero) > magicTier(was) && hasSpell(); // 마법에 새 효과가 생김
    tell(`레벨 ${shownHero} 달성!${more && ` ${more}`}${grown ? ' · 마법에 새 효과가 생겼어요!' : ''}`);
    if (grown) say('마법이 더 멋져졌어!');
  }
  function updateLevelUp(dt) {
    if (!lvFx) {
      if (closet.hero.now().level > shownHero && !down && (phase === 'play' && !surge && performance.now() > bannerUntil || phase === 'doorScene' && pt > GIFT.end)) startLevelUp();
      return;
    }
    const F = lvFx; F.t += dt;
    if (F.t > LVUP_T || !chara.root.visible) { endLevelUp(); return; }
    const grow = easeOutBack(Math.min(1, F.t / 0.35)), out = Math.min(1, (LVUP_T - F.t) / 0.5);
    F.pillar.position.set(pos.x, Math.max(0, pos.y) + 0.02, pos.z); F.pillar.scale.set(grow, Math.min(1, F.t / 0.3), grow); F.pillar.material.opacity = out * (0.75 + 0.12 * Math.sin(F.t * 14));
    F.text.scale.set(1.5 * grow, 1.5 * 224 / 512 * grow, 1); F.text.material.opacity = out;
    if (F.low) F.text.position.set(pos.x, pos.y - 0.5, pos.z); else { F.text.position.copy(lifeBar.sp.position); F.text.position.y += 0.5 + 0.12 * Math.min(1, F.t); }
    F.spark -= dt;
    if (F.spark <= 0 && F.t < LVUP_T - 0.6) {
      F.spark = 0.05; const a = Math.random() * Math.PI * 2, r = 0.35 + Math.random() * 0.35;
      sparkle(new THREE.Vector3(pos.x + Math.cos(a) * r, 0.1 + Math.random() * 0.9, pos.z + Math.sin(a) * r), ['#ffd83d', '#fff6c8', '#ff9db9', '#8fd0ff'][Math.floor(Math.random() * 4)], 0, 1.2 + Math.random(), 0, 0.16 + Math.random() * 0.1);
    }
  }
  drawXp();
  function updateLife(dt) {
    if (phase === 'play' && !down) gain(0.4 * dt / closet.stats().hp);
    if (guardWait > 0) guardWait -= dt; else if (phase === 'play' && !wet()) guard = Math.min(1, guard + dt / GUARD_T); // 비를 맞는 동안에는 차지 않음
    if (guardSay && phase === 'play' && !down) { guardSay = false; if (guard < 0.1) tell('방어력이 바닥났어요. 이제 맞으면 체력이 빠져요'); }
    dragRoom = Math.min(DRAG_MAX, dragRoom + DRAG_MAX * dt);
    updateSurge(dt); updateHearts(dt); drawGauges();
    // 머리 위 막대는 늘 보임 (Neo). 문 너머로 사라질 때만 숨김. 체력이 차오를 땐 통통 커졌다 돌아옴
    lifeBar.sp.visible = phase !== 'enter';
    const puff = surge && surge.t > 0 && surge.e.fill.includes('hp') ? 1 + 0.18 * Math.sin(Math.min(surge.t / SURGE_T, 1) * Math.PI) : 1;
    lifeBar.sp.scale.set(0.8 * puff, 0.2 * puff, 1);
    const v = Math.round(energy * 100), gv = Math.round(guard * 100), lag = hpLag > energy ? Math.round(hpLag * 100) : 0, key = (lag * 1000 + v) * 1000 + gv;
    if (key !== lifeBar.shown) {
      lifeBar.shown = key;
      const g = lifeBar.g; g.clearRect(0, 0, 256, 64);
      g.fillStyle = 'rgba(58,42,74,0.9)'; g.beginPath(); g.roundRect(4, 12, 248, 44, 22); g.fill();
      if (lag > v) { g.fillStyle = '#fff3c4'; g.beginPath(); g.roundRect(11, 19, Math.max(20, 234 * hpLag), 20, 10); g.fill(); } // 막 줄어든 만큼
      if (v > 0) { g.fillStyle = v > 25 ? '#ff8fb8' : '#ff5f6b'; g.beginPath(); g.roundRect(11, 19, Math.max(20, 234 * energy), 20, 10); g.fill(); }
      if (gv > 0) { g.fillStyle = '#8fe08a'; g.beginPath(); g.roundRect(16, 42, Math.max(8, 224 * guard), 8, 4); g.fill(); } // 아래 가는 줄은 방어력(보호막)
      lifeBar.tex.needsUpdate = true;
    }
    chara.joints.head.localToWorld(lifeBar.sp.position.set(0, 0.62, 0)); lifeBar.sp.position.y += 0.42;
    updateLevelUp(dt);
  }
  function updateHp(dt) {
    updateLife(dt);
    for (const [o, e] of hpBars) {
      // 한 번 맞은 상자와 공은 부서지거나 사라질 때까지 막대를 계속 보여 줌 (Neo)
      const gone = o.prop ? !env.floaters.includes(o.prop) : o.pest ? !pests.alive(o) : o.mesh ? !env.balls.includes(o) : (o.broken || !env.cubes.includes(o));
      e.sp.material.opacity = gone ? 0 : 1;
      if (!gone) e.sp.position.copy(hpAnchor(o));
      if (gone) { scene.remove(e.sp); e.tex.dispose(); e.sp.material.dispose(); hpBars.delete(o); }
    }
    for (let i = dmgPops.length - 1; i >= 0; i--) {
      const d = dmgPops[i]; d.life -= dt;
      d.sp.position.y += dt * 0.9; d.sp.material.opacity = Math.min(1, d.life / 0.35);
      if (d.life <= 0) { scene.remove(d.sp); d.sp.material.map.dispose(); d.sp.material.dispose(); dmgPops.splice(i, 1); }
    }
  }
  // ── 레이저 총: 조준한 것의 내구력을 깎아서 펑. 기운 상자(공중 상자도), 공 모두. 충전 100% = 상자 두 개쯤
  let laserT = null, laserFx = null, laserTick = 0, laserPending = null, shotPending = [];
  // 몸 자세(팔, 손)가 이번 프레임에 다 정해진 뒤에 총구 위치를 읽어서 광선과 구슬을 냄
  const muzzleOf = (k) => { const m = held && held.userData.k === k ? held.getObjectByName(k === 'laser' ? 'laser_muzzle' : 'gun_muzzle') || held : null; const v = new THREE.Vector3(); if (m) { m.updateWorldMatrix(true, false); m.getWorldPosition(v); } else v.set(pos.x, 0.6, pos.z); return v; };
  // 총신을 과녁 쪽으로: 팔 자세가 잡힌 뒤 손에 든 총을 살짝 돌려 총구 방향과 광선(구슬 길)이 일직선이 되게
  let aimAt = null; const _aq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _hp = new THREE.Vector3(), _cd = new THREE.Vector3();
  function aimHeld() {
    if (!held || !(held.userData.k === 'laser' || held.userData.k === 'gun')) return;
    if (!held.userData.q0) held.userData.q0 = held.quaternion.clone();
    held.quaternion.copy(held.userData.q0);
    if (!aimAt) return;
    const mz = held.getObjectByName(held.userData.k === 'laser' ? 'laser_muzzle' : 'gun_muzzle');
    for (let it = 0; it < 3; it++) { // 총구에서 과녁으로 향하게 (가까운 과녁도 맞도록 몇 번 다듬음)
      held.updateWorldMatrix(true, true);
      held.getWorldQuaternion(_aq);
      if (mz) mz.getWorldPosition(_hp); else held.getWorldPosition(_hp);
      _cd.set(0, 0, 1).applyQuaternion(_aq);
      const want = aimAt.clone().sub(_hp); if (want.lengthSq() < 1e-4) return; want.normalize();
      const qd = new THREE.Quaternion().setFromUnitVectors(_cd, want);
      held.parent.getWorldQuaternion(_pq);
      held.quaternion.copy(_pq.invert().multiply(qd.multiply(_aq)));
    }
    held.updateWorldMatrix(false, true);
  }
  // ── 레이저 충전 막대: 쥔 레이저 총 옆에 떠 있음 (숫자 없이 막대만)
  const chargeBar = (() => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 28;
    const tex = new THREE.CanvasTexture(cv);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    sp.renderOrder = 21; sp.scale.set(0.56, 0.12, 1); sp.visible = false; scene.add(sp);
    return { sp, cv, tex, v: -1 };
  })();
  function drawCharge(v, inf) {
    const { cv, tex } = chargeBar, g = cv.getContext('2d'), W = cv.width, H = cv.height, r = H / 2;
    g.clearRect(0, 0, W, H);
    const pill = (x, y, w, h) => { const rr = Math.min(h / 2, w / 2); g.beginPath(); g.moveTo(x + rr, y); g.arcTo(x + w, y, x + w, y + h, rr); g.arcTo(x + w, y + h, x, y + h, rr); g.arcTo(x, y + h, x, y, rr); g.arcTo(x, y, x + w, y, rr); g.closePath(); };
    g.fillStyle = '#1b1530'; pill(0, 0, W, H); g.fill();
    if (inf != null) {
      // 무한: 무지개가 흐르는 가득 찬 막대
      const sh = (inf * 90) % W, gr = g.createLinearGradient(-W + sh, 0, W + sh, 0);
      ['#ff7ab6', '#ffd84d', '#7dffb0', '#6fd8ff', '#c79bff', '#ff7ab6', '#ffd84d', '#7dffb0', '#6fd8ff'].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c));
      g.fillStyle = gr; pill(4, 4, W - 8, H - 8); g.fill();
    } else if (v > 0.005) { g.fillStyle = v > 0.5 ? '#ffd84d' : v > 0.25 ? '#ffa45c' : '#ff4f6b'; pill(4, 4, Math.max(H - 8, (W - 8) * v), H - 8); g.fill(); }
    g.strokeStyle = '#f4eeff'; g.lineWidth = 3; pill(1.5, 1.5, W - 3, H - 3); g.stroke();
    tex.needsUpdate = true; void r;
  }
  function updateChargeBar() {
    const m = held && held.userData.k === 'laser' ? held : restR && restR.k === 'laser' ? restR.m : restL && restL.k === 'laser' ? restL.m : null;
    const show = !!m && m.visible !== false && inv.includes('laser') && phase !== 'doorScene' && phase !== 'enter';
    chargeBar.sp.visible = show;
    if (!show) return;
    if (laserInf) { drawCharge(1, clock); chargeBar.v = -1; }
    else { const v = THREE.MathUtils.clamp((ammo.laser ?? 0) / CHARGES.laser, 0, 1); if (Math.abs(v - chargeBar.v) > 0.004) { chargeBar.v = v; drawCharge(v); } }
    // 무한 배터리를 끼운 레이저에는 배터리가 보이게 붙여 둠
    if (laserInf && !m.userData.bat) { const bm = itemModel('battery'); bm.scale.setScalar(0.55); bm.position.set(0, 0.02, -0.06); bm.rotation.x = Math.PI / 2; m.add(bm); m.userData.bat = bm; }
    const wp = new THREE.Vector3(); m.getWorldPosition(wp);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    chargeBar.sp.position.copy(wp).addScaledVector(right, 0.42).add(new THREE.Vector3(0, 0.12, 0));
  }
  function afterPose(dt) {
    { const k = THREE.MathUtils.clamp(ex.splay / 0.3, 0, 1), sh = chara.shadow; // 누운 만큼(lieFlat) 그림자를 몸 아래로 옮기고 길게
      if (k > 0) sh.scale.set(1 + 0.35 * k, 1 + 1.2 * k, 1); sh.position.z = -0.5 * k; }
    aimHeld(); aimAt = null; updateChargeBar();
    if (laserPending) {
      if (laserFx && laserFx.on) {
        const from = muzzleOf('laser'); let to = laserPending.tp;
        if (laserPending.r) { const d = to.clone().sub(from); const L = d.length(); if (L > laserPending.r) to = from.clone().addScaledVector(d.divideScalar(L), L - laserPending.r); } // 광선 끝은 과녁 표면에
        laserDraw(from, to, laserPending.left, laserPending.dt);
      }
      laserPending = null;
    }
    for (const sp of shotPending) {
      const from = muzzleOf('gun');
      const to = sp.target ? sp.target.mesh.position.clone() : from.clone().add(new THREE.Vector3(Math.sin(yaw) * 5, -0.3, Math.cos(yaw) * 5));
      sp.m.position.copy(from); scene.add(sp.m);
      const dir = to.sub(from); const L = dir.length() || 1; dir.divideScalar(L);
      pellets.push({ m: sp.m, vel: dir.multiplyScalar(16), target: sp.target, life: 1.2, bounced: false });
    }
    shotPending.length = 0;
  }
  const LASER_DRAIN = 25; // 초당 %
  let laserAcc = 0;
  function pickLaserTarget(cubesOnly) {
    if (aimProp && !cubesOnly) { const m = aimProp; aimProp = null; if (obst.here(m)) return { prop: m, left: 1 }; }
    // 기운이 덜 모였으면 기운 상자 먼저 (가까운 것), 아니면 앞쪽 공
    if (filled.length < stage.need) {
      let best = null, bd = 1e9;
      for (const c of env.cubes) {
        if (c.broken || c.sky) continue;
        const d = Math.hypot(c.g.position.x - pos.x, c.g.position.z - pos.z);
        const sc = d + blockersOn(c.g.position, c) * 1.6; // 앞이 막힌 상자는 덜 고름 (충전 아끼기)
        if (d < 7 && d > 1.0 && sc < 50 && sc < bd) { bd = sc; best = c; } // 너무 붙은 상자는 쏘지 않음 (총구가 상자 안에 들어감) // 세로 화면에 같이 잡히는 거리까지만
      }
      if (best) return { cube: best, left: 1 };
    }
    if (cubesOnly) return null;
    const b = pickGunTarget(null, true);
    return b ? { ball: b, left: 1 } : null;
  }
  // 총구에서 과녁까지 사이에 가장 먼저 닿는 것 (광선은 뚫고 지나가지 않음)
  function laserBlocker(from, to, skip) {
    const dir = to.clone().sub(from), L = dir.length(); if (L < 1e-3) return null; dir.divideScalar(L);
    let best = null, bt = L - 0.05;
    const test = (c, r, obj) => {
      const oc = c.clone().sub(from), tc = oc.dot(dir); if (tc < 0.05) return;
      const d2 = oc.lengthSq() - tc * tc; if (d2 > r * r) return;
      const th = tc - Math.sqrt(r * r - d2);
      if (th > 0.05 && th < bt) { bt = th; best = { obj, pt: from.clone().addScaledVector(dir, th) }; }
    };
    for (const b of env.balls) if (b !== skip && !b.falling && !b.held) test(b.mesh.position, b.r, b);
    for (const c of env.cubes) if (c !== skip && !c.broken && !c.sky) test(c.g.position, 0.32, c);
    for (const m of solidProps()) { if (m === skip) continue; const c = propCol(m); test(new THREE.Vector3(m.position.x, Math.min(c.h * 0.5, 0.7), m.position.z), c.r, { prop: m }); }
    return best;
  }
  function blockersOn(to, skip) { // 과녁 고를 때: 사이에 낀 공 수
    const from = new THREE.Vector3(pos.x, 0.6, pos.z); let n = 0, cur = from;
    for (let i = 0; i < 6; i++) { const h = laserBlocker(cur, to, skip); if (!h) break; if (h.obj.prop) return 99; n++; cur = h.pt.clone().add(to.clone().sub(h.pt).normalize().multiplyScalar(h.obj.r ? h.obj.r * 2 : 0.7)); }
    return n;
  }
  const laserTargetPos = (o) => (o.prop ? o.prop.position.clone().setY(Math.min(propCol(o.prop).h * 0.5, 0.7)) : o.cube ? o.cube.g.position.clone() : o.ball.mesh.position.clone());
  function laserVisual() {
    if (laserFx) return laserFx;
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true); cyl.translate(0, 0.5, 0);
    const outer = new THREE.Mesh(cyl, new THREE.MeshBasicMaterial({ color: '#ff2f7a', transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
    const inner = new THREE.Mesh(cyl, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 1, depthWrite: false, fog: false }));
    outer.renderOrder = 8; inner.renderOrder = 9;
    const hit = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ff7aa8', transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false })); hit.renderOrder = 9;
    const barBg = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.09), new THREE.MeshBasicMaterial({ color: '#3a2a4a', transparent: true, opacity: 0.75, depthTest: false, fog: false }));
    const barFg = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.055), new THREE.MeshBasicMaterial({ color: '#ff5f8f', transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    barFg.geometry.translate(0.29, 0, 0); barFg.position.set(-0.29, 0, 0.001);
    const bar = new THREE.Group(); bar.add(barBg, barFg); bar.renderOrder = 10; barBg.renderOrder = 10; barFg.renderOrder = 11;
    const sparks = [];
    for (let i = 0; i < 14; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: i % 2 ? '#ffd84d' : '#ff8fb1', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.scale.setScalar(0.08); sparks.push({ sp, life: 0 }); }
    laserFx = { outer, inner, hit, bar, barFg, sparks, on: false };
    return laserFx;
  }
  function laserShow(on) {
    const f = laserVisual();
    if (f.on === on) return;
    f.on = on;
    for (const o of [f.outer, f.inner, f.hit, f.bar, ...f.sparks.map((x) => x.sp)]) { if (on) scene.add(o); else scene.remove(o); }
    if (on) sfx.laserStart && sfx.laserStart(); else sfx.laserStop && sfx.laserStop();
  }
  function laserDraw(from, to, left, dt) {
    const f = laserVisual();
    const dir = to.clone().sub(from), L = dir.length() || 1e-3; dir.divideScalar(L);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const w = 1 + Math.sin(clock * 60) * 0.25;
    for (const [m, r] of [[f.outer, 0.06 * w], [f.inner, 0.022]]) { m.position.copy(from); m.quaternion.copy(q); m.scale.set(r, L, r); }
    f.hit.position.copy(to); f.hit.scale.setScalar(0.7 + Math.random() * 0.3);
    f.bar.position.copy(to).add(new THREE.Vector3(0, 0.62, 0)); f.bar.quaternion.copy(camera.quaternion);
    f.bar.visible = false; // HP 막대는 공통 HP 표시로
    f.barFg.material.color.set(left > 0.5 ? '#ffd84d' : left > 0.25 ? '#ffa45c' : '#ff4f6b');
    for (const s_ of f.sparks) {
      s_.life -= dt;
      if (s_.life <= 0) { s_.life = 0.25 + Math.random() * 0.25; s_.sp.position.copy(to); s_.v = new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3); }
      s_.v.y -= 9 * dt; s_.sp.position.addScaledVector(s_.v, dt); s_.sp.material.opacity = Math.min(1, s_.life * 4);
    }
  }
  let gunTarget = null, gunHold = false, gunShots = 0, gunNext = 0, gunBurst = 1;
  const pelletGeo = new THREE.SphereGeometry(0.045, 10, 8);
  // 앞쪽 가까운 빈 공을 고름 (방금 쏜 공은 될 수 있으면 건너뜀)
  // ── 조준 표시: 쏘기 전 1초 남짓 과녁 위에서 원이 좁혀지며 겨눔
  const AIM_GUN = 1.1, AIM_LASER = 1.4;
  const aimSprite = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'); g.strokeStyle = '#ff5a7a'; g.lineWidth = 7;
    g.beginPath(); g.arc(64, 64, 44, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 6; for (const [a, b, c, d] of [[64, 4, 64, 34], [64, 94, 64, 124], [4, 64, 34, 64], [94, 64, 124, 64]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
    g.fillStyle = '#ff5a7a'; g.beginPath(); g.arc(64, 64, 6, 0, Math.PI * 2); g.fill();
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false, depthWrite: false, fog: false }));
    sp.renderOrder = 20; sp.visible = false; scene.add(sp); return sp;
  })();
  function aimMark(p, k) { // k: 0→1 겨누는 정도. p 없으면 숨김
    if (!p || k >= 1) { aimSprite.visible = false; return; }
    aimSprite.visible = true; aimSprite.position.copy(p);
    aimSprite.scale.setScalar(1.3 - 0.75 * k);
    aimSprite.material.opacity = Math.min(1, 0.3 + k * 1.2);
    aimSprite.material.rotation = k * 2.2;
  }
  const BOW_DRAW = 1.1; let bowT = null; const arrows = [];
  function pickBowTarget() {
    // 기운이 덜 모였으면 기운 상자(공중 상자 포함), 아니면 앞쪽 공 (캡슐 든 공도)
    if (filled.length < stage.need) {
      let best = null, bd = 1e9;
      for (const c of env.cubes) {
        if (c.broken || c.sky) continue;
        const d = Math.hypot(c.g.position.x - pos.x, c.g.position.z - pos.z);
        const sc = d + blockersOn(c.g.position, c) * 1.6;
        if (d < 7.5 && d > 1.2 && sc < bd) { bd = sc; best = c; }
      }
      if (best) return { cube: best };
    }
    const b = pickGunTarget(null, true);
    return b ? { ball: b } : null;
  }
  function fireArrow(bowM, T) {
    bowM.updateWorldMatrix(true, true);
    const from = new THREE.Vector3(); bowM.userData.bow.arrow.getWorldPosition(from);
    const to = (T.cube ? T.cube.g.position : T.ball.mesh.position).clone();
    const G = 9, flat = Math.hypot(to.x - from.x, to.z - from.z), Tm = Math.max(0.3, flat / 7.5); // 공 무더기 위로 살짝 포물선
    const vel = new THREE.Vector3((to.x - from.x) / Tm, (to.y - from.y + 0.5 * G * Tm * Tm) / Tm, (to.z - from.z) / Tm);
    // 바람: 바람 부는 단계에선 옆으로 미는 힘이 화살마다 달라서 빗나갈 수 있음
    let side = 0;
    if (stage.wind) { side = (Math.random() * 2 - 1) * 6.5; if (Math.abs(side) < 1.2) side = Math.sign(side || 1) * 1.2; }
    const sx = -(to.z - from.z) / (flat || 1), sz = (to.x - from.x) / (flat || 1);
    const m = itemModel('arrow'); m.scale.setScalar(ITEM_SCALE.bow); m.position.copy(from); scene.add(m);
    arrows.push({ m, vel, G, wind: new THREE.Vector3(sx * side, 0, sz * side), life: 3, stuck: false, T, said: false });
  }
  function updateArrows(dt) {
    for (let i = arrows.length - 1; i >= 0; i--) {
      const a = arrows[i]; a.life -= dt;
      if (!a.stuck) {
        a.vel.y -= a.G * dt; a.vel.addScaledVector(a.wind, dt);
        a.m.position.addScaledVector(a.vel, dt);
        a.m.lookAt(a.m.position.clone().add(a.vel)); // 화살촉이 날아가는 쪽 (+Z)
        const p = a.m.position;
        let hit = null;
        for (const c of env.cubes) { if (c.broken || c.sky) continue; const q = c.g.position; if (Math.abs(p.x - q.x) < 0.34 && Math.abs(p.z - q.z) < 0.34 && Math.abs(p.y - q.y) < 0.34) { hit = { cube: c }; break; } }
        if (!hit) for (const b of env.balls) { if (b.held || b.falling) continue; if (p.distanceTo(b.mesh.position) < b.r + 0.03) { hit = { ball: b }; break; } }
        if (hit) {
          a.stuck = true; a.life = 0;
          window.__arrowLog && window.__arrowLog.push(hit.cube ? (hit.cube === a.T.cube ? 'target' : 'otherCube') : (hit.ball === a.T.ball ? 'target' : 'ball'));
          if (hit.cube) {
            const c = hit.cube; c.hp = 0; c.hpNow = 0;
            shatter(c); c.halo.visible = true; if (c.g.userData.shadow) c.g.userData.shadow.visible = false;
            sfx.part('key'); sfx.thud(0.8); say(a.T.cube === c ? '퍽! 한 방에 명중!' : '퍽! 다른 상자에 명중!');
            if (phase === 'useItem' && useKind === 'bow') { ex.fwdR = ex.fwdL = ex.armR = ex.armL = 0; ex.headTilt = 0; phase = 'play'; pt = 0; lastInput = clock; }
            if ((ammo.bow ?? 0) <= 0 && inv.includes('bow')) bowToss = true;
            gotCube(c);
          } else {
            popBall(hit.ball, { noKick: true }); say('퍽! 펑!');
          }
        } else if (pushFromProps(p, 0.03, p.y) || p.y < 0.03) {
          a.stuck = true; a.life = 1.6; p.y = Math.max(p.y, 0.03); window.__arrowLog && window.__arrowLog.push('miss');
          if (!a.said && clock - lastFallSay > 1) { a.said = true; lastFallSay = clock; say(stage.wind ? '앗, 바람에 휘었다!' : '아깝다, 빗나갔어!'); }
        } else if (Math.hypot(p.x, p.z) > FLOOR_R + 1 || p.y < -2) { a.life = 0; if (!a.said) { a.said = true; say(stage.wind ? '앗, 바람에 날아갔다!' : '아깝다, 빗나갔어!'); } }
      }
      if (a.life <= 0) { scene.remove(a.m); arrows.splice(i, 1); }
    }
    if (bowToss && phase === 'play') { bowToss = false; if (inv.includes('bow')) tossJunk('bow', clock, '화살을 다 쐈다… 활은 휙!'); }
  }
  let bowToss = false;
  function pickGunTarget(prev, laser = false) {
    const fx0 = Math.sin(yaw), fz0 = Math.cos(yaw);
    let best = null, bs = 1e9;
    for (const b of env.balls) {
      if (b.held || b.falling || (b.cap && !laser)) continue; // 캡슐 든 공: 구슬총은 안 됨, 레이저는 어떤 공이든 터뜨림
      const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz);
      if (d > 6 || d < b.r + 0.45) continue;
      if (propBetween(pos, b.mesh.position)) continue; // 장식물 뒤에 숨은 공은 못 맞힘
      const sc = d - ((dx * fx0 + dz * fz0) / d) * 2 + (b.heavy ? 1.5 : 0) + (b === prev ? 2.5 : 0);
      if (sc < bs) { bs = sc; best = b; }
    }
    return best;
  }
  let laserInf = false; // 무한 배터리를 끼운 레이저
  let awlNearT = 0, awlTarget = null, specialWait = {}, inv = [], equipped = null, held = null, springModel = null, opening = null, useKind = null, autoDemo = [];
  let selfGoal = null, pestHitAt = 0; // 혼자 정한 목표, 다음에 밤송이를 깰 수 있는 때
  let kbX = 0, kbZ = 0; // 펑 터질 때 뒤로 밀리는 힘
  let sprX = 0, sprV = 0, sprWalk = 0; // 스프링 신발 탄성, 걸음(앞뒤 엇갈림) 정도
  let capAz = null, camSnap = false; // 캡슐 열 때 카메라
  let gripSwing = 0;
  let vShake = 0, shakeT = 0, camAimS = null;
  const SHAKE_MAX = 0.15, SHAKE_LONGEST = 4;
  let deniedWith = 'hand', breakWith = 'hammer';
  let lastFallSay = -9, fanYaw0 = 0, flail = 0, flailOn = false, flailSaid = -99;
  let awlSpree = 0, spreeN = 0, spreeAt = 0, spreeDone = -1, spreeTarget = null;
  const occBox = new THREE.Box3(), occSph = new THREE.Sphere();
  // 가리는 물체를 반투명하게: 처음 흐려질 때 재질을 그 물체 전용으로 복제해 둠
  function fadeOccluder(o, want, dt) {
    const u = o.userData;
    u.occ = u.occ ?? 1;
    if (Math.abs(u.occ - want) < 0.01 && u.occSet === want) return;
    u.occ += (want - u.occ) * (1 - Math.exp(-dt * 8));
    if (Math.abs(u.occ - want) < 0.01) u.occ = want;
    u.occSet = u.occ;
    o.traverse((m) => {
      if (!m.isMesh && !m.isLineSegments) return;
      if (m.userData.isOutline || m.name.endsWith('_outline')) { m.visible = u.occ > 0.9; return; }
      if (!m.userData.occMat) {
        const src = m.material;
        m.material = src.clone();
        if (src.onBeforeCompile) m.material.onBeforeCompile = src.onBeforeCompile; // 말랑 재질 유지
        if (src.customProgramCacheKey) m.material.customProgramCacheKey = src.customProgramCacheKey;
        m.userData.occMat = { opacity: m.material.opacity, transparent: m.material.transparent, depthWrite: m.material.depthWrite };
      }
      const b = m.userData.occMat;
      const tr = b.transparent || u.occ < 1;
      if (m.material.transparent !== tr) { m.material.transparent = tr; m.material.needsUpdate = true; }
      m.material.opacity = b.opacity * u.occ;
      m.material.depthWrite = u.occ >= 1 ? b.depthWrite : false;
    });
  }
  const itemsEl = document.querySelector('#items'), spellsEl = document.querySelector('#spells');
  // 도구를 쥐는 자리를 지금 인형의 손에 붙임
  function gripHand(holder, name) {
    const hand = chara.root.getObjectByName(name);
    if (hand && hand.parent) { hand.parent.add(holder); holder.position.copy(hand.position); holder.position.y -= 0.02; }
  }
  const holderR = new THREE.Group(); gripHand(holderR, 'hand_R');
  holderR.rotation.x = Math.PI / 2; // 도구 위쪽이 앞을 향하게
  // 왼손: 지금 쓰지 않는 두 번째 도구를 계속 쥐고 다님
  const holderL = new THREE.Group(); gripHand(holderL, 'hand_L');
  holderL.rotation.x = Math.PI / 2;
  chara.gear = () => [holderR, holderL, umbUp, springModel, ...Object.values(worn)].filter(Boolean); // 옷장에서는 도구를 내려놓은 모습으로
  let restR = null, restL = null; // { k, m }: 쥐고만 있는 도구 (오른손은 든 도구가 없을 때만)
  function handModel(k) {
    const m = itemModel(k);
    m.scale.setScalar(ITEM_SCALE[k] || 0.85);
    const TW = window.__tw || {};
    if (k === 'duck') { m.rotation.x = -Math.PI / 2; m.position.set(0, TW.duckY ?? -0.04, TW.duckZ ?? 0.26); }
    if (k === 'awl') { m.rotation.x = TW.awlRx ?? Math.PI / 2; }
    if (k === 'umbrella') { m.position.y = 0.32; m.rotation.z = TW.umbRz ?? -0.6; m.rotation.x = TW.umbRx ?? 0; const cn = m.getObjectByName('umb_canopy'); if (cn) cn.scale.set(0.25, 0.25, 1.6); }
    if (k === 'gun') { const hp = m.getObjectByName('gun_hopper'); if (hp) { hp.material = hp.material.clone(); hp.material.transparent = true; hp.material.opacity = 0.4; hp.material.depthWrite = false; } }
    if (k === 'trumpet') { m.rotation.x = 0; m.position.set(0, 0, 0.02); }
    if (k === 'car') { m.rotation.x = -Math.PI / 2; m.position.set(0, -0.03, 0.2); }
    if (k === 'balloons') { m.rotation.x = -Math.PI / 2; }
    if (k === 'hoop') { m.rotation.x = -Math.PI / 2; m.position.set(0, -0.05, 0.12); m.scale.setScalar(0.7); }
    if (k === 'bow') {
      // 시위(두 줄)와 걸어 둔 화살은 여기서 붙임. 당기면 시위 가운데(nock)가 뒤로
      const up = m.getObjectByName('bow_tip_up'), dn = m.getObjectByName('bow_tip_dn'), nk = m.getObjectByName('bow_nock');
      const strMat = new THREE.MeshBasicMaterial({ color: '#fff7e6' });
      const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 5), strMat), s2 = s1.clone();
      m.add(s1, s2);
      const arrow = itemModel('arrow'); arrow.name = 'bow_arrow_n'; m.add(arrow);
      m.userData.bow = { up: up.position.clone(), dn: dn.position.clone(), nk: nk.position.clone(), s1, s2, arrow, pull: 0 };
      setBowPull(m, 0);
    }
    if (k === 'horn') { m.rotation.x = Math.PI / 2; const cl = m.getObjectByName('horn_curl'); if (cl) cl.scale.set(1, 1, 1); }
    m.userData.k = k;
    return m;
  }
  // 활 시위 당김 (0~1): 시위 두 줄을 끝과 가운데 사이에 다시 놓고, 걸린 화살도 같이 뒤로
  function setBowPull(m, pull) {
    const B = m.userData.bow; if (!B) return; B.pull = pull;
    const nk = B.nk.clone(); nk.z -= 0.11 * pull; // 모델 안에서 뒤쪽은 -Z
    for (const [seg, tip] of [[B.s1, B.up], [B.s2, B.dn]]) {
      const mid = tip.clone().add(nk).multiplyScalar(0.5), d = nk.clone().sub(tip), L = d.length() || 1e-3;
      seg.position.copy(mid); seg.scale.set(1, L, 1);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(L));
    }
    B.arrow.position.set(nk.x, nk.y, nk.z + 0.17); // 화살 꼬리가 시위에
    B.arrow.visible = (ammo.bow ?? 0) > 0;
  }
  function takeRest(k) {
    for (const side of ['R', 'L']) {
      const r = side === 'R' ? restR : restL;
      if (r && r.k === k) { if (side === 'R') restR = null; else restL = null; return r.m; }
    }
    return null;
  }
  function syncHands() {
    const rK = held ? held.userData.k : null;
    const others = handItems().filter((k) => k !== rK);
    const wantR = held ? null : others.shift() || null, wantL = others[0] || null;
    const setSlot = (cur, want, holder) => {
      if ((cur?.k || null) === want) return cur;
      if (cur) cur.m.parent && cur.m.parent.remove(cur.m);
      if (!want) return null;
      const m = handModel(want); holder.add(m);
      return { k: want, m };
    };
    restR = setSlot(restR, wantR, holderR);
    restL = setSlot(restL, wantL, holderL);
    // 두 손이 다 바쁠 땐(캡슐 비틀기, 공 들기, 도구 쓰기) 왼손 도구는 잠깐 숨김
    const busy = phase === 'openCapsule' || phase === 'useItem' || (goal && goal.held);
    holderL.visible = !busy;
    if (restR) restR.m.visible = !(phase === 'openCapsule' || (goal && goal.held));
  }
  // ── 도구 버튼 그림: 게임 속 3D 모델을 그대로 작게 찍어서 씀 (그림과 실제 모습이 같게)
  const iconCache = new Map();
  const iconRT = new THREE.WebGLRenderTarget(128, 128, { samples: 4 });
  iconRT.texture.colorSpace = THREE.SRGBColorSpace;
  const iconScene = new THREE.Scene();
  { const l = new THREE.DirectionalLight('#fff3fb', 2.1); l.position.set(2, 5, 3); iconScene.add(l); iconScene.add(new THREE.AmbientLight('#8b78d6', 1.0)); iconScene.add(new THREE.AmbientLight('#ffffff', 0.35)); }
  const iconCam = new THREE.PerspectiveCamera(26, 1, 0.01, 50);
  const ICON_TILT = { hammer: 0.7, awl: 0.75, homi: 0.7, bat: 0.75, laser: 0.12, gun: 0, umbrella: 0.5, balloons: 0, hoop: 0, horn: 0.6, trumpet: 0.4, fan: 0, car: 0, duck: 0, springs: 0, boots: 0, helmet: 0, battery: 0.35, lift: 0.1, squash: 0.1 };
  const ICON_YAW = { laser: 1.75, gun: -1.5, car: -0.9, duck: -0.5, boots: -0.4, helmet: -0.4, lift: -0.15, squash: -0.15, gust: -0.15, manadrink: -0.15 };
  function itemIcon(k) {
    const key = k + '|' + env.theme.colors.join(',');
    if (iconCache.has(key)) return iconCache.get(key);
    let url = null;
    try {
      const m = itemModel(k);
      // 게임 중 흐려지는 연출(가림 반투명 등)이 묻어나지 않게 재질을 복사해 또렷하게
      m.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) { const keep = o.material.transparent && o.material.opacity < 0.6 && !o.material.userData?.fade; o.material = o.material.clone(); if (!keep) { o.material.opacity = 1; o.material.transparent = false; o.material.depthWrite = true; } o.visible = true; } });
      const holder = new THREE.Group(); holder.add(m); iconScene.add(holder);
      // 보기 좋게: 긴 도구는 비스듬히, 나머지는 살짝 위에서 내려다보는 각도
      holder.rotation.set(0, ICON_YAW[k] ?? -0.6, 0); m.rotation.z = -(ICON_TILT[k] ?? 0.3);
      holder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(holder), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      const r = Math.max(sz.x, sz.y, sz.z) * 0.55 || 0.3;
      const dist = r / Math.tan(THREE.MathUtils.degToRad(iconCam.fov / 2));
      iconCam.position.set(c.x, c.y + dist * 0.35, c.z + dist); iconCam.lookAt(c); iconCam.updateMatrixWorld();
      const prevRT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
      renderer.setRenderTarget(iconRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(iconScene, iconCam);
      const px = new Uint8Array(128 * 128 * 4); renderer.readRenderTargetPixels(iconRT, 0, 0, 128, 128, px);
      renderer.setRenderTarget(prevRT); renderer.setClearColor(prevC, prevA);
      iconScene.remove(holder);
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), im = g.createImageData(128, 128);
      for (let y = 0; y < 128; y++) im.data.set(px.subarray((127 - y) * 512, (128 - y) * 512), y * 512); // 위아래 뒤집기
      g.putImageData(im, 0, 0); url = cv.toDataURL('image/png');
    } catch (err) { url = null; }
    iconCache.set(key, url);
    return url;
  }
  function itemModel(kind) {
    const m = fromTemplate(kind, env.theme.colors, () => 0);
    m.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    return m;
  }
  // 손을 떼면 연사 멈춤 (탄 수가 바뀌며 버튼이 새로 그려져도 놓치지 않게 창 전체에서 받음)
  for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, () => { gunHold = false; });
  let itemsKey = '', shownTool = null;
  const stageEl = document.querySelector('#stage');
  // 도구 줄: 가려진 도구가 있는 쪽 끝을 흐리게
  function edgeItems() {
    const x = itemsEl.scrollLeft, end = itemsEl.scrollWidth - itemsEl.clientWidth;
    itemsEl.classList.toggle('less', x > 4); itemsEl.classList.toggle('more', x < end - 4);
  }
  if (itemsEl) {
    itemsEl.addEventListener('scroll', edgeItems, { passive: true });
    itemsEl.addEventListener('wheel', (e) => { if (!gz.on && !e.deltaX) itemsEl.scrollLeft += e.deltaY; }, { passive: true }); // PC 마우스 휠
    window.addEventListener('resize', edgeItems);
  }
  const cntText = (k) => (ammo[k] == null ? null : k === 'laser' ? (laserInf ? '∞' : Math.ceil(ammo[k]) + '%') : String(ammo[k]));
  let shownLv = 0; // 화면에 보이던 마법 별 수. 오르면 톡 커지는 효과
  function renderItems() {
    if (!itemsEl) return;
    // 단계·도구 목록·든 것이 그대로면 숫자 배지만 고침 (버튼을 다시 만들지 않아 깜박이거나 밀리지 않게)
    const key = level + '|' + magicTier(magicLv()) + '|' + hatOn() + '|' + inv.join(',') + '|' + equipped + '|' + inv.map((k) => (ammo[k] == null ? 'n' : 'a')).join('') + '|' + goods.armed + GOODS.map((it) => closet.bags.stock(it.id)).join('');
    if (key === itemsKey) {
      for (const b of [...itemsEl.children, ...spellsEl.children]) { if (!b.dataset.k) continue; if (!MAGIC.includes(b.dataset.k)) b.classList.toggle('empty', ammo[b.dataset.k] === 0); const n = b.querySelector('.cnt'), t = cntText(b.dataset.k); if (n && t != null && n.textContent !== t) n.textContent = t; }
      return;
    }
    itemsKey = key;
    const slid = itemsEl.scrollLeft; // 옆으로 밀어 둔 자리는 그대로
    itemsEl.replaceChildren(); spellsEl.replaceChildren();
    stageEl.querySelector('b').textContent = String(level + 1); stageEl.setAttribute('aria-label', `${level + 1}단계`);
    for (const k of inv) {
      const b = document.createElement('button');
      b.className = 'item' + (equipped === k ? ' on' : '') + (ammo[k] === 0 ? ' empty' : '');
      b.dataset.k = k;
      b.setAttribute('aria-label', `${ITEMS[k].name} ${equipped === k ? '쓰기' : '들기'}`);
      const url = itemIcon(k);
      const ic = url ? Object.assign(document.createElement('img'), { className: 'ic3d', src: url, alt: '' }) : document.createElement('span');
      if (!url) { ic.className = 'ic'; ic.textContent = ITEMS[k].icon; }
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = ITEMS[k].short; // 늘 물건 이름 (쓰는 중인지는 노란 테두리로)
      b.append(ic, nm);
      if (ammo[k] != null) { const n = document.createElement('span'); n.className = 'cnt'; n.textContent = cntText(k); b.append(n); }
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); if (MAGIC.includes(k)) aimK = k; // 꾹 누르고 있으면 닿는 범위가 보임
        // 구슬총을 든 채로 꾹 누르고 있으면 연사
        if (k === 'gun' && equipped === 'gun' && phase === 'play') { sfx.unlock(); if (autoMode) { autoMode = false; document.body.classList.remove('auto'); } lastInput = clock; goal = null; byHand = true; gunHold = true; startUse('gun'); }
      });

      b.addEventListener('click', (e) => { e.currentTarget.blur(); sfx.unlock(); if (MAGIC.includes(k) && e.detail) return; tapItem(k); }); // 마법은 손을 떼는 순간 이미 씀 (pointerup). 키보드로 누른 것만 여기서
      (MAGIC.includes(k) ? spellsEl : itemsEl).append(b); // 모은 마법은 왼쪽 게이지 아래에 따로
    }
    // 가게에서 산 카드와 아이템은 도구 뒤에. 단계가 바뀌어도 남음
    for (const it of GOODS) {
      const n = closet.bags.stock(it.id); if (!n) continue;
      const b = document.createElement('button'), url = itemIcon(it.id);
      b.className = `item good${goods.armed === it.id ? ' on' : ''}`; b.dataset.good = it.id; b.setAttribute('aria-label', `${it.name} ${n}개, ${goods.armed === it.id ? '쓰기' : '고르기'}`);
      b.append(Object.assign(document.createElement('img'), { className: 'ic3d', src: url || '', alt: '' }), Object.assign(document.createElement('span'), { className: 'nm', textContent: it.short }), Object.assign(document.createElement('span'), { className: 'cnt', textContent: String(n) }));
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.currentTarget.blur(); sfx.unlock(); goods.tap(it.id); });
      itemsEl.append(b);
    }
    if (spellsEl.children.length) {
      const lv = magicTier(magicLv()) + 1, tag = Object.assign(document.createElement('div'), { className: 'lv' + (shownLv && lv > shownLv ? ' up' : '') }); // 별: 마법이 자란 만큼 (1~5)
      const off = document.createElement('u'); off.textContent = '★'.repeat(5 - lv); tag.append('★'.repeat(lv), off);
      if (hatOn()) tag.append(Object.assign(document.createElement('i'), { textContent: '모자 강화' }));
      tag.setAttribute('aria-label', `마법 별 ${lv}개 (5개까지)${hatOn() ? ', 마법사 모자로 강화됨' : ''}`); spellsEl.append(tag); shownLv = lv;
    }
    itemsEl.scrollLeft = slid;
    const on = itemsEl.querySelector('.on'); // 새로 든 도구가 가려져 있으면 보이는 곳까지 밀어 줌
    if (on && equipped !== shownTool) {
      const l = on.offsetLeft - itemsEl.offsetLeft, r = l + on.offsetWidth;
      if (l < itemsEl.scrollLeft + 34) itemsEl.scrollLeft = l - 34; else if (r > itemsEl.scrollLeft + itemsEl.clientWidth - 34) itemsEl.scrollLeft = r - itemsEl.clientWidth + 34;
    }
    shownTool = equipped;
    edgeItems();
    showMana(true);
  }
  function equip(k) {
    if (equipped === k) return;
    if (held && (!WEAR.includes(k) || DRINKS.includes(k))) { held.parent.remove(held); held = null; } // 몸에 입는 건 손에 든 걸 그대로 둠
    equipped = k;
    if (MAGIC.includes(k)) { renderItems(); return; } // 책장은 손에 쥐지 않고 곁에 둥실 떠 있음
    if (k === 'battery') { equipped = null; renderItems(); return; } // 배터리는 손에 들지 않고 레이저에 끼움
    if (k === 'boots' || k === 'helmet') { wear(k); }
    else if (k === 'springs') {
      if (!springModel) {
        springModel = itemModel('springs');
        chara.root.add(springModel);
        sprV = -3; // 신자마자 통통
      }
    } else {
      // 쥐고만 있던 모델이 있으면 그대로 오른손으로 옮겨 쥠
      held = takeRest(k) || handModel(k);
      holderR.add(held);
    }
    syncHands();
    renderItems();
  }
  function tapItem(k) {
    if (MAGIC.includes(k)) { tapMagic(k); return; }
    if (phase !== 'play') return;
    lastInput = clock; goal = null; byHand = true;
    if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
    if (k === 'drink') { if (energy > 0.97) say('지금은 힘이 넘쳐! 지치면 마시자'); else startUse('drink'); return; }
    if (k === 'manadrink') { if (!hasSpell()) say('마법 조각을 먼저 찾아야 해! 아껴 두자'); else if (hasMana()) say('마나가 벌써 가득해! 아껴 두자'); else { noteEl.classList.remove('on'); startUse(k); } return; }
    if (k === 'battery') { if (inv.includes('laser')) startUse('battery'); else say('레이저 총을 찾으면 끼우자!'); return; }
    if (k === 'umbrella' && stage.climate.rain) { equip(k); tell('우산: 들고 있는 동안 비를 막아 줘요'); chara.poke(0.4); return; }
    if (equipped !== k) { equip(k); tell(k === 'springs' ? '스프링 신발: 한 번 더 누르면 점프해요' : `${ITEMS[k].name}: 한 번 더 누르면 써요`); chara.poke(0.4); return; }
    startUse(k);
  }
  function startUse(k) {
    if (phase !== 'play') return;
    if (MAGIC.includes(k)) { const T = pickMagicTarget(k); if (T) castNear(k, T); else if (autoMode) magicAt = clock + 5; else { say('마법을 걸 만한 게 가까이 없네…'); lastInput = clock; } return; }
    if (k === 'umbrella' && stage.climate.rain) { equip(k); lastInput = clock - 1.5; return; } // 비 오는 공간에서는 버리지 않고 들고 다님
    equip(k);
    useKind = k; phase = 'useItem'; pt = 0; goal = null;
    chara.setState('idle');
  }
  // 앞쪽에서 가장 가까운 공
  function ballInFront(maxD) {
    const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
    let best = null, bd = 1e9;
    for (const b of env.balls) {
      if (b.held) continue;
      const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz) - b.r;
      if (d > maxD || (dx * fx_ + dz * fz_) / (d + b.r) < 0.35) continue;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  function c_shakeBall(b) { b.wob = 0.6; }
  function popBall(b, opt = {}) {
    // 펑! 공이 터지고 공기 압력에 몰랑이가 뒤로 밀림
    const i = env.balls.indexOf(b);
    if (i < 0) return;
    env.balls.splice(i, 1);
    env.group.remove(b.mesh);
    const bp = b.mesh.position;
    dropCoins(bp, b.cap ? COINS.capsule : COINS.ball);
    const cols = env.theme.colors;
    for (let k = 0; k < (opt.few ? 4 : 14); k++) {
      const mat = new THREE.MeshBasicMaterial({ color: k % 3 === 1 ? '#ffffff' : cols[k % cols.length], transparent: true, opacity: 0.9, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.06 + b.r * 0.25, 0.04 + b.r * 0.15), mat);
      m.position.copy(bp).add(new THREE.Vector3((Math.random() - 0.5) * b.r, (Math.random() - 0.5) * b.r, (Math.random() - 0.5) * b.r));
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 2.5 * (0.6 + b.r);
      env.group.add(m);
      env.shards.push({ m, vx: Math.cos(a) * sp, vy: 1.5 + Math.random() * 3, vz: Math.sin(a) * sp, life: 1.6, spin: 6 + Math.random() * 10 });
    }
    const dx = pos.x - bp.x, dz = pos.z - bp.z, d = Math.hypot(dx, dz) || 1;
    const blast = 2.2 + b.r * 6;
    if (!opt.noKick) { kbX = (dx / d) * blast; kbZ = (dz / d) * blast; }
    if (!opt.few) for (const o of env.balls) {
      const ox = o.mesh.position.x - bp.x, oz = o.mesh.position.z - bp.z, od = Math.hypot(ox, oz);
      if (od < 1.8 && od > 1e-3) { const k = (1.8 - od) * (1 + b.r * 2); o.vx += (ox / od) * k; o.vz += (oz / od) * k; o.vy += k * 0.4; }
    }
    (opt.snd || sfx).pop(b.r);
    if (!opt.noKick) { chara.poke(1.6); hurt(TIRE.burst * THREE.MathUtils.clamp(b.r / 0.4, 0.7, 1.4)); } // 큰 공일수록 아픔
    if (!opt.noKick) ex.eyes = 0.14;
    if (b.cap) {
      const c = b.cap; b.cap = null; c.inBall = null;
      c.g.visible = true; c.g.position.set(bp.x, 0, bp.z); c.popT = 0;
      for (const cb of env.cubes) { if (cb.broken || cb.float) continue; const dx = bp.x - cb.g.position.x, dz = bp.z - cb.g.position.z, d = Math.hypot(dx, dz) || 1e-3; if (d < 0.65) { c.g.position.x = cb.g.position.x + dx / d * 0.65; c.g.position.z = cb.g.position.z + dz / d * 0.65; } }
      setTimeout(() => { say('앗! 공 안에서 가챠 캡슐이 나왔다!'); sfx.part('key'); }, 350);
      awlSpree = 0; spreeTarget = null; // 연달아 터뜨리기는 멈추고 캡슐부터
    }
  }
  const HEAT_R = 2.6; let heatAt = null, heatPuff = 0; // 온풍기 바람이 닿는 거리
  function useItemStep(dt, t) {
    const k = useKind;
    ex.headYaw *= 1 - Math.min(dt * 6, 1);
    if (k === 'hammer') {
      if (pt - dt <= 0) hammerSwing = !propInFront() && !!ballInFront(0.9);
      if (hammerSwing) {
        // 옆으로 휘두르기: 오른쪽 뒤로 크게 젖혔다가 몸을 비틀며 앞을 가로질러 휙
        gripSwing = 1;
        if (pt < 0.38) { const k = ease(pt / 0.38); ex.fwdR = 1.1 * k; ex.armR = 1.3 * k; ex.headYaw = -0.25 * k; ex.tilt = -0.05 * k; }
        else if (pt < 0.55) { const k = (pt - 0.38) / 0.17; ex.fwdR = 1.1 + 0.4 * k; ex.armR = 1.3 - 2.1 * k; ex.headYaw = -0.25 + 0.5 * k; ex.tilt = 0.12; }
        else { const k = Math.min((pt - 0.55) / 0.5, 1); ex.fwdR = 1.5 * (1 - k); ex.armR = -0.8 * (1 - k); ex.headYaw = 0.25 * (1 - k); ex.tilt = 0.12 * (1 - k); }
        if (pt > 0.47 && pt - dt <= 0.47) {
          const b = ballInFront(1.0); pests.strike(pos.x + Math.sin(yaw) * 0.6, pos.z + Math.cos(yaw) * 0.6, 0.5, ATK.hammer);
          if (b) { const sx = Math.sin(yaw) * 0.8 - Math.cos(yaw) * 0.6, sz = Math.cos(yaw) * 0.8 + Math.sin(yaw) * 0.6; b.vx += sx * 6 * Math.min(1.5, 0.3 / b.r); b.vz += sz * 6 * Math.min(1.5, 0.3 / b.r); b.vy = 1.6; sfx.bonk(1, b.r); chara.poke(0.4); say('딱! 날아간다~'); }
          else say('휙! …헛스윙');
        }
        if (pt > 1.1) { ex.tilt = 0; ex.fwdL = ex.fwdR = 0; ex.armR = 0; ex.headYaw = 0; phase = 'play'; pt = 0; lastInput = t; }
        return;
      }
      hammerPose(dt, pt, 0.5);
      if (pt > 0.5 && pt - dt <= 0.5) {
        chara.poke(0.5); sfx.thud(0.6);
        const c = env.cubes.find((c) => !c.broken && Math.hypot(c.g.position.x - pos.x, c.g.position.z - pos.z) < 1.0);
        const b = ballInFront(0.6), wall = !c && propInFront();
        const zapped = pests.strike(pos.x + Math.sin(yaw) * 0.6, pos.z + Math.cos(yaw) * 0.6, 0.5, ATK.hammer);
        if (c) { phase = 'play'; startBreak(c); return; }
        if (zapped) say('에잇! 저리 가!');
        else if (wall) { if (!chopProp(wall)) say('쾅!'); }
        else if (b) { b.vx += Math.sin(yaw) * 2.5; b.vz += Math.cos(yaw) * 2.5; b.vy = 2.2; sfx.bonk(1, b.r); say('뿅!'); }
        else say('쾅! …허공을 쳤다');
      }
      if (pt > 1.25) { ex.tilt = 0; ex.fwdL = ex.fwdR = 0; phase = 'play'; pt = 0; lastInput = t; }
    } else if (k === 'awl') {
      // 송곳: 팔을 뒤로 크게 젖히고(0~0.3초) 잠깐 멈췄다가(~0.4초) 앞으로 확 찌르고(0.4~0.48초) 거둠
      const ease = (x) => 1 - (1 - x) * (1 - x);
      if (pt < 0.3) { const k = ease(pt / 0.3); ex.fwdR = 0.6 - 1.9 * k; ex.armR = 0.25 * k; ex.tilt = -0.14 * k; ex.headTilt = -0.1 * k; ex.fwdL = 0.5 * k; }
      else if (pt < 0.4) { ex.fwdR = -1.3 + Math.sin(pt * 60) * 0.04; ex.armR = 0.25; ex.tilt = -0.14; ex.fwdL = 0.5; } // 힘 모으기
      else if (pt < AWL_HIT) { const k = (pt - 0.4) / (AWL_HIT - 0.4); ex.fwdR = -1.3 + 3.2 * k; ex.armR = 0.25 - 0.7 * k; ex.tilt = -0.14 + 0.38 * k; ex.fwdL = 0.5 * (1 - k); if (pt - dt <= 0.4) say('콕!'); }
      else if (pt < 0.65) { ex.fwdR = 1.9; ex.armR = -0.45; ex.tilt = 0.24; ex.headTilt = 0; }
      else { const k = Math.min((pt - 0.65) / 0.3, 1); ex.fwdR = 1.9 * (1 - k); ex.armR = -0.45 * (1 - k); ex.tilt = 0.24 * (1 - k); }
      // 신나게 터뜨리는 중엔 굴러가는 공을 향해 휙 달려들며 찌름
      if (pt < AWL_HIT && awlSpree > 0 && spreeTarget && env.balls.includes(spreeTarget)) {
        const bp2 = spreeTarget.mesh.position, dx = bp2.x - pos.x, dz = bp2.z - pos.z, d = Math.hypot(dx, dz);
        yaw += wrap(Math.atan2(dx, dz) - yaw) * (1 - Math.exp(-dt * 14));
        if (d > spreeTarget.r + 0.3 && d < 2.5) { const m = Math.min(d - spreeTarget.r - 0.3, dt * 4); pos.x += dx / d * m; pos.z += dz / d * m; }
      }
      if (pt > AWL_HIT && pt - dt <= AWL_HIT) {
        let b = ballInFront(0.55), hardHit = false;
        // 노리고 간 공이 팔 닿는 거리면 그 공을 찌름 (조금 옆으로 비껴 있어도)
        if (!b && awlTarget && env.balls.includes(awlTarget) && Math.hypot(awlTarget.mesh.position.x - pos.x, awlTarget.mesh.position.z - pos.z) - awlTarget.r < (awlTarget.stand?.at ? 1.4 : 0.9)) { // 장식물 사이에 낀 공은 팔을 쭉 뻗어
          b = awlTarget; yaw = Math.atan2(b.mesh.position.x - pos.x, b.mesh.position.z - pos.z);
        }
        awlTarget = null;
        if (!b) {
          // 앞에 없으면 팔 닿는 데 있는 가장 가까운 공을 찌름 (오뚝이 공이든 빈 공이든)
          let bd = 0.8;
          for (const o of env.balls) { if (o.held || o.falling) continue; const d = Math.hypot(o.mesh.position.x - pos.x, o.mesh.position.z - pos.z) - o.r; if (d < bd) { bd = d; b = o; } }
          if (b) yaw = Math.atan2(b.mesh.position.x - pos.x, b.mesh.position.z - pos.z);
        }
        if (!b && awlSpree > 0) {
          // 신나게 터뜨리는 중엔 굴러간 공도 팔 닿는 데까지 쫓아가 콕
          let bd = 1e9;
          for (const o of env.balls) { if (o.held) continue; const d = Math.hypot(o.mesh.position.x - pos.x, o.mesh.position.z - pos.z) - o.r; if (d < 0.75 && d < bd) { bd = d; b = o; } }
          if (b) { yaw = Math.atan2(b.mesh.position.x - pos.x, b.mesh.position.z - pos.z); }
        }
        if (b) tire(TIRE.awl);
        if (b && !damage(b, ATK.awl)) {
          // 캡슐 든 단단한 공은 한 번으로는 안 터짐: HP가 깎이고 한 번 더
          b.vy = Math.max(b.vy || 0, 0.8); c_shakeBall(b); sfx.bonk(0.6, b.r); chara.poke(0.3);
          say('콕! 단단하다… 한 번 더!');
          b = null; hardHit = true;
        }
        if (b) {
          popBall(b); sitT = 0; // 바로 앞에서 펑! → 뒤로 밀려 엉덩방아
          if (awlSpree > 0) {
            spreeN++; awlSpree--;
            const lines = ['펑! 하나!', '펑펑! 둘!', '셋! 이거 재밌다!', '넷!! 멈출 수가 없어!', '다섯!!! 최고야!'];
            say(lines[Math.min(spreeN - 1, 4)]);
            ex.eyes = 0.15; chara.poke(0.6 + spreeN * 0.15);
            if (awlSpree === 0) { spreeDone = t + 1.3; goal = null; }
          } else say(b.r > 0.4 ? '펑!! 으아아—' : '펑! 앗—');
        }
        else if (!hardHit) say('콕… 아무것도 없네');
      }
      if (pt > AWL_HIT) {
        // 터진 바람에 뒤로 밀려남
        pos.x += kbX * dt; pos.z += kbZ * dt;
        kbX *= Math.exp(-dt * 3.5); kbZ *= Math.exp(-dt * 3.5);
        if (edgeOut(kbX, kbZ)) return; // 바닥 끝까지 밀리면 밖으로 떨어짐
        pushFromProps(pos, 0.3); // 장식물에 끼지 않게
        if (sitT !== null) {
          // 엉덩방아: 뒤로 휘청(0.18초) → 쿵 주저앉음 → 잠깐 멍 → 벌떡
          sitT += dt;
          // 체력이 바닥났으면 반쯤 찰 때까지 누운 채로 쉼
          if (down && sitT > 0.18 + SIT_HOLD() - 0.05) {
            if (!downSaid) { downSaid = true; say('체력이 바닥났다… 꾸벅…'); }
            sitT -= dt; pt -= dt; napLying(dt);
          } else if (!down) downSaid = false;
          // 주저앉은 채 얼떨떨: 고개가 갸웃갸웃, 눈은 가늘게, 머리 위로 별이 빙글
          const hold = SIT_HOLD(), a = Math.min(sitT / 0.18, 1) ** 2; // 처음엔 천천히, 바닥에 가까울수록 빨라져 철푸덕
          const up = sitT > 0.18 + hold ? Math.min((sitT - 0.18 - hold) / 0.3, 1) : 0, k = a * (1 - up);
          // 앉지 않고 그대로 뒤로 벌렁 자빠짐 (머리도 바닥에 툭 닿은 채)
          lieFlat(k, sitT > 0.18 && up < 1 ? Math.min((sitT - 0.18) / 0.2, 1) * (1 - up) : 0);
          ex.fwdR = Math.max(ex.fwdR * (1 - a), 0);
          if (sitT > 0.18 && up < 1) {
            const u = sitT - 0.18;
            if (u > hold * 0.55 && u - dt <= hold * 0.55 && awlSpree <= 0) say(['어… 어? 뭐였지…', '어질어질… 방금 뭐가 터진 거야?', '…어라?'][Math.floor(Math.random() * 3)]);
          }
          if (up > 0 && dizzyStars.length) { dizzyStars.forEach((st) => scene.remove(st)); dizzyStars = []; }
          if (sitT - dt < 0.18 && sitT >= 0.18) { sfx.thud(0.7); chara.poke(0.9); if (awlSpree <= 0) say(['아야! 엉덩방아…', '쿵! 엉덩이 아파…', '으앗, 털썩!'][Math.floor(Math.random() * 3)]); }
          if (up >= 1) { flatLift = 0.2; flatFix = 0; sitT = null; ex.lift = 0; ex.kickL = ex.kickR = 0; ex.splay = 0; ex.armL = ex.armR = 0; ex.headYaw = 0; ex.headTilt = 0; ex.eyes = 1; hopV = Math.max(hopV, 1.6); if (awlSpree <= 0) say('…영차! 괜찮아!');
            if (napped) { standUp(); kbX = kbZ = 0; phase = 'rest'; restUp = 1; stretchT = 0; return; } } // 자고 일어났으면 기지개부터
        } else if (Math.hypot(kbX, kbZ) > 1.2) ex.tilt = -0.35; else ex.tilt *= 1 - Math.min(dt * 5, 1);
      }
      if (pt > (awlSpree > 0 ? 1.1 : 1.65) + (sitT !== null ? 3 : 0)) {
        if (dizzyStars.length) { dizzyStars.forEach((st) => scene.remove(st)); dizzyStars = []; }
        sitT = null; ex.lift = 0; ex.kickL = ex.kickR = 0; ex.splay = 0; ex.armL = ex.armR = 0;
        ex.tilt = 0; ex.eyes = 1; kbX = kbZ = 0; phase = 'play'; pt = 0; lastInput = t; spreeAt = t + 0.5;
        if (awlSpree > 0) { hopV = Math.max(hopV, 2.2); } // 신나서 폴짝
      }
    } else if (k === 'fan') {
      // 3초 동안 바람: 앞쪽 공들이 흩어짐
      ex.armR += (1.3 - ex.armR) * (1 - Math.exp(-dt * 10));
      if (pt - dt <= 0) { say('스위치 켜기! 위이이잉—'); sfx.fan(3); }
      const blades = held && held.getObjectByName('fan_blades');
      if (blades) blades.rotation.y += dt * 40;
      // 몸을 좌우로 휘휘 돌리며 넓게 불어 버림 (공 절반 넘게 바닥 밖으로 날아갈 만큼 세게)
      if (pt - dt <= 0) fanYaw0 = yaw;
      yaw = fanYaw0 + Math.sin(pt * 2.4) * 1.1;
      const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
      for (const b of env.balls) {
        if (b.held || b.falling) continue;
        const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz);
        if (d < 0.2 || d > 7) continue;
        const cos = (dx * fx_ + dz * fz_) / d;
        if (cos < 0.55) continue;
        if (b.heavy) continue; // 캡슐이 든 무거운 공은 꿈쩍 안 함
        const f = ((cos - 0.55) / 0.45) * (7.5 - d) * 7 * Math.min(1.4, (0.25 / b.r) ** 0.9) * Math.sqrt(heft());
        b.vx += (dx / d * 0.5 + fx_ * 0.5) * f * dt; b.vz += (dz / d * 0.5 + fz_ * 0.5) * f * dt;
        if (Math.random() < dt * 2) b.vy = Math.max(b.vy, 1 + Math.random()); // 바람에 붕 뜸
      }
      if (pt > 0.3) pests.blow((p) => { const dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz); return d < 0.7 || d < 6 && (dx * fx_ + dz * fz_) / d > 0.6; }, 0.8);
      if (pt > 1.5 && pt - dt <= 1.5) say('공들이 다 날아간다~!');
      if (pt > 3.0) {
        ammo.fan = (ammo.fan ?? 1) - 1; renderItems();
        if (ammo.fan <= 0) tossJunk('fan', t, '어? 배터리가 다 됐다… 고마웠어, 송풍기!');
        else { say('딸깍!'); tell(`송풍기를 ${ammo.fan}번 더 쓸 수 있어요`); phase = 'play'; pt = 0; lastInput = t; }
      }
    } else if (k === 'heater') {
      // 3초 동안 더운 바람: 앞쪽의 눈과 얼음 장식물이 녹음
      if (pt - dt <= 0) {
        const near = snowLeft().sort((a, b) => a.position.distanceTo(pos) - b.position.distanceTo(pos))[0]; heatAt = aimProp || near; aimProp = null;
        if (heatAt && heatAt.position.distanceTo(pos) > HEAT_R + propCol(heatAt).r) heatAt = null;
        fanYaw0 = heatAt ? angTo(heatAt.position.x, heatAt.position.z) : yaw; say(heatAt ? '따뜻한 바람! 후우우—' : '후우우— 따뜻하다~'); sfx.fan(3);
      }
      ex.fwdR += (1.45 - ex.fwdR) * (1 - Math.exp(-dt * 10)); ex.armR = -0.1; // 앞으로 내밀어 듦
      yaw += wrap(fanYaw0 + Math.sin(pt * 2.6) * 0.3 - yaw) * (1 - Math.exp(-dt * 10));
      const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
      if ((heatPuff -= dt) < 0) { heatPuff = 0.035; const a = yaw + (Math.random() - 0.5) * 0.5, v = 3 + Math.random() * 1.5; puff(new THREE.Vector3(pos.x + fx_ * 0.4, 0.45 + Math.random() * 0.25, pos.z + fz_ * 0.4), Math.random() < 0.5 ? '#ff9a4d' : '#ffd08a', Math.sin(a) * v, 0.15, Math.cos(a) * v, 0.42); }
      if (pt > 0.35) for (const m of snowLeft()) {
        const dx = m.position.x - pos.x, dz = m.position.z - pos.z, d = Math.hypot(dx, dz) || 1e-3;
        if (d < HEAT_R + propCol(m).r && (dx * fx_ + dz * fz_) / d > 0.75) obst.heat(m, ATK.heater * dt, dt);
      }
      if (pt > 3) {
        ex.fwdR = ex.armR = 0; heatAt = null; ammo.heater = (ammo.heater ?? 1) - 1; renderItems();
        if (ammo.heater <= 0) tossJunk('heater', t, '배터리가 다 됐다… 고마웠어, 온풍기!');
        else { tell(`온풍기를 ${ammo.heater}번 더 쓸 수 있어요`); phase = 'play'; pt = 0; lastInput = t; }
      }
    } else if (k === 'gun') {
      // 가까운 빈 공을 겨눠서 탕! 누르고 있으면 타타타탕 연사. 빈 공은 튕겨 날아가고, 캡슐 든 공은 '팅' 튕겨냄
      if (pt - dt <= 0) { gunShots = 0; gunNext = AIM_GUN; gunBurst = autoMode ? 5 : 1; gunTarget = pickGunTarget(null); say('조준…'); }
      if (gunTarget && (gunTarget.falling || gunTarget.held || !env.balls.includes(gunTarget))) gunTarget = pickGunTarget(null);
      if (gunTarget) yaw += wrap(angTo(gunTarget.mesh.position.x, gunTarget.mesh.position.z) - yaw) * (1 - Math.exp(-dt * 14));
      if (gunTarget && pt > 0.3) aimAt = gunTarget.mesh.position;
      ex.fwdR = 1.5 * Math.min(pt / 0.3, 1); ex.armR = -0.15 + Math.sin(Math.max(0, pt - gunNext + 0.17) * 40) * 0.03;
      if (gunShots === 0) { // 첫 발 전: 총을 들어 눈높이로 겨눔
        ex.fwdL = 1.2 * Math.min(pt / 0.4, 1); ex.armL = -0.25; ex.headTilt = -0.12;
        aimMark(gunTarget ? gunTarget.mesh.position : null, pt / AIM_GUN);
      } else { ex.fwdL = 0; aimMark(null); }
      const more = (ammo.gun ?? 0) > 0 && (gunShots < gunBurst || gunHold);
      if (pt >= gunNext && more) {
        const cols = ['#ffd84d', '#7fe0c8', '#ff8fb1', '#7fc8ff'];
        const m = new THREE.Mesh(pelletGeo, chara.makeToon(cols[(ammo.gun || 0) % 4]));
        shotPending.push({ m, target: gunTarget }); // 총구 위치는 자세가 잡힌 뒤에
        ammo.gun = (ammo.gun ?? 1) - 1; renderItems();
        sfx.gun(); chara.poke(0.2);
        gunShots++;
        if (gunShots === 1) say(['탕!', '뿅!', '탕!'][Math.floor(Math.random() * 3)]);
        else if (gunShots === 3) say('타타타탕!');
        gunNext = pt + 0.16;
        gunTarget = pickGunTarget(gunTarget); // 다음 공으로
      }
      if (!more && pt > gunNext + 0.12) {
        ex.fwdR = 0; ex.armR = 0; ex.fwdL = 0; ex.headTilt = 0; gunHold = false; aimMark(null);
        if ((ammo.gun ?? 0) <= 0) tossJunk('gun', t, '구슬을 다 쐈다… 빈 총은 휙!');
        else { if (gunShots > 2) { say('후~'); tell(`구슬이 ${ammo.gun}발 남았어요`); } phase = 'play'; pt = 0; lastInput = t; }
      }
    } else if (k === 'bow') {
      // 활: 과녁을 겨눠 시위를 끝까지 당겼다가 슝! 맞으면 상자든 공이든 한 방. 바람 부는 단계에선 휘어서 빗나가기도
      if (pt - dt <= 0) {
        bowT = pickBowTarget();
        if (!bowT) { say('쏠 게 없네…'); phase = 'play'; pt = 0; lastInput = t; return; }
        say(bowT.cube ? `${eul(bowT.cube.label)} 겨누는 중…` : '저 공을 겨누는 중…');
      }
      const tp = bowT ? (bowT.cube ? bowT.cube.g.position : bowT.ball.mesh.position) : null;
      if (tp) yaw += wrap(angTo(tp.x, tp.z) - yaw) * (1 - Math.exp(-dt * 10));
      const up = Math.min(pt / 0.35, 1), draw = THREE.MathUtils.clamp((pt - 0.35) / 0.75, 0, 1);
      const shot = pt >= BOW_DRAW;
      ex.fwdR = 1.5 * up; ex.armR = -0.1; ex.headTilt = -0.08 * up;
      ex.fwdL = (1.4 - (shot ? 0 : draw * 0.55)) * up; ex.armL = -0.35 - (shot ? 0 : draw * 0.25);
      if (held && held.userData.bow) setBowPull(held, shot ? Math.max(0, 1 - (pt - BOW_DRAW) * 12) : draw);
      if (!shot) aimMark(tp, draw);
      if (shot && pt - dt < BOW_DRAW) {
        aimMark(null);
        if (held && held.userData.bow) fireArrow(held, bowT);
        ammo.bow = Math.max(0, (ammo.bow ?? 1) - 1); renderItems();
        if (held && held.userData.bow) held.userData.bow.arrow.visible = false;
        sfx.spring(0.5); chara.poke(0.25); say('슝—!');
      }
      if (pt > BOW_DRAW + 0.55) {
        ex.fwdR = ex.fwdL = ex.armR = ex.armL = 0; ex.headTilt = 0;
        if ((ammo.bow ?? 0) <= 0) tossJunk('bow', t, '화살을 다 쐈다… 활은 휙!');
        else { if (held && held.userData.bow) setBowPull(held, 0); phase = 'play'; pt = 0; lastInput = t; }
      }
    } else if (k === 'laser') {
      // 두 손으로 겨눠서 지이이잉! 맞은 것은 흔들리며 내구력이 줄고, 다 닳으면 펑
      if (pt - dt <= 0) {
        laserT = pickLaserTarget(false);
        if (!laserT) { say('조준할 게 없네…'); phase = 'play'; pt = 0; lastInput = t; return; }
        say(laserT.cube ? `${eul(laserT.cube.label)} 조준…` : '조준…');
      }
      const o = laserT;
      const alive = o.prop ? obst.here(o.prop) : o.cube ? !o.cube.broken : env.balls.includes(o.ball) && !o.ball.falling;
      const tp = alive ? laserTargetPos(o) : null;
      if (tp) yaw += wrap(angTo(tp.x, tp.z) - yaw) * (1 - Math.exp(-dt * 10));
      const up = Math.min(pt / 0.5, 1);
      // 과녁 높이만큼 팔(총)을 들거나 내림
      const elev = tp ? THREE.MathUtils.clamp(Math.atan2(tp.y - 0.75, Math.hypot(tp.x - pos.x, tp.z - pos.z) || 0.1), -0.6, 1.1) : 0;
      ex.fwdR = (1.5 + elev) * up; ex.armR = -0.15; ex.fwdL = (1.3 + elev) * up; ex.armL = -0.3;
      ex.headTilt = -(0.1 + elev * 0.5) * up;
      if (tp && up > 0.5) aimAt = tp;
      // 쏘기 전에 1초 남짓 겨눔 (이때는 충전이 닳지 않음)
      aimMark(pt < AIM_LASER ? tp : null, pt / AIM_LASER);
      if (pt >= AIM_LASER && pt - dt < AIM_LASER && alive) say('지이이잉!');
      if (pt > AIM_LASER && alive && (ammo.laser ?? 0) > 0) {
        laserShow(true);
        const tgt = o.prop || o.cube || o.ball;
        // 사이에 다른 것이 있으면 그게 먼저 맞음. 상자가 가리면 그 상자로 과녁을 바꿈
        const blk = laserBlocker(muzzleOf('laser'), tp, tgt);
        if (blk && blk.obj.prop && !obst.soft(blk.obj.prop)) {
          // 나무나 돌은 녹지 않음: 광선이 거기서 멈추고, 잠깐 뒤 포기
          laserPending = { tp: blk.pt, left: 1, dt };
          o.blockT = (o.blockT || 0) + dt;
          if (o.blockT > 0.6) { laserShow(false); ex.fwdL = ex.fwdR = 0; ex.headTilt = 0; laserT = null; phase = 'play'; pt = 0; lastInput = t; say('앗, 단단한 것에 막혔다! 다른 쪽에서 쏘거나 망치로 부숴야겠어'); }
          return;
        }
        if (blk && !blk.obj.mesh && !blk.obj.prop) { laserT = { cube: blk.obj, left: 1 }; say(`앗, ${eul(blk.obj.label)} 먼저 맞았다!`); return; }
        if (!laserInf) ammo.laser = Math.max(0, (ammo.laser ?? 0) - LASER_DRAIN * Math.min(1, power()) * dt); // 단단해진 상자도 충전 하나로 두 개쯤 녹임
        if (Math.ceil(ammo.laser) !== laserTick) { laserTick = Math.ceil(ammo.laser); renderItems(); }
        if (blk && blk.obj.prop) { laserPending = { tp: blk.pt, left: 1, dt }; obst.heat(blk.obj.prop, ATK.laser * dt, dt); return; } // 앞을 막은 눈과 물 든 것은 녹거나 터짐
        if (o.prop) {
          laserPending = { tp, r: propCol(o.prop).r * 0.6, left: 1, dt }; chara.poke(0.05);
          if (obst.heat(o.prop, ATK.laser * dt, dt)) {
            laserShow(false); ex.fwdL = ex.fwdR = 0; ex.headTilt = 0; laserT = null; phase = 'play'; pt = 0; lastInput = t;
            if ((ammo.laser ?? 0) <= 0 && inv.includes('laser')) tossJunk('laser', t, '충전이 다 됐다… 고마웠어, 레이저 총!');
          }
          return;
        }
        if (blk) {
          const b = blk.obj;
          b.mesh.position.x += (Math.random() - 0.5) * 0.02; b.mesh.position.z += (Math.random() - 0.5) * 0.02;
          laserPending = { tp: blk.pt, left: 1, dt };
          if (damage(b, ATK.laser * dt, true)) { popBall(b, { noKick: true }); if (clock - lastFallSay > 1.5) { lastFallSay = clock; say('앞을 막던 공이 펑!'); } }
          return;
        }
        laserAcc += ATK.laser * power() * dt;
        const shown = laserAcc >= 5; // 숫자는 5씩 모아서 띄움
        o.left = damage(tgt, ATK.laser * dt, !shown) ? 0 : 1;
        if (shown) laserAcc = 0;
        laserPending = { tp, r: o.cube ? 0.3 : o.ball.r * 0.95, left: hpOf(o.cube || o.ball) / hpMax(o.cube || o.ball), dt };
        chara.poke(0.05); kbX = 0;
        if (o.cube) {
          o.cube.shake = 0.6;
          if (o.cube.glass.material.color) o.cube.glass.material.color.lerp(new THREE.Color('#ff9fb8'), dt * 0.8);
        } else {
          o.ball.mesh.position.x += (Math.random() - 0.5) * 0.02; o.ball.mesh.position.z += (Math.random() - 0.5) * 0.02;
        }
        if (o.left <= 0) {
          laserShow(false);
          if (o.cube) {
            const c = o.cube; c.hp = 0;
            shatter(c); c.halo.visible = true; if (c.g.userData.shadow) c.g.userData.shadow.visible = false;
            sfx.part('key'); sfx.thud(0.8); say('치익… 펑! 녹여 버렸다!');
            ex.fwdL = ex.fwdR = 0; ex.headTilt = 0; laserT = null;
            phase = 'play'; pt = 0; lastInput = t;
            gotCube(c); // 꽝 상자면 여기서 깜짝 장면으로 넘어감
          } else {
            popBall(o.ball, { noKick: true }); say('펑!');
            ex.fwdL = ex.fwdR = 0; ex.headTilt = 0; laserT = null; phase = 'play'; pt = 0; lastInput = t;
          }
          if ((ammo.laser ?? 0) <= 0 && inv.includes('laser')) {
            const spilling = phase === 'spill'; // 총을 버려도 쏟아지는 기운 연출은 이어지게
            tossJunk('laser', t, '충전이 다 됐다… 고마웠어, 레이저 총!');
            if (spilling) phase = 'spill';
          }
          return;
        }
      }
      if ((pt > AIM_LASER || !alive) && (!alive || (ammo.laser ?? 0) <= 0)) {
        aimMark(null);
        laserShow(false);
        ex.fwdL = ex.fwdR = 0; ex.headTilt = 0; laserT = null;
        if ((ammo.laser ?? 0) <= 0) tossJunk('laser', t, '충전이 다 됐다… 고마웠어, 레이저 총!');
        else { phase = 'play'; pt = 0; lastInput = t; }
      }
    } else if (DRINKS.includes(k)) {
      // 들어 올려 벌컥벌컥 → 에너지 음료는 체력 30%, 마나 음료는 마나 가득
      const up = ease(Math.min(pt / 0.35, 1)) * (1 - ease(THREE.MathUtils.clamp((pt - 1.7) / 0.3, 0, 1)));
      ex.fwdR = 2.8 * up; ex.armR = -0.5 * up; ex.headTilt = -0.28 * up; ex.eyes = 1 - 0.8 * up;
      for (const g of [0.55, 0.9, 1.25]) if (pt > g && pt - dt <= g) { sfx.bonk(0.35, 0.05); chara.poke(0.25); say(g < 0.6 ? '꿀꺽!' : g < 1 ? '꿀꺽꿀꺽!' : '벌컥벌컥!'); }
      if (pt > 1.5 && pt - dt <= 1.5) { if (k === 'drink') { gain(0.3); say('캬~ 힘이 난다!'); } else { manaPour = 1; say('캬~ 마나가 차오른다!'); } [0, 1, 2].forEach((i) => sfx.fill(i * 2, 'star')); }
      if (pt > 2.1) {
        ex.fwdR = ex.armR = ex.headTilt = 0; ex.eyes = 1;
        ammo[k] = (ammo[k] || 1) - 1;
        if (ammo[k] <= 0) tossJunk(k, t, k === 'drink' ? '다 마셨다! 빈 캔은 휙!' : '다 마셨다! 빈 병은 휙!');
        else { if (held) { held.parent.remove(held); held = null; } equipped = null; phase = 'play'; pt = 0; lastInput = t; }
        const back = chopTool() || handItems()[0]; if (back) equip(back); else { syncHands(); renderItems(); }
      }
    } else if (k === 'duck') {
      // 두 손으로 꾹 → 삑! 세 번. 아무 일도 안 일어남
      ex.fwdR = 1.55; ex.fwdL = 1.45; ex.armL = -0.35; ex.armR = -0.1;
      const beats = [0.35, 0.75, 1.15];
      const sq = held && held.children[0];
      let squash = 0;
      for (const b of beats) { const u = pt - b; if (u > -0.12 && u < 0.12) squash = Math.max(squash, 1 - Math.abs(u) / 0.12); }
      if (held) held.scale.set(1.6 * (1 + squash * 0.25), 1.6 * (1 + squash * 0.25), 1.6 * (1 - squash * 0.4));
      ex.press = squash * 0.15;
      for (let i = 0; i < 3; i++) if (pt > beats[i] && pt - dt <= beats[i]) { sfx.squeak(i); chara.poke(0.25); say(['삑!', '삑삑!', '삐이익!'][i]); }
      if (pt > 1.6 && pt - dt <= 1.6) { say('…끝. 아무 일도 없다'); ex.headTilt = 0.3; }
      if (pt > 2.6) { if (held) held.scale.setScalar(1.6); ex.fwdL = ex.fwdR = 0; ex.headTilt = 0; tossJunk('duck', t); }
    } else if (k === 'battery') {
      // 무한 배터리: 레이저를 꺼내 들고, 배터리가 위에서 쏙 들어가며 찌릿
      if (pt - dt <= 0) {
        equipped = null; equip('laser');
        battFly = itemModel('battery'); battFly.scale.setScalar(1.3); env.group.add(battFly);
        say('무한 배터리를 레이저에 끼우자!');
      }
      ex.fwdR = 1.1; ex.fwdL = 1.0; ex.armL = -0.2;
      if (battFly && held) {
        const gp = new THREE.Vector3(); held.getWorldPosition(gp);
        const u = Math.min(pt / 0.85, 1), e = u * u * (3 - 2 * u);
        battFly.position.set(gp.x, gp.y + 0.9 * (1 - e) + 0.05, gp.z);
        battFly.rotation.y += dt * 9; battFly.scale.setScalar(1.3 - 0.6 * e);
      }
      if (pt > 0.85 && pt - dt <= 0.85) {
        if (battFly) { env.group.remove(battFly); battFly = null; }
        laserInf = true; ammo.laser = CHARGES.laser; removeItem('battery'); renderItems();
        sfx.zap && sfx.zap(0.9); [0, 1, 2].forEach((i) => sfx.fill(i * 2, 'star')); chara.poke(0.9);
        say('딸깍! 찌릿찌릿—'); tell('이제 레이저를 끝없이 쓸 수 있어요');
      }
      if (pt > 0.85) { ex.armR = 1.6 * Math.max(0, 1 - (pt - 0.85) / 0.9); }
      if (pt > 1.9) { ex.fwdL = ex.fwdR = 0; ex.armL = ex.armR = 0; phase = 'play'; pt = 0; lastInput = t; }
    } else if (k === 'bat') {
      // 홈런 방망이: 뒤로 크게 젖혔다가 휘익— 앞쪽 부채꼴의 빈 공이 한꺼번에 날아감
      if (pt - dt <= 0 && autoMode) { const a = bestFanYaw(); yaw = a; }
      if (pt < 0.5) { const k2 = ease(Math.min(pt / 0.45, 1)); ex.fwdR = 1.1 * k2; ex.armR = -1.1 * k2; ex.fwdL = 0.9 * k2; ex.armL = -0.4 * k2; ex.tilt = -0.1 * k2; ex.headYaw = 0.3 * k2; }
      else if (pt < 0.68) { const k2 = (pt - 0.5) / 0.18; ex.fwdR = 1.1 + 0.4 * Math.sin(k2 * Math.PI); ex.armR = -1.1 + 2.6 * k2; ex.fwdL = 0.9; ex.armL = -0.4 + 1.2 * k2; ex.tilt = -0.1 + 0.25 * k2; ex.headYaw = 0.3 - 0.6 * k2; yaw -= dt * 6; }
      else { const k2 = Math.max(0, 1 - (pt - 0.68) / 0.5); ex.fwdR = 1.3 * k2; ex.armR = 1.5 * k2; ex.fwdL = 0.9 * k2; ex.armL = 0.8 * k2; ex.tilt = 0.15 * k2; ex.headYaw = -0.3 * k2; }
      if (pt > 0.58 && pt - dt <= 0.58) {
        const fx_ = Math.sin(yaw + 3), fz_ = Math.cos(yaw + 3); let n = 0;
        const fw = new THREE.Vector2(Math.sin(yaw), Math.cos(yaw));
        for (const b of env.balls) {
          if (b.cap || b.held || b.falling) continue;
          const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz);
          if (d > 2.4 || d < 1e-3 || (dx * fw.x + dz * fw.y) / d < 0.35) continue;
          const sp = 7 + Math.random() * 3; b.vx = dx / d * sp; b.vz = dz / d * sp; b.vy = 3 + Math.random() * 2.5; n++;
        }
        pests.strike(pos.x + fw.x, pos.z + fw.y, 1.2, ATK.kick);
        sfx.bonk(1, 0.12); sfx.thud(0.5); chara.poke(0.8); // 화면은 흔들지 않음
        say(n ? (n > 6 ? `따악!! 홈런! 공 ${n}개가 날아간다~` : `따악! ${n}개 날렸다!`) : '휘익… 헛스윙!');
      }
      if (pt > 1.25) { ex.fwdR = ex.armR = ex.fwdL = ex.armL = 0; ex.tilt = 0; ex.headYaw = 0; phase = 'play'; pt = 0; lastInput = t; useCharge('bat', t); }
    } else if (k === 'balloons') {
      // 풍선 다발: 머리 위로 번쩍 → 둥실 떠올라 공중 상자 쪽으로 → 닿으면 깨거나 터뜨림 → 풍선을 놓고 사뿐히 내려옴
      if (pt - dt <= 0) {
        const tgt = env.cubes.filter((c) => !c.broken && c.float).sort((a, b2) => Math.hypot(a.g.position.x - pos.x, a.g.position.z - pos.z) - Math.hypot(b2.g.position.x - pos.x, b2.g.position.z - pos.z))[0];
        balloonTgt = tgt && Math.hypot(tgt.g.position.x - pos.x, tgt.g.position.z - pos.z) < 10 ? tgt : null; balloonDone = -1;
        say(balloonTgt ? '풍선아, 저 위로 데려가 줘!' : '와아, 둥실 떠오른다~');
      }
      ex.fwdR = 2.6 * Math.min(pt / 0.3, 1); ex.armR = 0.15; ex.headTilt = -0.35;
      ex.kickL = Math.sin(pt * 7) * 0.25; ex.kickR = -Math.sin(pt * 7) * 0.25;
      if (pt > 0.3 && pt - dt <= 0.3) { balloonY = 1.25; balloonPull = balloonTgt ? { x: balloonTgt.g.position.x, z: balloonTgt.g.position.z } : null; sfx.spring(0.6); }
      const bc = balloonTgt, bd = bc ? Math.hypot(bc.g.position.x - pos.x, bc.g.position.z - pos.z) : 9;
      // 상자에 닿을 때까지 끌려감 (최대 5초). 상자가 없으면 2.6초쯤 둥실
      if (balloonDone < 0 && pt > 0.6 && ((bc && !bc.broken && bd < 0.6 && hopY > 0.8) || pt > (bc && !bc.broken ? 5 : 2.6))) {
        balloonDone = pt;
        const c = bc;
        if (c && !c.broken && bd < 0.75) {
          // 풍선 힘으로 통! 부딪히면 도구 없이도 깨지거나 터짐
          // 풍선은 놓아 보내고 사뿐히 내려오며, 상자는 기운을 쏟음
          releaseBalloons(); ex.fwdR = ex.armR = 0; ex.headTilt = 0; ex.kickL = ex.kickR = 0; removeItem('balloons');
          breakCubeNow(c, c.sky ? '닿았다! 통— 펑! 반짝 공이 터졌다' : '닿았다! 통— 쾅! 공중 상자 깼다!');
          return;
        } else say(c && !c.broken ? '앗, 바람에 밀려 못 닿았다…' : '둥실둥실~ 기분 좋다');
      }
      if (balloonDone >= 0 && pt > balloonDone + 0.6 && pt - dt <= balloonDone + 0.6) {
        // 풍선을 놓아줌: 하늘로 둥실 날아감
        releaseBalloons(); say('풍선아 잘 가~ 사뿐히 착지!');
      }
      if (pt > 7 || (phase === 'useItem' && balloonDone >= 0 && pt > balloonDone + 0.7 && hopY < 0.03)) { ex.fwdR = ex.armR = 0; ex.headTilt = 0; ex.kickL = ex.kickR = 0; if (phase === 'useItem') { phase = 'play'; pt = 0; lastInput = t; } removeItem('balloons'); }
    } else if (k === 'hoop') {
      // 블랙홀 골대: 앞 바닥에 척 세우면 주변 빈 공을 빨아들여 골인
      const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
      if (pt < 0.4) { const k2 = pt / 0.4; ex.lift = -0.12 * k2; ex.tilt = 0.3 * k2; ex.fwdR = ex.fwdL = 1.2 * k2; }
      if (pt >= 0.4 && pt - dt < 0.4) {
        const m = takeHeldModel('hoop');
        if (m) {
          let x = pos.x + fx_ * 0.9, z = pos.z + fz_ * 0.9; const rr = Math.hypot(x, z); if (rr > FLOOR_R - 0.6) { x *= (FLOOR_R - 0.6) / rr; z *= (FLOOR_R - 0.6) / rr; }
          env.group.add(m); m.position.set(x, 0, z); m.rotation.set(0, yaw, 0); m.scale.setScalar(1.6);
          hoops.push({ m, t: 0, n: 0, s: 1.6 });
        }
        removeItem('hoop'); sfx.thud(0.5); sfx.zap && sfx.zap(0.4); say('척! 블랙홀 골대 설치! 슈우우…');
      }
      if (pt > 0.4) { const k2 = Math.max(0, 1 - (pt - 0.4) / 0.3); ex.lift = -0.12 * k2; ex.tilt = 0.3 * k2; ex.fwdR = ex.fwdL = 1.2 * k2; }
      if (pt > 1.0) { ex.lift = 0; ex.tilt = 0; ex.fwdR = ex.fwdL = 0; phase = 'play'; pt = 0; lastInput = t; }
    } else if (k === 'boots') {
      // 황금 축구화: 가까운 빈 공 쪽으로 돌아서서 뻥! 불꽃 슛은 상자 쪽으로
      if (pt - dt <= 0) {
        kickBall = env.balls.filter((b) => !b.cap && !b.held && !b.falling && !b.pour).map((b) => ({ b, d: Math.hypot(b.mesh.position.x - pos.x, b.mesh.position.z - pos.z) })).filter((o) => o.d < 4).sort((a, b2) => a.d - b2.d)[0]?.b || null;
        if (!kickBall) { say('찰 공이 가까이 없네…'); phase = 'play'; pt = 0; lastInput = t - 1; specialWait.boots = t + 8; return; } // 공이 가까이 올 때까지 잠깐 미뤄 두고 그동안 레이저 같은 다른 도구를 씀
        kickWalk = 0; kickOff = 0;
      }
      const b = kickBall;
      // 먼저 공 앞까지 종종걸음 (최대 2초), 그다음 차는 동작
      if (b && kickWalk >= 0) {
        const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz);
        yaw += wrap(angTo(b.mesh.position.x, b.mesh.position.z) - yaw) * (1 - Math.exp(-dt * 10));
        if (d > b.r + 0.32 && kickWalk < 2 && env.balls.includes(b)) { pos.x += dx / d * dt * 2.2; pos.z += dz / d * dt * 2.2; kickWalk += dt; if (chara.state.name !== 'walk') chara.setState('walk'); return; }
        kickWalk = -1; kickOff = pt; chara.setState('idle');
      }
      const u = pt - kickOff, du = u - dt; // 차는 동작의 시간
      if (u < 0.45 && b) { yaw += wrap(angTo(b.mesh.position.x, b.mesh.position.z) - yaw) * (1 - Math.exp(-dt * 10)); }
      ex.kickR = u < 0.45 ? -0.7 * Math.min(u / 0.35, 1) : u < 0.6 ? -0.7 + 2.1 * ((u - 0.45) / 0.15) : 1.4 * Math.max(0, 1 - (u - 0.6) / 0.4);
      ex.tilt = u < 0.45 ? -0.08 : 0.1 * Math.max(0, 1 - (u - 0.6) / 0.4);
      if (u > 0.56 && du <= 0.56 && b && env.balls.includes(b)) {
        // 상자가 있으면 그쪽으로, 없으면 앞으로
        const tgt = env.cubes.filter((c) => !c.broken && !c.float).sort((a, b2) => Math.hypot(a.g.position.x - b.mesh.position.x, a.g.position.z - b.mesh.position.z) - Math.hypot(b2.g.position.x - b.mesh.position.x, b2.g.position.z - b.mesh.position.z))[0];
        let dx = Math.sin(yaw), dz = Math.cos(yaw);
        if (tgt && Math.hypot(tgt.g.position.x - b.mesh.position.x, tgt.g.position.z - b.mesh.position.z) < 7) { dx = tgt.g.position.x - b.mesh.position.x; dz = tgt.g.position.z - b.mesh.position.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; }
        b.vx = dx * 9; b.vz = dz * 9; b.vy = 1.2; b.fire = 1.6;
        sfx.bonk(1, 0.1); sfx.zap && sfx.zap(0.5); chara.poke(0.6); say('뻥! 불꽃 슛~!');
        for (let k3 = 0; k3 < 6; k3++) flamePuff(b.mesh.position, 0.5);
      }
      if (worn.boots) for (const f of worn.boots.children) if (f.name === 'boot_R') f.rotation.x = -ex.kickR;
      if (u > 1.1) { ex.kickR = 0; ex.tilt = 0; phase = 'play'; pt = 0; lastInput = t; useCharge('boots', t); }
    } else if (k === 'helmet') {
      // 돌진 헬멧: 고개 숙이고 우다다다! 공은 튕겨 내고, 부딪힌 상자는 한 번에 깨짐
      if (pt - dt <= 0) {
        const tgt = env.cubes.filter((c) => !c.broken && !c.float).sort((a, b2) => Math.hypot(a.g.position.x - pos.x, a.g.position.z - pos.z) - Math.hypot(b2.g.position.x - pos.x, b2.g.position.z - pos.z))[0];
        dashDir = tgt && Math.hypot(tgt.g.position.x - pos.x, tgt.g.position.z - pos.z) < 7 ? Math.atan2(tgt.g.position.x - pos.x, tgt.g.position.z - pos.z) : yaw;
        say('돌진 준비… 하나, 둘!');
      }
      yaw += wrap(dashDir - yaw) * (1 - Math.exp(-dt * 12));
      ex.tilt = pt < 0.45 ? 0.35 * Math.min(pt / 0.3, 1) : 0.45; ex.headTilt = 0.3; ex.fwdL = ex.fwdR = 0.4; ex.armL = ex.armR = 0.2;
      if (pt > 0.45 && pt < 2.6 && !dashHit) {
        if (pt - dt <= 0.45) { say('우다다다다—!'); sfx.spring(0.5); }
        const sp = 4.6, ux = Math.sin(dashDir), uz = Math.cos(dashDir);
        pos.x += ux * sp * dt; pos.z += uz * sp * dt;
        chara.setState('walk');
        if (Math.random() < 0.5) flamePuff(new THREE.Vector3(pos.x - ux * 0.3, 0.15, pos.z - uz * 0.3), 0.3);
        for (const b of env.balls) {
          if (b.held || b.falling) continue;
          const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz);
          if (d < b.r + 0.4 && d > 1e-3) { const side = (dx * uz - dz * ux) >= 0 ? 1 : -1; b.vx = ux * 4 + uz * side * 4; b.vz = uz * 4 - ux * side * 4; b.vy = 2.5; if (b.cool <= 0) { sfx.bonk(0.7, b.r); b.cool = 0.15; } }
        }
        for (const c of env.cubes) {
          if (c.broken || c.float) continue;
          if (Math.hypot(c.g.position.x - pos.x, c.g.position.z - pos.z) < 0.6) { dashHit = true; breakCubeNow(c, '쾅!! 헤딩 한 방에 와장창!'); break; }
        }
        const rr = Math.hypot(pos.x, pos.z); if (rr > FLOOR_R - 0.6) { pos.x *= (FLOOR_R - 0.6) / rr; pos.z *= (FLOOR_R - 0.6) / rr; dashHit = true; say('끼익— 멈춤!'); }
        if (pushFromProps(pos, 0.3)) { dashHit = true; chara.poke(1); say('쿵! 앗, 부딪혔다'); }
      }
      if (phase === 'useItem' && (pt > 2.9 || (dashHit && pt > 0.6))) { dashHit = false; ex.tilt = 0; ex.headTilt = 0; ex.fwdL = ex.fwdR = ex.armL = ex.armR = 0; chara.setState('idle'); phase = 'play'; pt = 0; lastInput = t; useCharge('helmet', t); }
      else if (phase !== 'useItem' && dashHit) { dashHit = false; ex.tilt = 0; ex.headTilt = 0; ex.fwdL = ex.fwdR = ex.armL = ex.armR = 0; useCharge('helmet', t); }
    } else if (k === 'homi') {
      // 호미: 앞에 상자가 있으면 그 상자 찍기(다섯 번에 깨짐), 공이면 콕 눌렀다 튕겨 나감
      const c = env.cubes.find((c) => !c.broken && !c.float && Math.hypot(c.g.position.x - pos.x, c.g.position.z - pos.z) < 1.0);
      if (c && pt - dt <= 0) { phase = 'play'; startBreak(c); return; }
      hammerPose(dt, pt, 0.6);
      if (pt > 0.6 && pt - dt <= 0.6) {
        const b = ballInFront(0.6);
        if (b) {
          // 공은 꾹 눌렸다가(납작) 퐁 튕겨 나감. 터지지는 않음
          b.squashT = 0; const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz) || 1;
          b.vx += dx / d * 3.2 * heft() * Math.min(1.5, 0.3 / b.r); b.vz += dz / d * 3.2 * heft() * Math.min(1.5, 0.3 / b.r); b.vy = Math.max(b.vy || 0, 2.4);
          sfx.bonk(0.6, b.r); chara.poke(0.4); say('콕! …퐁! 공은 안 터지고 튕겨 나갔다');
        } else { const wall = propInFront(); if (!wall) say('콕! …땅만 팠다'); else if (!chopProp(wall)) say('콕콕!'); }
      }
      if (pt > 1.4) { ex.tilt = 0; ex.fwdL = ex.fwdR = 0; phase = 'play'; pt = 0; lastInput = t; }
    } else if (k === 'trumpet') {
      // 고무 트럼펫: 고무 공을 꾹꾹 → 빠앙! 빠앙! 그리고 바닥에 휙 (밟으면 또 빠앙)
      ex.fwdR = 1.4; ex.fwdL = 1.3; ex.armL = -0.3; ex.armR = -0.1; ex.headTilt = -0.1;
      const beats = [0.4, 0.95];
      let squash = 0;
      for (const b of beats) { const u = pt - b; if (u > -0.12 && u < 0.15) squash = Math.max(squash, 1 - Math.abs(u) / 0.15); }
      const bulb = held && held.getObjectByName('trumpet_bulb');
      if (bulb) bulb.scale.set(1 + squash * 0.3, 1 + squash * 0.3, 1 - squash * 0.45);
      for (let i = 0; i < beats.length; i++) if (pt > beats[i] && pt - dt <= beats[i]) { sfx.honk(1); chara.poke(0.3); say(['빠앙!', '빠아앙~!'][i]); ex.eyes = 0.3; }
      if (pt > 1.2) ex.eyes = 1;
      if (pt > 1.7 && pt - dt <= 1.7) say('…신난다. 근데 쓸모는 없네');
      if (pt > 2.4) { if (bulb) bulb.scale.set(1, 1, 1); ex.fwdL = ex.fwdR = 0; ex.headTilt = 0; tossJunk('trumpet', t, '바닥에 두자. 밟으면 또 빠앙~'); }
    } else if (k === 'car') {
      // 미니 자동차: 쪼그려 바닥에 놓고 → 뒤로 드르륵 당겼다가 → 놓으면 부웅~ 한참 달림
      const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
      if (pt < 0.45) { const k2 = pt / 0.45; ex.lift = -0.18 * k2; ex.tilt = 0.35 * k2; ex.fwdR = 1.2 * k2; ex.fwdL = 1.0 * k2; }
      if (pt >= 0.45 && pt - dt < 0.45) {
        // 손에서 내려 바닥에 둠
        const m = takeHeldModel('car');
        if (m) { env.group.add(m); m.position.set(pos.x + fx_ * 0.55, 0, pos.z + fz_ * 0.55); m.rotation.set(0, yaw + Math.PI, 0); m.scale.setScalar(1.7); carNow = m; }
        say('바닥에 놓고…');
      }
      if (carNow && pt > 0.45 && pt < 1.45) {
        const back = Math.min((pt - 0.45) / 0.9, 1) * 0.3; // 뒤로 당김
        carNow.position.set(pos.x + fx_ * (0.55 - back), 0, pos.z + fz_ * (0.55 - back));
        for (const w of carWheels(carNow)) w.rotation.x -= dt * 6;
        if (Math.floor((pt - 0.45) / 0.3) !== Math.floor((pt - dt - 0.45) / 0.3)) sfx.ratchet(4);
        if (pt > 0.75 && pt - dt <= 0.75) say('뒤로 드르륵… 드르륵…');
      }
      if (pt >= 1.45 && pt - dt < 1.45 && carNow) {
        cars.push({ m: carNow, vx: fx_ * 3.4, vz: fz_ * 3.4, y: 0, vy: 0, life: 0 });
        carNow = null; sfx.whirr(4); say('놓으면… 부우웅~!');
        removeItem('car');
      }
      if (pt > 1.45) { const k2 = Math.max(0, 1 - (pt - 1.45) / 0.3); ex.lift = -0.18 * k2; ex.tilt = 0.35 * k2; ex.fwdR = 1.2 * k2; ex.fwdL = 1.0 * k2; }
      if (pt > 2.2) { ex.lift = 0; ex.tilt = 0; ex.fwdR = ex.fwdL = 0; phase = 'play'; pt = 0; lastInput = t; say('와, 엄청 잘 간다!'); }
    } else if (k === 'umbrella') {
      // 머리 위로 번쩍 펼쳐 들고 하늘을 봄 → 비도 해도 없음
      const up = Math.min(pt / 0.35, 1);
      ex.fwdR = (window.__tw?.umbF ?? 1.5) * up; ex.armR = (window.__tw?.umbA ?? 1.0) * up; ex.headTilt = -0.4 * up;
      // 우산은 머리 옆에 똑바로 세워 들어서 캐노피가 머리 위로 오게 (얼굴에 겹치지 않게)
      if (held && held.parent !== chara.joints.head) {
        chara.joints.head.attach(held);
        held.position.set(window.__tw?.ux ?? -0.55, window.__tw?.uy ?? -0.25, window.__tw?.uz ?? 0.02);
        held.quaternion.setFromEuler(new THREE.Euler(0, 0, window.__tw?.ur ?? 0.3));
      }
      const cn = held && held.getObjectByName('umb_canopy');
      const open = THREE.MathUtils.clamp((pt - 0.35) / 0.18, 0, 1);
      if (cn) { const o = easeOutBack(open); cn.scale.set(0.25 + 0.75 * o, 0.25 + 0.75 * o, 1.6 - 0.6 * o); }
      if (pt > 0.35 && pt - dt <= 0.35) { sfx.umbrella(); chara.poke(0.4); say('펑! 우산 펼침!'); }
      if (pt > 1.1 && pt - dt <= 1.1) say('……');
      if (pt > 1.1 && pt < 2.2) ex.headYaw = Math.sin((pt - 1.1) * 5) * 0.5; // 두리번
      if (pt > 2.3 && pt - dt <= 2.3) { say('비는… 안 오네'); ex.headYaw = 0; }
      if (pt > 3.2) {
        ex.fwdL = ex.fwdR = 0; ex.armR = 0; ex.headTilt = 0; tossJunk('umbrella', t); // 펼친 채로 버림
      }
    } else if (k === 'horn') {
      // 입에 물고 → 흐읍! 숨을 들이마셔 볼이 빵빵 → 뿌우우~ 바람이 피리를 타고 나가며 종이가 쭉 → 아무도 안 봄
      const up = Math.min(pt / 0.3, 1);
      ex.fwdR = 1.75 * up; ex.armR = -0.7 * up; ex.headTilt = 0.15 * up;
      const cl = held && held.getObjectByName('horn_curl');
      // 피리를 입에 물기: 손에서 입으로 옮겨 앞으로 똑바로 뻗게
      if (held && pt > 0.25 && held.parent !== chara.joints.head) {
        chara.joints.head.attach(held);
        held.position.set(-0.01, 0.185, 0.3); held.quaternion.setFromEuler(new THREE.Euler(Math.PI / 2 + 0.1, 0, 0)); // 피리 축(+Y)을 앞(+Z)으로, 물부리 끝을 입술에
      }
      // 볼: 0.3~0.6초 들이마시며 부풂 → 부는 동안 조금씩 바람이 빠짐 → 끝나면 푹 꺼짐
      const puff = pt < 0.3 ? 0 : pt < 0.6 ? (pt - 0.3) / 0.3 : pt < 1.6 ? 1 - (pt - 0.6) * 0.25 + Math.sin(pt * 40) * 0.04 : Math.max(0, 0.75 - (pt - 1.6) / 0.15);
      ex.puff = puff;
      if (pt > 0.3 && pt - dt <= 0.3) { say('흐읍…!'); sfx.part('head'); }
      const blow = pt > 0.6 && pt < 1.6 ? Math.min((pt - 0.6) / 0.2, 1) : pt >= 1.6 ? Math.max(0, 1 - (pt - 1.6) / 0.2) : 0;
      if (cl) cl.scale.set(1 - blow * 0.3, 1 + blow * 3.2, 1 - blow * 0.3); // 피리 축(Y) 방향으로 쭉
      ex.press = -blow * 0.06;
      if (pt > 0.6 && pt - dt <= 0.6) { sfx.horn(); say('뿌우우우~!'); }
      // 바람이 입에서 피리를 지나 앞으로 퍼짐
      if (blow > 0.2) { windAcc += dt * 34 * blow; while (windAcc > 1) { windAcc -= 1; blowWind(blow); } }
      if (pt > 1.0 && pt - dt <= 1.0) {
        for (let i = 0; i < 6; i++) env.shards.push(confetti()); // 종이 꽃가루 조금
        // 바람이 닿은 앞쪽 공이 아주 살짝 흔들림 (그래도 꿈쩍 안 함)
        // 바람이 닿은 앞쪽 빈 공이 아주 쪼끔 밀림 (하찮음)
        hornPushed = 0;
        const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
        for (const b of env.balls) {
          if (b.heavy || b.held || b.falling) continue;
          const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz);
          if (d < 0.2 || d > 2.6 || (dx * fx_ + dz * fz_) / d < 0.75) continue;
          const f = (2.8 - d) * 0.22 * Math.min(1.3, 0.25 / b.r) * heft();
          b.vx += fx_ * f; b.vz += fz_ * f; hornPushed++;
        }
      }
      if (pt > 1.9 && pt - dt <= 1.9) say(hornPushed ? ['…공이 쪼끔 밀렸다', '꼬물… 이게 다야?', '…아주 쪼끔 움직였어'][Math.floor(Math.random() * 3)] : '…공들은 꿈쩍도 안 하네');
      if (pt > 2.8 && pt - dt <= 2.8) {
        if (cl) cl.scale.set(1, 1, 1); ex.press = 0; ex.puff = 0;
        hornUses++;
        if (hornUses < 3) {
          // 다시 손에 들고 끝
          ex.fwdR = 0; ex.armR = 0; ex.headTilt = 0;
          equipped = null; equip('horn');
          if (hornUses === 2) say('후우… 숨차다');
          phase = 'play'; pt = 0; lastInput = t;
        } else {
          // 너무 많이 불어서 머리가 띵~ 어질어질
          say('머리가… 띵~ 어질어질…');
          sfx.part('head'); chara.poke(1);
          dizzyStars = [0, 1, 2].map(() => { const b = bubble('★'); b.scale.setScalar(0.26); b.visible = true; b.material.color.set('#ffe066'); return b; });
        }
      }
      if (pt > 2.8 && hornUses >= 3) {
        const u = pt - 2.8;
        ex.headYaw = Math.sin(u * 7) * 0.35; ex.headTilt = Math.sin(u * 5.3) * 0.25 + 0.1;
        ex.tilt = Math.sin(u * 4.5) * 0.12; ex.eyes = 0.15;
        ex.fwdR *= 1 - Math.min(dt * 4, 1);
        const hp = chara.joints.head.localToWorld(new THREE.Vector3(0, 0.62, 0));
        dizzyStars.forEach((st, i) => { const a = u * 5 + i * 2.09; st.position.set(hp.x + Math.cos(a) * 0.32, hp.y + Math.sin(u * 3 + i) * 0.04, hp.z + Math.sin(a) * 0.32); });
        if (u > 1.8) {
          dizzyStars.forEach((st) => scene.remove(st)); dizzyStars = [];
          ex.headYaw = 0; ex.headTilt = 0; ex.tilt = 0; ex.eyes = 1; ex.fwdR = 0; ex.armR = 0;
          tossJunk('horn', t, '이제 그만 불래… 휙!');
        }
      }
    } else if (MAGIC.includes(k)) {
      castPose(dt, t);
    } else if (k === 'springs') {
      if (pt - dt <= 0) { say('꾸욱… 보잉~!'); sprV = -7; }
      // 한껏 웅크렸다가 → 높이 뛰며 한 바퀴 빙글
      if (pt > 0.28 && pt - dt <= 0.28) { hopV = 7.6; sfx.spring(1); chara.poke(1.2); }
      if (pt > 0.3 && hopY > 0) yaw += dt * (Math.PI * 2) / 1.05;
      if (pt > 2.2 || (pt > 0.5 && hopY <= 0 && hopV <= 0)) {
        shockwave(1.6); sfx.thud(0.9); chara.poke(1.8); say('쿵! 공들이 튀어 올랐다');
        phase = 'play'; pt = 0; lastInput = t;
      }
    }
  }
  // 파티 피리 끝에서 나오는 꽃가루 (조금, 금방 떨어짐)
  function confetti() {
    const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
    const cols = ['#ff7aa8', '#ffd84d', '#7fd3ff', '#9be38b'];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.03), new THREE.MeshBasicMaterial({ color: cols[Math.floor(Math.random() * 4)], transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    m.position.set(pos.x + fx_ * 0.75, 0.75 + hopY, pos.z + fz_ * 0.75);
    env.group.add(m);
    return { m, vx: fx_ * 0.6 + (Math.random() - 0.5) * 0.8, vy: 0.8 + Math.random(), vz: fz_ * 0.6 + (Math.random() - 0.5) * 0.8, life: 1.2, spin: 8 };
  }
  // 쓸모없다는 걸 확인하면 바닥에 휙 버림: 도구 칸에서 빠지고, 바닥에 굴러 남음
  let junkFly = [];
  // ── 스페셜 가챠
  const worn = {}; const hoops = []; let battFly = null, balloonDone = -1, kickWalk = -1, kickOff = 0; let balloonY = null, balloonPull = null, balloonTgt = null, kickBall = null, dashDir = 0, dashHit = false;
  function wear(k) {
    if (worn[k]) return;
    const m = itemModel(k);
    if (k === 'helmet') { chara.joints.head.add(m); const W = window.__helm || WEAR_HELMET; m.position.set(0, W.y, W.z); m.scale.setScalar(W.s); m.rotation.y = Math.PI; }
    else { chara.root.add(m); m.position.set(0, springModel ? -0.005 : 0.0, 0.02); m.rotation.y = Math.PI; m.scale.setScalar(1.0); }
    worn[k] = m; chara.poke(0.5);
  }
  const WEAR_HELMET = { y: 0.45, z: 0.0, s: 2.05 };
  function unwear(k) { const m = worn[k]; if (m) { m.parent && m.parent.remove(m); delete worn[k]; } }
  // 스페셜을 한 번 씀: 다 쓰면 버림 (몸에 입은 건 벗어서 휙)
  function useCharge(k, t) {
    ammo[k] = Math.max(0, (ammo[k] ?? 1) - 1); renderItems();
    if (autoMode) specialWait[k] = t + 3.5; // 한 번 쓰고 나면 잠깐 다른 도구(레이저 등)에게 차례를 줌
    if (ammo[k] > 0) return;
    const bye = { bat: '홈런 다섯 방! 고마웠어, 방망이!', balloons: '풍선아 잘 가~', hoop: '골대가 블랙홀 속으로 쏙…', boots: '축구화가 닳았다… 고마웠어!', helmet: '헬멧이 찌그러졌다… 고마웠어!' }[k];
    if (worn[k]) {
      const m = worn[k]; const wp = new THREE.Vector3(); m.getWorldPosition(wp); unwear(k);
      removeItem(k); env.group.add(m); m.position.copy(wp); m.scale.setScalar(1);
      junkFly.push({ m, vx: Math.sin(yaw + 1.3) * 2, vz: Math.cos(yaw + 1.3) * 2, vy: 2.6, spin: 8, life: 1.6 });
      sfx.toss(); say(bye); phase = 'play'; pt = 0; lastInput = t;
    } else if (inv.includes(k)) tossJunk(k, t, bye);
  }
  // 상자를 바로 깨뜨림 (불꽃 슛·돌진 헬멧·풍선으로 닿기)
  function releaseBalloons() {
    // 풍선을 놓아줌: 하늘로 둥실 날아가고, 몰랑이는 천천히 내려옴
    if (held && held.userData.k === 'balloons') { const m = held; held = null; const wp = new THREE.Vector3(); m.getWorldPosition(wp); m.parent.remove(m); env.group.add(m); m.position.copy(wp); junkFly.push({ m, vx: 0.3, vz: 0.2, vy: 1.6, spin: 1, life: 4, up: true }); }
    if (balloonY != null) balloonY = 0; balloonPull = null;
  }
  function breakCubeNow(c, line) {
    if (!c || c.broken) return;
    c.hp = 0; shatter(c); c.halo.visible = true; if (c.g.userData.shadow) c.g.userData.shadow.visible = false;
    sfx.part('key'); sfx.thud(0.8); if (line) say(line);
    // 다른 연출(기운 쏟아짐 등) 중이면 그 연출을 끊지 않음. 기운은 줄 서서 차례로 나옴
    if (phase === 'useItem' || phase === 'play') { phase = 'play'; pt = 0; }
    lastInput = clock;
    gotCube(c);
  }
  // 불꽃 자국
  const flameMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ff9a3c', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const flames = [];
  function flamePuff(p, s = 0.35) {
    const sp = new THREE.Sprite(flameMat.clone()); sp.position.copy(p); sp.scale.setScalar(s); env.group.add(sp);
    flames.push({ sp, life: 0.45, s });
  }
  function updateSpecials(dt) {
    for (let i = flames.length - 1; i >= 0; i--) {
      const f = flames[i]; f.life -= dt; f.sp.position.y += dt * 0.6;
      f.sp.material.opacity = Math.max(0, f.life / 0.45); f.sp.scale.setScalar(f.s * (0.6 + f.life));
      if (f.life <= 0 || f.sp.parent !== env.group) { f.sp.parent && f.sp.parent.remove(f.sp); f.sp.material.dispose(); flames.splice(i, 1); }
    }
    // 불꽃 슛 공: 꼬리 불꽃
    for (const b of env.balls) if (b.fire > 0) { b.fire -= dt; if (Math.random() < 0.7) flamePuff(b.mesh.position, b.r * 1.6); }
    // 블랙홀 골대: 주변 빈 공을 빨아들여 골인
    for (let i = hoops.length - 1; i >= 0; i--) {
      const h = hoops[i]; h.t += dt;
      if (h.m.parent !== env.group) { hoops.splice(i, 1); continue; }
      const hole = h.m.getObjectByName('hoop_hole'); if (hole) hole.rotation.z += dt * 9;
      const ring = new THREE.Vector3(); (hole || h.m).getWorldPosition(ring);
      const on = h.t < 7;
      if (on) {
        for (const b of env.balls) {
          if (b.cap || b.held || b.falling || b.sucked) continue;
          const dx = h.m.position.x - b.mesh.position.x, dz = h.m.position.z - b.mesh.position.z, d = Math.hypot(dx, dz);
          if (d > 3.4 || d < 1e-3) continue;
          const k = (3.4 - d) * 2.2 * dt; b.vx += dx / d * k * 3; b.vz += dz / d * k * 3;
          if (d < 0.55) { b.sucked = { t: 0, from: b.mesh.position.clone(), s0: b.mesh.scale.x }; }
        }
      }
      // 빨려 든 공: 골대 위로 휙 올라가 링 속으로 쏙 줄어듦
      for (let j = env.balls.length - 1; j >= 0; j--) {
        const b = env.balls[j]; if (!b.sucked) continue;
        b.sucked.t += dt; const u = Math.min(b.sucked.t / 0.5, 1);
        b.mesh.position.lerpVectors(b.sucked.from, ring, u); b.mesh.position.y += Math.sin(u * Math.PI) * 0.5;
        b.mesh.scale.setScalar(b.sucked.s0 * Math.max(0.01, 1 - u));
        b.vx = b.vz = 0;
        if (u >= 1) { env.group.remove(b.mesh); disposeTree(b.mesh); env.balls.splice(j, 1); h.n++; dropCoins(ring, COINS.ball); sfx.pop(0.25); if (h.n % 5 === 1) say(['슉— 골인!', '슈웅, 또 골인!', `벌써 ${h.n}골!`][Math.min(2, Math.floor(h.n / 5))]); }
      }
      if (h.t > 7) { const k = Math.max(0.001, 1 - (h.t - 7) / 0.8); h.m.scale.setScalar(h.s * k); h.m.rotation.y += dt * 10; }
      if (h.t > 7.8) { env.group.remove(h.m); hoops.splice(i, 1); tell(`블랙홀 골대가 사라졌어요. 공 ${h.n}개 골인!`); }
    }
  }
  // ── 마법서 조각: 조각마다 마법이 다름
  //  lift  둥실 쿵: 들어 올렸다가 떨어뜨림. 물건에 따라 깨지거나(상자, 눈사람, 보석), 통통 튀거나(공, 도넛, 구름), 쿵 하고 멀쩡함(나무, 바위)
  //  squash 쪼글 펑: 쪼글쪼글 쪼그라트렸다가 펑 터뜨림
  //  gust   휘휘 쏴아: 머리 위에 바람을 모아 바닥으로 쏟고, 바람이 퍼지며 둘레를 휩쓺. 누를 물건 없이 바로 씀 (updateBlast)
  // 마법은 spells 에 담겨 혼자 진행되므로, 몰랑이가 다른 연출에 들어가도 물건이 공중에 멈춰 있지 않음
  const MAGIC_CAP = { lift: ['#4aa8ff', '#d8efff'], squash: ['#ff5fae', '#ffe0f0'], gust: ['#22c9a8', '#d6fff4'] };
  const MAGIC_INK = { lift: '#3f9cff', squash: '#ff4fa3', gust: '#12b896' };
  const DROP_BREAK = { snowman: '눈사람이 와르르… 미안해!', crystal: '수정이 쨍그랑!', ico: '보석이 산산조각!', octa: '수정 조각이 쨍그랑!', candy: '사탕이 와작!', lolli: '막대사탕이 와작!', coral: '산호가 와르르…', icepillar: '얼음 기둥이 쨍그랑!', icearch: '얼음 문이 와르르…', stalactite: '돌고드름이 와르르…', shell: '조개가 와작!', acorn: '도토리가 톡!' };
  const DROP_BOUNCE = { torus: 0.62, cloud: 0.5, mushroom: 0.6, star: 0.55, jelly: 0.66, box: 0.35, sphere: 0.5, paperlamp: 0.5, planet: 0.55, lotus: 0.4, bigflower: 0.4 }; // 여기 없는 것(나무, 선인장, 피라미드…)은 쿵 하고 그대로
  // 마나: 가득 차야 마법을 쓸 수 있고, 쓰면 다 소진됨. 1분에 가득 참 (Neo). 마나는 시간과 가챠의 마나 음료로만 차고, 기운을 흡수해도 차지 않음 (Neo). 처음 시작하거나 라이프를 잃으면 0부터, 다음 단계로 넘어갈 때는 그대로 이어짐 (Neo)
  const MANA = { max: 100, perSec: 100 / 60 };
  const CHANT_T = { lift: 1.35, squash: 1.35, gust: 1.9 }; // 준비 동작 시간
  let manaPour = 0; // 마나 음료를 마신 뒤 0.8초 동안 막대가 차오름
  let mana = 0, manaOn = false, manaShown = -1, chant = null;
  const hasSpell = () => MAGIC.some((k) => inv.includes(k)); // 마법서 조각이 하나라도 있어야 마나가 참. 없으면 0에 머묾 (Neo)
  const hasMana = () => mana >= MANA.max, manaRate = () => (climate.mana ?? 1) * (hatOn() ? HAT.mana : 1) * MANA.perSec; // 기후에 따라 조금 빨리 차는 공간이 있음
  // 쓴 마법은 COOL초 동안 쉼 (Neo). 다른 마법은 마나만 차면 쓸 수 있음. cool: 마법마다 남은 초
  const COOL = 90, cool = {};
  const coolLeft = (k) => Math.ceil(cool[k] || 0), magicOk = (k) => hasMana() && !coolLeft(k);
  function tickCool(dt) {
    let changed = false;
    for (const k in cool) { const a = coolLeft(k); cool[k] -= dt; if (cool[k] <= 0) delete cool[k]; if (coolLeft(k) !== a) changed = true; }
    if (changed) showMana(true);
  }
  const manaEl = document.querySelector('#gauges .mp'); // 체력 막대들과 함께 늘 보임 (마법 조각이 없어도)
  const lit = {}; // 마법마다 버튼이 켜진 때 (0: 꺼짐). 켜지는 순간 한 번 크게 반짝이고 소리가 남
  function showMana(force) {
    const v = Math.floor(mana); if (v === manaShown && !force) return;
    manaShown = v; manaEl.querySelector('b').style.width = v + '%';
    manaEl.classList.toggle('locked', !hasSpell());
    let chime = false;
    for (const b of spellsEl ? spellsEl.children : []) {
      if (!b.dataset.k) continue;
      const k = b.dataset.k, wait = coolLeft(k), low = !magicOk(k);
      let cd = b.querySelector('.cd'); if (!wait) cd?.remove(); else { if (!cd) { cd = document.createElement('span'); cd.className = 'cd'; b.append(cd); } cd.textContent = wait; }
      b.classList.toggle('cooling', wait > 0); b.setAttribute('aria-label', wait ? `${ITEMS[k].name}, ${wait}초 뒤에 쓸 수 있어요` : `${ITEMS[k].name} 쓰기`);
      b.classList.toggle('empty', low); b.style.setProperty('--need', `${Math.round(100 * Math.max(1 - mana / MANA.max, (cool[k] || 0) / COOL))}%`); // 덜 찬 만큼 위에서부터 어둡게
      if (low) lit[k] = 0; else if (!lit[k]) { chime ||= lit[k] === 0; lit[k] = lit[k] === 0 ? performance.now() : 1; } // 처음부터 켜져 있던 것은 조용히
      if (low) b.classList.remove('ready'); else if (!b.classList.contains('ready')) { b.style.setProperty('--at', `${(lit[k] - performance.now()) / 1000}s`); b.classList.add('ready'); }
    }
    if (chime) sfx.magic(0.7);
  }
  function lowMana(k) { // 아직 못 쓰는 까닭
    if (coolLeft(k)) { spellNote(k, `${coolLeft(k)}초 뒤에 다시 쓸 수 있어요`); chara.poke(0.3); return; }
    manaEl.classList.remove('shake'); void manaEl.offsetWidth; manaEl.classList.add('shake');
    const s = Math.ceil((MANA.max - mana) / manaRate());
    spellNote(k, inv.includes('manadrink') ? `마나가 ${s}초 뒤에 가득 차요. 마나 음료를 마시면 바로!` : `마나가 ${s}초 뒤에 가득 차요`); chara.poke(0.3);
  }
  const spells = []; let magicAt = 0, pageM = null, pageGlow = 0;
  const magObj = (T) => (T.kind === 'self' ? { position: pos } : T.kind === 'ball' ? T.o.mesh : T.kind === 'prop' ? T.o : T.o.g);
  const circleTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); g.translate(128, 128); g.strokeStyle = g.fillStyle = '#fff';
    for (const [rr, w] of [[120, 6], [98, 3], [52, 4]]) { g.lineWidth = w; g.beginPath(); g.arc(0, 0, rr, 0, 7); g.stroke(); }
    g.lineWidth = 4; for (const o of [0, Math.PI / 3]) { g.beginPath(); for (let i = 0; i < 3; i++) g.lineTo(Math.cos(o + i * 2.0944) * 96, Math.sin(o + i * 2.0944) * 96); g.closePath(); g.stroke(); }
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.arc(Math.cos(a) * 109, Math.sin(a) * 109, i % 3 ? 3 : 6, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flatDisc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ringFlat = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
  const magicBits = []; // 반짝이와 퍼지는 고리
  function sparkle(at, color, vx = 0, vy = 0.8, vz = 0, size = 0.16) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: symbolTex.star, color, transparent: true, depthWrite: false, fog: false }));
    m.position.copy(at); m.scale.setScalar(size); env.group.add(m);
    magicBits.push({ m, vx, vy, vz, size, life: 0.7, max: 0.7 });
  }
  // 뭉게뭉게 김이나 더운 바람
  function puff(at, color, vx, vy, vz, size) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, fog: false }));
    m.position.copy(at); m.scale.setScalar(size); env.group.add(m); magicBits.push({ m, vx, vy, vz, size, life: 0.7, max: 0.7 });
  }
  const RAINBOW = ['#ff4f5e', '#ff9a3c', '#ffe45c', '#4fd964', '#4aa8ff', '#6f74ff', '#c07aff'];
  const hue = (F, k, i = 0) => (F.tier >= 4 ? RAINBOW[Math.floor(i) % 7] : i % 2 ? '#ffd84d' : MAGIC_INK[k]); // 만렙이면 무지개빛
  function lightPillar(x, z, color, size, life) {
    const m = new THREE.Mesh(pillarGeo, new THREE.MeshBasicMaterial({ map: pillarTex, color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false }));
    m.userData.shared = true; m.position.set(x, 0.02, z); m.scale.set(size, 1, size); env.group.add(m); magicBits.push({ m, pillar: true, size, life, max: life });
  }
  function impactRing(x, z, color, size) {
    const m = new THREE.Mesh(ringFlat, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.userData.shared = true; m.position.set(x, 0.03, z); env.group.add(m);
    magicBits.push({ m, ring: true, size, life: 0.45, max: 0.45 });
  }
  function shardsAt(at, colors, n, size) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(size * (0.6 + Math.random() * 0.8)), new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, opacity: 0.9 }));
      m.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, Math.random() * 0.3, (Math.random() - 0.5) * 0.3));
      const a = Math.random() * 6.28, sp = 1 + Math.random() * 2; env.group.add(m);
      env.shards.push({ m, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 2.5, vz: Math.sin(a) * sp, life: 1.6, spin: 4 + Math.random() * 8 });
    }
  }
  // 떨어지거나 터진 자리에서 둘레의 공을 밀어 냄
  function magicPush(x, z, k, skip, R = 1.6) {
    for (const b of env.balls) {
      if (b === skip || b.held || b.falling) continue;
      const dx = b.mesh.position.x - x, dz = b.mesh.position.z - z, d = Math.hypot(dx, dz);
      if (d < R && d > 1e-3) { const f = (R - d) * k * heft(); b.vx += dx / d * f; b.vz += dz / d * f; if (!b.cap) b.vy += f * 0.5; }
    }
  }
  const canCast = (T) => {
    if (spells.some((s) => s.T.o === T.o)) return false;
    const o = T.o;
    if (T.kind === 'self') return true;
    if (T.kind === 'ball') return env.balls.includes(o) && !o.held && !o.falling && !o.sucked;
    if (T.kind === 'cube') return !o.broken && !o.fallY;
    if (T.kind === 'cap') return !o.opened && !o.inBall && !o.away && !o.falling;
    return env.floaters.includes(o) && !o.userData.mag;
  };
  // 화면에 보이는 가까운 것 고르기: 기운이 남았으면 상자와 공을 번갈아
  let magicTurn = 0;
  function pickMagicTarget(k) {
    if (k === 'gust') {
      // 저절로 쓸 때는 휩쓸 것이 둘레에 있을 때만
      const near = (p, d) => Math.hypot(p.x - pos.x, p.z - pos.z) < d;
      return byHand || env.balls.filter((b) => near(b.mesh.position, 3)).length > 5 || env.cubes.some((c) => !c.broken && near(c.g.position, 3)) ? { kind: 'self' } : null;
    }
    const v = new THREE.Vector3(), near = (T) => {
      const p = magObj(T).position, d = Math.hypot(p.x - pos.x, p.z - pos.z); v.copy(p).project(camera);
      return canCast(T) && (!autoMode || inReach(T)) && d < 5 && d > 0.5 && Math.abs(v.x) < 0.85 && Math.abs(v.y) < 0.7 && v.z < 1 ? d : Infinity;
    };
    const best = (L) => L.map((T) => ({ T, d: near(T) })).filter((x) => x.d < Infinity).sort((a, b) => a.d - b.d)[0]?.T;
    const cubes = filled.length < stage.need ? env.cubes.map((o) => ({ kind: 'cube', o })) : [];
    const balls = env.balls.filter((o) => o.r > 0.2 && (!o.cap || k === 'squash' || autoMode)).map((o) => ({ kind: 'ball', o }));
    const first = magicTurn++ % 2 ? cubes : balls;
    return best(first) || best(first === cubes ? balls : cubes) || best(env.floaters.map((o) => ({ kind: 'prop', o })));
  }
  // ── 마법 버튼을 한 번 누르면 바로 씀 (Neo). 다른 동작 중이면 기억해 두었다가 끝나는 대로 쓰고, 못 쓰면 이유를 버튼 옆에 보여 줌
  const WISH_T = 15, HAND_KEY = 'mollang-hand-magic'; // 기다려 주는 초, 마법을 직접 써 본 적이 있는지
  let wish = null, aimK = null, fullT = 0, handMagic = localStorage.getItem(HAND_KEY) === '1'; // aimK: 꾹 누르고 있는 버튼, fullT: 마나가 가득 찬 뒤 지난 초
  // 손을 떼는 순간 씀. 누르는 사이에 주인공이 도구를 바꿔 들어 버튼이 새로 그려져도 놓치지 않게 click 대신 여기서 받음
  window.addEventListener('pointerup', (e) => {
    const k = aimK; aimK = null;
    if (k && document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-k]')?.dataset.k === k) { sfx.unlock(); tapMagic(k); }
  });
  window.addEventListener('pointercancel', () => { aimK = null; });
  const noteEl = document.querySelector('#spellnote'); let noteT = 0;
  function spellNote(k, text) {
    const b = spellsEl.querySelector(`[data-k="${k}"]`); if (!b) { tell(text); return; }
    const q = b.getBoundingClientRect(); noteEl.textContent = text; noteEl.style.left = `${q.right + 10}px`; noteEl.style.top = `${q.top + q.height / 2}px`; noteEl.classList.add('on');
    clearTimeout(noteT); noteT = setTimeout(() => noteEl.classList.remove('on'), readTime(text) + 1200);
  }
  function tapMagic(k) {
    if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
    lastInput = clock; byHand = true;
    if (!handMagic) { handMagic = true; localStorage.setItem(HAND_KEY, '1'); } // 이제부터 자동 진행은 마법을 쓰지 않고 남겨 둠
    if (chant || spells.length || blasts.length || twisters.length) { spellNote(k, '지금 마법을 쓰는 중이에요'); return; }
    if (!magicOk(k)) { lowMana(k); return; }
    goal = null; wish = { k, until: clock + WISH_T };
    if (phase !== 'play') spellNote(k, '하던 일이 끝나면 바로 써요');
    else grantWish();
  }
  // 주인공 둘레에서 가장 가까운 것부터 (상자 먼저). 범위 안에 없으면 가장 가까운 것으로 다가감
  function grantWish() {
    const { k } = wish, all = [...env.cubes.map((o) => ({ kind: 'cube', o })), ...env.balls.map((o) => ({ kind: 'ball', o })), ...env.capsules.map((o) => ({ kind: 'cap', o })), ...env.floaters.map((o) => ({ kind: 'prop', o }))].filter(canCast);
    const far = (T) => { const p = magObj(T).position; return Math.hypot(p.x - pos.x, p.z - pos.z) - (T.kind === 'cube' ? 0.8 : 0); }, near = (L) => L.sort((a, b) => far(a) - far(b))[0];
    lastInput = clock; byHand = true;
    const T = k === 'gust' ? { kind: 'self' } : near(all.filter(inReach)) || near(all.filter((x) => x.kind !== 'prop' || x.o.userData.grounded));
    if (!T) { wish = null; spellNote(k, '마법을 걸 물건이 없어요'); return; }
    noteEl.classList.remove('on');
    if (k !== 'gust' && !inReach(T)) spellNote(k, '가까운 물건으로 다가가서 써요');
    castNear(k, T);
  }
  function updateWish(dt) {
    fullT = hasMana() ? fullT + dt : 0;
    if (!wish) return;
    if (chant || clock > wish.until || !magicOk(wish.k)) { wish = null; return; }
    if (phase === 'play' && !goal && !down) grantWish();
  }
  // 고른 물건이 범위 안이면 바로, 밖이면 걸어가다가 범위에 들어오는 순간 마법을 씀
  function castNear(k, T, g) {
    if (inReach(T) || !magicOk(k)) { cast(k, T); return; }
    setGoal(g || (T.kind === 'ball' ? { kind: 'ball', ball: T.o } : T.kind === 'cube' ? { kind: 'cube', cube: T.o } : T.kind === 'cap' ? { kind: 'capsule', cap: T.o } : { kind: 'prop', obj: T.o, name: T.o.userData.kind }));
    goal.spell = { k, T }; goal.t = 0.3; say('조금 더 가까이 가서…');
  }
  // 마법의 힘 (Neo): 체력이 많을수록 닿는 범위가 넓고, 공격력이 높을수록 세고 치명타도 잦고 강함. 쓰는 순간 남은 체력의 절반이 깎임
  //  범위는 깎이기 전 체력으로 정함
  //  만렙에 체력 100%면 공간 전체 (Neo). 최대 체력이 얼마든 %로만 셈
  //  마법 레벨은 곧 캐릭터 레벨 (Neo). tier: 레벨 5, 10, 15, 20에 하나씩 생기는 새 효과 (closet.js 의 grow)
  //  닿는 지름은 체력 %에 그대로 비례 (체력 반이면 지름도 반). 레벨은 넓이로 레벨/만렙, 위력과 치명타 확률은 40%에서 시작해 만렙에서 100%
  const magicLv = () => closet.hero.now().level;
  const hatOn = () => closet.wearing('wizard'); // 마법사 모자: 위력, 범위, 마나 속도가 커짐 (closet.js 의 HAT). 치명타와 쉬는 시간은 그대로
  function magicForce() {
    const a = THREE.MathUtils.clamp((heroStats().atk - BASE.atk) / (BEST.atk - BASE.atk), 0, 1), lv = magicLv();
    const pow = MAGIC_MAX > 1 ? 0.4 + 0.6 * (lv - 1) / (MAGIC_MAX - 1) : 1;
    return { reach: Math.min(1, Math.max(0.1, Math.sqrt(lv / MAGIC_MAX) * energy) * (hatOn() ? HAT.reach : 1)), pow, crit: (0.15 + 0.45 * a) * pow, mult: 2 + a, tier: magicTier(lv), hat: hatOn() ? HAT.pow : 1 };
  }
  // 닿는 자리: 언제나 주인공을 가운데로 한 원 (Neo). 끝의 작은 항은 주인공이 구석에 있어도 100%면 반대쪽 끝까지 닿게 함
  const zone = (reach, x, z) => ({ x, z, r: FLOOR_R * reach + Math.hypot(x, z) * reach ** 3 });
  // (x, z) 에서 a 쪽으로 바닥 끝까지의 거리
  const toEdge = (x, z, a) => { const c = Math.cos(a), n = Math.sin(a), b = x * c + z * n; return -b + Math.sqrt(Math.max(0, b * b + FLOOR_R * FLOOR_R - x * x - z * z)); };
  const zonePad = (reach) => 0.3 * reach + 0.1;
  const inReach = (T) => { const F = magicForce(); return T.kind === 'self' || inZone(zone(F.reach, pos.x, pos.z), magObj(T).position, zonePad(F.reach)); };
  const inZone = (Z, p, pad) => Math.hypot(p.x - Z.x, p.z - Z.z) < Z.r + pad;
  // 마법으로 맞힘. 위력은 damage 가 공격력만큼 키우고, 치명타면 몇 배 더
  function magicHit(o, dmg, F) {
    const crit = Math.random() < F.crit;
    if (crit) critPop((o.mesh || o.g).position);
    return damage(o, dmg * F.pow * F.hat * (crit ? F.mult : 1));
  }
  const critTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d');
    g.font = '900 60px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = '#5a1230'; g.fillStyle = '#ffe14d';
    g.strokeText('치명타!', 128, 50); g.fillText('치명타!', 128, 50);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  let critSnd = -1;
  function critPop(p) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: critTex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    sp.renderOrder = 23; sp.position.set(p.x, p.y + 0.75, p.z); env.group.add(sp); magicBits.push({ m: sp, crit: true, vy: 0.5, life: 1.1, max: 1.1 });
    impactRing(p.x, p.z, '#ffe14d', 1.1);
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; sparkle(new THREE.Vector3(p.x, p.y + 0.2, p.z), i % 2 ? '#ffe14d' : '#ff5f6b', Math.cos(a) * 2.6, 0.8 + Math.random(), Math.sin(a) * 2.6, 0.24); }
    if (clock - critSnd > 0.12) { critSnd = clock; sfx.smash(0.9); }
  }
  // 주인공 둘레 범위 안에서 함께 휘말릴 것 모두 (가까운 것부터). d: 주인공에게서 떨어진 거리
  function alsoCaught(T, F) {
    const c = pos, Z = zone(F.reach, c.x, c.z);
    return [...env.cubes.map((o) => ({ kind: 'cube', o })), ...env.balls.map((o) => ({ kind: 'ball', o })), ...env.capsules.map((o) => ({ kind: 'cap', o })), ...env.floaters.map((o) => ({ kind: 'prop', o }))]
      .filter((x) => x.o !== T.o && canCast(x) && inZone(Z, magObj(x).position, zonePad(F.reach))).map((x) => { const p = magObj(x).position; return { ...x, d: Math.hypot(p.x - c.x, p.z - c.z) }; }).sort((a, b) => a.d - b.d);
  }
  // 한꺼번에 수십 개가 걸려도 소리가 겹쳐 시끄럽지 않게: 함께 휘말린 것(n > 0)의 소리는 0.09초에 하나만
  const MUTE = new Proxy({}, { get: () => () => {} }); let soundAt = -1;
  const sfxOf = (S) => { if (!S.n) return sfx; if (clock - soundAt < 0.09) return MUTE; soundAt = clock; return sfx; };
  // 준비 동작부터 시작. 마나는 이때 쓰고, 동작이 끝나면 letGo 로 마법이 나감
  function cast(k, T) {
    if (phase !== 'play' || chant || !canCast(T)) return;
    if (!magicOk(k)) { if (byHand) lowMana(k); return; }
    equip(k);
    const F = magicForce();
    mana = 0; showMana();
    goal = null; useKind = k; phase = 'useItem'; pt = 0; castPose.end = undefined; chara.setState('idle');
    const ring = new THREE.Mesh(flatDisc, new THREE.MeshBasicMaterial({ map: circleTex, color: MAGIC_INK[k], transparent: true, opacity: 0, depthWrite: false, fog: false }));
    ring.userData.shared = true; ring.position.set(pos.x, 0.028, pos.z); env.group.add(ring);
    const area = zoneMark(MAGIC_INK[k]); // 닿는 범위
    // 레벨이 오를수록 마법진이 늘어남: 바깥 고리, 머리 위 고리, 빛기둥
    const more = [];
    if (F.tier >= 1) more.push([2.6, 0.026, -1.1]); if (F.tier >= 2) more.push([1.15, 1.95, 2.2]);
    const extra = more.map(([size, y, spin], i) => { const m = new THREE.Mesh(flatDisc, new THREE.MeshBasicMaterial({ map: circleTex, color: hue(F, k, i + 1), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.userData = { shared: true, size, y, spin }; env.group.add(m); return m; });
    if (F.tier >= 3) lightPillar(pos.x, pos.z, hue(F, k, 3), 1.1, CHANT_T[k] + 0.3);
    chant = { k, T, F, t: 0, acc: 0, orb: 0, ring, area, extra };
    sfx.magic(0.5); say({ lift: '수리수리… 둥실둥실…', squash: '수리수리… 쪼글쪼글…', gust: '휘이이… 바람아 모여라…' }[k]);
    if (k === 'gust') sfx.whoosh(0.9);
    if (F.hat > 1) tell('마법사 모자 덕분에 마법이 더 세고 넓어져요');
  }
  // 닿는 범위 표시: 바닥을 옅게 칠한 원 + 테두리 + 공 위로도 보이는 빛 울타리. 마법이 나간 뒤에도 잠깐 남음
  const marks = [], MARK_N = 72;
  const wallTex = (() => { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64; const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#ffffff00'); gr.addColorStop(1, '#ffffffff'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64); return new THREE.CanvasTexture(cv); })();
  // 바닥 밖으로는 나가지 않게 모양을 그때그때 맞춤 (shapeMark)
  const markIndex = (() => { const L = []; for (let i = 0; i < MARK_N; i++) { const a = i * 2; L.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } return L; })();
  function zoneMark(color) {
    const G = new THREE.Group(), n = (MARK_N + 1) * 2;
    [['disc', 0.16], ['rim', 0.8], ['wall', 0.6]].forEach(([part, op]) => {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setIndex(markIndex);
      const uv = new Float32Array(n * 2); for (let i = 0; i <= MARK_N; i++) { uv.set([i / MARK_N, 0, i / MARK_N, 1], i * 4); } geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, map: part === 'wall' ? wallTex : null, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      m.frustumCulled = false; m.userData = { shared: true, op, part }; G.add(m);
    });
    env.group.add(G); return G;
  }
  function shapeMark(G, reach) {
    const Z = zone(reach, pos.x, pos.z); G.position.set(Z.x, 0.03, Z.z);
    for (let i = 0; i <= MARK_N; i++) {
      const a = i / MARK_N * Math.PI * 2, d = Math.max(0.02, Math.min(Z.r, toEdge(Z.x, Z.z, a))), c = Math.cos(a), n = Math.sin(a), e = Math.max(0, d - 0.05 - 0.05 * Z.r);
      const v = { disc: [0, 0, d, 0], rim: [e, 0.004, d, 0.004], wall: [d, 0, d, 1] };
      for (const m of G.children) { const [r0, y0, r1, y1] = v[m.userData.part], P = m.geometry.attributes.position; P.setXYZ(i * 2, c * r0, y0, n * r0); P.setXYZ(i * 2 + 1, c * r1, y1, n * r1); P.needsUpdate = true; }
    }
  }
  const markGlow = (G, k) => G.children.forEach((m) => { m.material.opacity = m.userData.op * k; });
  const dropMark = (G) => { G.parent && G.parent.remove(G); G.children.forEach((m) => { m.material.dispose(); m.geometry.dispose(); }); };
  const MARK_T = 2.6;
  let reachMark = null, reachRoom = null; // 마법 버튼을 누르고 있는 동안과 다가가는 동안 보이는 옅은 범위 표시
  function dropAim() { if (reachMark) dropMark(reachMark); reachMark = null; }
  function updateAim() {
    const k = phase !== 'play' ? null : aimK && magicOk(aimK) ? aimK : wish ? wish.k : null;
    if (reachMark && (reachRoom !== env.group || reachMark.userData.k !== k)) dropAim();
    if (!k) return;
    if (!reachMark) { reachMark = zoneMark(MAGIC_INK[k]); reachMark.userData.k = k; reachRoom = env.group; }
    shapeMark(reachMark, magicForce().reach); markGlow(reachMark, 0.5);
  }
  function updateMarks(dt) {
    for (const a of [...marks]) { a.t += dt; if (a.t > MARK_T || a.room !== env.group) { dropMark(a.m); marks.splice(marks.indexOf(a), 1); } else markGlow(a.m, Math.min(1, (MARK_T - a.t) / 0.8)); }
  }
  function endChant(refund) {
    if (!chant) return;
    const c = chant; chant = null; c.ring.parent && c.ring.parent.remove(c.ring); c.ring.material.dispose(); for (const m of c.extra) { m.parent && m.parent.remove(m); m.material.dispose(); }
    if (refund) { dropMark(c.area); mana = MANA.max; showMana(); ex.press = 0; ex.eyes = 1; }
    else { cool[c.k] = COOL; showMana(true); energy /= 2; marks.push({ m: c.area, t: 0, room: env.group }); } // 마법이 나가는 순간 남은 체력의 절반을 씀 (0이 되지는 않으니 이걸로 쓰러지지는 않음)
  }
  // 준비 동작: 발밑에 마법진이 돌고 둘레의 빛이 몸으로 모여듦
  function chantStep(dt) {
    const c = chant; c.t += dt; c.acc += dt * 26;
    const T_ = CHANT_T[c.k], u = c.t / T_, col = MAGIC_INK[c.k];
    if (c.k === 'gust') gatherAir(c, u, dt);
    c.ring.position.set(pos.x, 0.028, pos.z); c.ring.scale.setScalar(1.75 * easeOutBack(Math.min(1, c.t / 0.4))); c.ring.rotation.y -= dt * (1.5 + u * 6); c.ring.material.opacity = Math.min(0.95, c.t * 4);
    shapeMark(c.area, c.F.reach * ease(Math.min(1, c.t / 0.6))); markGlow(c.area, Math.min(1, c.t * 3) * (0.85 + 0.15 * Math.sin(c.t * 14)));
    while (c.acc > 1) { c.acc--; const a = Math.random() * 6.28, rr = 0.75 + Math.random() * 0.3; sparkle(new THREE.Vector3(pos.x + Math.cos(a) * rr, pos.y + 0.1 + Math.random() * 0.3, pos.z + Math.sin(a) * rr), Math.random() < 0.3 ? '#ffd84d' : col, -Math.cos(a) * rr * 1.2, 0.9, -Math.sin(a) * rr * 1.2, 0.1 + u * 0.1); }
    if (c.F.tier >= 4) c.ring.material.color.setHSL(c.t * 0.9 % 1, 1, 0.62);
    c.extra.forEach((m, i) => { const g = easeOutBack(Math.min(1, Math.max(0, c.t - 0.15 * (i + 1)) / 0.4)); m.position.set(pos.x, pos.y + m.userData.y, pos.z); m.scale.setScalar(Math.max(0.01, m.userData.size * g)); m.rotation.y += dt * m.userData.spin * (1 + u * 3); m.material.opacity = 0.9 * Math.min(1, g); if (c.F.tier >= 4) m.material.color.setHSL((c.t * 0.9 + 0.33 * (i + 1)) % 1, 1, 0.62); });
    // 둘레를 도는 별: 새 효과 하나마다 하나씩
    c.orb += dt * 26; while (c.orb > 1) { c.orb--; for (let i = 0; i < c.F.tier; i++) { const a = c.t * 7 + i / c.F.tier * 6.283; sparkle(new THREE.Vector3(pos.x + Math.cos(a) * 0.95, pos.y + 0.5 + u * 1.1 + Math.sin(a * 2) * 0.1, pos.z + Math.sin(a) * 0.95), hue(c.F, c.k, i * 2), 0, 0.15, 0, 0.24); } }
    if (c.F.hat > 1 && Math.random() < dt * 22) { const a = Math.random() * 6.28, rr = 0.12 + Math.random() * 0.16; sparkle(new THREE.Vector3(pos.x + Math.cos(a) * rr, pos.y + 1.55 + Math.random() * 0.3, pos.z + Math.sin(a) * rr), Math.random() < 0.5 ? '#ffd84d' : '#c07aff', Math.cos(a) * 0.5, 0.9, Math.sin(a) * 0.5, 0.2); } // 마법사 모자에서 별빛이 솟음
    if (c.t < T_) return;
    const { k, T, F } = c, ok = canCast(T); endChant(!ok);
    if (ok) { impactRing(pos.x, pos.z, col, 1.5); if (k === 'gust') pourAir(F); else { const L = alsoCaught(T, F); letGo(k, T, F, 0); L.forEach((x, i) => letGo(k, x, F, i + 1, x.d)); } } else say('어라? 마법 걸 물건이 없어졌네');
  }
  // ── 휘휘 쏴아: 머리 위에 모인 바람 덩이 → 바닥으로 쏴아 → 둥글게 퍼지며 휩쓺
  const airBits = [], blasts = [], sways = []; let airOrb = null; // airOrb: 머리 위에 모인 바람 덩이
  const orbGeo = new THREE.SphereGeometry(1, 20, 14);
  const airMat = (color, opacity = 0) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, fog: false });
  // 블렌더로 만든 바람 띠 하나. step(m, u, dt) 이 움직임 (u: 0~1)
  function airBit(life, color, step, streak) {
    const tpl = windTpl[streak ? 3 + Math.floor(Math.random() * 2) : Math.floor(Math.random() * 3)];
    const m = new THREE.Mesh(tpl.geometry, airMat(color)); m.userData.shared = true; env.group.add(m);
    airBits.push({ m, t: 0, life, step, room: env.group }); step(m, 0, 0);
  }
  const headTop = () => pos.y + 2.12; // 체력 막대보다 위
  function gatherAir(c, u, dt) {
    if (!airOrb) {
      airOrb = new THREE.Group(); airOrb.add(new THREE.Mesh(orbGeo, airMat('#ffffff')), new THREE.Mesh(orbGeo, airMat(MAGIC_INK.gust)));
      airOrb.children[1].material.side = THREE.BackSide; airOrb.children[1].scale.setScalar(1.09); // 테두리
      for (const m of airOrb.children) m.userData.shared = true;
      env.group.add(airOrb);
    }
    const s = 0.05 + 0.36 * ease(Math.min(1, u * 1.1)), w = Math.sin(c.t * 22) * 0.05 * u;
    airOrb.position.set(pos.x, headTop(), pos.z); airOrb.scale.set(s * (1 + w), s * (1 - w), s * (1 + w));
    airOrb.children[0].material.opacity = 0.3 * Math.min(1, u * 3); airOrb.children[1].material.opacity = 0.32 * Math.min(1, u * 3);
    // 덩이를 감고 도는 바람 띠
    c.curl = (c.curl || 0) + dt * (u > 0.2 ? 11 : 0);
    while (c.curl > 1) {
      c.curl--; const a0 = Math.random() * 6.28, tiltY = (Math.random() - 0.5) * 1.3, x = pos.x, z = pos.z, col = Math.random() < 0.65 ? '#ffffff' : MAGIC_INK.gust;
      airBit(0.55, col, (m, k) => { const R = airOrb ? airOrb.scale.x : 0.4, a = a0 + k * 6, rr = R * Math.cos(tiltY) * 1.05; m.position.set(x + Math.cos(a) * rr, (airOrb ? airOrb.position.y : headTop()) + R * Math.sin(tiltY), z + Math.sin(a) * rr); m.rotation.set(0, -a - Math.PI / 2 - 0.5, 0); m.scale.setScalar(R * 0.62); m.material.opacity = Math.min(1, k * 6, (1 - k) * 4); });
    }
    // 둘레에서 돌며 빨려 올라오는 바람 띠
    c.air = (c.air || 0) + dt * (u < 0.85 ? 15 : 0);
    while (c.air > 1) {
      c.air--; const a0 = Math.random() * 6.28, r0 = 1.3 + Math.random() * 1.1, h0 = 0.2 + Math.random() * 2, sz = 0.32 + Math.random() * 0.25, x = pos.x, z = pos.z;
      airBit(0.75, Math.random() < 0.5 ? '#ffffff' : MAGIC_INK.gust, (m, k) => {
        const rr = r0 + (0.22 - r0) * ease(k), a = a0 + k * k * 7, y = h0 + (headTop() - h0) * ease(k);
        m.position.set(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr); m.rotation.set(0, -a - Math.PI / 2 - 0.35, 0); m.scale.setScalar(sz * (1 - k * 0.55));
        m.material.opacity = Math.min(1, k * 5, (1 - k) * 4) * 0.95;
      });
    }
  }
  function dropOrb() { if (!airOrb) return; airOrb.parent && airOrb.parent.remove(airOrb); for (const m of airOrb.children) m.material.dispose(); airOrb = null; }
  const POUR_T = 0.26, GUST_T = (F) => 0.35 + 0.55 * F.reach; // 쏟아지는 시간, 다 퍼지는 데 걸리는 시간
  function pourAir(F) {
    const x = pos.x, z = pos.z, y0 = headTop();
    blasts.push({ t: 0, F, x, z, y0, y1: pos.y, hit: new Set(), blown: 0, hurt: 0, broke: 0, room: env.group });
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * 6.28, rr = 0.3 + Math.random() * 0.3, d = Math.random() * 0.25;
      airBit(0.42, i % 2 ? '#ffffff' : MAGIC_INK.gust, (m, k) => {
        const f = Math.max(0, (k - d) / (1 - d)); m.position.set(x + Math.cos(a) * rr, y0 - (y0 - pos.y - 0.45) * f * f, z + Math.sin(a) * rr);
        m.rotation.set(0, -a, Math.PI / 2, 'YXZ'); m.scale.set(0.32, 0.5, 0.5); m.material.opacity = Math.min(1, f * 6, (1 - k) * 5);
      }, true);
    }
    sfx.magic(); sfx.fallAway(0.5); chara.poke(0.4); say('쏴아아—!');
  }
  // 바람이 바닥을 치고 퍼지기 시작
  function spreadAir(B) {
    dropOrb(); B.on = true; for (const o of [...env.balls, ...env.capsules]) if (!o.mesh || o.cap) o.keepT = KEEP_T; chara.poke(0.8); sfx.whoosh(1.6); sfx.thud(0.9);
    [[1, '#ffffff'], [0.72, hue(B.F, 'gust')]].forEach(([k, c]) => { impactRing(B.x, B.z, c, 1); const b = magicBits[magicBits.length - 1]; b.zone = [B.F.reach * k, B.x, B.z]; b.life = b.max = GUST_T(B.F); });
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i + Math.random() * 0.6) / n * 6.28, Z = zone(B.F.reach, B.x, B.z), rim = Math.min(Z.r, toEdge(Z.x, Z.z, a)) * (0.8 + Math.random() * 0.2), ex_ = Z.x + Math.cos(a) * rim, ez_ = Z.z + Math.sin(a) * rim, dir = Math.atan2(ez_ - B.z, ex_ - B.x), sz = 0.4 + Math.random() * 0.4, h = 0.08 + Math.random() * 0.45, twist = (Math.random() - 0.3) * 0.7;
      airBit(0.85 + Math.random() * 0.25, B.F.tier >= 4 ? RAINBOW[i % 7] : i % 3 ? '#ffffff' : MAGIC_INK.gust, (m, k) => {
        const e = 1 - (1 - k) ** 2, w = Math.sin(e * Math.PI) * twist; // 바닥 가장자리까지 살짝 휘며 흘러감
        m.position.set(B.x + (ex_ - B.x) * e - Math.sin(dir) * w, B.y1 + h + Math.sin(k * 9 + a) * 0.06, B.z + (ez_ - B.z) * e + Math.cos(dir) * w); m.rotation.set(0, -dir - Math.cos(e * Math.PI) * twist * 0.5, 0); m.scale.set(sz * (0.5 + e * 0.7), sz, sz);
        m.material.opacity = Math.min(1, k * 8, (1 - k) * 2.5) * 0.95;
      }, i % 4 === 0);
    }
  }
  // 바람 앞자락이 막 닿은 것들. 가벼우면 날아가고, 무거우면 충격을 받아 막대가 깎임
  function sweepAir(B) {
    pests.blow((p) => !B.hit.has(p) && inZone(B.now, p, 0.2) && !!B.hit.add(p), 0.5 + 0.5 * B.F.pow);
    const reach = (o, p, pad = 0) => {
      if (B.hit.has(o)) return null;
      const dx = p.x - B.x, dz = p.z - B.z, d = Math.hypot(dx, dz) || 1e-3; if (!inZone(B.now, p, pad + 0.1)) return null;
      B.hit.add(o); return { nx: dx / d, nz: dz / d, f: THREE.MathUtils.clamp(1.15 - d / (8 * B.F.reach), 0.35, 1) };
    };
    for (const b of [...env.balls]) {
      if (b.held || b.falling || b.sucked) continue;
      const h = reach(b, b.mesh.position, b.r); if (!h) continue;
      if (b.cap) {
        B.hurt++; b.said = true; b.vx += h.nx * 2.6 * h.f * heft(); b.vz += h.nz * 2.6 * h.f * heft(); b.squashT = 0; b.s0 ??= b.mesh.scale.x; sfx.bonk(0.6, b.r);
        if (magicHit(b, ATK.gustHard * h.f, B.F)) { B.broke++; popBall(b, { noKick: true }); }
      } else {
        const v = Math.min(8, 5 * h.f * Math.min(1.5, (0.25 / b.r) ** 0.9)) * (0.75 + 0.25 * heft()) * (0.4 + 0.6 * B.F.pow) * (0.45 + 0.55 * B.F.reach) * (B.F.tier >= 1 ? 1.15 : 1); B.blown++; // 범위가 좁으면 덜 날려서 바깥 공까지 우르르 밀지 않게
        // 작고 가벼울수록 멀리
        b.vx += h.nx * v; b.vz += h.nz * v; b.vy = Math.max(b.vy || 0, v * 0.42); b.y = Math.max(b.y, 0.001);
      }
    }
    for (const c of env.capsules) {
      if (c.opened || c.inBall || c.away || c.falling || c === opening) continue;
      const h = reach(c, c.g.position, 0.2); if (h) { c.vx = (c.vx || 0) + h.nx * 1.5; c.vz = (c.vz || 0) + h.nz * 1.5; sfx.bonk(0.5, 0.12); }
    }
    for (const c of env.cubes) {
      if (c.broken || c.sky || c.fallY || spells.some((s) => s.T.o === c)) continue;
      const h = reach(c, c.g.position, 0.3); if (!h) continue;
      B.hurt++; c.shake = 1; sfx.thud(0.7);
      if (magicHit(c, ATK.gust * h.f, B.F)) { B.broke++; sfx.smash(0.7); breakCubeNow(c, '바람에 와장창! 상자가 깨졌다!'); } else { addCracks(c, 4); sfx.crackle(0.5); }
    }
    for (const o of env.floaters) {
      if (o.userData.mag || o.userData.jelly && o.userData.grounded) continue;
      const h = reach(o, o.position); if (!h) continue;
      if (!o.userData.jelly) { o.userData.mag = true; sways.push({ o, t: 0, nx: h.nx, nz: h.nz, f: h.f, p: o.position.clone(), rot: o.rotation.clone(), room: env.group }); }
    }
  }
  // 회오리: 주인공 둘레에서 나선으로 퍼져 나가며, 공은 휘감아 올리고 무거운 것은 한 번 더 때림 (번개 회오리면 번개까지)
  const twisters = [], TWIST_T = 2.3;
  function startTwisters(B) {
    const n = B.F.tier >= 4 ? 5 : 3, hit = new Set();
    for (let i = 0; i < n; i++) twisters.push({ F: B.F, x0: B.x, z0: B.z, a: i / n * 6.283, i, t: 0, acc: 0, hit, room: env.group });
  }
  function updateTwisters(dt) {
    for (const W of [...twisters]) {
      W.t += dt; const u = W.t / TWIST_T;
      if (u >= 1 || W.room !== env.group) { twisters.splice(twisters.indexOf(W), 1); continue; }
      const Z = zone(W.F.reach, W.x0, W.z0), a = W.a + W.t * 1.5, rr = 0.7 + (Math.max(0.9, Math.min(Z.r, toEdge(W.x0, W.z0, a)) - 0.4) - 0.7) * ease(u);
      W.x = W.x0 + Math.cos(a) * rr; W.z = W.z0 + Math.sin(a) * rr; const big = Math.min(1, W.t * 4, (TWIST_T - W.t) * 3);
      W.acc += dt * 30;
      while (W.acc > 1) {
        W.acc--; const h = Math.random(), a0 = Math.random() * 6.28, col = W.F.tier >= 4 ? RAINBOW[(W.i * 2 + Math.floor(h * 3)) % 7] : W.F.tier >= 3 && Math.random() < 0.3 ? '#ffe92e' : Math.random() < 0.6 ? '#ffffff' : MAGIC_INK.gust;
        airBit(0.42, col, (m, k) => { const b = a0 + k * 7, R = (0.1 + h * 0.42) * big; m.position.set(W.x + Math.cos(b) * R, 0.08 + h * 1.5 * big, W.z + Math.sin(b) * R); m.rotation.set(0, -b - Math.PI / 2 - 0.4, 0); m.scale.setScalar(0.2 + R * 0.75); m.material.opacity = Math.min(1, k * 7, (1 - k) * 4); });
      }
      const near = (p, pad) => Math.hypot(p.x - W.x, p.z - W.z) < 0.5 + pad, extra = W.F.tier >= 3 ? 0.35 : 0.2;
      const strike = (p) => { if (W.F.tier >= 3) { zap('bolt', p); sfx.zap(0.5); } else sfx.thud(0.6); };
      for (const b of [...env.balls]) {
        if (b.held || b.falling || b.sucked || !near(b.mesh.position, b.r)) continue;
        if (!b.cap) { b.vx += -Math.sin(a) * dt * 14 * heft(); b.vz += Math.cos(a) * dt * 14 * heft(); b.vy = Math.max(b.vy || 0, 1.6); b.y = Math.max(b.y, 0.001); }
        else if (!W.hit.has(b)) { W.hit.add(b); strike(b.mesh.position); if (magicHit(b, ATK.gustHard * extra, W.F)) popBall(b, { noKick: true }); }
      }
      for (const c of env.cubes) {
        if (c.broken || c.sky || c.fallY || W.hit.has(c) || !near(c.g.position, 0.35) || spells.some((s) => s.T.o === c)) continue;
        W.hit.add(c); c.shake = 1; strike(c.g.position);
        if (magicHit(c, ATK.gust * extra, W.F)) { sfx.smash(0.7); breakCubeNow(c, W.F.tier >= 3 ? '번개가 번쩍! 상자가 깨졌다!' : '회오리에 와장창!'); } else addCracks(c, 4);
      }
    }
  }
  function updateBlast(dt) {
    updateTwisters(dt);
    if (airOrb && !chant && !blasts.some((B) => !B.on)) dropOrb();
    for (const B of [...blasts]) {
      if (B.room !== env.group) { blasts.splice(blasts.indexOf(B), 1); continue; }
      B.t += dt;
      if (B.t < POUR_T) { const k = B.t / POUR_T; if (airOrb) { airOrb.position.y = B.y0 + (B.y1 + 0.3 - B.y0) * k * k; airOrb.scale.set(0.41 + k * 0.35, 0.41 + k * 0.1, 0.41 + k * 0.35); } continue; }
      if (!B.on) { spreadAir(B); if (B.F.tier >= 2) startTwisters(B); }
      if (B.F.tier >= 1 && !B.echo && B.t > POUR_T + 0.24) { B.echo = true; sfx.whoosh(0.9); [[1, hue(B.F, 'gust', 1)], [0.8, hue(B.F, 'gust', 4)]].forEach(([k, c]) => { impactRing(B.x, B.z, c, 1); const b = magicBits[magicBits.length - 1]; b.zone = [B.F.reach * k, B.x, B.z]; b.life = b.max = GUST_T(B.F); }); } // 겹바람
      const u = Math.min(1, (B.t - POUR_T) / GUST_T(B.F)); B.now = zone(B.F.reach * (1 - (1 - u) ** 2), B.x, B.z); sweepAir(B);
      if (u < 1) continue;
      blasts.splice(blasts.indexOf(B), 1);
      if (!B.broke) say(B.hurt && B.blown ? '가벼운 건 휘잉~ 무거운 건 쿵! 금이 갔다' : B.blown ? '휘이잉~ 다 날아간다!' : B.hurt ? '바람에 쿵! 충격을 받았어' : '시원하다~');
    }
    for (let i = airBits.length - 1; i >= 0; i--) {
      const a = airBits[i]; a.t += dt; const u = a.t / a.life;
      if (u >= 1 || a.room !== env.group) { a.m.parent && a.m.parent.remove(a.m); a.m.material.dispose(); airBits.splice(i, 1); } else a.step(a.m, u, dt);
    }
    // 소품: 떠 있던 것은 훅 밀려났다가 돌아오고, 땅에 선 것은 휘청
    for (let i = sways.length - 1; i >= 0; i--) {
      const s = sways[i], o = s.o, up = o.userData.grounded; s.t += dt; const T = up ? 1.6 : 2.6, u = s.t / T;
      if (u >= 1 || s.room !== env.group || !env.floaters.includes(o)) { o.position.copy(s.p); o.rotation.copy(s.rot); o.userData.mag = false; sways.splice(i, 1); continue; }
      const k = up ? Math.exp(-s.t * 3) * Math.sin(s.t * 13) * 0.35 * s.f : Math.sin(Math.PI * Math.min(1, u ** 0.45)) * 1.5 * s.f;
      if (up) { o.rotation.x = s.rot.x + s.nz * k; o.rotation.z = s.rot.z - s.nx * k; }
      else { o.position.set(s.p.x + s.nx * k, s.p.y + k * 0.25, s.p.z + s.nz * k); o.rotation.y = s.rot.y + ease(u) * 6.283; }
    }
  }
  function clearBlast() { dropOrb(); blasts.length = twisters.length = chains.length = 0; for (const a of airBits) { a.m.parent && a.m.parent.remove(a.m); a.m.material.dispose(); } airBits.length = 0; for (const s of sways) s.o.userData.mag = false; sways.length = 0; }
  // n: 0 이면 고른 물건, 1부터는 범위 안에서 함께 휘말린 것. 멀수록 늦게 시작해 물결처럼 번지고, 무거운 것에는 약해짐
  // LITE 번째부터는 물건마다 마법진과 반짝이를 그리지 않음 (공이 200개여도 느려지지 않게)
  const LITE = 9;
  function letGo(k, T, F, n, far = 0) {
    const m = magObj(T), o = T.o, box = new THREE.Box3().setFromObject(m);
    if (T.kind === 'prop') { if (o.userData.grounded) propCol(o); o.userData.mag = true; }
    if (T.kind === 'ball') { o.held = true; o.vx = o.vz = o.vy = 0; }
    if (T.kind === 'cap') { o.away = true; o.vx = o.vz = 0; }
    const size = THREE.MathUtils.clamp(Math.max(box.max.x - box.min.x, box.max.z - box.min.z), 0.4, 1.4);
    const lite = n >= LITE, ring = lite ? new THREE.Object3D() : new THREE.Mesh(flatDisc, new THREE.MeshBasicMaterial({ map: circleTex, color: MAGIC_INK[k], transparent: true, opacity: 0, depthWrite: false, fog: false }));
    if (lite) ring.material = { opacity: 0, dispose() {} }; else { if (F.tier >= 4) ring.material.color.set(hue(F, k, n)); ring.userData.shared = true; ring.position.set(m.position.x, 0.025, m.position.z); env.group.add(ring); }
    const S = { k, T, F, n, lite, f: n ? THREE.MathUtils.clamp(1.1 - far / (9 * F.reach), 0.4, 1) : 1, wait: 0.4 + far * 0.11, m, t: 0, stage: 'wind', room: env.group, ring, size, y0: m.position.y, s0: m.scale.clone(), rot: m.rotation.clone(), acc: 0,
      floorY: T.kind === 'ball' ? o.r : T.kind === 'cube' ? 0.275 : T.kind === 'cap' ? 0 : o.userData.grounded ? 0 : m.position.y - box.min.y, vy: 0, hits: 0 };
    S.y = S.y0; S.topY = lite ? S.y0 + 0.8 + Math.random() * 0.3 : Math.max(S.y0 + 0.5, S.floorY + 1.75); // 많이 걸리면 화면을 가리지 않게 낮게
    // 바닥 바깥에 떠 있던 소품은 안쪽으로 당겨 와서 떨어뜨림
    const rr = Math.hypot(m.position.x, m.position.z), lim = FLOOR_R - 0.5; S.pull = T.kind === 'prop' && rr > lim ? lim / rr : 1; S.x0 = m.position.x; S.z0 = m.position.z;
    spells.push(S);
    const ya = angTo(m.position.x, m.position.z); S.from = new THREE.Vector3(pos.x + Math.sin(ya) * 0.35, pos.y + 0.75, pos.z + Math.cos(ya) * 0.35); // 빛줄기가 손끝에서 물건으로 날아감
    if (n) return;
    sfx.magic(); chara.poke(0.4);
    say(k === 'lift' ? '올라가라, 얍!' : '작아져라, 얍!');
  }
  const setMagY = (S, y) => { S.y = y; if (S.T.kind === 'cube') S.T.o.magY = y - S.T.o.y0; else S.m.position.y = y; };
  function endSpell(S) {
    const o = S.T.o; S.stage = 'done'; S.ring.parent && S.ring.parent.remove(S.ring); S.ring.material.dispose();
    if (S.T.kind === 'ball') o.held = false;
    if (S.T.kind === 'cap') o.away = false;
    if (S.T.kind === 'cube') o.magY = 0;
    if (S.T.kind === 'prop') o.userData.mag = false;
    const i = spells.indexOf(S); if (i >= 0) spells.splice(i, 1);
  }
  function clearMagic() { endChant(true); clearBlast(); dropAim(); for (const a of marks) dropMark(a.m); marks.length = 0;
    for (const S of [...spells]) endSpell(S);
    magicBits.length = 0; wish = null; aimK = null; magicTurn = 0; if (pageM) { pageM.parent && pageM.parent.remove(pageM); pageM = null; }
  }
  // 물건이 부서져 사라짐 (둥실 쿵으로 깨지거나, 쪼글 펑으로 터짐)
  function magicBreak(S, line) {
    const { kind, o } = S.T, at = S.m.position.clone(); endSpell(S); const tell = S.n ? () => {} : say;
    if (kind === 'ball') { popBall(o, { noKick: true, snd: sfxOf(S), few: S.lite }); tell(line); }
    else if (kind === 'cube') { if (o.sky) sfx.pop(0.45); breakCubeNow(o, S.n ? null : line); }
    else if (kind === 'cap') {
      // 캡슐이 열리며 속에 든 것이 바닥에 툭
      o.opened = true; env.group.remove(o.g); if (goal && goal.cap === o) goal = null;
      shardsAt(at, ['#ffffff', '#e8f6ff', MAGIC_INK[S.k]], 12, 0.05);
      if (MAGIC.includes(o.kind)) { learnMagic(o.kind); if (!inv.includes(o.kind)) inv.push(o.kind); renderItems(); sfx.magic(); say('펑! 이건 마법서 조각?'); tell(`${eul(ITEMS[o.kind].name)} 얻었어요`); return; }
      const m = itemModel(o.kind); m.scale.setScalar(ITEM_SCALE[o.kind] || 0.85); m.position.copy(at).setY(0.4); m.rotation.set(Math.PI / 2, Math.random() * 6.28, 0, 'YXZ'); env.group.add(m);
      floorItems.push({ k: o.kind, m, ammo: CHARGES[o.kind], vy: 2.5, dropping: true, back: !USELESS.includes(o.kind) });
      say(`펑! ${ITEMS[o.kind].name}${josa(ITEMS[o.kind].name)} 튀어나왔다!`);
    } else {
      env.floaters.splice(env.floaters.indexOf(o), 1); env.group.remove(o); if (goal && goal.obj === o) goal = null;
      const cols = o.userData.kind === 'snowman' ? ['#ffffff', '#eaf4ff', '#ff9a3c'] : [...env.theme.colors, '#ffffff'];
      at.y = Math.max(at.y, 0.25); shardsAt(at, cols, S.lite ? 8 : 22, 0.08); tell(line);
    }
  }
  const josa = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? '이' : '가'; };
  function starBurst(p, F, k, n) { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + Math.random() * 0.4; sparkle(p.clone(), hue(F, k, i), Math.cos(a) * 3, 0.8 + Math.random(), Math.sin(a) * 3, 0.3); } }
  // 두 번 쿵: 안 깨졌으면 튀어 올라 한 번 더 (두 번째는 30%의 힘)
  function again(S) {
    if (S.F.tier < 2 || S.twice) return false;
    S.twice = true; S.f *= 0.3; S.hits = 0; S.bounce = 0.8; sfxOf(S).spring(0.6); if (!S.n) say('한 번 더… 쿵!'); return true;
  }
  // 땅울림: 범위 바로 바깥의 상자 둘까지 금이 감
  function quake(S) {
    const Z = zone(Math.min(1, S.F.reach * 1.3), pos.x, pos.z); sfx.thud(1.4);
    env.cubes.filter((c) => c !== S.T.o && !c.broken && !c.sky && !c.fallY && !spells.some((s) => s.T.o === c) && inZone(Z, c.g.position, 0.4)).sort((a, b) => a.g.position.distanceTo(pos) - b.g.position.distanceTo(pos)).slice(0, 2)
      .forEach((c) => { c.shake = 1; impactRing(c.g.position.x, c.g.position.z, hue(S.F, 'lift', 1), 1); if (magicHit(c, ATK.lift * 0.35, S.F)) breakCubeNow(c, '땅이 우르릉! 상자가 깨졌다!'); else addCracks(c, 4); });
  }
  // 연쇄 펑: 마법에 안 걸린 가까운 빈 공이 줄줄이 터짐
  const chains = [];
  function startChain(p, F) {
    env.balls.filter((b) => !b.cap && !b.held && !b.falling && !b.sucked).sort((a, b) => a.mesh.position.distanceTo(p) - b.mesh.position.distanceTo(p)).slice(0, 2 * F.tier)
      .forEach((b, i) => chains.push({ b, t: 0.12 * (i + 1), i, F, from: p.clone(), room: env.group }));
  }
  function updateChains(dt) {
    for (const C of [...chains]) {
      C.t -= dt; if (C.t > 0 && C.room === env.group) continue;
      chains.splice(chains.indexOf(C), 1); const { b } = C; if (C.room !== env.group || !env.balls.includes(b) || b.held) continue;
      const at = b.mesh.position.clone(); for (let i = 0; i < 7; i++) sparkle(C.from.clone().lerp(at, (i + 1) / 7), hue(C.F, 'squash', C.i), 0, 0.2, 0, 0.2);
      for (const d of chains) d.from.copy(at); // 다음 공으로 이어짐
      starBurst(at, C.F, 'squash', 5); popBall(b, { noKick: true, few: true });
    }
  }
  // 떨어져서 바닥에 처음 닿은 순간. true 면 이 물건의 마법은 끝
  function dropHit(S) {
    const { kind, o } = S.T, p = S.m.position, snd = sfxOf(S), tell = S.n ? () => {} : say; S.hits++;
    if (!S.lite) { const wide = S.F.tier >= 1; impactRing(p.x, p.z, '#ffffff', S.size * 1.5); if (wide) { impactRing(p.x, p.z, hue(S.F, 'lift', S.n), S.size * 2.4); starBurst(p, S.F, 'lift', 6); } magicPush(p.x, p.z, 2.2, o, wide ? 2.4 : 1.6); if (S.F.tier >= 3) lightPillar(p.x, p.z, hue(S.F, 'lift', S.n), S.size * 0.8, 0.7); }
    if (!S.n && S.F.tier >= 3 && !S.twice) quake(S); if (!S.n) chara.poke(0.4);
    if (kind === 'ball') {
      if (!o.cap) { endSpell(S); o.y = 0.001; o.vy = 6.2 * (0.95 - o.r * 0.5); o.boing = 0.8; snd.bonk(1, o.r); tell(o.r > 0.4 ? '투웅— 크게 튀어 오른다!' : '통! 통! 통! 잘 튄다~'); return true; }
      snd.thud(1);
      if (magicHit(o, ATK.liftHard * S.f, S.F)) { magicBreak(S, '쿵, 펑! 묵직한 공이 터졌다!'); return true; }
      if (again(S)) return false;
      endSpell(S); o.y = 0; o.vy = 0; o.squashT = 0; o.tvx = 3; o.tvz = 2; tell('쿵! 묵직하다… 한 번 더 떨어뜨리면 터질 것 같아'); return true;
    }
    if (kind === 'cube') {
      if (o.sky) damage(o, 1e3);
      if (o.sky || magicHit(o, ATK.lift * S.f, S.F)) { snd.smash(); magicBreak(S, o.sky ? '쿵, 펑! 반짝 공이 터졌다!' : '쿵— 와장창! 상자가 깨졌다!'); return true; }
      o.shake = 1; addCracks(o, 6); snd.thud(1); snd.crackle(0.6); if (again(S)) return false; tell('쿵!! 금이 쩌저적… 한 번 더!'); S.bounce = 0.25; return false;
    }
    if (kind === 'cap') { snd.bonk(1, 0.12); tell('통통! 캡슐은 튼튼하네'); S.bounce = 0.5; return false; }
    const n = o.userData.kind;
    if (DROP_BREAK[n]) { snd.smash(); magicBreak(S, `쿵— ${DROP_BREAK[n]}`); return true; }
    S.bounce = DROP_BOUNCE[n] ?? 0.12;
    if (S.bounce > 0.3) { snd.spring(0.7); tell('뽀잉~ 튀어 올랐다!'); } else { snd.thud(1.2); tell('쿵!! 땅이 울렸다… 멀쩡하네'); }
    return false;
  }
  function updateMagic(dt, t) {
    manaOn ||= phase === 'play'; // 떨어져 내려와 걸을 수 있게 된 때부터 차기 시작
    tickCool(dt);
    if (manaPour > 0) { manaPour -= dt / 0.8; mana = manaPour > 0 ? Math.min(MANA.max, mana + (MANA.max - mana) * Math.min(1, dt * 6)) : MANA.max; manaEl.classList.toggle('up', manaPour > 0); gaugesEl.classList.toggle('pour', manaPour > 0); showMana(); }
    else if (manaOn && mana < MANA.max && hasSpell()) { mana = Math.min(MANA.max, mana + manaRate() * dt); showMana(); }
    if (chant) { if (phase === 'useItem' && useKind === chant.k) chantStep(dt); else { const k = chant.k; endChant(true); if (byHand) wish = { k, until: clock + WISH_T }; } } // 끊기면 마나를 돌려받고, 직접 쓴 것이면 다시 씀. 도중에 놀라거나 넘어지면 마나를 돌려받음
    updateBlast(dt); updateChains(dt); updateMarks(dt); updateWish(dt); updateAim();
    // 상자가 깨지며 마법 몸짓이 먼저 끝난 경우에도 자세와 조각을 정리
    { const on = phase === 'useItem' && MAGIC.includes(useKind); if (updateMagic.was && !on) { ex.press = 0; ex.eyes = 1; ex.tilt = 0; magicSpent(updateMagic.was); } updateMagic.was = on ? useKind : null; }
    for (const S of [...spells]) {
      const { m, T } = S, o = T.o; S.t += dt;
      if (S.room !== env.group) { endSpell(S); continue; }
      const col = MAGIC_INK[S.k], grow = Math.min(1, S.t / 0.3);
      S.ring.scale.setScalar(S.size * 1.9 * easeOutBack(grow)); S.ring.rotation.y += dt * 1.6;
      S.ring.material.opacity += ((S.stage === 'back' || S.hits ? 0 : 0.9) - S.ring.material.opacity) * (1 - Math.exp(-dt * 9));
      if (!S.lite && !S.hits && S.stage !== 'back') { S.acc += dt * 16; while (S.acc > 1) { S.acc--; const a = Math.random() * 6.28, rr = S.size * 0.8; const at = new THREE.Vector3(m.position.x + Math.cos(a) * rr, S.k === 'lift' ? 0.05 : S.y + (Math.random() - 0.3) * S.size, m.position.z + Math.sin(a) * rr); if (S.k === 'lift') sparkle(at, col, 0, 1.8, 0); else sparkle(at, col, -Math.cos(a) * rr * 1.4, 0, -Math.sin(a) * rr * 1.4); } }
      if (S.stage === 'wind') { if (!S.lite && S.t < 0.32) for (let i = 0; i < 2; i++) sparkle(S.from.clone().lerp(m.position, Math.min(1, (S.t - dt * i / 2) / 0.3)), i ? '#ffffff' : col, 0, 0.1, 0, 0.26); if (S.t > S.wait) { S.stage = S.k === 'lift' ? 'rise' : 'crush'; S.t0 = S.t; } continue; }
      const u = S.t - S.t0;
      if (S.k === 'lift') {
        if (S.stage === 'rise') {
          // 부르르 → 둥실 떠올라 꼭대기에서 잠깐 멈춤 → 툭 놓음
          const k = ease(Math.min(u / 1.1, 1));
          setMagY(S, S.y0 + (S.topY - S.y0) * k + Math.sin(S.t * 7) * 0.04 * k);
          if (S.pull < 1) { m.position.x = S.x0 * (1 + (S.pull - 1) * k); m.position.z = S.z0 * (1 + (S.pull - 1) * k); S.ring.position.set(m.position.x, 0.025, m.position.z); }
          if (T.kind !== 'cube') m.rotation.z = S.rot.z + Math.sin(S.t * 5) * 0.14 * k;
          if (u > 1.55) { S.stage = 'fall'; S.vy = 0; if (!S.n) { say('…툭!'); sfx.fallAway(0.4); } }
        } else if (S.stage === 'fall') {
          S.vy -= 15 * dt; setMagY(S, S.y + S.vy * dt);
          if (S.F.tier >= 1 && !S.lite && S.vy < 0) { S.tail = (S.tail || 0) + 1; sparkle(m.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * S.size * 0.7, S.size * 0.4, (Math.random() - 0.5) * S.size * 0.7)), hue(S.F, 'lift', S.tail), 0, 1.4, 0, 0.3); } // 별 꼬리
          if (S.y <= S.floorY) {
            setMagY(S, S.floorY);
            if (!S.hits) { if (dropHit(S)) continue; } else if (S.vy < -1.2) { sfx.bonk(Math.min(0.7, -S.vy * 0.15), 0.2); S.hits++; }
            if (-S.vy * S.bounce > 0.7 && S.hits < 6) S.vy *= -S.bounce;
            else { S.vy = 0; S.stage = 'back'; S.t0 = S.t; S.y1 = S.y; }
          }
        } else if (S.stage === 'back') {
          // 떠 있던 것은 잠깐 뒤 제 높이로 돌아가고, 바닥 것은 그대로
          const up = T.kind === 'cube' ? o.float : T.kind === 'prop' && !o.userData.grounded;
          if (!up) { if (T.kind !== 'cube') m.rotation.z = S.rot.z; endSpell(S); continue; }
          const k = ease(THREE.MathUtils.clamp((u - 0.8) / 1.2, 0, 1));
          setMagY(S, S.y1 + (S.y0 - S.y1) * k); if (T.kind === 'prop') m.rotation.z += (S.rot.z - m.rotation.z) * k;
          if (k >= 1) endSpell(S);
        }
      } else if (S.stage === 'crush') {
        // 꾸깃! 꾸깃! 꾸깃! 세 번에 걸쳐 쪼그라듦 → 부들부들 → 확 부풀며 펑
        const step_ = Math.min(2, Math.floor(u / 0.4)), f = Math.min(1, (u - step_ * 0.4) / 0.16);
        const L = [1, 0.72, 0.48, 0.28]; let k = u < 1.2 ? L[step_] + (L[step_ + 1] - L[step_]) * easeOutBack(f) : 0.28;
        if (u < 1.2 && Math.floor(u / 0.4) !== Math.floor((u - dt) / 0.4) || u - dt <= 0) { if (!S.n) { sfx.crumple(step_); chara.poke(0.25); } }
        const w = u < 1.2 ? Math.sin(u * 34) * 0.1 : Math.sin(u * 70) * 0.16; // 삐뚤빼뚤 구겨진 모양
        if (u > 1.55) k = 0.28 + (u - 1.55) / 0.09 * 0.8;
        m.scale.set(S.s0.x * k * (1 + w), S.s0.y * k * (1 - w), S.s0.z * k * (1 + Math.sin(u * 27 + 1) * 0.1));
        const low = T.kind === 'ball' || (T.kind === 'cube' && !o.float) || (T.kind === 'prop' && o.userData.grounded) || T.kind === 'cap';
        if (low && S.floorY > 0 && S.y0 - S.floorY < 0.1) setMagY(S, S.floorY * Math.min(1, k * (1 - w))); // 바닥에 붙은 채로 작아지게
        if (S.F.tier >= 3 && !S.n) { // 둘레의 공을 빨아들임
          for (const b of env.balls) { if (b.held || b.falling || b.cap) continue; const dx = m.position.x - b.mesh.position.x, dz = m.position.z - b.mesh.position.z, d = Math.hypot(dx, dz); if (d < 3.2 && d > 0.3) { b.vx += dx / d * dt * 10 * heft(); b.vz += dz / d * dt * 10 * heft(); } }
          S.pullAcc = (S.pullAcc || 0) + dt * 40; while (S.pullAcc > 1) { S.pullAcc--; const a = Math.random() * 6.28, r = 1.2 + Math.random() * 0.8; sparkle(new THREE.Vector3(m.position.x + Math.cos(a) * r, 0.2 + Math.random() * 0.7, m.position.z + Math.sin(a) * r), hue(S.F, 'squash', Math.random() * 7), -Math.cos(a) * r * 1.4 - Math.sin(a) * 1.6, 0.1, -Math.sin(a) * r * 1.4 + Math.cos(a) * 1.6, 0.2); }
        }
        if (u > 1.64) {
          setMagY(S, S.y0);
          m.scale.copy(S.s0);
          const p = m.position, snd = sfxOf(S), bits = S.lite ? 3 : 14; if (!S.lite) impactRing(p.x, p.z, col, S.size * 1.8); for (let i = 0; i < bits; i++) { const a = i / bits * 6.28 + S.n; sparkle(p.clone(), hue(S.F, 'squash', i), Math.cos(a) * 2.2, 0.6 + Math.random() * 1.4, Math.sin(a) * 2.2, 0.22); }
          if (S.F.tier >= 1 && !S.lite) { impactRing(p.x, p.z, hue(S.F, 'squash', 1), S.size * 2.8); starBurst(p, S.F, 'squash', 10); }
          if (S.F.tier >= 2 && !S.n) startChain(p, S.F);
          if (S.F.tier >= 3 && !S.lite) lightPillar(p.x, p.z, hue(S.F, 'squash', S.n), S.size * 0.8, 0.7);
          const hard = T.kind === 'ball' ? !(o.cap ? magicHit(o, ATK.squashHard * S.f, S.F) : true) : T.kind === 'cube' ? !(o.sky ? damage(o, 1e3) : magicHit(o, ATK.squash * S.f, S.F)) : false;
          if (hard) {
            S.stage = 'spring'; S.t0 = S.t; snd.spring(0.8); if (T.kind === 'cube') { o.shake = 1; addCracks(o, 6); }
            if (!S.n) say('뿅! 도로 커졌다… 단단하네, 한 번 더!'); continue;
          }
          if (!S.lite) magicPush(p.x, p.z, 2.4, o, S.F.tier >= 1 ? 2.4 : 1.6); if (T.kind !== 'ball') snd.pop(0.45);
          magicBreak(S, ['쪼글쪼글… 펑!!', '펑! 터졌다!', '작아졌다가… 펑!'][Math.floor(Math.random() * 3)]);
        }
      } else if (S.stage === 'spring') {
        const k = 1 + Math.exp(-u * 6) * Math.sin(u * 26) * 0.3; m.scale.set(S.s0.x * k, S.s0.y * (2 - k), S.s0.z * k);
        if (u > 0.7) { m.scale.copy(S.s0); endSpell(S); }
      }
    }
    for (let i = magicBits.length - 1; i >= 0; i--) {
      const b = magicBits[i]; b.life -= dt; const k = Math.max(0, b.life / b.max);
      if (b.zzz) { const v = 1 - k, side = Math.sin(v * 7) * 0.1 + v * 0.28; b.m.position.set(b.zzz.x + side, b.zzz.y + v * 1.05, b.zzz.z); b.m.scale.setScalar(b.size * (0.5 + v) * Math.min(1, v * 9)); }
      else if (b.pillar) { const w = easeOutBack(Math.min(1, (b.max - b.life) / 0.25)); b.m.scale.set(b.size * w, Math.min(1, w), b.size * w); }
      else if (b.zone) { const Z = zone(b.zone[0] * (1 - k * k), b.zone[1], b.zone[2]); b.m.position.set(Z.x, 0.03, Z.z); b.m.scale.setScalar(0.1 + Z.r); }
      else if (b.ring) b.m.scale.setScalar(0.1 + b.size * (1 - k * k)); else if (b.crit) { b.m.position.y += b.vy * dt; const w = easeOutBack(Math.min(1, (1 - k) * 6)); b.m.scale.set(0.95 * w, 0.356 * w, 1); } else { b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt; b.m.scale.setScalar(b.size * Math.min(1, k * 1.6)); }
      b.m.material.opacity = Math.min(1, k * 1.5) * (b.pillar ? 0.45 : 1); // 빛기둥은 주인공을 가리지 않게 옅게
      if (b.life <= 0) { b.m.parent && b.m.parent.remove(b.m); b.m.material.dispose(); magicBits.splice(i, 1); }
    }
    // 고른 마법서 조각은 몰랑이 어깨 곁에 둥실, 마법을 쓰는 동안은 머리 옆으로 올라와 빙글
    const casting = phase === 'useItem' && MAGIC.includes(useKind), k = casting ? useKind : (wish && phase === 'play' ? wish.k : null);
    if (pageM && pageM.userData.k !== k) { const p = pageM.position.clone(); pageM.parent && pageM.parent.remove(pageM); pageM = null; if (!k) for (let i = 0; i < 5; i++) sparkle(p, '#ffd84d', (Math.random() - 0.5), Math.random(), (Math.random() - 0.5)); }
    if (k) {
      const cx = camera.position.x - pos.x, cz = camera.position.z - pos.z, L = Math.hypot(cx, cz) || 1;
      const want = new THREE.Vector3(pos.x + cz / L * 0.62 + cx / L * 0.15, pos.y + (casting ? 1.15 : 0.85) + Math.sin(t * 2.6) * 0.05, pos.z - cx / L * 0.62 + cz / L * 0.15);
      if (!pageM) { pageM = itemModel(k); pageM.userData.k = k; env.group.add(pageM); pageM.position.copy(want); pageGlow = 0; }
      pageM.position.lerp(want, 1 - Math.exp(-dt * 8)); pageGlow = Math.min(1, pageGlow + dt * 4);
      pageM.scale.setScalar(easeOutBack(pageGlow) * (casting ? 1.15 : 0.9)); pageM.rotation.set(-0.2, Math.atan2(cx, cz) + Math.sin(t * 1.7) * 0.25, Math.sin(t * 2.1) * 0.08);
      if (casting && Math.random() < dt * 14) sparkle(pageM.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 0)), MAGIC_INK[k], 0, 0.6, 0, 0.12);
    }
  }
  // ── 가게에서 산 마법 카드와 특수 아이템 (goods.js)
  const goods = createGoods({
    pos, sfx, say, tell, bags: closet.bags, LIVES, env: () => env, level: () => level, now: () => clock, sparkle, damage, model: itemModel,
    live: () => ticking && !['timeUp', 'enter', 'heroOut'].includes(phase), running: () => ticking && filled.length < stage.need,
    ring: impactRing, crack: addCracks, busy: (c) => c === opening, redraw: () => renderItems(), poke: (v) => chara.poke(v),
    facing: () => Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z),
    breakCube: (c, line) => { const was = byHand; byHand = true; breakCubeNow(c, line); byHand = was; }, // 사람이 산 카드로 깬 것이니 선물 별도 늘어남
    star: () => { const m = fromTemplate('star', ['#ffd84d', '#ffd84d', '#ffd84d'], () => 0); m.traverse((o) => { if (o.material?.emissive) o.material.emissive.set('#c98a00'); }); m.scale.setScalar(1.05); return m; },
    addTime: (s) => { timeLeft += s; }, lives: () => lives, addLife: () => { setLives(Math.min(LIVES, lives + 1)); livesEl.classList.remove('gain'); void livesEl.offsetWidth; livesEl.classList.add('gain'); },
    armor: () => { guard = 1; guardWait = 0; },
  });
  closet.onChange(() => renderItems());
  window.__dbg.goods = goods; window.__dbg.env = () => env; window.__dbg.pos = pos;
  // 마법 거는 몸짓: 둥실은 두 팔을 천천히 들었다가 확 내리고, 쪼글은 앞에서 두 손을 꾸욱 모음
  function castPose(dt, t) {
    const e = 1 - Math.exp(-dt * 12), go = (n, v) => { ex[n] += (v - ex[n]) * e; };
    if (chant) {
      const u = chant.t / CHANT_T[chant.k], p = magObj(chant.T).position;
      const aim = angTo(p.x, p.z), turnTo = (a, r) => { yaw += wrap(a - yaw) * (1 - Math.exp(-dt * r)); };
      if (chant.k === 'gust') {
        // 화면 쪽으로 돌아 두 팔을 하늘로 뻗고 빙글빙글 저어 바람을 모으다가 → 발끝으로 서며 힘을 줌
        turnTo(angTo(camera.position.x, camera.position.z), 12); const w = u < 0.75 ? Math.sin(chant.t * 9) * 0.3 : Math.sin(chant.t * 45) * 0.06;
        go('fwdL', 0.2); go('fwdR', 0.2); go('armL', 2.35 + w); go('armR', 2.35 - w); go('headTilt', w * 0.35); go('tilt', -0.1); go('press', u < 0.75 ? -0.15 : -0.4); ex.eyes = u < 0.75 ? 1 : 0.2;
      } else if (chant.k === 'lift') {
        // 움츠려 기운을 모으고 → 두 팔을 벌려 빙그르르 한 바퀴 돌고 → 두 팔을 번쩍 들며 젖힘
        if (u < 0.3) { turnTo(aim, 12); go('fwdL', -0.5); go('fwdR', -0.5); go('armL', 0.35); go('armR', 0.35); go('tilt', 0.28); go('press', 0.6); ex.eyes = 0.2; }
        else if (u < 0.8) { yaw = aim + ease((u - 0.3) / 0.5) * Math.PI * 2; go('fwdL', 0); go('fwdR', 0); go('armL', 1.6); go('armR', 1.6); go('tilt', 0); go('press', -0.2); ex.eyes = 1; }
        else { turnTo(aim, 20); go('fwdL', 2.3); go('fwdR', 2.3); go('armL', 0.4); go('armR', 0.4); go('tilt', -0.24); go('press', -0.3); }
      } else {
        // 화면 쪽으로 돌아 두 팔을 활짝 벌리고 → 두 손을 싹싹 비비며 웅크렸다가 → 물건 쪽으로 홱 돌아섬
        const front = angTo(camera.position.x, camera.position.z);
        if (u < 0.36) { turnTo(front, 14); go('fwdL', 0); go('fwdR', 0); go('armL', 1.7); go('armR', 1.7); go('tilt', -0.14); go('press', -0.3); ex.eyes = 1; }
        else if (u < 0.82) { turnTo(front, 14); const w = Math.sin(chant.t * 30) * 0.35; go('fwdL', 1.3 + w); go('fwdR', 1.3 - w); go('armL', -0.35); go('armR', -0.35); go('tilt', 0.18); go('press', 0.55); go('headTilt', Math.sin(chant.t * 14) * 0.14); ex.eyes = 0.2; }
        else { turnTo(aim, 18); go('fwdL', 1.6); go('fwdR', 1.6); go('armL', 0.6); go('armR', 0.6); go('tilt', -0.1); go('press', -0.2); go('headTilt', 0); ex.eyes = 1; }
      }
      return;
    }
    if (useKind === 'gust') {
      // 두 팔을 바닥으로 확 내리꽂으며 웅크렸다가 일어섬
      const B = blasts[0];
      if (B && B.t < 0.8) { go('armL', 0.7); go('armR', 0.7); go('fwdL', 0.5); go('fwdR', 0.5); go('tilt', 0.2); go('headTilt', 0); go('press', 0.75); ex.eyes = 0.2; return; }
    }
    const S = spells.find((s) => !s.n && s.k === useKind && s.stage !== 'back'); // 고른 물건의 마법이 끝나면 몸짓도 끝
    if (S) {
      ex.eyes = 1; if (S.k === 'lift') go('press', 0);
      yaw += wrap(angTo(S.m.position.x, S.m.position.z) - yaw) * (1 - Math.exp(-dt * 8));
      if (S.k === 'lift') {
        const up = S.stage === 'fall' ? 0 : S.stage === 'wind' ? 0.5 : Math.min(1, 0.5 + (S.t - S.t0) * 0.7);
        go('fwdL', 0.4 + 1.9 * up); go('fwdR', 0.4 + 1.9 * up); go('armL', 0.3); go('armR', 0.3); go('headTilt', -0.28 * up); go('tilt', S.stage === 'fall' ? 0.2 : -0.08 * up);
      } else {
        const sq = S.stage === 'crush' ? Math.min(1, (S.t - S.t0) / 1.2) : 0;
        go('fwdL', 1.5); go('fwdR', 1.5); const a = 0.7 - 1.05 * sq + Math.sin(t * 40) * 0.05 * sq; go('armL', a); go('armR', a); go('tilt', 0.12 * sq); ex.press = 0.12 * sq; ex.eyes = 1 - 0.7 * sq;
      }
      if (pt < 8) return;
    }
    if (pt < 8 && pt - (castPose.end ??= pt) < 0.35) { go('tilt', 0); go('headTilt', 0); ex.press = 0; ex.eyes = 1; return; }
    castPose.end = undefined; ex.tilt = 0; ex.headTilt = 0; ex.press = 0; ex.eyes = 1; phase = 'play'; pt = 0; lastInput = t - (byHand ? 0 : 2.5);
    magicSpent(useKind);
  }
  // 마법을 다 썼으면 조각을 내려놓음 (톡 누르면 평소처럼 걷고 두드리게)
  function magicSpent(k) {
    if (equipped === k) equipped = null; renderItems();
  }
  // ── 미니 자동차와 바닥의 고무 트럼펫
  const cars = []; let carNow = null; const squeakers = [];
  const carWheels = (m) => { const o = []; m.traverse((c) => { if (c.name.startsWith('car_wheel')) o.push(c); }); return o; };
  function takeHeldModel(k) {
    let hm = null;
    if (held && held.userData.k === k) { hm = held; held = null; } else hm = takeRest(k);
    if (!hm) return null;
    const wp = new THREE.Vector3(); hm.getWorldPosition(wp);
    hm.parent && hm.parent.remove(hm);
    hm.position.copy(wp); hm.quaternion.identity();
    return hm;
  }
  function removeItem(k) {
    inv = inv.filter((x) => x !== k); autoDemo = autoDemo.filter((x) => x !== k);
    if (equipped === k) equipped = null; delete ammo[k]; renderItems();
  }
  function updateCars(dt) {
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i], m = c.m;
      if (m.parent !== env.group) { cars.splice(i, 1); continue; } // 다른 공간으로 넘어감
      c.life += dt;
      const sp = Math.hypot(c.vx, c.vz);
      if (!c.falling) {
        // 태엽이 풀리며 서서히 느려짐 (한참 달림)
        const k = Math.exp(-dt * (sp > 1 ? 0.22 : 0.6)); c.vx *= k; c.vz *= k;
        m.position.x += c.vx * dt; m.position.z += c.vz * dt;
        // 부딪히면 튕김: 장식물, 공(살짝 밀어 줌), 상자, 캡슐
        const h = pushFromProps(m.position, 0.12);
        if (h) { const vn = c.vx * h.nx + c.vz * h.nz; if (vn < 0) { c.vx -= 1.8 * vn * h.nx; c.vz -= 1.8 * vn * h.nz; sfx.bonk(0.3, 0.06); } }
        for (const b of env.balls) {
          if (b.held || b.falling) continue;
          const dx = m.position.x - b.mesh.position.x, dz = m.position.z - b.mesh.position.z, d = Math.hypot(dx, dz), min = b.r + 0.1;
          if (d < min && d > 1e-4) {
            const nx = dx / d, nz = dz / d; m.position.x = b.mesh.position.x + nx * min; m.position.z = b.mesh.position.z + nz * min;
            const vn = c.vx * nx + c.vz * nz;
            if (vn < 0) { if (!b.cap) { b.vx -= vn * nx * 0.6; b.vz -= vn * nz * 0.6; } c.vx -= 1.7 * vn * nx; c.vz -= 1.7 * vn * nz; c.vx *= 0.85; c.vz *= 0.85; if (-vn > 0.6) sfx.bonk(0.25, b.r); }
          }
        }
        for (const o of [...env.cubes.filter((q) => !q.broken && !q.float).map((q) => [q.g.position, 0.33]), ...env.capsules.filter((q) => !q.opened && !q.inBall).map((q) => [q.g.position, 0.24])]) {
          const [cp, r] = o, dx = m.position.x - cp.x, dz = m.position.z - cp.z, d = Math.hypot(dx, dz), min = r + 0.1;
          if (d < min && d > 1e-4) { const nx = dx / d, nz = dz / d; m.position.x = cp.x + nx * min; m.position.z = cp.z + nz * min; const vn = c.vx * nx + c.vz * nz; if (vn < 0) { c.vx -= 1.8 * vn * nx; c.vz -= 1.8 * vn * nz; sfx.bonk(0.3, 0.06); } }
        }
        if (sp > 0.05) m.rotation.y += wrap(Math.atan2(c.vx, c.vz) + Math.PI - m.rotation.y) * Math.min(1, dt * 10);
        for (const w of carWheels(m)) w.rotation.x += sp * dt / 0.045;
        if (Math.hypot(m.position.x, m.position.z) > FLOOR_R) { c.falling = true; if (clock - lastFallSay > 2) { lastFallSay = clock; say('앗, 자동차가 떨어졌다! 잘 가~'); } sfx.fallAway(0.15); }
        if (sp < 0.04 && c.life > 2) { cars.splice(i, 1); } // 멈추면 그 자리에 둠
      } else {
        c.vy -= 9 * dt; m.position.x += c.vx * dt; m.position.z += c.vz * dt; m.position.y += c.vy * dt; m.rotation.x += dt * 3;
        if (m.position.y < -9) { env.group.remove(m); cars.splice(i, 1); }
      }
    }
    // 바닥에 둔 고무 트럼펫: 밟으면 빠앙
    for (let i = squeakers.length - 1; i >= 0; i--) {
      const q = squeakers[i];
      if (q.m.parent !== env.group) { squeakers.splice(i, 1); continue; }
      q.cd -= dt;
      const d = Math.hypot(q.m.position.x - pos.x, q.m.position.z - pos.z), on = d < 0.28 && pos.y < 0.3;
      if (on && !q.on && q.cd <= 0) { sfx.honk(0.8); q.cd = 1.0; q.sq = 1; chara.poke(0.3); if (clock - (q.said || -9) > 6) { q.said = clock; say('빠앙! …앗, 밟았다'); } }
      q.on = on;
      q.sq = Math.max(0, (q.sq || 0) - dt * 4);
      const bulb = q.m.getObjectByName('trumpet_bulb'); if (bulb) bulb.scale.set(1 + q.sq * 0.3, 1 + q.sq * 0.3, 1 - q.sq * 0.45);
    }
  }
  // 호미로 찍을 때마다 상자에 금이 늘어남 (몰랑이 쪽 면에)
  const crackMat = new THREE.MeshBasicMaterial({ color: '#3a2a3a' });
  function addCracks(c, n) {
    const lx = pos.x - c.g.position.x, lz = pos.z - c.g.position.z;
    const loc = new THREE.Vector3(lx, 0, lz).applyQuaternion(c.g.quaternion.clone().invert());
    const ax = Math.abs(loc.x) > Math.abs(loc.z) ? 'x' : 'z', sg = Math.sign(ax === 'x' ? loc.x : loc.z) || 1;
    for (let i = 0; i < n; i++) {
      const L = 0.08 + Math.random() * 0.14;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.012, L, 0.006), crackMat);
      const u = (Math.random() - 0.5) * 0.36, v = (Math.random() - 0.5) * 0.36;
      if (ax === 'x') { seg.position.set(0.256 * sg, v, u); seg.rotation.set(Math.random() * 3, 0, 0); seg.rotation.order = 'YXZ'; seg.rotation.y = Math.PI / 2; }
      else { seg.position.set(u, v, 0.256 * sg); seg.rotation.z = Math.random() * 3; }
      (c.glass || c.g).add(seg);
    }
  }
  function tossJunk(k, t, line) {
    phase = 'play'; pt = 0; lastInput = t;
    inv = inv.filter((x) => x !== k);
    autoDemo = autoDemo.filter((x) => x !== k);
    if (equipped === k) equipped = null;
    let hm = null;
    if (held && held.userData.k === k) { hm = held; held = null; } else hm = takeRest(k);
    if (hm) {
      const held = hm;
      const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3();
      held.updateWorldMatrix(true, false); held.matrixWorld.decompose(wp, wq, ws);
      held.parent.remove(held);
      env.group.add(held);
      held.position.copy(wp); held.quaternion.copy(wq); held.scale.copy(ws);
      const side = Math.random() < 0.5 ? 1 : -1;
      const a = yaw + side * 1.3;
      junkFly.push({ m: held, vx: Math.sin(a) * 2.2, vz: Math.cos(a) * 2.2, vy: 2.6, spin: 9 * side, life: 1.6 });
    }
    renderItems();
    sfx.toss();
    say(line || ['쓸모없네… 휙!', '이건 필요 없겠다. 안녕~', '…됐어, 버리자!'][Math.floor(Math.random() * 3)]);
    delete ammo[k]; renderItems();
    chara.poke(0.5);
  }
  function updateJunk(dt) {
    for (let i = junkFly.length - 1; i >= 0; i--) {
      const j = junkFly[i];
      if (j.up) { j.life -= dt; j.m.position.x += j.vx * dt; j.m.position.z += j.vz * dt; j.m.position.y += j.vy * dt; j.m.rotation.y += dt; if (j.life <= 0) { env.group.remove(j.m); junkFly.splice(i, 1); } continue; } // 하늘로 날아가는 풍선
      j.vy -= 9 * dt;
      j.m.position.x += j.vx * dt; j.m.position.z += j.vz * dt; j.m.position.y += j.vy * dt;
      j.m.rotation.x += j.spin * dt * 0.7; j.m.rotation.z += j.spin * dt;
      const offFloor = Math.hypot(j.m.position.x, j.m.position.z) > FLOOR_R;
      if (offFloor && !j.gone) { j.gone = true; if (clock - lastFallSay > 2) { lastFallSay = clock; say('앗, 바닥 밖으로 떨어졌다!'); } sfx.fallAway(0.25); }
      if (j.gone) { if (j.m.position.y < -9) { env.group.remove(j.m); junkFly.splice(i, 1); } continue; }
      { const h = pushFromProps(j.m.position, 0.12, j.m.position.y); if (h) { const vn = j.vx * h.nx + j.vz * h.nz; if (vn < 0) { j.vx -= 1.5 * vn * h.nx; j.vz -= 1.5 * vn * h.nz; sfx.bonk(0.25, 0.08); } } }
      if (j.m.position.y <= 0.06) {
        j.m.position.y = 0.06;
        if (j.vy < -1.5) { j.vy = -j.vy * 0.35; j.vx *= 0.6; j.vz *= 0.6; j.spin *= 0.5; sfx.bonk(0.25, 0.08); }
        else {
          // 바닥에 눕힌 채로 남김
          j.m.rotation.set(Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1), Math.random() * 6.28, 0);
          j.m.position.y = 0.05;
          if (j.m.userData.k === 'trumpet') { j.m.rotation.set(Math.PI / 2, Math.random() * 6.28, 0, 'YXZ'); squeakers.push({ m: j.m, cd: 0.5 }); }
          junkFly.splice(i, 1);
        }
      }
    }
  }
  const capsulesLeft = () => env.capsules.filter((c) => !c.opened && !c.inBall && !c.away && !c.falling);
  const hiddenCaps = () => env.capsules.filter((c) => !c.opened && c.inBall);
  function placeCapsules(r) {
    // 쓸모 있는 4개는 늘 들어 있고, 쓸모없는 것 2개가 섞임 (망치·스프링은 공간마다 꼭 있음)
    const junk = USELESS.slice().sort(() => r() - 0.5).slice(0, 2);
    if (stage.climate.rain && junk[0] !== 'umbrella') junk[0] = 'umbrella'; // 비 오는 공간에는 우산이 꼭 하나
    const kinds = [...stage.tools, 'drink', ...junk.slice(0, stage.junk)].sort(() => r() - 0.5);
    for (let i = 0; i < kinds.length; i++) {
      const cols = [env.theme.colors[i % env.theme.colors.length], env.theme.colors[(i + 1) % env.theme.colors.length]];
      const m = fromTemplate('capsule', cols, () => 0, { Prop_capglass: '#e8f6ff' });
      m.traverse((o) => { if (o.isMesh && o.material.name === undefined) return; });
      const dome = m.getObjectByName('capsule_dome');
      if (dome) { dome.material = dome.material.clone(); dome.material.transparent = true; dome.material.opacity = 0.38; dome.material.depthWrite = false; }
      const [x, z] = findSpot(r, { rMin: 1.5, gapCube: 1.1, gapCap: 1.3, ballPad: 0.3 });
      clearBalls(x, z, 0.32);
      m.position.set(x, 0, z);
      m.rotation.y = r() * 6.28;
      env.group.add(m);
      env.capsules.push({ g: m, top: m.getObjectByName('capsule_top'), kind: kinds[i], opened: false });
    }
    // 송곳이 나오는 단계부터는 좋은 도구를 큰 공 속에 숨김. 송곳 캡슐은 늘 밖에 둠
    if (stage.tools.includes('awl')) {
      // 쓸모 있는 도구(망치, 송풍기, 구슬공기총 등)는 공 속 캡슐에. 송곳, 스프링, 쓸모없는 것은 밖에
      const hide = env.capsules.filter((c) => !['awl', 'springs', 'drink'].includes(c.kind) && !USELESS.includes(c.kind));
      const big = env.balls.filter((b) => !b.pour && b.r >= 0.3 && Math.hypot(b.mesh.position.x - env.door.position.x, b.mesh.position.z - env.door.position.z) > 2.2)
        .sort((a, b) => b.r - a.r);
      // 3단계부터 꼭 필요한 것은 가까이: 송곳은 밖에 있는 캡슐 가운데 시작하는 자리에서 가장 가까운 것에, 스프링은 그 송곳에서 가장 가까운 것에,
      // 망치는 송곳에서 가장 가까운 공에 (망치를 맨 나중에 찾느라 공을 수십 개 터뜨리며 자꾸 쓰러지지 않게)
      const swap = (kind, from) => {
        const out = env.capsules.filter((c) => !hide.includes(c) && c.kind !== (kind === 'springs' ? 'awl' : '')).sort((a, b) => a.g.position.distanceTo(from) - b.g.position.distanceTo(from)), was = out.find((c) => c.kind === kind);
        if (was) { was.kind = out[0].kind; out[0].kind = kind; }
      };
      const near = level >= 2 && env.capsules.find((c) => c.kind === 'awl');
      if (near) { swap('awl', new THREE.Vector3()); swap('springs', env.capsules.find((c) => c.kind === 'awl').g.position); }
      const awlAt = env.capsules.find((c) => c.kind === 'awl').g.position, awlFar = (b) => Math.hypot(b.mesh.position.x - awlAt.x, b.mesh.position.z - awlAt.z);
      for (const c of hide.sort((a, b) => (b.kind === 'hammer') - (a.kind === 'hammer'))) {
        const b = (near && c.kind === 'hammer' && big.filter((x) => awlFar(x) > 0.9).sort((x, y) => awlFar(x) - awlFar(y))[0])
          || big.find((x) => !x.cap && big.filter((y) => y.cap).every((y) => y.mesh.position.distanceTo(x.mesh.position) > 2.5)) || big.find((x) => !x.cap);
        if (!b || !c) continue;
        b.cap = c; b.heavy = true; c.inBall = b; c.g.visible = false;
        if (b.r < 0.45) { b.mesh.scale.multiplyScalar(0.48 / b.r); b.mesh.position.y += 0.48 - b.r; b.r = 0.48; } // 캡슐이 들어갈 만큼 크게
        b.rt = 1 + r() * 2;
      }
    }
    // 스포츠 공과 그 속 스페셜 가챠는 뺐음 (Neo, 2026-12-22: 특별할 게 없다). 다시 켜려면 SPORTS_ON = true
    const SPORTS_ON = false;
    if (SPORTS_ON && stage.tools.includes('awl')) {
      const n = level >= 3 && r() < 0.5 ? 2 : 1;
      const sports = window.__forceSport ? [window.__forceSport] : Object.keys(SPORT).sort(() => r() - 0.5).slice(0, n);
      const pool = env.balls.filter((b) => !b.pour && !b.cap && Math.hypot(b.mesh.position.x - env.door.position.x, b.mesh.position.z - env.door.position.z) > 2.2 && Math.hypot(b.mesh.position.x, b.mesh.position.z) < FLOOR_R - 1.0)
        .filter((b) => env.balls.filter((o) => o.cap).every((o) => o.mesh.position.distanceTo(b.mesh.position) > 2.0)).sort(() => r() - 0.5);
      for (const sp of sports) {
        const b = pool.find((x) => !x.cap && pool.filter((y) => y.cap).every((y) => y.mesh.position.distanceTo(x.mesh.position) > 2.0)) || pool.find((x) => !x.cap);
        if (!b) break;
        const kind = SPORT[sp];
        const cm = fromTemplate('capsule', [env.theme.colors[0], env.theme.colors[1]], () => 0, { Prop_capglass: '#fff3c4' });
        const dome = cm.getObjectByName('capsule_dome');
        if (dome) { dome.material = dome.material.clone(); dome.material.transparent = true; dome.material.opacity = 0.38; dome.material.depthWrite = false; }
        cm.position.copy(b.mesh.position).setY(0); env.group.add(cm);
        const c = { g: cm, top: cm.getObjectByName('capsule_top'), kind, opened: false, special: true };
        env.capsules.push(c);
        // 공 모양을 스포츠 공으로 바꿈
        const R = 0.44, sm = fromTemplate('sb_' + sp, env.theme.colors, () => 0);
        sm.scale.setScalar(R / 0.25); sm.position.set(b.mesh.position.x, R, b.mesh.position.z);
        env.group.remove(b.mesh); disposeTree(b.mesh); env.group.add(sm);
        b.mesh = sm; b.r = R; b.sport = sp;
        b.cap = c; b.heavy = true; c.inBall = b; c.g.visible = false; b.rt = 1 + r() * 2;
        clearBalls(sm.position.x, sm.position.z, R + 0.05);
      }
    }
    // 무한 배터리: 레이저가 나오는 단계(4단계)부터 가끔, 큰 공 속 반짝이는 캡슐에
    if (stage.laser && (r() < 0.35 || window.__forceBatt)) {
      const b = env.balls.filter((x) => !x.pour && !x.cap && x.r >= 0.3 && Math.hypot(x.mesh.position.x, x.mesh.position.z) < FLOOR_R - 1.0
        && Math.hypot(x.mesh.position.x - env.door.position.x, x.mesh.position.z - env.door.position.z) > 2.2
        && env.balls.filter((o) => o.cap).every((o) => o.mesh.position.distanceTo(x.mesh.position) > 2.0)).sort(() => r() - 0.5)[0];
      if (b) {
        const cm = fromTemplate('capsule', ['#9b8cff', '#6fe8e0'], () => 0, { Prop_capglass: '#e6fffb' });
        const dome = cm.getObjectByName('capsule_dome');
        if (dome) { dome.material = dome.material.clone(); dome.material.transparent = true; dome.material.opacity = 0.38; dome.material.depthWrite = false; }
        cm.position.copy(b.mesh.position).setY(0); env.group.add(cm);
        const c = { g: cm, top: cm.getObjectByName('capsule_top'), kind: 'battery', opened: false, special: true };
        env.capsules.push(c);
        b.cap = c; b.heavy = true; c.inBall = b; c.g.visible = false; b.rt = 1 + r() * 2;
        if (b.r < 0.45) { b.mesh.scale.multiplyScalar(0.48 / b.r); b.mesh.position.y += 0.48 - b.r; b.r = 0.48; }
      }
    }
  }
  // 마나 음료 캡슐: 마법서 조각이 나오기 시작하는 단계(4단계)부터 하나씩. 다른 물건의 자리가 바뀌지 않게 난수를 따로 씀
  function placeMana() {
    if (!stage.magic.length) return;
    const r = rng(level * 131 + 977), m = fromTemplate('capsule', ['#2f8dff', '#bfe4ff'], () => 0, { Prop_capglass: '#dff1ff' }), dome = m.getObjectByName('capsule_dome');
    if (dome) { dome.material = dome.material.clone(); dome.material.transparent = true; dome.material.opacity = 0.38; dome.material.depthWrite = false; }
    const [x, z] = findSpot(r, { rMin: 1.8, gapCube: 1.1, gapCap: 1.3, ballPad: 0.3 }); clearBalls(x, z, 0.32);
    m.position.set(x, 0, z); m.rotation.y = r() * 6.28; env.group.add(m);
    env.capsules.push({ g: m, top: m.getObjectByName('capsule_top'), kind: 'manadrink', opened: false });
  }
  // 온풍기 캡슐: 눈이나 얼음 장식물이 있는 단계에 하나 (단계표의 heater). 마나 음료처럼 난수를 따로 씀
  function placeHeater() {
    if (!stage.heater) return;
    const r = rng(level * 173 + 431), m = fromTemplate('capsule', ['#ff8a4d', '#ffe0b8'], () => 0, { Prop_capglass: '#fff0dc' }), dome = m.getObjectByName('capsule_dome');
    if (dome) { dome.material = dome.material.clone(); dome.material.transparent = true; dome.material.opacity = 0.38; dome.material.depthWrite = false; }
    const [x, z] = findSpot(r, { rMin: 2.6, gapCube: 1.1, gapCap: 1.8, ballPad: 0.3 }); clearBalls(x, z, 0.32);
    m.position.set(x, 0, z); m.rotation.y = r() * 6.28; env.group.add(m);
    env.capsules.push({ g: m, top: m.getObjectByName('capsule_top'), kind: 'heater', opened: false });
  }
  function placeMagic(r) {
    // 마법서 조각 캡슐: 조각마다 따로 하나씩. 늘 공 밖에 있고, 캡슐 색으로 어떤 마법인지 알 수 있음
    for (const kind of stage.magic) {
      if (closet.knows(kind)) continue; // 이미 모은 조각은 다시 나오지 않음
      const m = fromTemplate('capsule', MAGIC_CAP[kind], () => 0, { Prop_capglass: '#fff6d8' });
      const dome = m.getObjectByName('capsule_dome');
      if (dome) { dome.material = dome.material.clone(); dome.material.transparent = true; dome.material.opacity = 0.45; dome.material.depthWrite = false; }
      const [x, z] = findSpot(r, { rMin: 1.5, gapCube: 1.1, gapCap: 1.3, ballPad: 0.3 });
      clearBalls(x, z, 0.32);
      m.position.set(x, 0, z); m.rotation.y = r() * 6.28;
      env.group.add(m);
      env.capsules.push({ g: m, top: m.getObjectByName('capsule_top'), kind, opened: false, special: true });
    }
  }
  function startOpen(c) {
    if (!c || c.opened || c.inBall || c.away || c.falling || phase !== 'play') return;
    opening = c; phase = 'openCapsule'; pt = 0; goal = null;
    chara.setState('idle');
    say('가챠 캡슐이다! 열어 볼까?');
    if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
  }
  // 망치질: 두 손으로 머리 위까지 들었다가 앞 바닥으로 쾅
  function hammerPose(dt, pt, hit) {
    const u = pt - (hit - 0.5); // 0 ~ 0.5: 들어 올림, 0.5 ~ : 내려침
    if (u < 0 || u > 0.85) return;
    // 큰 머리에 가리지 않게 오른팔을 옆머리 뒤쪽으로 들어 올렸다가, 앞 바닥으로 내려침
    let f, o;
    if (u < 0.38) { const k = ease(u / 0.38); f = 2.3 * k; o = 0.75 * k; }          // 번쩍
    else if (u < 0.5) { const k = (u - 0.38) / 0.12; f = 2.3 - 0.95 * k; o = 0.75 - 0.8 * k; } // 쾅
    else { const k = Math.min((u - 0.5) / 0.35, 1); f = 1.35 + 0.25 * Math.sin(k * Math.PI); o = -0.05; } // 통 튀는 반동
    ex.fwdR = f; ex.armR = o;
    ex.fwdL = 0.5; ex.armL = 0.25;                              // 왼팔은 균형 잡기
    gripSwing = 1; // 망치질 중엔 자루가 팔 끝에서 곧게 뻗게
    ex.tilt = u < 0.38 ? -0.12 * (u / 0.38) : u < 0.5 ? 0.3 : 0.3 * (1 - (u - 0.5) / 0.35);
    ex.press = u >= 0.5 && u < 0.62 ? 0.25 : ex.press;
  }
  const OPEN_SPEED = 1.3; // 캡슐 여는 동작 빠르기 (제한 시간 5분에 맞춰 조금 서두름)
  function openCapsuleStep(dt, t) {
    const c = opening, cp = c.g.position;
    // 여는 동안 바로 곁의 공은 살살 밀려나 자리를 비켜 줌 (캡슐과 손이 공에 묻히지 않게)
    for (const b of env.balls) {
      if (b.held || b.falling) continue;
      const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz), room = b.r + 0.75;
      if (d < room && d > 1e-3) { const k = (room - d) * 3 * dt; b.vx += dx / d * k * 4; b.vz += dz / d * k * 4; }
    }
    const fwx = Math.sin(yaw), fwz = Math.cos(yaw);
    const TW = window.__tw || {};
    const hold = (y, d = TW.capD ?? 0.45) => new THREE.Vector3(pos.x + fwx * d, y, pos.z + fwz * d);
    // 집어 든 뒤엔 화면 쪽으로 살짝 비스듬히 돌아서서 여는 손이 보이게 (카메라는 그대로)
    if (pt >= 0.45) { const camAz = Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z) + 0.4; yaw += wrap(camAz - yaw) * (1 - Math.exp(-dt * 5)); }
    if (pt < 0.45) {
      yaw += wrap(angTo(cp.x, cp.z) - yaw) * (1 - Math.exp(-dt * 8));
      ex.fwdL = ex.fwdR = 0.8 * (pt / 0.45);
    } else if (pt < 0.85) {
      // 두 손으로 번쩍 들어 가슴 앞에
      if (pt - dt <= 0.45) say('영차! 두 손으로 꼭 잡고…');
      cp.lerp(hold(TW.capY ?? 0.36), 1 - Math.exp(-dt * 12));
      c.g.scale.setScalar(THREE.MathUtils.lerp(c.g.scale.x, 1.0, 1 - Math.exp(-dt * 10)));
      c.g.rotation.y += (yaw - c.g.rotation.y) * (1 - Math.exp(-dt * 10));
      ex.fwdL = ex.fwdR = 1.55; ex.armL = ex.armR = -0.32;
    } else if (pt < 2.75) {
      // 왼손은 아래를 꽉, 오른손은 뚜껑을 끼릭끼릭 (세 번 돌림)
      const u = pt - 0.85, step = Math.floor(u / 0.62), f = (u % 0.62) / 0.62;
      const turnK = f < 0.55 ? ease(f / 0.55) : 1; // 힘줘서 돌리고 잠깐 멈춤
      if (c.top) c.top.rotation.y = (step + turnK) * 1.15;
      const effort = f < 0.55 ? Math.sin((f / 0.55) * Math.PI) : 0;
      cp.copy(hold((TW.capY ?? 0.36) + effort * 0.015));
      // 두 팔이 핸들 돌리듯 좌우로 크게: 힘줄 땐 오른손이 위·바깥, 왼손은 아래로 / 돌아올 땐 반대로 살짝
      const sw = f < 0.55 ? Math.sin((f / 0.55) * Math.PI) : -0.45 * Math.sin(((f - 0.55) / 0.45) * Math.PI);
      c.g.rotation.y = yaw - sw * 0.18; // 아래쪽은 반대로 버팀
      c.g.rotation.z = -sw * 0.42 + Math.sin(u * 30) * 0.03 * effort; // 캡슐도 손 따라 좌우로 기울어짐
      ex.fwdR = 1.55 + sw * 0.4; ex.armR = -0.32 + sw * 0.95;
      ex.fwdL = 1.55 - sw * 0.3; ex.armL = -0.32 - sw * 0.1 + Math.max(0, -sw) * 0.6;
      ex.tilt = sw * 0.06;
      ex.headTilt = -effort * 0.22; ex.headYaw = sw * 0.25;
      yaw += sw * 0.3 * dt * 4; // 온몸으로 비틂
      ex.press = effort * 0.18; ex.eyes = 0.2 + (1 - effort) * 0.8;
      if (f < 0.55 && f + dt / 0.62 >= 0.55) { sfx.bonk(0.5, 0.06); chara.poke(0.35); } // 끼릭
      if (u % 0.62 < dt) say(['끄응… 끼릭', '끄으응… 끼릭!', '으으으… 하나 더!'][Math.min(step, 2)]);
    } else if (!c.opened) {
      // 뽁! 뚜껑이 날아감
      c.opened = true; ex.press = 0; ex.headTilt = 0; ex.headYaw = 0; ex.eyes = 1;
      sfx.part('leg'); chara.poke(1.4);
      say('뽁!');
      c.prize = itemModel(c.kind);
      c.prize.position.set(cp.x, 0.5, cp.z);
      env.group.add(c.prize);
      c.flyV = 3.8;
      if (c.top) { c.topW = new THREE.Vector3(); c.top.getWorldPosition(c.topW); }
    } else {
      const k = pt - 2.75;
      if (c.top) { c.top.position.y += c.flyV * dt * 2.5; c.flyV -= 9 * dt; c.top.rotation.x += dt * 9; c.top.rotation.y += dt * 6; }
      cp.y = Math.max(0.2, cp.y - dt * 1.2); // 아래쪽 캡슐은 내려놓음
      if (c.prize) {
        c.prize.position.set(pos.x, 1.0 + Math.min(k, 0.6) * 1.4, pos.z);
        c.prize.rotation.y += dt * 5;
      }
      ex.fwdL = ex.fwdR = 0; ex.armL = ex.armR = 2.6 * Math.min(k / 0.3, 1); // 만세
      if (k > 0.3 && k - dt <= 0.3) { [0, 1, 2].forEach((i) => sfx.fill(i * 2, 'star')); tell(`${eul(ITEMS[c.kind].name)} 얻었어요`); }
      if (k > 1.6 && k - dt <= 1.6) say(ITEMS[c.kind].line);
      if (k > 2.6) {
        env.group.remove(c.g); if (c.prize) env.group.remove(c.prize);
        if (CHARGES[c.kind] != null) ammo[c.kind] = CHARGES[c.kind];
        if (DRINKS.includes(c.kind)) {
          if (!inv.includes(c.kind)) inv.push(c.kind);
          ammo[c.kind] = (ammo[c.kind] || 0) + 1; renderItems();
          opening = null; phase = 'play'; pt = 0; lastInput = t - 1.5; return;
        }
        const hs = handItems();
        if (!WEAR.includes(c.kind) && hs.length >= 2 && keepScore(c.kind) < Math.min(...hs.map(keepScore))) {
          // 손이 꽉 찼고 새것이 덜 중요하면 새것을 바닥에 둠 (나중에 집을 수 있음)
          putDown(c.kind);
          say(`손이 모자라! ${eul(ITEMS[c.kind].name)} 바닥에 두자`);
          opening = null; phase = 'play'; pt = 0; lastInput = t - 1.5;
          return;
        }
        { const dropped = makeRoom(c.kind); if (dropped) say(`손이 모자라! ${eul(ITEMS[dropped].name)} 바닥에 내려놓자`); }
        if (!inv.includes(c.kind)) inv.push(c.kind); equipped = null; equip(c.kind);
        if (CHARGES[c.kind] != null && ammo[c.kind] == null) ammo[c.kind] = CHARGES[c.kind];
        if (c.kind === 'awl') { awlSpree = 4 + (Math.random() < 0.5 ? 1 : 0); spreeN = 0; spreeAt = t + 0.6; } // 송곳: 공 연달아 터뜨리기
        else if (c.kind === 'gun') autoDemo.push('gun', 'gun', 'gun', 'gun');
        else if (c.kind === 'bow') autoDemo.push('bow', 'bow', 'bow');
        else if (c.kind === 'horn') autoDemo.push('horn', 'horn', 'horn');
        else if (c.kind === 'fan') autoDemo.push('fan', 'fan', 'fan'); // 남은 횟수를 빈 공 쪽에 다 쓰고 버림
        else if (c.kind === 'trumpet') autoDemo.push('trumpet');
        else if (c.kind === 'battery') { renderItems(); opening = null; phase = 'play'; pt = 0; lastInput = t - 1.5; if (inv.includes('laser')) startUse('battery'); else say('레이저 총을 찾으면 끼우자!'); return; }
        else if (c.kind === 'laser' && inv.includes('battery') && !laserInf) { renderItems(); opening = null; phase = 'play'; pt = 0; lastInput = t - 1.5; startUse('battery'); return; }
        else if (SPECIALS.includes(c.kind)) for (let n = 0; n < CHARGES[c.kind]; n++) autoDemo.push(c.kind); // 스페셜은 횟수만큼 다 써 보고 버림
        else if (MAGIC.includes(c.kind)) { learnMagic(c.kind); autoDemo.push(c.kind); }
        else if (c.kind !== 'hammer' && c.kind !== 'homi') autoDemo.push(c.kind);
        renderItems();
        opening = null; phase = 'play'; pt = 0; lastInput = t - 1.5;
      }
    }
  }

  function drop() {
    knocked = false; pressing = false; ex.press = 0; pressPart = 'body'; hopY = 0; hopV = 0; goal = null;

    startLevel();
    clawY = CLAW_START; clawOpen = 0;
    pos.set(0, clawY - pivotOffset(), 0);
    vy = 0; yaw = 0.4; phase = 'descend'; pt = 0;
    Object.assign(ex, { tilt: 0, lift: 0, headYaw: 0, headTilt: 0, eyes: 1, drape: 0 });
    chara.setState('hang');
    qMark.visible = exMark.visible = false;
    document.body.classList.remove('can-play');
    orb.visible = false; nextOrbAt = -1; fx = null;
    swirlPts.visible = tornado.visible = burst.visible = false; vortex.visible = false; vShake = 0;
    say('덜컹… 덜컹…');
  }

  // 하얘진 화면 뒤에서 공간을 새로 차리고 위에서 떨어짐
  function fallIn(carry = false) {
    hopY = hopV = sprX = sprV = 0;
    startLevel(carry);
    pos.set(0, 7.5, 0); vy = 0; yaw = 0.3;
    Object.assign(ex, { tilt: 0, lift: 0, headYaw: 0, headTilt: 0, eyes: 1, drape: 0 });
    chara.setState('fall');
    camera.position.set(0, 0, 0).add(CAM_OFFSET);
    camLook.set(0, 3, 0);
    phase = 'fall'; pt = 0;
    say('…으아아!');
    fadeEl.classList.remove('on');
    document.body.classList.remove('can-play');
  }

  function step(dt, t) {
    clock = t;
    pt += dt;
    if (ticking && timeLeft <= 0 && phase === 'play' && filled.length < stage.need && !energyComing()) loseLife('time');
    if (phase === 'heroOut') {
      heroOutStep(dt, t);
    } else if (phase === 'descend') {
      // 집게가 체인을 잡고 천천히 내려옴 (인형은 대롱대롱)
      const k = Math.min(pt / 3.4, 1);
      clawY = CLAW_START + (CLAW_STOP - CLAW_START) * (1 - Math.pow(1 - k, 3));
      pos.y = clawY - pivotOffset();
      yaw += (0 - yaw) * (1 - Math.exp(-dt * 0.8));
      if (pt > 1.2) say('…?');
      if (pt > 4.2) { phase = 'release'; pt = 0; }
    } else if (phase === 'release') {
      clawOpen = Math.min(pt / 0.25, 1);
      if (pt > 0.12 && chara.state.name === 'hang') {
        chara.setState('fall');
        vy = 0;
        phase = 'fall'; pt = 0;
        say('…으아아!');
      }
    } else if (phase === 'fall') {
      vy -= 7.5 * dt;
      pos.y += vy * dt;
      yaw += dt * 1.2;
      if (pos.y <= 0) {
        pos.y = 0;
        ex.drape = 1; // 체인이 머리 위로 툭
        chara.poke(2.2);
        sfx.thud(1.2);
        shockwave(1.3);
        chara.setState('lie');
        phase = 'land'; pt = 0;
        say('쿵!');
      }
    } else if (phase === 'land') {
      // 꽈당 넘어져 대자로 뻗음
      const k = Math.min(pt / 0.35, 1);
      ex.tilt = -Math.PI / 2 * easeOutBack(k);
      ex.lift = 0.34 * Math.min(pt / 0.25, 1);
      yaw += (0 - yaw) * (1 - Math.exp(-dt * 6));
      ex.eyes = pt < 1.1 ? 0.14 : 1; // 어질어질 눈 감고 있다가 번쩍
      if (pt > 0.9) say('…');
      if (pt > 1.7) { phase = 'getup'; pt = 0; chara.setState('idle'); say('영차…'); }
    } else if (phase === 'getup') {
      const k = Math.min(pt / 0.9, 1);
      ex.tilt = -Math.PI / 2 * (1 - easeOutBack(k));
      ex.lift = 0.34 * (1 - ease(Math.min(k * 1.3, 1)));
      if (pt > 0.9) {
        ex.tilt = 0; ex.lift = 0; chara.poke(0.8); pt = 0;
        if (knocked) { knocked = false; phase = 'play'; lastInput = t; say('휴… 말랑해서 안 아파!'); }
        else { phase = 'look'; say('여긴… 어디지?'); }
      }
    } else if (phase === 'look') {
      // 두리번두리번: 왼쪽 보고 → 오른쪽 보고 → 갸우뚱
      const keysT = [[0, 0, 0], [0.5, 0.85, 0], [1.3, 0.85, 0.05], [1.8, -0.85, 0], [2.6, -0.85, -0.05], [3.0, 0, 0.22], [3.9, 0, 0.22]];
      let i = 0;
      while (i < keysT.length - 2 && pt > keysT[i + 1][0]) i++;
      const [t0, y0, z0] = keysT[i], [t1, y1, z1] = keysT[i + 1];
      const k = ease(THREE.MathUtils.clamp((pt - t0) / (t1 - t0), 0, 1));
      ex.headYaw = y0 + (y1 - y0) * k;
      ex.headTilt = z0 + (z1 - z0) * k;
      yaw = ex.headYaw * 0.35; // 몸도 살짝 따라 돎
      qMark.visible = pt > 0.3;
      if (pt > 3.9) {
        phase = 'curious'; pt = 0;
        qMark.visible = false; exMark.visible = true;
        chara.poke(0.6);
        say('저기 문이 있네…?');
        reveal(env.door.position, 2.4);
        gaze(env.door.position, 2.4);
      }
    } else if (phase === 'curious') {
      ex.headTilt *= 1 - Math.min(dt * 5, 1);
      ex.headYaw *= 1 - Math.min(dt * 5, 1);
      // 문 쪽으로 몸을 돌려 쳐다봄
      yaw += wrap(angTo(gazeTarget.x, gazeTarget.z) - yaw) * (1 - Math.exp(-dt * 5));
      if (pt > 1.1) {
        exMark.visible = false; phase = 'play'; pt = 0; ticking = true;
        document.body.classList.add('can-play');
        say('상자가 흩어져 있네. 찾아보자!'); tell(stage.empty ? `기운 ${stage.need}개를 모아요. 꽝 상자도 있어요` : `기운 상자 ${stage.need}개를 찾아 깨요`);
        lastInput = t + 2.2; // 단계를 시작할 때는 직접 해 볼 틈을 3초 줌
      }
    } else if (phase === 'rest') {
      // 체력이 바닥남: 뒤로 벌렁 자빠져 반쯤 찰 때까지 쪽잠 → 일어나 기지개
      if (stretchT !== null) { if (stretch(dt)) { phase = 'play'; pt = 0; lastInput = t - 2.5; spreeAt = t + 0.5; hopV = Math.max(hopV, 1.8); chara.poke(0.8); say('잘 잤다! 다시 힘이 난다!'); } }
      else {
      if (down) { if (pt > 0.3) napLying(dt); else lieSideways(dt); } else restUp += dt / 0.3;
      if (pt > 0.25 && pt - dt <= 0.25) { sfx.thud(0.7); chara.poke(0.9); }
      const k = Math.min(pt / 0.25, 1) * (1 - Math.min(restUp, 1));
      lieFlat(k, pt > 0.25 ? k : 0);
      if (restUp >= 1) {
        standUp(); stretchT = 0;
      }
      }
    } else if (phase === 'play' && down && hopY <= 0 && !goal?.held && openAt < 0 && env.open < 1) {
      phase = 'rest'; pt = 0; restUp = 0; chara.setState('idle'); say('헥헥… 힘이 다 빠졌다…');
    } else if (phase === 'play') {
      exact = false;
      let ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      let iz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
      if (ix || iz) { lastInput = t; wish = null; if (goal) { if (goal.held) dropHeld(); goal = null; } }
      // 톡 누른 곳으로: 돌아서서 확인 → 걸어감 → 도착해서 반응
      if (goal) {
        lastInput = t;
        goal.t += dt;
        if (goal.kind === 'orb' && !orb.visible) goal = null;
        if (goal && goal.kind === 'cube' && goal.cube.broken) goal = null;
        if (goal && goal.kind === 'capsule' && goal.cap.opened) goal = null;
        if (goal && goal.kind === 'pest' && (!pests.alive(goal.pest) || goal === selfGoal && goal.stage === 'walk' && goal.t > 2.5)) goal = null;
      }
      if (goal && goal.spell) {
        const { k, T } = goal.spell;
        if (!canCast(T) || !magicOk(k)) goal = null;
        else if (inReach(T) || goal.stage === 'act') { goal = null; ix = iz = 0; cast(k, T); return; } // 끝까지 다가갔으면 닿은 것으로 봄 (바닥 밖에 뜬 소품)
      }
      if (goal) {
        const gp = goalPoint();
        const [gx, gz, stop] = gp;
        const dist = Math.hypot(gx - pos.x, gz - pos.z);
        if (goal.stage === 'look') {
          if (goal.t > 0.6) { goal.stage = dist <= stop + 0.05 ? 'act' : 'walk'; goal.t = 0; }
        } else if (goal.stage === 'walk') {
          ix = gx - pos.x; iz = gz - pos.z; exact = !!(goal.cap || goal.it || goal.ball)?.stand?.at;
          if (dist <= stop + 0.05 || goal.t > 12) { ix = iz = 0; goal.stage = 'act'; goal.t = 0; gaze({ x: gx, z: gz }, 0.4); }
        } else if (goal.stage === 'act') {
          actGoal(dt, t);
        }
      }
      // 3초 넘게 입력이 없으면 스스로 기운을 찾아감. 이미 혼자 하던 중이면 동작 하나가 끝날 때마다 3초씩 기다리지 않고 바로 이어 함
      const auto = !window.__noauto && !goal && !ix && !iz && t - lastInput > (byHand ? 3 : 0.8);
      if (auto !== autoMode) {
        autoMode = auto;
        if (auto) byHand = false;
        document.body.classList.toggle('auto', auto);
        if (auto) { const c = nearestCube(); say(!chopTool() && capsulesLeft().length ? '두리번… 쓸 만한 게 있나?' : c ? (c.seen ? `${eul(c.label)} 깨러 가 볼까?` : '두리번… 기운 상자가 어디 있지?') : env.open >= 1 ? '열린 문으로 가 보자!' : '…'); }
        else tell('바닥이나 상자를 톡 눌러 보세요');
      }
      if (auto) {
        // 모은 마법은 가끔 한 번씩. 마나가 차는 1분에 더해 10초쯤 남겨 둠 (직접 써 볼 몫). 단계에 견줘 레벨이 낮으면 체력 반을 쓴 만큼 얻는 것이 없어 쓰지 않음
        if (t > magicAt && !autoDemo.length && phase === 'play' && magicLv() >= Math.min(MAGIC_MAX, level + 1) * 0.6) { const L = MAGIC.filter((k) => inv.includes(k) && magicOk(k) && energy > 0.6 && !handMagic && fullT > 10); if (L.length) { autoDemo.push(L[Math.floor(Math.random() * L.length)]); magicAt = t + 70; } }
        // 남은 횟수가 있는 스페셜은 다 쓸 때까지 차례로 씀 (중간에 끊겨도 다시 줄 세움)
        for (const k of SPECIALS) if (inv.includes(k) && (ammo[k] ?? 0) > 0 && !autoDemo.includes(k) && !((specialWait[k] ?? 0) > t)) autoDemo.push(k);
        if ((specialWait.boots ?? 0) > t) autoDemo = autoDemo.filter((x) => x !== 'boots');
        // 망치를 찾으면 바닥 상자부터 깨고, 스프링은 공중 상자만 남았을 때 찾으러 감
        const needCap = !chopTool() || (!inv.includes('springs') && env.cubes.some((c) => !c.broken && c.float) && !env.cubes.some((c) => !c.broken && !c.float));
        // 자동 진행은 감이 좋음: 지금 꼭 필요한 도구가 든 캡슐로 먼저 감 (다른 캡슐을 다 열어 보다 시간이 모자라지 않게)
        const wish = !needCap ? [] : !inv.includes('awl') && hiddenCaps().length ? ['awl'] : !chopTool() ? ['hammer', 'homi'] : ['springs'];
        const farOf = (g, k) => Math.hypot(g.position.x - pos.x, g.position.z - pos.z) - (wish.includes(k) ? 20 : 0);
        // 스페셜 캡슐(스포츠 공·무한 배터리)은 도구가 다 있어도 열어 봄
        // 송곳이 있고 찾는 도구가 공 속에 있으면 밖의 캡슐은 두고 그 공으로. 마법서 조각 같은 스페셜은 가까운 기운 상자보다 가까울 때 들름
        const inBall = needCap && inv.includes('awl') && hiddenCaps().some((h) => wish.includes(h.kind));
        const box = needCap ? null : nearestCube(), boxFar = box ? farOf(box.g) : Infinity;
        let cap = (needCap && !inBall ? capsulesLeft().filter((c) => c.kind !== 'manadrink' && c.kind !== 'heater') : capsulesLeft().filter((c) => (c.special && !needCap && farOf(c.g) < boxFar) || (inBall && wish.includes(c.kind)) || (c.kind === 'drink' && energy < 0.6) || ((c.kind === 'manadrink' || (c.kind === 'heater' && timeLeft > LIMIT * 0.5)) && !needCap && farOf(c.g) < Math.min(boxFar, 3)))).sort((a, b2) => farOf(a.g, a.kind) - farOf(b2.g, b2.kind))[0] || null;
        // 송풍기 쓸 횟수가 남아 있으면 다 쓸 때까지 레이저로 도로 바꾸지 않음
        const fanBusy = autoDemo.includes('fan') && inv.includes('fan') && (ammo.fan ?? 0) > 0;
        // 스프링을 찾느라 송곳이 필요한 동안엔 레이저를 다시 집지 않음 (둘을 번갈아 집었다 놓으며 멈추지 않게)
        const needTool = !goal && floorItems.find((f) => !f.dropping && (f.k === 'laser' && !fanBusy && !inv.includes('laser') && !(needCap && inv.includes('awl') && hiddenCaps().length)) || !f.dropping && (f.k === 'hammer' && !inv.includes('hammer') && env.cubes.some((c) => !c.broken))
          || (f.k === 'awl' && !inv.includes('awl') && needCap && hiddenCaps().length));
        const specialBusy = SPECIALS.some((k) => inv.includes(k) && (ammo[k] ?? 0) > 0 && !((specialWait[k] ?? 0) > t));
        const backTool = !goal && !specialBusy && floorItems.find((f) => f.back && !f.dropping);
        if (backTool && !needTool) { cap = null; setGoal({ kind: 'item', it: backTool }); say(`${eul(ITEMS[backTool.k].name)} 다시 집어야지`); }
        if (needTool && !cap) { setGoal({ kind: 'item', it: needTool }); }
        const wantBalls = needCap ? hiddenCaps() : hiddenCaps().filter((h) => h.special && farOf(h.inBall.mesh) < boxFar); // 무한 배터리 공은 상자보다 가까울 때만 들름
        const capBall = !needTool && !cap && wantBalls.length && inv.includes('awl') && !goal
          ? wantBalls.map((h) => h.inBall).sort((a, b2) => farOf(a.mesh, a.cap.kind) - farOf(b2.mesh, b2.cap.kind))[0] : null;
        const c = cap || capBall ? null : nearestCube();
        const rush = timeLeft < LIMIT * 0.5; // 시간이 반 아래면 곁눈질(가까운 공 콕, 온풍기) 없이 기운 상자로만
        const nearPop = !rush && !capBall && !goal && inv.includes('awl') && t > awlNearT + (guard > 0.5 ? 0 : 6) ? env.balls.filter((o) => !o.held && !o.falling && !o.pour)
          .map((o) => ({ o, d: Math.hypot(o.mesh.position.x - pos.x, o.mesh.position.z - pos.z) - o.r })).filter((x) => x.d < 0.6).sort((a, b2) => a.d - b2.d)[0]?.o : null;
        if (!goal && inv.includes('drink') && energy < 0.7) startUse('drink');
        else if (!goal && inv.includes('manadrink') && !handMagic && mana < 30 && MAGIC.some((m) => inv.includes(m) && !coolLeft(m))) startUse('manadrink');
        else if (nearPop) {
          // 송곳을 들고 있으면 오뚝이 공만이 아니라 가까이 있는 공은 다 콕 (가는 길도 트임. 방어력이 반 아래면 몸을 사려 뜸하게)
          awlNearT = t + 5; equip('awl'); awlTarget = nearPop; startUse('awl');
        } else if (capBall) {
          equip('awl'); awlSpree = 0;
          setGoal({ kind: 'ball', ball: capBall });
          say(capBall.said ? '그 오뚝이 공! 송곳으로 터뜨려 보자' : '저 큰 공… 속에 뭔가 든 것 같아! 송곳으로 콕');
          capBall.said = true;
        } else if (autoDemo.length && !goal) {
          // 새로 얻은 도구를 한 번 써 보기
          const k = autoDemo.shift();
          if (k === 'gun') { if (inv.includes('gun')) startUse('gun'); }
          else if (k === 'fan') {
            // 빈 공이 가장 많은 쪽을 보고 휘잉
            if (inv.includes('fan') && (ammo.fan ?? 0) > 0) { yaw = bestFanYaw(); equip('fan'); startUse('fan'); }
          } else if (k === 'awl') {
            const near = env.balls.slice().sort((a, b2) => a.mesh.position.distanceTo(pos) - b2.mesh.position.distanceTo(pos))[0];
            equip(k);
            if (near) setGoal({ kind: 'ball', ball: near });
          } else if (k === 'heater') {
            // 가까운 눈사람이나 얼음을 한 번 녹여 봄
            const near = snowLeft().filter((m) => m.position.distanceTo(pos) < 3.5).sort((a, b2) => a.position.distanceTo(pos) - b2.position.distanceTo(pos))[0];
            if (near && inv.includes('heater')) { equip('heater'); setGoal({ kind: 'prop', obj: near }); }
          } else startUse(k);
        } else if (!goal && inv.includes('laser') && (ammo.laser ?? 0) > 0 && filled.length < stage.need && pickLaserTarget(true)) {
          startUse('laser');
        } else if (!goal && inv.includes('bow') && (ammo.bow ?? 0) > 0 && filled.length < stage.need && pickBowTarget()?.cube) {
          startUse('bow');
        } else if (cap) {
          const at = standAt(cap, cap.g.position, 0.45), to = at || cap.g.position; // 장식물 사이에 끼었으면 닿을 수 있는 자리로 가서 팔을 뻗음
          ix = to.x - pos.x; iz = to.z - pos.z; exact = !!at;
          if (at && Math.hypot(ix, iz) < 0.17) { ix = iz = 0; startOpen(cap); }
          // 가는 길에 있는 상자는 옆으로 비켜 감
          { const L = Math.hypot(ix, iz) || 1, ux = ix / L, uz = iz / L;
            for (const c2 of env.cubes) {
              if (c2.broken || c2.float) continue;
              const rx = c2.g.position.x - pos.x, rz = c2.g.position.z - pos.z;
              const along = rx * ux + rz * uz, side = rx * -uz + rz * ux;
              if (along > 0 && along < Math.min(L, 1.4) && Math.abs(side) < 0.75) {
                const k = (0.75 - Math.abs(side)) * 2.2 * (side >= 0 ? -1 : 1);
                ix += -uz * k * L; iz += ux * k * L;
              }
            } }
        } else if (c) {
          const dx = c.g.position.x - pos.x, dz = c.g.position.z - pos.z;
          ix = dx; iz = dz; // 정규화는 아래에서
          if (!c.seen && Math.hypot(dx, dz) < 2.2) { c.seen = true; say(c.sky ? '저기 반짝이는 공이 떠 있어! 속에 뭔가 있다' : `저기 ${c.label}다!`); exMark.visible = true; setTimeout(() => (exMark.visible = false), 900); }
        } else if (env.open >= 1) {
          // 문 정면 앞에 먼저 선 다음 똑바로 들어감
          const dp = env.door.position, toC = new THREE.Vector3(-dp.x, 0, -dp.z).normalize();
          const fx2 = dp.x + toC.x * 1.3, fz2 = dp.z + toC.z * 1.3;
          if (!reachedFront && Math.hypot(fx2 - pos.x, fz2 - pos.z) < 0.3) reachedFront = true;
          if (reachedFront) { ix = dp.x - pos.x; iz = dp.z - pos.z; }
          else { ix = fx2 - pos.x; iz = fz2 - pos.z; }
        } else {
          // 기운이 아직 없으면 천천히 서성임
          ix = Math.sin(t * 0.37) * 0.4; iz = Math.cos(t * 0.29) * 0.4;
          if (Math.hypot(pos.x, pos.z) > 3) { ix = -pos.x; iz = -pos.z; }
        }
      }
      // 혼자 다닐 때는 방해꾼을 피함: 밤송이는 돌아가거나 도구로 깨고, 위험한 동그라미에서는 먼저 빠져나옴
      if (auto && goal) selfGoal = goal;
      const alone = auto || (goal && goal === selfGoal && goal.stage === 'walk');
      if (alone) {
        const near = auto && !goal && t > pestHitAt && chopTool() && phase === 'play' ? pests.burs().find((o) => Math.hypot(o.mesh.position.x - pos.x, o.mesh.position.z - pos.z) < 1.1) : null;
        if (near) { pestHitAt = t + 15; setGoal({ kind: 'pest', pest: near }); byHand = false; goal.stage = 'walk'; selfGoal = goal; ix = iz = 0; }
        else if (phase === 'play') { [ix, iz] = pests.steer(ix, iz); const out = pests.dodge(); if (out) [ix, iz] = out; }
      }
      // 앞길에 장식물이 있으면 미리 옆으로 비켜 돌아감 (부딪혀 멈추지 않게)
      // 장식물 사이 구석에 10초 넘게 갇히면 (바람이나 방해꾼에 밀려 들어감) 폴짝폴짝 넘어서 가운데로 나옴
      if (Math.hypot(ix, iz) > 0.05 && (goal || autoMode)) {
        if (Math.hypot(pos.x - wedgeX, pos.z - wedgeZ) > 0.9) { wedgeX = pos.x; wedgeZ = pos.z; wedgeT = 0; }
        else if ((wedgeT += dt) > 3.5 && (auto || goal === selfGoal) && goal?.kind !== 'prop' && chopTool() && blockedBy()) { wedgeT = 0; goal = null; setGoal({ kind: 'prop', obj: blockedBy() }); byHand = false; goal.stage = 'act'; goal.tool = chopTool(); selfGoal = goal; ix = iz = 0; say('여기가 막혔네. 부수고 가자!'); }
        else if (wedgeT > 10) { wedgeT = 0; ghostUntil = t + 1.8; say('끼였다! 폴짝 넘어가자!'); }
        if (t < ghostUntil) { ix = -pos.x; iz = -pos.z; if (hopY <= 0) hopV = Math.max(hopV, 3.2); }
      }
      if (Math.hypot(ix, iz) > 0.05 && pos.y < 1 && t >= ghostUntil) {
        const L = Math.hypot(ix, iz), ux = ix / L, uz = iz / L;
        for (const m of solidProps()) {
          const cr = propCol(m).r + 0.4;
          const rx = m.position.x - pos.x, rz = m.position.z - pos.z;
          const along = rx * ux + rz * uz, side = rx * -uz + rz * ux;
          if (along > -0.1 && along < Math.min(exact ? L : L + cr, 1.8) && Math.abs(side) < cr) {
            let dir = side >= 0 ? -1 : 1, near = Math.abs(side);
            // 그쪽으로 돌면 바닥 끝에 막히는 장식물은 반대쪽(안쪽)으로 크게 돌아감
            if (Math.hypot(m.position.x - uz * dir * cr, m.position.z + ux * dir * cr) > FLOOR_R - 0.5) { dir = -dir; near = -near; }
            const k = (cr - near) / cr * 1.6 * dir;
            ix += -uz * k * L; iz += ux * k * L;
          }
        }
      }
      // 걷는데도 2초 동안 제자리면 끼인 것: 잠깐 가운데 쪽으로 비스듬히 빠져나옴 (막힐 때마다 방향을 번갈아)
      if (Math.hypot(ix, iz) > 0.05 && (goal || autoMode)) {
        if (t < unstickUntil) {
          const a = Math.atan2(-pos.x, -pos.z) + unstickSide * 0.7;
          ix = Math.sin(a); iz = Math.cos(a);
        } else if (Math.hypot(pos.x - stuckX, pos.z - stuckZ) > 0.3) { stuckX = pos.x; stuckZ = pos.z; stuckT = 0; }
        else if ((stuckT += dt) > 2) { stuckT = 0; unstickSide = -unstickSide; unstickUntil = t + 1.2; }
      } else stuckT = 0;
      const moving = Math.hypot(ix, iz) > 0.05;
      const gazing = t < gazeUntil;
      if (gazing && !moving) {
        // 서 있으면 몸을 돌려 바라봄
        yaw += wrap(angTo(gazeTarget.x, gazeTarget.z) - yaw) * (1 - Math.exp(-dt * 5));
        ex.headYaw *= 1 - Math.min(dt * 6, 1);
      } else if (gazing) {
        // 걷는 중이면 고개만 돌려 바라봄
        const want = THREE.MathUtils.clamp(wrap(angTo(gazeTarget.x, gazeTarget.z) - yaw), -1.0, 1.0);
        ex.headYaw += (want - ex.headYaw) * (1 - Math.exp(-dt * 6));
      } else ex.headYaw *= 1 - Math.min(dt * 6, 1);
      ex.headTilt *= 1 - Math.min(dt * 6, 1);
      if (moving) {
        const len = Math.hypot(ix, iz);
        const target = Math.atan2(ix, iz); // 정면(+Z)이 0
        let d = target - yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        yaw += d * (1 - Math.exp(-dt * 10));
        const facing = Math.cos(d) > 0.3 ? 1 : 0.35; // 돌아서는 중엔 천천히
        // 공이 빽빽한 곳에선 허우적허우적 헤치며 나아감 (조금 느려짐)
        let crowd = 0;
        for (const b of env.balls) { if (b.held || b.falling || b.ice > 0) continue; const dd = Math.hypot(b.mesh.position.x - pos.x, b.mesh.position.z - pos.z); if (dd < b.r + 0.55) crowd++; }
        flail += ((crowd >= 2 ? Math.min(1, (crowd - 1) / 3) : 0) - flail) * (1 - Math.exp(-dt * 6));
        const speed = (climate.walk ?? 1) * (goal ? 1.3 : autoMode ? 1.25 : 1.4) * facing * (1 - 0.28 * flail);
        pos.x += (ix / len) * speed * dt;
        pos.z += (iz / len) * speed * dt;
        const r = Math.hypot(pos.x, pos.z), maxR = FLOOR_R - 0.5;
        if (r > maxR && !(autoMode || goal) && edgeOut(ix / len * speed, iz / len * speed)) return; // 직접 걸어서 끝을 넘으면 떨어짐 (자동 진행은 끝에서 멈춤)
        if (r > maxR) { pos.x *= maxR / r; pos.z *= maxR / r; }
        if (chara.state.name !== 'walk') chara.setState('walk');
      } else { flail *= 1 - Math.min(dt * 6, 1); if (chara.state.name !== 'idle') chara.setState('idle'); }
      if (flail > 0.02 || flailOn) {
        // 두 팔을 번갈아 휘저으며 공을 헤침, 몸도 좌우로 흔들
        flailOn = flail > 0.02;
        const w = clock * 13;
        ex.armL = flail * (1.5 + Math.sin(w) * 0.9); ex.armR = flail * (1.5 + Math.sin(w + Math.PI) * 0.9);
        ex.fwdL = flail * (0.6 + Math.cos(w) * 0.5); ex.fwdR = flail * (0.6 - Math.cos(w) * 0.5);
        ex.tilt = flail * Math.sin(w * 0.5) * 0.08;
        if (flail > 0.6 && clock - flailSaid > 9) { flailSaid = clock; say(['으앗, 공이 너무 많아!', '허우적허우적…', '헤엄치는 것 같아!', '비켜 줘~ 공들아!'][Math.floor(Math.random() * 4)]); }
        if (!flailOn) { ex.armL = ex.armR = 0; ex.fwdL = ex.fwdR = 0; ex.tilt = 0; }
      }
      // 열린 문에 닿으면 다음 공간으로
      const dpos = env.door.position;
      const inFront = (pos.x - dpos.x) * -dpos.x + (pos.z - dpos.z) * -dpos.z > 0; // 문 앞쪽(가운데 쪽)에 있을 때만
      if (env.open >= 1 && inFront && Math.hypot(dpos.x - pos.x, dpos.z - pos.z) < 0.75) {
        phase = 'enter'; pt = 0;
        chara.setState('walk');
        sfx.enter();
        say('들어가 보자!');
        fadeEl.classList.add('on');
        if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
      }
      if (spreeDone > 0 && t > spreeDone) { spreeDone = -1; say('후아… 신났다!'); chara.poke(0.8); hopV = Math.max(hopV, 3); }
      // 송곳을 얻으면 가까운 공을 4~5개 연달아 찾아가 터뜨림
      if (awlSpree > 0) {
        if (equipped !== 'awl') awlSpree = 0; // 다른 도구로 바꾸면 그만
        else if (!goal && t > spreeAt) {
          const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
          const pick = env.balls.filter((b) => !b.held).map((b) => {
            const dx = b.mesh.position.x - pos.x, dz = b.mesh.position.z - pos.z, d = Math.hypot(dx, dz);
            return { b, score: d - (dx * fx_ + dz * fz_) / (d || 1) * 0.4 - (b.cap ? 2.5 : 0) }; // 앞쪽 공, 그리고 덜그럭거리는 공을 더 좋아함
          }).sort((a, b) => a.score - b.score)[0];
          if (pick) { setGoal({ kind: 'ball', ball: pick.b }); spreeTarget = pick.b; if (spreeN === 0) say('송곳이다! 공을 터뜨려 보자!'); else say(['다음!', '저것도!', '또 있다!', '하나 더!'][Math.floor(Math.random() * 4)]); }
          else awlSpree = 0;
        }
      }
      // 기운 상자에 부딪히면 막히고, 닿은 채로 있으면 깨기 시작
      for (const c of env.cubes) {
        if (c.broken) continue;
        if (c.float) {
          // 공중 상자: 밑으로 지나갈 수 있고, 바로 밑에서만 시도
          const d2 = Math.hypot(pos.x - c.g.position.x, pos.z - c.g.position.z);
          if (d2 < 0.45 && phase === 'play' && ((goal && goal.kind === 'cube' && goal.cube === c) || (autoMode && !goal && nearestCube() === c))) startBreak(c);
          continue;
        }
        const dx = pos.x - c.g.position.x, dz = pos.z - c.g.position.z, d = Math.hypot(dx, dz), min = 0.52;
        if (d < min && d > 1e-4) { pos.x = c.g.position.x + (dx / d) * min; pos.z = c.g.position.z + (dz / d) * min; }
        const sameTry = !chopTool() && c.tried === (inv.includes('awl') ? 'awl' : 'hand');
        const tappedThis = goal && goal.kind === 'cube' && goal.cube === c;
        if (d < min + 0.06 && phase === 'play' && (tappedThis || (!goal && !sameTry))) startBreak(c);
      }
      // 가챠 캡슐에 닿으면 열기
      for (const c of env.capsules) {
        if (c.opened || c.inBall) continue; // 공 속 캡슐은 공을 터뜨려야 나옴 (원래 자리에 닿아도 열리지 않게)
        if (c.away || c.falling) continue;
        const dx = pos.x - c.g.position.x, dz = pos.z - c.g.position.z, d = Math.hypot(dx, dz), min = 0.42;
        if (d < min && d > 1e-4) {
          // 다른 곳으로 가는 길이면 몸으로 조금씩 밀고 감
          const k = 0.45 * heft() * (min - d) / d; c.g.position.x -= dx * k; c.g.position.z -= dz * k;
          const ex_ = pos.x - c.g.position.x, ez_ = pos.z - c.g.position.z, e = Math.hypot(ex_, ez_) || 1;
          pos.x = c.g.position.x + ex_ / e * min; pos.z = c.g.position.z + ez_ / e * min;
        }
        if (d < min + 0.06 && phase === 'play' && (!goal || goal.kind === 'capsule') && !(autoMode && c.kind === 'heater' && (!chopTool() || timeLeft < LIMIT * 0.5))) startOpen(c); // 자동 진행은 망치부터 찾음 (온풍기는 급하지 않음)
      }
      // 장식물: 통과하지 않고 비켜 감 (밀려난 만큼 옆으로 미끄러지며 돌아감)
      if (pos.y < 2) pushFromProps(pos, 0.3, pos.y);
      // 상자를 다 깨서 나온 기운으로 효과 시작
      if (fxPending) {
        beginSwirl(false);
        if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
      } else if (spill && phase === 'play') { phase = 'spill'; } // 끊긴 기운 연출은 이어서
      else if (spillQueue.length && phase === 'play' && !spill) takeSpill(spillQueue.shift());
      // 안전장치: 문 위 칸을 채울 기운이 모자라면 하늘에서 새 기운 상자가 내려옴
      rescueCheck -= dt;
      if (rescueCheck <= 0 && phase === 'play' && env.open < 1) {
        rescueCheck = 1;
        const supply = filled.length + (fxPending ? 1 : 0) + (spill ? 1 : 0) + spillQueue.length + env.cubes.filter((c) => !c.broken && !c.empty && !c.sky && !c.prize).length;
        if (supply < stage.need) {
          const c = buildCube(Math.random, 0, order[Math.min(filled.length + spillQueue.length, order.length - 1)], false, false, null);
          c.fallY = 7; c.seen = true;
          say('어? 하늘에서 기운 상자가 내려온다!');
        }
      }
    } else if (phase === 'energy') {
      // 0~0.6 퍼짐 → 0.6~3.4 회오리로 감아 띄움 → 3.4~3.9 사라짐
      const spread = Math.min(pt / 0.6, 1);
      const rise = aloft ? 1 : ease(THREE.MathUtils.clamp((pt - 0.6) / 2.2, 0, 1));
      const fade = 1 - THREE.MathUtils.clamp((pt - swirlEnd) / 0.5, 0, 1);
      if (pt > 0.5) exMark.visible = false;
      if (pt > 0.6 && chara.state.name !== 'fall') { chara.setState('fall'); say(fx.cry); }
      if (pt > 0.5 && fxSound === 0) { fxSound = 1; sfx.swirl(fx.shape, (swirlEnd - 0.5) / speed); }
      if (pt > swirlEnd - 0.05 && fxSound === 1) { fxSound = 2; sfx.fade(fx.shape); }
      const y = fx.lift * rise + (rise > 0.99 ? Math.sin(t * 5) * 0.04 : 0);
      pos.y = aloft ? pos.y + (y - pos.y) * (1 - Math.exp(-dt * 3)) : y; // 이어질 때는 다음 기운의 높이로 부드럽게
      // 회오리가 끝나 갈 때 다음 뭉치가 떠 있는 몰랑이에게 출발
      if (pt > swirlEnd - NEXT_LEAD) {
        if (!spill && !fxPending && spillQueue.length) spill = spillQueue.shift();
        if (spill) { if (fade < 0.5 && spill.mode === 'go') yaw += wrap(angTo(spill.c.x, spill.c.z) - yaw) * (1 - Math.exp(-dt * 6)); receive(spill); }
      }
      yaw += fx.spin * dt * (0.5 + rise * 7) * fade;
      ex.drape = 1 - rise * 0.6; // 바람에 체인이 살짝 들림

      burst.visible = spread < 1 || pt < 0.9;
      burst.scale.setScalar(0.2 + spread * 1.6);
      burst.material.opacity = 0.9 * (1 - spread);
      burst.position.set(pos.x, 0.01, pos.z);

      swirlPts.visible = true;
      fx.pointMat.opacity = fade;
      const arr = swirlGeo.attributes.position.array;
      for (let i = 0; i < SW; i++) {
        const sd = seeds[i];
        const a = sd.a + fx.spin * pt * fx.swirl * sd.sp;
        const out = spread * sd.r * (1 - rise * 0.45); // 퍼졌다가 조여 감음
        const h = (sd.h * (0.3 + rise * (fx.lift + 1.4)) + pt * 0.6 * sd.sp * rise) % (0.3 + rise * (fx.lift + 1.4));
        arr[i * 3] = pos.x + Math.cos(a) * out * (0.6 + h * 0.18);
        arr[i * 3 + 1] = 0.05 + h;
        arr[i * 3 + 2] = pos.z + Math.sin(a) * out * (0.6 + h * 0.18);
      }
      swirlGeo.attributes.position.needsUpdate = true;
      tornado.visible = rise > 0.01 && fade > 0.01;
      tornado.position.set(pos.x, 1.6, pos.z);
      tornado.material.opacity = 0.12 * Math.min(rise * 3, 1) * fade;
      // Blender 회오리: 바닥에서부터 자라 오르며 빠르게 돌고, 숨 쉬듯 커졌다 줄었다
      const on = pt > 0.35 && fade > 0.01;
      vortex.visible = on;
      if (on) {
        const g = ease(THREE.MathUtils.clamp((pt - 0.35) / 0.9, 0, 1));
        vU.uGrow.value = g * 1.15;
        vU.uTime.value += dt * (1 + rise * 1.5);
        vU.uOpacity.value = Math.min((pt - 0.35) * 4, 1) * fade;
        vortex.position.set(pos.x, 0.02, pos.z);
        vortex.rotation.y -= Math.sign(fx.spin || 1) * dt * (3 + rise * 6) * Math.min(Math.abs(fx.spin), 1.6);
        const pulse = 1 + Math.sin(pt * 9) * 0.05, burstOut = 1 + (1 - fade) * 0.6;
        const sc = (0.75 + 0.35 * g) * pulse * (0.8 + fx.lift * 0.15);
        vortex.scale.set(sc * burstOut, (0.6 + 0.5 * g + fx.lift * 0.12) * (1 + (1 - fade) * 0.4), sc * burstOut);
        vShake = 0.035 * rise * fade; // 화면도 살짝 떨림
        if (fx.storm && pt > 0.5 && fade > 0.3) stormStep(dt, Math.max(rise, 0.4));
        if (fx.gale && pt > 0.4 && fade > 0.25) galeStep(dt, Math.max(rise, 0.4), fx.color);
        nature.step(fx, dt, pt, Math.min((pt - 0.35) * 3, 1) * fade, pos);
      } else vShake = 0;
      stripeTex.offset.x -= fx.spin * dt * 1.6;
      if (pt > swirlEnd + 0.5) {
        swirlPts.visible = tornado.visible = burst.visible = false;
        vortex.visible = false; vShake = 0; nature.end();
        if (fxPending) { fillHole(); beginSwirl(true); }
        else if (!energyComing()) { phase = 'drop'; pt = 0; vy = 0; say('…어?'); }
      }
    } else if (phase === 'pressed') {
      // 누르는 쪽(화면)을 바라보며 꾹 눌림 → 오래 누르면 뒤로 밀려남
      const face = Math.atan2(-pushDir.x, -pushDir.z);
      yaw += wrap(face - yaw) * (1 - Math.exp(-dt * 6));
      ex.headYaw *= 1 - Math.min(dt * 6, 1);
      ex.headTilt *= 1 - Math.min(dt * 6, 1);
      const k6 = 1 - Math.exp(-dt * 8);
      if (pressing && pressPart !== 'body') {
        // 부위마다 다른 반응 (오래 눌러도 넘어지지 않음)
        const P = pressPart;
        if (P === 'head') {
          ex.headPress = 0.5 + Math.sin(pt * 9) * 0.5; // 쓰담쓰담
          ex.smile = 1; ex.headTilt = Math.sin(pt * 4.5) * 0.12;
          if (pt > 1.6 && pt - dt <= 1.6) { say('기분 좋아~ 더 쓰다듬어 줘'); sfx.part('head'); }
        } else if (P === 'cheek') {
          ex.blush += (1 - ex.blush) * k6; ex.smile = 1;
          ex.headTilt += (0.25 - ex.headTilt) * k6;
          if (pt > 1.2) { ex.headYaw += (0.7 - ex.headYaw) * k6; if (pt - dt <= 1.2) say('부, 부끄러워…'); }
        } else if (P === 'tummy') {
          ex.press = 0.35 + Math.sin(pt * 18) * 0.12; ex.smile = 1;
          ex.headTilt = Math.sin(pt * 14) * 0.15; // 깔깔 몸을 비틂
          if (pt % 0.45 < dt) sfx.part('tummy');
          if (pt > 1.4 && pt - dt <= 1.4) say('하하하! 그만그만~');
        } else if (P === 'armL') {
          ex.armL += (2.1 + Math.sin(pt * 12) * 0.35 - ex.armL) * k6; // 손 흔들기
          ex.headTilt += (0.12 - ex.headTilt) * k6; ex.smile = 1;
        } else if (P === 'armR') {
          ex.armR += (2.5 - ex.armR) * (1 - Math.exp(-dt * 14)); // 손 번쩍
          if (pt > 0.25 && pt - dt <= 0.25) { chara.poke(0.4); }
          ex.smile = 1;
        } else if (P === 'leg') {
          // 콩콩 뛰기 (누르고 있으면 계속)
          if (hopY <= 0 && hopV <= 0 && pt > 0.1) { hopV = 2.6; sfx.part('leg'); chara.poke(0.6); }
          ex.kickL = Math.sin(pt * 9) * 0.5; ex.kickR = -Math.sin(pt * 9) * 0.5;
          ex.eyes = 0.6;
        } else if (P === 'key') {
          // 고리를 잡혀 대롱대롱 들림
          ex.lift += (0.45 - ex.lift) * (1 - Math.exp(-dt * 5));
          ex.drape += (0 - ex.drape) * k6;
          ex.tilt = Math.sin(pt * 3.2) * 0.18;
          ex.kickL = Math.sin(pt * 6) * 0.35; ex.kickR = -Math.sin(pt * 6) * 0.35;
          if (pt % 1.0 < dt) sfx.part('key');
        } else if (P === 'tag') {
          ex.headYaw = Math.sin(pt * 14) * 0.45 * Math.max(0, 1 - pt * 0.4) + Math.sin(pt * 14) * 0.15; // 도리도리
          ex.eyes = 0.5;
          if (pt > 1.5 && pt - dt <= 1.5) { say('진짜 안 돼~!'); sfx.part('tag'); }
        }
      } else if (!pressing && pressPart !== 'body') {
        // 손을 떼면 부위별 마무리
        const P = pressPart;
        if (P === 'key') { chara.poke(1.6); sfx.thud(0.7); say('툭! 내려놔 줘서 고마워'); }
        else if (P === 'head') say('헤헤…');
        else if (P === 'cheek') say('…볼 빨개졌잖아');
        else if (P === 'armR') { chara.poke(0.6); say('짝!'); }
        else if (P === 'tag') say('휴, 다행이다');
        else if (P === 'leg') say('콩!');
        else if (P === 'tummy') say('헥헥… 간지러웠어');
        else if (P === 'armL') say('또 놀자~');
        ex.press = 0; ex.eyes = 1;
        phase = 'play'; pt = 0;
        lastInput = t;
      } else if (pressing) {
        ex.press += (1 - ex.press) * (1 - Math.exp(-dt * 9));
        ex.eyes = 0.2; // 질끈
        if (pt > 0.55) {
          const k = Math.min((pt - 0.55) / 0.9, 1);
          pos.addScaledVector(pushDir, (0.35 + k * 0.9) * dt);
          if (edgeOut(pushDir.x, pushDir.z)) return;
          ex.tilt = -0.32 * k + Math.sin(pt * 22) * 0.02 * k; // 뒤로 기우뚱 버팀
          if (pt - dt <= 0.55) say('으으… 밀린다!');
        }
        if (pt > 1.5) {
          // 버티다가 꽈당
          phase = 'knock'; pt = 0; knocked = true; hurt(TIRE.knock);
          sfx.thud(1); shockwave(0.8);
          chara.poke(1.6);
          chara.setState('lie');
          say('꽈당!');
        }
      } else {
        // 몸통에서 손을 떼면 말랑하게 원래대로
        ex.press = 0; ex.eyes = 1;
        ex.tilt *= 0.5;
        chara.poke(1.4);
        phase = 'play'; pt = 0;
        say('뽀잉!');
        lastInput = t;
      }
    } else if (phase === 'knock') {
      // 뒤로 벌러덩
      ex.press += (0 - ex.press) * (1 - Math.exp(-dt * 8));
      const k = Math.min(pt / 0.35, 1);
      ex.tilt = -0.32 + (-Math.PI / 2 + 0.32) * easeOutBack(k);
      ex.lift = 0.34 * Math.min(pt / 0.25, 1);
      ex.eyes = pt < 1.0 ? 0.14 : 1;
      if (pt > 0.25) pos.addScaledVector(pushDir, dt * 0.4 * Math.max(0, 1 - pt));
      if (pt > 0.8 && pt - dt <= 0.8) say('…어질어질');
      if (pt > 1.5) { ex.press = 0; phase = 'getup'; pt = 0; chara.setState('idle'); say('영차…'); }
    } else if (phase === 'breakCube') {
      const c = breaking, cp = c.g.position;
      yaw += wrap(angTo(cp.x, cp.z) - yaw) * (1 - Math.exp(-dt * 8));
      ex.headYaw *= 1 - Math.min(dt * 6, 1);
      // 망치가 상자 위에 떨어지도록 반 걸음 물러섬
      { const dx = pos.x - cp.x, dz = pos.z - cp.z, d = Math.hypot(dx, dz) || 1;
        if (d < 0.6) { const m = Math.min(0.6 - d, dt * 1.5); pos.x += dx / d * m; pos.z += dz / d * m; } }
      // 망치를 번쩍 들었다가 쾅! 세 번 때려야 쨍그랑 (레이저보다 확실히 힘들게)
      const homi = breakWith === 'homi';
      // 호미는 다섯 번 콕콕 (찍을 때마다 금이 늘어남)
      // 깨질 때까지 때림: 횟수는 상자 방어력과 몰랑이 공격력에 따라 달라짐
      const first = homi ? 0.6 : 0.75, gap = homi ? 0.6 : 0.8, near = Math.max(0, Math.floor((pt - first) / gap));
      for (let i = near; i <= near + 1; i++) {
        const hit = first + gap * i;
        if (!c.broken || pt < c.brokeAt + 0.36) hammerPose(dt, pt, hit);
        if (pt > hit && pt - dt <= hit && !c.broken) {
          tire(homi ? TIRE.homi : TIRE.swing);
          c.hp = damage(c, homi ? ATK.homi : ATK.hammer) ? 0 : 1; c.shake = 1; chara.poke(0.5);
          if (homi) addCracks(c, Math.min(3 + i, 7));
          if (c.hp > 0) {
            if (homi) { sfx.bonk(0.7, 0.06); sfx.crackle && sfx.crackle(0.4); say(['콕!', '콕! 금이 갔다', '콕! 쩍…', '콕!! 쩌저적…'][Math.min(i, 3)]); }
            else { sfx.bonk(1, 0.1); sfx.thud(0.4); say(i === 0 ? '쾅!' : hpOf(c) <= ATK.hammer * power() ? '쾅!! 금이 갔다… 한 번 더!' : '쾅! 단단하다…'); }
            c.rim.material.opacity = 1; c.glass.material.opacity = 0.8;
          }
          else { shatter(c); c.halo.visible = true; sfx.part('key'); sfx.thud(0.7); say(homi ? '와르르! 호미로 해냈다!' : '쨍그랑!'); }
        }
      }
      if (c.broken && c.brokeAt == null) c.brokeAt = pt;
      if (c.broken && pt > c.brokeAt + 0.7) { // 다 깨지면 바로 다음으로
        ex.tilt = 0; ex.fwdL = ex.fwdR = 0;
        breaking = null; phase = 'play'; pt = 0;
        exMark.visible = false;
        if (c.broken) gotCube(c);
      }
    } else if (phase === 'spill') {
      if (spill) spillStep(dt, t); else phase = 'play';
    } else if (phase === 'scared') {
      // 깜짝! 뒤로 펄쩍 물러남 → 정신 차리고 한마디
      const sc = scare, dx = pos.x - sc.x, dz = pos.z - sc.z, d = Math.hypot(dx, dz) || 1;
      yaw += wrap(angTo(sc.x, sc.z) - yaw) * (1 - Math.exp(-dt * 10));
      const snake = sc.kind === 'snake';
      if (sc.kind === 'water' && !sc.wet) {
        // 멀리서 구경: 깜짝 놀라 몸을 뒤로 젖혔다가, 안 젖어서 다행
        yaw += wrap(angTo(sc.x, sc.z) - yaw) * (1 - Math.exp(-dt * 8));
        const k = pt < 0.3 ? pt / 0.3 : Math.max(0, 1 - (pt - 1.4) / 0.4);
        ex.eyes = 1 + 0.4 * k; ex.tilt = -0.15 * k; ex.armL = ex.armR = 0.8 * k; ex.headTilt = 0.1 * k;
        if (pt > 1.2 && pt - dt <= 1.2) say(['휴, 안 맞았다! 물벼락 상자였네… 꽝!', '멀리서 깨길 잘했다! 물만 잔뜩, 꽝이야', '저기 서 있었으면 흠뻑 젖을 뻔! 꽝!'][Math.floor(Math.random() * 3)]);
        if (pt > 2.2) { ex.eyes = 1; ex.tilt = 0; ex.headTilt = 0; ex.armL = ex.armR = 0; scare = null; phase = 'play'; pt = 0; lastInput = t - 1.0; }
      } else if (sc.kind === 'water') {
        // 흠뻑 젖음: 머리 감싸고 움츠림 → 멍… → 부르르르 털기
        const ws = surprises.find((q) => q.kind === 'water');
        if (pt < 1.4) { const k = Math.min(pt / 0.2, 1); ex.armL = ex.armR = 2.4 * k; ex.fwdL = ex.fwdR = 0.9 * k; ex.press = 0.22 * k; ex.eyes = 0.12; ex.headTilt = 0.15 * k; if (pt < 1.2) chara.poke(0.08); }
        else if (pt < 2.0) { const k = Math.max(0, 1 - (pt - 1.4) / 0.2); ex.armL = ex.armR = 2.4 * k + 0.15; ex.fwdL = ex.fwdR = 0.9 * k; ex.press = 0.22 * k; ex.eyes = 0.6; ex.headTilt = -0.1;
          if (pt > 1.5 && pt - dt <= 1.5) say('…흠뻑 젖었다');
        } else if (pt < 2.9) {
          // 부르르르: 몸 전체를 좌우로 빠르게 비틀며 물을 털어냄
          const u = pt - 2.0, k = Math.sin(Math.min(u / 0.9, 1) * Math.PI);
          ex.headYaw = Math.sin(u * 48) * 0.45 * k; ex.tilt = Math.sin(u * 48 + 1) * 0.12 * k; ex.armL = 0.7 + Math.sin(u * 48) * 0.5 * k; ex.armR = 0.7 - Math.sin(u * 48) * 0.5 * k; ex.fwdL = ex.fwdR = 0; ex.press = 0; ex.eyes = 0.15;
          if (u < dt) { sfx.shakeOff(); say('부르르르르—!'); }
          if (ws && Math.floor(u / 0.15) !== Math.floor((u - dt) / 0.15)) ws.wring = true;
        } else {
          ex.headYaw = 0; ex.tilt = 0; ex.armL = ex.armR = 0; ex.eyes = 1;
          if (pt - dt <= 2.9) say(['휴… 물만 잔뜩, 꽝이다!', '시원하긴 하네… 꽝!', '에취! 물벼락 상자였어. 꽝!'][Math.floor(Math.random() * 3)]);
        }
        if (pt > 3.6) { ex.eyes = 1; ex.tilt = 0; ex.headTilt = 0; ex.headYaw = 0; ex.press = 0; ex.fwdL = ex.fwdR = 0; scare = null; phase = 'play'; pt = 0; lastInput = t - 1.0; }
      } else {
      if (pt < 0.55) {
        const sp = (snake ? 3.2 : 1.4) * (1 - pt / 0.55);
        pos.x += dx / d * sp * dt; pos.z += dz / d * sp * dt;
        if (edgeOut(dx / d * sp, dz / d * sp)) return;
      }
      if (snake) {
        const k = pt < 1.4 ? 1 : Math.max(0, 1 - (pt - 1.4) / 0.5);
        ex.armL = ex.armR = 2.5 * k + Math.sin(pt * 30) * 0.15 * k; ex.fwdL = ex.fwdR = 0.6 * k;
        ex.eyes = 1 + 0.5 * k; ex.tilt = -0.25 * k; ex.headTilt = 0.25 * k;
        if (pt < 1.2) chara.poke(0.15);
        if (pt > 1.5 && pt - dt <= 1.5) say(['…뭐야, 장난감 뱀이잖아! 꽝이네', '휴… 심장 떨어지는 줄! 꽝이다', '깜짝이야… 스프링 뱀이었어'][Math.floor(Math.random() * 3)]);
      } else {
        const k = pt < 1.2 ? 1 : Math.max(0, 1 - (pt - 1.2) / 0.5);
        ex.eyes = pt < 0.9 ? 0.15 : 1; ex.headTilt = 0.4 * k; ex.armL = 1.1 * k + Math.sin(pt * 16) * 0.4 * k; ex.armR = 1.1 * k + Math.cos(pt * 16) * 0.4 * k;
        if (pt > 1.0 && pt - dt <= 1.0) say(['퉤퉤! …종이 가루뿐이잖아. 꽝!', '축하해 주는 거야? …꽝이잖아!', '에이, 가루만 잔뜩… 꽝이다'][Math.floor(Math.random() * 3)]);
      }
      if (pt > 2.2) { ex.eyes = 1; ex.tilt = 0; ex.headTilt = 0; ex.fwdL = ex.fwdR = 0; scare = null; phase = 'play'; pt = 0; lastInput = t - 1.0; }
      }
    } else if (phase === 'deniedHigh') {
      // 공중 상자 밑에서 팔을 뻗어 콩콩 뛰어 봄
      const c = breaking, cp = c.g.position;
      ex.headTilt = -0.5; ex.fwdL = ex.fwdR = 2.4 * Math.min(pt / 0.3, 1);
      if (pt > 0.3 && hopY <= 0 && hopV <= 0 && pt < 1.6) { hopV = springModel ? 3.6 : 2.2; sfx.part('leg'); }
      if (pt > 1.9) { ex.headTilt = 0; ex.fwdL = ex.fwdR = 0; breaking = null; phase = 'play'; pt = 0; lastInput = t - 1.5; }
    } else if (phase === 'jumpBreak') {
      const c = breaking, cp = c.g.position;
      // 상자 바로 밑으로 → 꾸욱 웅크림 → 보잉! 뛰어오르며 망치 번쩍 → 꼭대기에서 쾅
      { const dx = cp.x - pos.x, dz = cp.z - pos.z, d = Math.hypot(dx, dz);
        if (d > 0.2 && pt < 0.4) { pos.x += dx / d * Math.min(d - 0.2, dt * 1.5); pos.z += dz / d * Math.min(d - 0.2, dt * 1.5); }
        if (pt < 0.4) yaw += wrap(angTo(cp.x, cp.z) - yaw) * (1 - Math.exp(-dt * 8)); }
      ex.headTilt = pt < 1.2 ? -0.45 : ex.headTilt * 0.9;
      if (pt - dt <= 0.05 && pt > 0.05) sprV = -7;
      const J = 0.4;
      if (pt > J && pt - dt <= J) { hopV = 5.8; sfx.spring(1); chara.poke(1); say('보잉~!'); }
      if (c.sky) {
        // 송곳을 머리 위로 쭉 뻗어 콕!
        const u = pt - J;
        // 머리 위로 들었다가(0~0.15) 뒤로 크게 젖히고(0.15~0.38) 위로 확 찌름(0.38~0.48)
        if (u > 0) {
          if (u < 0.15) ex.fwdR = 2.4 * (u / 0.15);
          else if (u < 0.38) ex.fwdR = 2.4 + 0.9 * Math.min((u - 0.15) / 0.15, 1);
          else if (u < 0.48) ex.fwdR = 3.3 - 0.9 * ((u - 0.38) / 0.1);
          else ex.fwdR = 2.4;
          ex.tilt = u > 0.15 && u < 0.38 ? -0.12 : u < 0.5 ? 0.06 : 0;
          ex.armR = 0.2; ex.fwdL = 0.6; ex.armL = 0.3; ex.headTilt = -0.5;
        }
      } else hammerPose(dt, pt, J + 0.48);
      if (pt > J + 0.48 && pt - dt <= J + 0.48) tire(TIRE.jump);
      if (pt > J + 0.48 && pt - dt <= J + 0.48 && !c.sky && !damage(c, equipped === 'homi' ? ATK.homiJump : ATK.hammerJump)) {
        // 공중 상자도 망치로 세 번: 아직이면 쾅! 하고 내려와서 다시 뛰어오름
        c.shake = 1; sfx.bonk(1, 0.1); sfx.thud(0.4); chara.poke(0.5);
        say(hpOf(c) > (equipped === 'homi' ? ATK.homiJump : ATK.hammerJump) * power() ? '쾅! 한 번 더 뛰자!' : '쾅!! 금이 갔다… 마지막 한 번!');
        c.jumpHit = true;
      } else if (pt > J + 0.48 && pt - dt <= J + 0.48) {
        if (c.sky) damage(c, 1e3); // 반짝 공은 단계가 올라도 콕 한 번
        c.hp = 0; c.shake = 1;
        shatter(c); c.halo.visible = true; if (c.g.userData.shadow) c.g.userData.shadow.visible = false;
        if (c.sky) { sfx.pop(0.45); sfx.part('key'); say('콕! 펑!'); }
        else { sfx.bonk(1, 0.1); sfx.part('key'); sfx.thud(0.8); say('쨍그랑! 해냈다!'); }
        chara.poke(0.8);
      }
      if (pt > J + 0.6 && hopY <= 0 && hopV <= 0) {
        ex.tilt = 0; ex.fwdL = ex.fwdR = 0; ex.headTilt = 0;
        breaking = null;
        phase = 'play'; pt = 0; exMark.visible = false;
        if (!c.broken && c.jumpHit) { c.jumpHit = false; return; } // 아직 안 깨짐: 다시 뛰어오를 차례
        gotCube(c);
      }
    } else if (phase === 'denied') {
      const c = breaking, cp = c.g.position;
      yaw += wrap(angTo(cp.x, cp.z) - yaw) * (1 - Math.exp(-dt * 8));
      if (deniedWith === 'awl') {
        // 송곳으로 콕, 콕! → 끝이 미끄러짐
        for (const h of [0.45, 0.85]) {
          if (pt > h - 0.2 && pt < h) ex.fwdR = 1.3 * ((pt - (h - 0.2)) / 0.2);
          if (pt > h && pt - dt <= h) { c.shake = 0.5; ex.fwdR = 0.9; chara.poke(0.3); sfx.bonk(0.7, 0.05); say(h < 0.6 ? '콕!' : '콕콕!'); damage(c, 0); }
        }
        if (pt > 1.25 && pt - dt <= 1.25) { ex.fwdR = 0; ex.headTilt = 0.3; say(capsulesLeft().length ? '송곳으로는 안 되네… 다른 캡슐을 찾아보자!' : '송곳으로는 안 되네…'); }
      } else {
        for (const h of [0.45, 0.8]) if (pt > h && pt - dt <= h) { c.shake = 0.6; ex.armR = 1.6; chara.poke(0.3); sfx.bonk(0.5, 0.1); say('톡톡…'); damage(c, ATK.hand); }
        if (pt > 1.25 && pt - dt <= 1.25) { ex.headYaw = 0; say(capsulesLeft().length ? '꿈쩍도 안 해! 다른 캡슐에 쓸 만한 게 있을지도…' : '꿈쩍도 안 해…'); ex.headTilt = 0.3; }
      }
      if (pt > 2.4) { ex.headTilt = 0; ex.fwdR = 0; breaking = null; phase = 'play'; pt = 0; lastInput = t - 1.5; }
    } else if (phase === 'openCapsule') {
      pt += dt * (OPEN_SPEED - 1); openCapsuleStep(dt * OPEN_SPEED, t);
    } else if (phase === 'useItem') {
      useItemStep(dt, t);
    } else if (phase === 'doorScene') {
      const dp = env.door.position, toC = new THREE.Vector3(-dp.x, 0, -dp.z).normalize();
      ex.headYaw *= 1 - Math.min(dt * 6, 1);
      ex.headTilt *= 1 - Math.min(dt * 6, 1);
      if (pt < GIFT.end + 0.9) {
        // 문 쪽으로 돌아서서 바라봄. 선물이 나오면 선물 쪽으로 돌아섰다가 다시 문으로
        const toGift = gift && pt > GIFT.land - 0.4 && pt < GIFT.end;
        const face = toGift ? (gift.done ? Math.atan2(gift.back.x, gift.back.z) : angTo(gift.to.x, gift.to.z)) : angTo(dp.x, dp.z);
        yaw += wrap(face - yaw) * (1 - Math.exp(-dt * (toGift ? 7 : 5)));
        giftStep(dt);
        if (!(gift && gift.done && pt < GIFT.open + 1.5) && chara.state.name !== 'idle') chara.setState('idle');
        if (pt > 1.0 && !doorOpening) {
          doorOpening = true; exMark.visible = false; gainXp(clearXp(level + 1));
          dropCoins(new THREE.Vector3(pos.x + toC.x * 0.6, 0.9, pos.z + toC.z * 0.6), stage.coins, false); // 문을 연 상금 (경험치는 clearXp 로 따로)
          sfx.doorOpen();
          say('문이 열린다…!');
          showBanner('문이 열렸어요');
        }
        if (pt > GIFT.end && pt - dt <= GIFT.end) { chara.poke(0.6); say('들어가 볼까?'); }
      } else {
        // 문 정면 앞에 선 다음 똑바로 걸어 들어감
        const fx2 = dp.x + toC.x * 1.3, fz2 = dp.z + toC.z * 1.3;
        if (!reachedFront && Math.hypot(fx2 - pos.x, fz2 - pos.z) < 0.3) reachedFront = true;
        const ix = (reachedFront ? dp.x : fx2) - pos.x, iz = (reachedFront ? dp.z : fz2) - pos.z;
        const len = Math.hypot(ix, iz) || 1;
        const d = wrap(Math.atan2(ix, iz) - yaw);
        yaw += d * (1 - Math.exp(-dt * 8));
        const sp = 0.95 * (Math.cos(d) > 0.3 ? 1 : 0.35);
        pos.x += (ix / len) * sp * dt; pos.z += (iz / len) * sp * dt;
        if (chara.state.name !== 'walk') chara.setState('walk');
        if (reachedFront && Math.hypot(dp.x - pos.x, dp.z - pos.z) < 0.75) {
          phase = 'enter'; pt = 0;
          sfx.enter();
          say('들어가 보자!');
        }
      }
    } else if (phase === 'timeUp') {
      timeUpStep(dt);
    } else if (phase === 'enter') {
      if (springModel && pt - dt <= 0) { hopV = Math.max(hopV, 4.4); say('통! 통! 보잉~'); }
      if (pt > (springModel ? 0.9 : 0.5)) fadeEl.classList.add('on'); // 문 안으로 몇 걸음 들어간 뒤 하얘짐
      // 문 안쪽으로 걸어 들어감 → 하얗게 → 새 공간으로 떨어짐
      const inward = new THREE.Vector3(env.door.position.x, 0, env.door.position.z).normalize();
      yaw = Math.atan2(inward.x, inward.z);
      pos.addScaledVector(inward, dt * (springModel ? 1.3 : 0.8));
      if (pt > (springModel ? 1.9 : 1.5)) {
        level++;
        fallIn(true);
      }
    } else if (phase === 'drop') {
      // 기운이 사라지면 뚝
      vy -= 11 * dt;
      pos.y += vy * dt;
      ex.drape += (1 - ex.drape) * (1 - Math.exp(-dt * 8));
      if (pos.y <= 0) {
        pos.y = 0;
        chara.poke(2);
        sfx.thud(1);
        shockwave(1);
        chara.setState('idle');
        phase = 'play'; pt = 0;
        lastInput = t; // 착지 후 3초 쉬었다가 다시 자동
        fillHole();
        reveal(env.door.position, 1.8); // 문 위 칸이 채워지는 걸 보여 줌
        if (filled.length >= stage.need) { tell('문 위 기운 칸이 다 찼어요'); openAt = t + 1.6; }
        else tell(`문 위 기운 칸 ${filled.length}/${stage.need}`);
      }
    }

    // 다음 기운 등장
    // 기운 상자와 조각, 문 위 칸 애니메이션
    for (const c of env.cubes) {
      if (c.broken) continue;
      c.shake = Math.max(0, c.shake - dt * 4);
      if (c.fallY) { c.fallY = Math.max(0, c.fallY - dt * 7); if (!c.fallY) { sfx.thud(0.8); chara.poke(0.3); } }
      c.g.position.y = c.y0 + (c.fallY || 0) + (c.magY || 0) + (c.float ? Math.sin(t * 2 + c.g.position.x) * 0.08 : (1 + Math.sin(t * 2 + c.g.position.x)) * 0.008);
      if (c.float) c.g.rotation.y += dt * 0.4;
      if (c.sky) { c.rings[0].rotation.z += dt * 1.2; c.rings[1].rotation.z -= dt * 0.9; c.core.rotation.z += dt * 0.8; c.halo.material.opacity = 0.6 + Math.sin(t * 4) * 0.25; }
      c.g.rotation.z = Math.sin(t * 40) * 0.08 * c.shake;
      c.halo.scale.setScalar((c.sky ? 1.8 : 0.5) + Math.sin(t * 3 + c.g.position.z) * 0.08);
      const ba = c.bits.geometry.attributes.position.array;
      for (let i = 0; i < 6; i++) { const a = t * 1.6 + (i / 6) * Math.PI * 2, rr = c.sky ? 0.62 : 0.12; ba.set([Math.cos(a) * rr, Math.sin(t * 2.5 + i) * (c.sky ? 0.3 : 0.1), Math.sin(a) * rr], i * 3); }
      c.bits.geometry.attributes.position.needsUpdate = true;
    }
    { const bm = env.group.userData.beam; if (bm) { const on = phase === 'descend' || phase === 'release' || phase === 'fall'; bm.material.opacity += ((on ? 0.07 : 0) - bm.material.opacity) * (1 - Math.exp(-dt * 3)); bm.visible = bm.material.opacity > 0.003; } }
    updateJunk(dt); updateCars(dt); updateSpecials(dt); updateMagic(dt, t); goods.update(dt, t); updateSurprises(dt); updateCoins(dt); updateHp(dt); updateClock(dt, t); syncHands(); if (laserFx && laserFx.on && !(phase === 'useItem' && useKind === 'laser')) laserShow(false); updateZaps(dt); pests.update(dt, t); updateWinds(dt); updatePellets(dt); updateArrows(dt); updateGusts(dt); nature.update(dt, t); updateClusters(dt, t);
    for (let i = env.shards.length - 1; i >= 0; i--) {
      const sh = env.shards[i];
      sh.life -= dt; sh.vy -= 9 * dt;
      sh.m.position.x += sh.vx * dt; sh.m.position.y = Math.max(0.03, sh.m.position.y + sh.vy * dt); sh.m.position.z += sh.vz * dt;
      if (sh.m.position.y <= 0.03) { sh.vx *= 0.9; sh.vz *= 0.9; sh.vy = Math.abs(sh.vy) * 0.3; }
      sh.m.rotation.x += sh.spin * dt; sh.m.rotation.y += sh.spin * dt;
      sh.m.material.opacity = Math.min(0.9, sh.life * 1.5);
      if (sh.life <= 0) { env.group.remove(sh.m); sh.m.geometry.dispose(); env.shards.splice(i, 1); }
    }
    for (const sk of env.sockets) {
      sk.pop = Math.min(1, sk.pop + dt * 2.5);
      const sc = sk.e ? easeOutBack(sk.pop) : 1;
      sk.hole.scale.set(sc, sc, 0.5 * sc); sk.mark.scale.setScalar(Math.max(0.15 * sc, 1e-4));
      sk.glow.material.opacity = sk.e ? 0.75 + Math.sin(t * 3 + sk.hole.position.x * 5) * 0.2 : 0;
      sk.glow.scale.setScalar(sk.e ? 0.45 + (1 - sk.pop) * 0.6 : 0.4);
    }
    // 문 열리는 장면이 막 시작할 때 깜짝 상자 같은 것에 끊기면 문이 영영 안 열리므로 다시 예약함
    if (openAt < 0 && phase === 'play' && filled.length >= stage.need && !doorOpening && env.open < 1 && !fxPending && !spill) openAt = t + 0.6;
    if (openAt > 0 && t > openAt && phase === 'play') {
      // 문 열리는 장면: 돌아서기 → 화면 전환 → 문 열림 → 걸어 들어가기 (조작 잠시 멈춤)
      openAt = -1; phase = 'doorScene'; pt = 0; reachedFront = false;
      chara.setState('idle');
      say('어? 저기 문이…');
      exMark.visible = true;
      if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
    }
    if (orb.visible) {
      orbAppear += dt;
      const k = Math.min(orbAppear / 0.6, 1);
      orb.scale.setScalar(easeOutBack(k));
      orb.position.y = 0.7 + Math.sin(t * 2.2) * 0.08;
      orbRing.position.y = -orb.position.y + 0.01;
      orbHalo.scale.setScalar(0.8 + Math.sin(t * 4) * 0.1);
      const ba = orbBits.geometry.attributes.position.array;
      for (let i = 0; i < 8; i++) {
        const a = t * 2 + (i / 8) * Math.PI * 2;
        ba.set([Math.cos(a) * 0.3, Math.sin(t * 3 + i) * 0.15, Math.sin(a) * 0.3], i * 3);
      }
      orbBits.geometry.attributes.position.needsUpdate = true;
    }

    if (pestEyes > 0) { pestEyes -= dt; ex.eyes = pestEyes > 0 ? 0.14 : 1; if (phase === 'play') { pos.x += pestKx * dt; pos.z += pestKz * dt; pushFromProps(pos, 0.3); } pestKx *= Math.exp(-dt * 5); pestKz *= Math.exp(-dt * 5); }
    // 어떤 동작(발차기, 풍선, 밀려남, 헬멧 돌진 등)으로도 바닥 밖으로 나가지 않게 마지막에 한 번 더 막음
    if (!['fall', 'descend', 'land', 'enter', 'doorScene', 'heroOut'].includes(phase)) {
      const rr = Math.hypot(pos.x, pos.z), maxR = FLOOR_R - 0.5;
      if (rr > maxR) { pos.x *= maxR / rr; pos.z *= maxR / rr; if (balloonPull) { const k = Math.min(1, maxR / Math.hypot(balloonPull.x, balloonPull.z)); balloonPull.x *= k; balloonPull.z *= k; } }
    }
    const dvx = dt > 0 ? (pos.x - prevPos.x) / dt : 0, dvz = dt > 0 ? (pos.z - prevPos.z) / dt : 0;
    if (Math.hypot(pos.x - prevPos.x, pos.z - prevPos.z) < 1) updateBalls(dt, dvx, dvz); // 공간 이동 순간은 건너뜀
    updateCaps(dt); updateBack(dt);
    prevPos.copy(pos);
    chara.root.position.copy(pos);
    chara.root.position.y += hopY;
    if (springModel) {
      // 신발은 발밑에, 높이 뛰면 용수철이 늘어남
      // 용수철 탄성: 착지하면 꾹 눌렸다가 출렁 (sprX < 0 이면 눌림)
      sprV += (-160 * sprX - 7 * sprV) * dt; sprX += sprV * dt;
      sprX = Math.max(-0.6, Math.min(0.5, sprX));
      const base = 0.12 * (1 + sprX);
      chara.root.position.y += base;
      springModel.position.y = -base - 0.005;
      springModel.scale.set(1 - sprX * 0.25, Math.max(0.3, 1 + sprX + Math.min(hopY, 0.8) * 1.2), 1 - sprX * 0.25);
      // 땅에 닿아 있으면 늘 통통: 걸을 땐 높이, 서 있을 땐 살짝
      const grounded = hopY <= 0 && hopV <= 0;
      if (grounded && sprX > -0.05 && sprV > 0 && (phase === 'play' || phase === 'look' || phase === 'curious' || phase === 'doorScene' || phase === 'enter')) {
        hopV = phase === 'enter' ? 4.4 : chara.state.name === 'walk' ? 3.4 : 2.0;
        ex.headTilt += (Math.random() - 0.5) * 0.12;
      }
      // 공중에서는 늘어나고, 눌리면 몸도 같이 납작
      ex.press = Math.max(ex.press * 0.9, -sprX * 0.6);
      // 서 있을 땐 다리를 좌우로 벌리고 콩콩, 걸을 땐 두 발을 앞뒤로 엇갈리며 통통 (용수철도 발을 따라 앞뒤로)
      const walking = chara.state.name === 'walk';
      sprWalk += ((walking ? 1 : 0) - sprWalk) * (1 - Math.exp(-dt * 8));
      const wantSplay = (0.32 + Math.min(hopY * 1.3, 0.42) + Math.max(-sprX, 0) * 0.4) * (1 - sprWalk * 0.75);
      ex.splay += (wantSplay - ex.splay) * (1 - Math.exp(-dt * 14));
      ex.legSwing = 0.25 + sprWalk * 1.15;
      const LEG = 0.2;
      for (const [nm, sgn, li] of [['spring_L', 1, 0], ['spring_R', -1, 1]]) {
        const f = springModel.getObjectByName(nm);
        if (!f) continue;
        f.userData.x0 ??= f.position.x;
        const rx = chara.joints.legs[li].rotation.x; // 다리가 앞뒤로 흔들린 만큼 발밑 용수철도 앞뒤로
        f.position.x = f.userData.x0 + sgn * LEG * Math.sin(ex.splay);
        f.position.z = -LEG * Math.sin(rx) * sprWalk;
        f.position.y = (LEG * (1 - Math.cos(ex.splay)) + LEG * (1 - Math.cos(rx)) * sprWalk) / Math.max(springModel.scale.y, 0.3);
        f.rotation.set(rx * sprWalk, 0, sgn * ex.splay);
      }
    }
    chara.root.rotation.y = yaw;
    // 그림자는 늘 바닥에
    const h = Math.max(pos.y, 0);
    chara.shadow.position.y = -pos.y - hopY - (springModel ? 0.12 : 0) + 0.003;
    chara.shadow.scale.setScalar(Math.max(0.25, 1 - h * 0.12));
    chara.shadow.material.opacity = 0.22 * Math.max(0.2, 1 - h * 0.12);

    jellyTime.value = t;
    for (const m of env.floaters) {
      if (m.userData.mag) continue; // 마법에 걸린 동안은 updateMagic 이 움직임
      if (m.userData.jelly) { m.userData.jelly(t, m.userData.base); continue; }
      if (m.userData.grounded) { m.rotation.z = Math.sin(t * 1.1 + m.userData.phase) * 0.04; continue; }
      m.position.y = m.userData.base + Math.sin(t * 0.8 + m.userData.phase) * 0.15;
      if (m.userData.upright) { m.rotation.y += m.userData.spin.y * 0.4 * dt; m.rotation.z = Math.sin(t + m.userData.phase) * 0.06; continue; } // 등불처럼 바로 서 있어야 하는 것
      m.rotation.x += m.userData.spin.x * dt;
      m.rotation.y += m.userData.spin.y * dt;
    }
    const dd = env.dust, blow = wind.k * 4; // 바람이 불면 날리는 것도 함께 쓸려 감
    const arr = env.dustGeo.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += dt * dd.dir;
      if (dd.wind) arr[i] += dt * dd.wind * (0.6 + Math.sin(i) * 0.4);
      if (arr[i + 1] > 6) arr[i + 1] = 0;
      if (arr[i + 1] < 0) arr[i + 1] = 6;
      if (blow) { arr[i] += wind.x * blow * dt; arr[i + 2] += wind.z * blow * dt; }
      if (arr[i] > 7) arr[i] = -7; else if (arr[i] < -7) arr[i] = 7;
      if (arr[i + 2] > 7) arr[i + 2] = -7; else if (arr[i + 2] < -7) arr[i + 2] = 7;
    }
    env.dustGeo.attributes.position.needsUpdate = true;
    if (dd.blink) env.dustMat.opacity = 0.55 + Math.sin(t * 3) * 0.35;
    obst.update(dt, t); env.vane?.userData.step(dt, t, wind); updateStreaks(dt);
    env.ring.material.opacity = 0.5 + Math.sin(t * 2) * 0.2;
    // 부위 반응: 누르지 않을 땐 서서히 원래대로, 콩콩 뛰기
    if (phase !== 'pressed') {
      const d = 1 - Math.exp(-dt * 6);
      ex.armL -= ex.armL * d; ex.armR -= ex.armR * d; ex.fwdL -= ex.fwdL * d; ex.fwdR -= ex.fwdR * d; ex.kickL -= ex.kickL * d; ex.kickR -= ex.kickR * d;
      ex.headPress -= ex.headPress * d; ex.blush -= ex.blush * (1 - Math.exp(-dt * 1.5));
      if (ex.smile) ex.smile = 0;
      if (phase === 'play' && pressPart === 'key') {
        ex.lift -= ex.lift * (1 - Math.exp(-dt * 12)); ex.tilt -= ex.tilt * d;
        ex.drape += (1 - ex.drape) * d;
        if (ex.lift < 0.005) { ex.lift = 0; pressPart = 'body'; }
      }
    }
    if (balloonY != null) {
      // 풍선 다발: 중력 대신 둥실 (목표 높이로 천천히)
      hopY += (balloonY - hopY) * (1 - Math.exp(-dt * 1.8)); hopV = 0;
      if (balloonPull) { const dx = balloonPull.x - pos.x, dz = balloonPull.z - pos.z, d = Math.hypot(dx, dz); if (d > 0.05) { const v = Math.min(d, Math.max(1.6, d * 1.4) * dt); pos.x += dx / d * v; pos.z += dz / d * v; } }
      if (balloonY <= 0 && hopY < 0.02) { hopY = 0; balloonY = null; balloonPull = null; }
    } else if (hopY > 0 || hopV > 0) {
      hopV -= 14 * dt; hopY += hopV * dt;
      if (hopY <= 0) {
        const impact = Math.min(1, -hopV / 8);
        hopY = 0; hopV = 0;
        if (springModel) {
          // 용수철이 꾹 눌렸다가 튕겨 냄
          sprV -= 4 + impact * 9; chara.poke(0.6 + impact * 1.4);
          sfx.spring(0.25 + impact * 0.6);
        } else { chara.poke(0.7); sfx.thud(0.3); }
      }
    }
    // 톡 누른 자리 표시
    tapMarkT += dt;
    tapMark.material.opacity = Math.max(0, 0.9 - tapMarkT * 1.2);
    tapMark.scale.setScalar(1 + tapMarkT * 1.5);
    if (tapMark.parent !== scene) scene.add(tapMark);
    // 문 열림 애니메이션
    env.hinge.rotation.y = 1.9 * ease(env.open); // 안쪽(문 너머)으로 열림
    env.doorGlow.material.opacity = 0.15 + env.open * (0.75 + Math.sin(t * 2.4) * 0.1);
    env.doorBeam.material.opacity = env.open * (0.18 + Math.sin(t * 2) * 0.05);
    if (doorOpening && env.open < 1) env.open = Math.min(env.open + dt / 1.8, 1);

    const headTop = pos.clone().add(new THREE.Vector3(0, 1.45 - ex.lift * 2 + Math.sin(t * 4) * 0.03, 0));
    qMark.position.copy(headTop).x += 0.25;
    exMark.position.copy(headTop).x += 0.25;

    // 집게: 놓은 뒤엔 다시 위로 올라감
    if (phase !== 'descend' && phase !== 'release') {
      clawOpen = 1;
      clawY += (CLAW_START + 2 - clawY) * (1 - Math.exp(-dt * 0.9));
    }
    claw.position.set(0, clawY, 0);
    claw.visible = clawY < CLAW_START + 1.5;
    setClaw(clawOpen);

    // 카메라 따라가기
    let want = new THREE.Vector3(pos.x, 0, pos.z).add(CAM_OFFSET);
    let look = new THREE.Vector3(pos.x, phase === 'descend' || phase === 'release' ? Math.min(clawY - 0.75, 3.4) : Math.max(0.6, pos.y * 0.75 + 0.6), pos.z);
    look.y += camera.aspect >= 1 ? 1.15 : 0.3; // 시선을 살짝 위로: 몰랑이와 문 위 기운 칸, 시계가 함께 보이게
    // 둘러보기(줌 아웃): 무언가 발견했을 때, 또는 Z 키를 누르는 동안
    const peek = keys.has('z');
    if (peek) { // 사용자가 누르는 동안만 멀리 보기 (자동으로 당기거나 밀지 않음)
      const tgt = peek ? new THREE.Vector3(0, 0, 0) : revealTarget;
      const mid = new THREE.Vector3(pos.x, 0, pos.z).lerp(tgt, peek ? 0.5 : 0.5);
      const dist = peek ? 6 : Math.hypot(tgt.x - pos.x, tgt.z - pos.z);
      const k = THREE.MathUtils.clamp(1.45 + dist * 0.22, 1.6, 2.7);
      want = mid.clone().add(CAM_OFFSET.clone().multiply(new THREE.Vector3(1, 1.25, 1)).multiplyScalar(k));
      look = mid.setY(0.5);
    }
    // 문 장면: 몰랑이 뒤에서 문을 바라보는 화면
    const doorCam = phase === 'doorScene' || phase === 'enter';
    if (doorCam && !peek) {
      const dp = env.door.position;
      const back = new THREE.Vector3(pos.x - dp.x, 0, pos.z - dp.z);
      if (reachedFront || phase === 'enter' || back.length() < 0.5) back.set(-dp.x, 0, -dp.z);
      back.normalize();
      want = new THREE.Vector3(pos.x, 0, pos.z).addScaledVector(back, CAM_OFFSET.z).setY(CAM_OFFSET.y);
      const door = new THREE.Vector3(dp.x, 1.3, dp.z);
      look = new THREE.Vector3(pos.x, 0.7, pos.z).lerp(door, 0.6);
    }
    // 캡슐 열기: 몰랑이 앞쪽 비스듬히 가까이서 손을 보여줌
    // 번개 기운: 뒤로 크게 물러나 공간 전체에 내리치는 번개가 보이게
    // 송풍기: 뒤로 물러나 공들이 바닥 밖으로 날아가는 모습이 보이게
    const CINE = false; // 장면마다 당기고 도는 카메라는 끔 (어지럽다는 의견)
    if (CINE && phase === 'useItem' && useKind === 'fan' && !peek) {
      want = new THREE.Vector3(pos.x, 0, pos.z).add(CAM_OFFSET.clone().multiply(new THREE.Vector3(1, 1.7, 1)).multiplyScalar(1.9));
      look = new THREE.Vector3(pos.x + Math.sin(fanYaw0) * 1.5, 0.3, pos.z + Math.cos(fanYaw0) * 1.5);
    }
    if (CINE && phase === 'energy' && fx && (fx.storm || fx.gale) && !peek) {
      want = new THREE.Vector3(pos.x, 0, pos.z).add(CAM_OFFSET.clone().multiply(new THREE.Vector3(1, 1.6, 1)).multiplyScalar(2.1));
      look = new THREE.Vector3(pos.x, 1.3, pos.z);
    }
    // 꽝 상자 깜짝: 몰랑이와 튀어나온 장난감이 함께 보이게 옆에서
    const laserAimRaw = phase === 'useItem' && useKind === 'laser' && laserT ? laserTargetPos(laserT) : null;
    // 과녁이 바뀌거나 빨리 움직여도 화면이 휙 끌려가지 않게, 카메라가 보는 과녁 자리는 부드럽게 따라감
    if (laserAimRaw) { if (!camAimS) camAimS = laserAimRaw.clone(); else camAimS.lerp(laserAimRaw, 1 - Math.exp(-dt * 2.5)); } else camAimS = null;
    const laserAim = camAimS;
    const focus = phase === 'scared' && scare ? scare : null;
    if (laserAim && !peek) {
      // 레이저: 방향은 그대로 두고, 몰랑이와 과녁의 가운데를 따라가며 필요한 만큼만 살짝 물러남 (둘 다 한 화면에)
      const d = Math.hypot(laserAim.x - pos.x, laserAim.z - pos.z);
      const mid = new THREE.Vector3(pos.x, 0, pos.z).lerp(new THREE.Vector3(laserAim.x, 0, laserAim.z), 0.5);
      // 세로 화면은 옆으로 좁으니, 과녁이 옆으로 멀수록 더 물러남
      const side = Math.abs(laserAim.x - pos.x), narrow = camera.aspect < 1 ? (1 / camera.aspect - 1) : 0;
      const k = THREE.MathUtils.clamp(1.08 + (d - 2.5) * 0.14 + Math.max(0, laserAim.y - 1) * 0.2 + Math.max(0, side - 1.2) * 0.16 * narrow, 1, 2.4);
      want = mid.clone().add(CAM_OFFSET.clone().multiplyScalar(k));
      look = mid.clone().setY(0.5 + Math.max(0, laserAim.y - 0.5) * 0.4);
    }
    if (false && laserAim && !peek) {
      // 레이저: 몰랑이 어깨 너머로 과녁을 봄 (세로 화면에서 둘 다 보이게)
      const dx = laserAim.x - pos.x, dz = laserAim.z - pos.z, d = Math.hypot(dx, dz) || 1;
      const ux = dx / d, uz = dz / d;
      want = new THREE.Vector3(pos.x - ux * 2.6 + uz * 0.9, 2.0 + Math.max(0, laserAim.y - 1) * 0.6, pos.z - uz * 2.6 - ux * 0.9);
      look = new THREE.Vector3(pos.x + ux * Math.min(d, 4) * 0.45, 0.5 + laserAim.y * 0.35, pos.z + uz * Math.min(d, 4) * 0.45);
    }
    if (CINE && focus && !peek) {
      const mx = (pos.x + focus.x) / 2, mz = (pos.z + focus.z) / 2, dx = focus.x - pos.x, dz = focus.z - pos.z, d = Math.hypot(dx, dz) || 1;
      let px = -dz / d, pz = dx / d;
      if ((camera.position.x - mx) * px + (camera.position.z - mz) * pz < 0) { px = -px; pz = -pz; }
      want = new THREE.Vector3(mx + px * (3.4 + d * 0.8), 2.1, mz + pz * (3.4 + d * 0.8));
      look = new THREE.Vector3(mx, 0.6, mz);
    }
    const junkUse = phase === 'useItem' && (USELESS.includes(useKind) || ['hammer', 'awl'].includes(useKind)) && awlSpree <= 0;
    if (CINE && (phase === 'openCapsule' || phase === 'breakCube' || phase === 'jumpBreak' || junkUse) && !peek) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const sx = Math.cos(yaw), sz = -Math.sin(yaw);
      // 지금 카메라 방향에서 몰랑이 앞쪽 비스듬한(망치질은 옆) 방향으로 둥글게 돌아감 (몸을 뚫고 지나가지 않게)
      const toolSide = junkUse && ['hammer', 'awl'].includes(useKind);
      const side = phase === 'breakCube' || phase === 'jumpBreak' || toolSide;
      const tgtAz = side ? Math.atan2(fx * 2.0 - sx * 2.6, fz * 2.0 - sz * 2.6) : Math.atan2(fx * 2.9 + sx * 1.3, fz * 2.9 + sz * 1.3);
      const curAz = Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z);
      capAz = capAz === null ? curAz : capAz;
      capAz += wrap(tgtAz - capAz) * (1 - Math.exp(-dt * (toolSide ? 10 : side ? 5 : 2.6)));
      const late = phase === 'openCapsule' && pt > 2.75 || (junkUse && useKind === 'umbrella');
      const rad = side ? 3.6 : late ? 3.9 : 3.4;
      want = new THREE.Vector3(pos.x + Math.sin(capAz) * rad, late ? 2.3 : side ? 1.9 : 2.0, pos.z + Math.cos(capAz) * rad);
      look = new THREE.Vector3(pos.x + fx * (side ? 0.35 : 0.2), late ? 1.0 : phase === 'jumpBreak' ? 1.2 : side ? 0.6 : 0.45, pos.z + fz * (side ? 0.35 : 0.2));
      if (phase === 'jumpBreak') want.y += 0.9;
      camSnap = true;
    }
    else capAz = null;
    // 쪽잠 (Neo): 잠들 때부터 몰랑이에게 다가가고, 기지개까지 다 켜면 원래 자리로. 보는 방향은 그대로라 어지럽지 않음
    const napCam = (phase === 'rest' || (phase === 'useItem' && sitT !== null && (napped || breathT > 0))) && !peek && !gz.on;
    if (napCam) {
      const h = chara.joints.head.getWorldPosition(new THREE.Vector3()), mx = pos.x + (h.x - pos.x) * 0.75, mz = pos.z + (h.z - pos.z) * 0.75; // 머리 쪽을 조금 더 가운데로
      look = new THREE.Vector3(mx, pos.y + (stretchT === null ? 0.4 : 0.55), mz);
      want = look.clone().add(CAM_OFFSET.clone().setLength(NAP_DIST * (camera.aspect < 1 ? 1.15 : 1)));
    }
    updateUmbrella(dt);
    ex.holdR = held || restR ? 1 : 0; ex.holdL = restL ? 1 : 0;
    // 망치 자루 각도: 들고 다닐 땐 앞으로, 내려칠 땐 팔 끝에서 곧게
    holderR.rotation.x += ((gripSwing ? Math.PI * 0.82 : Math.PI / 2) - holderR.rotation.x) * (1 - Math.exp(-dt * 16));
    gripSwing = 0;
    // 스프링으로 높이 뛰면 시선도 따라 올라감
    if (springModel && hopY > 0.3) { look.y += (hopY - 0.3) * 0.35; }
    // 줌 아웃 중엔 안개를 옅게 해서 멀리서도 또렷하게
    const fogWant = env.theme.fog * (peek || doorCam || gz.on ? 0.45 : 0.7);
    scene.fog.density += (fogWant - scene.fog.density) * (1 - Math.exp(-dt * 3));
    // 카메라와 몰랑이 사이를 가리는 공은 반투명하게
    {
      const head = new THREE.Vector3(pos.x, pos.y + 0.6, pos.z);
      const seg = new THREE.Line3(camera.position, head), cp = new THREE.Vector3();
      const camD = camera.position.distanceTo(head);
      let capSeg = null, capD = 0;
      if (phase === 'openCapsule' && opening) { const cw = opening.g.position.clone(); cw.y += 0.1; capSeg = new THREE.Line3(camera.position, cw); capD = camera.position.distanceTo(cw); }
      for (const b of env.balls) {
        seg.closestPointToPoint(b.mesh.position, true, cp);
        const nearCam = camera.position.distanceTo(b.mesh.position) < b.r + 1.0;
        let block = nearCam || (cp.distanceTo(b.mesh.position) < b.r + 0.32 && camera.position.distanceTo(b.mesh.position) < camD - 0.1);
        // 캡슐을 여는 동안엔 캡슐과 두 손을 가리는 공도 흐리게
        if (!block && capSeg) { capSeg.closestPointToPoint(b.mesh.position, true, cp); block = cp.distanceTo(b.mesh.position) < b.r + 0.22 && camera.position.distanceTo(b.mesh.position) < capD - 0.05; }
        const want = block ? 0.28 : 1;
        b.fade = b.fade ?? 1;
        if (Math.abs(b.fade - want) < 0.01 && b.fadeSet === want) continue;
        b.fade += (want - b.fade) * (1 - Math.exp(-dt * 8));
        if (Math.abs(b.fade - want) < 0.01) b.fade = want;
        b.fadeSet = b.fade;
        b.mesh.traverse((o) => {
          if (!o.isMesh) return;
          if (o.userData.isOutline) { o.visible = b.fade > 0.9; return; }
          o.material.transparent = b.fade < 1; o.material.opacity = b.fade; o.material.depthWrite = b.fade >= 1;
        });
      }
    }
    // 문·상자·캡슐·땅 위 소품이 몰랑이를 가리면 반투명하게 (몰랑이가 늘 보이도록)
    {
      const head = new THREE.Vector3(pos.x, pos.y + hopY + 0.55, pos.z);
      const seg = new THREE.Line3(camera.position, head), cp = new THREE.Vector3();
      const camD = camera.position.distanceTo(head);
      const occ = [];
      if (!doorCam) occ.push(env.door);
      for (const c of env.cubes) if (!c.broken) occ.push(c.g);
      for (const c of env.capsules) if (c !== opening) occ.push(c.g);
      for (const m of env.floaters) if (m.userData.grounded) occ.push(m);
      for (const o of occ) {
        if (!o.visible) continue;
        occBox.setFromObject(o); occBox.getBoundingSphere(occSph);
        seg.closestPointToPoint(occSph.center, true, cp);
        const block = cp.distanceTo(occSph.center) < occSph.radius * 0.85 + 0.1 && camera.position.distanceTo(occSph.center) < camD;
        fadeOccluder(o, block ? 0.22 : 1, dt);
      }
    }
    // 문 장면에서는 카메라와 문 사이를 가리는 떠다니는 소품을 살짝 숨김
    {
      const seg = new THREE.Line3(camera.position, camLook), cp = new THREE.Vector3();
      const seg2 = new THREE.Line3(camera.position, new THREE.Vector3(pos.x, pos.y + 0.6, pos.z)), cp2 = new THREE.Vector3();
      for (const m of env.floaters) {
        if (m.userData.grounded || m.userData.mag || m.userData.pest) continue;
        seg.closestPointToPoint(m.position, true, cp);
        // 문 장면이 아니어도 몰랑이를 가리면 숨김
        seg2.closestPointToPoint(m.position, true, cp2);
        const hide = (doorCam && cp.distanceTo(m.position) < 1.3) || cp2.distanceTo(m.position) < 1.1;
        m.userData.vis += ((hide ? 0 : 1) - m.userData.vis) * (1 - Math.exp(-dt * 6));
        m.scale.setScalar(m.userData.s0 * Math.max(m.userData.vis, 0.001));
      }
    }
    if (gz.on) { // 축 버튼으로 둘러보기: 손가락을 따라 바로 돌고, 떼면 아래의 보통 따라가기로 부드럽게 원래 자리로
      const ce = Math.cos(gz.el);
      want = gz.center.clone().add(new THREE.Vector3(Math.sin(gz.az) * ce, Math.sin(gz.el), Math.cos(gz.az) * ce).multiplyScalar(gz.dist));
      camera.position.lerp(want, 1 - Math.exp(-dt * 14)); camLook.copy(gz.center); camSnap = false;
    } else {
    // 휠·두 손가락으로 맞춘 확대·축소: 바라보는 곳을 기준으로 거리만 바꿈 (맞춘 크기는 그대로 유지)
    if (userZoom !== 1 && !napCam) want = look.clone().add(want.clone().sub(look).multiplyScalar(userZoom));
    camera.position.lerp(want, 1 - Math.exp(-dt * (camSnap ? 6 : laserAim ? 3.5 : 2.2))); camSnap = false; // 레이저 땐 조금 빨리, 그래도 부드럽게
    camLook.lerp(look, 1 - Math.exp(-dt * 3.5));
    }
    camera.lookAt(camLook);
    drawGizmo(); watchClock(dt); placeSpeech();
    if (phase !== 'useItem' || (useKind !== 'gun' && useKind !== 'laser' && useKind !== 'bow')) aimSprite.visible = false;
    // 화면 흔들림 안전장치: 세기는 최대 0.15, 저절로 빠르게 잦아들고, 이어서 흔들리는 시간도 4초를 넘지 못함
    if (vShake > 0.001) {
      vShake = Math.min(vShake, SHAKE_MAX); shakeT += dt;
      if (shakeT > SHAKE_LONGEST) vShake = 0;
      camera.position.x += (Math.random() - 0.5) * vShake; camera.position.y += (Math.random() - 0.5) * vShake;
      vShake *= Math.exp(-dt * 7);
    } else { vShake = 0; shakeT = 0; }
  }

  // ── 배속: 게임 시간만 빨라짐 (x1 / x2), 선택은 저장
  let speed = Number(localStorage.getItem('mollang-speed')) === 2 ? 2 : 1;
  const speedBtns = document.querySelectorAll('[data-speed]');
  function setSpeed(v) {
    speed = v;
    localStorage.setItem('mollang-speed', String(v));
    speedBtns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === v)));
    fadeEl.style.transitionDuration = `${0.9 / v}s`;
    document.body.classList.toggle('fast', v === 2);
    if (speedQ) { speedQ.textContent = 'x' + v; speedQ.setAttribute('aria-pressed', String(v === 2)); }
  }
  // 돌려 보기 왼쪽의 배속 토글 (설정 안의 배속과 같은 값)
  const speedQ = document.querySelector('#speedq');
  if (speedQ) speedQ.addEventListener('click', (e) => { e.currentTarget.blur(); setSpeed(speed === 2 ? 1 : 2); });
  speedBtns.forEach((b) => b.addEventListener('click', (e) => { e.currentTarget.blur(); setSpeed(Number(b.dataset.speed)); }));
  window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'x') setSpeed(speed === 2 ? 1 : 2); });
  setSpeed(speed);
  window.__dbg.setSpeed = setSpeed;
  window.__dbg.fillAll = () => { filled = order.slice(0, stage.need); spawned = stage.need; env.cubes.forEach((c) => { c.broken = true; c.g.visible = false; }); updateHoles(); openAt = gameTime + 0.3; };
  window.__dbg.time = (v) => { if (v != null) timeLeft = v; return { timeLeft, ticking, lives, level }; };
  window.__dbg.lives = (n) => setLives(n);
  window.__dbg.xp = (n) => { if (n) gainXp(n); return { ...closet.hero.now(), shown: shownHero, fx: !!lvFx }; }; window.__dbg.phase = () => phase; window.__dbg.say = say; window.__dbg.tell = tell; window.__dbg.items = ITEMS;
  window.__dbg.energy = (id) => { fxPending = ENERGIES.find((e) => e.id === id); }; window.__dbg.order = () => order.map((e) => e.id);
  window.__dbg.held = () => held;
  window.__dbg.floor = () => floorItems.map((f) => f.k);
  window.__dbg.pick = (i) => pickUp(floorItems[i]);
  window.__dbg.junk = () => junkFly.map((j) => (j.gone ? 'gone' : 'fly') + j.m.position.y.toFixed(1)).join(',');
  window.__dbg.give = (k) => { if (!inv.includes(k)) inv.push(k); if (CHARGES[k] && ammo[k] == null) ammo[k] = CHARGES[k]; equip(k); };
  window.__dbg.use = (k) => startUse(k);
  window.__dbg.go = (g) => setGoal(g);
  window.__dbg.cast = (k, T) => cast(k, T);
  window.__dbg.force = (k, e) => { if (e != null) energy = e; return magicForce(); };
  window.__dbg.magic = () => ({ spells, wish, chant, get mana() { return mana; }, set mana(v) { mana = v; showMana(); } });
  window.__dbg.open = (i) => startOpen(env.capsules[i]);
  window.__dbg.pt = () => pt;
  window.__dbg.stats = () => ({ ...heroStats(), energy, drag: dragSum, power: power() });
  window.__dbg.heroOut = () => heroOut; window.__dbg.vitals = (v) => { if (v) { energy = v.energy ?? energy; guard = v.guard ?? guard; mana = v.mana ?? mana; for (const k in boost) if (v[k]) [boost[k], boostHold[k]] = v[k]; if (energy >= 0.5) down = false; else if (energy <= 0) down = true; showMana(true); } return { energy, guard, mana, down, atk: [boost.atk, boostHold.atk], def: [boost.def, boostHold.def] }; };
  window.__dbg.guard = (v) => { if (v != null) guard = v; return guard; }; window.__dbg.hurt = (n) => hurt(n); window.__dbg.edgeOut = edgeOut; window.__dbg.tire = tire; window.__dbg.gain = gain;
  window.__dbg.back = () => (back ? { t: back.t, y: back.y, landed: back.landed } : null);
  window.__dbg.walk = (x, z) => { pos.x = x; pos.z = z; };
  window.__dbg.worn = () => worn;
  window.__dbg.chara = chara;
  window.__dbg.yawSet = (y) => { yaw = y; };
  window.__THREE_Box3 = THREE.Box3;
  window.__dbg.flail = () => flail;
  window.__dbg.capVis = (c) => {
    // 카메라에서 캡슐 가운데로 광선: 처음 맞는 물체 이름, 화면 안 위치
    const w = new THREE.Vector3(); c.g.getWorldPosition(w); w.y += 0.1;
    const ndc = w.clone().project(camera);
    const rc = new THREE.Raycaster(camera.position, w.clone().sub(camera.position).normalize(), 0.05, camera.position.distanceTo(w) - 0.05);
    rc.camera = camera;
    const hits = rc.intersectObjects(scene.children, true).filter((h) => h.object.isMesh && h.object.visible && !h.object.userData.isOutline && (h.object.material?.opacity ?? 1) > 0.5);
    let n = 'clear';
    if (hits.length) { let o = hits[0].object, nm = o.name; while (o.parent && !nm) { o = o.parent; nm = o.name; } let cc = hits[0].object, own = ''; while (cc) { if (cc === c.g) own = 'self'; if (cc === chara.root) own = 'doll'; cc = cc.parent; } const ho = hits[0].object; const isBall = env.balls.find((b) => { let q = ho; while (q) { if (q === b.mesh) return true; q = q.parent; } return false; }); const isProp = env.floaters.find((m) => { let q = ho; while (q) { if (q === m) return true; q = q.parent; } return false; });
      n = own === 'self' ? 'clear' : (own || '') + ':' + (nm || ho.type) + (isBall ? '[ball fade' + (isBall.fade ?? 1).toFixed(2) + ' y' + isBall.mesh.position.y.toFixed(2) + ' r' + isBall.r.toFixed(2) + ' d' + Math.hypot(isBall.mesh.position.x - pos.x, isBall.mesh.position.z - pos.z).toFixed(2) + ']' : '') + (isProp ? '[prop ' + isProp.name + ']' : '') + ' op' + (ho.material.opacity).toFixed(2) + ' chain:' + (() => { const o = []; let q = ho; while (q) { o.push(q.name || q.type); q = q.parent; } return o.slice(0, 5).join('<') + ' geo:' + ho.geometry.type + ' dist' + hits[0].distance.toFixed(2) + '/' + camera.position.distanceTo(w).toFixed(2); })(); }
    return n + ' ndc(' + ndc.x.toFixed(2) + ',' + ndc.y.toFixed(2) + ')';
  };
  window.__dbg.brk = (i) => startBreak(env.cubes[i]);
  window.__dbg.pop = (b) => popBall(b);
  window.__dbg.shake = () => vShake;
  window.__dbg.hoops = () => hoops;
  window.__dbg.useKind = () => useKind;
  window.__dbg.icon = (k) => itemIcon(k);
  window.__dbg.bcn = (i) => breakCubeNow(env.cubes[i], 'test');
  window.__dbg.filled = () => filled.length + '/' + stage.need + ' q' + spillQueue.length;
  window.__dbg.floor = () => floorItems.map((f) => f.k + (f.back ? '*' : '')).join(',');
  window.__dbg.laserAim = () => camAimS;
  window.__dbg.clusters = () => [spill, ...spillQueue].filter(Boolean).map((K) => ({ id: K.e.id, mode: K.mode, y: K.c.y, d: Math.hypot(K.c.x - pos.x, K.c.z - pos.z) })); window.__dbg.surge = () => surge && surge.e.id; window.__dbg.faceY = () => chara.joints.head.localToWorld(new THREE.Vector3(0, 0.2, 0.3)).y;
  window.__dbg.spill = (id) => { const c = env.cubes.find((o) => !o.broken && !o.empty && !o.sky); c.e = ENERGIES.find((e) => e.id === id); c.broken = true; c.g.visible = false; gotCube(c); };
  window.__dbg.got = (i) => { const c = env.cubes[i]; c.broken = true; gotCube(c); };
  window.__dbg.pick = () => { const f = floorItems[0]; if (f) { f.dropping = false; pickUp(f); } return !!f; };
  window.__dbg.surp = (k, off = 1.2) => { const c = env.cubes.find((c) => c.empty && c.surprise === k); if (!c) return 'none'; pos.x = c.g.position.x + off; pos.z = c.g.position.z; yaw = -Math.PI / 2; shatter(c); c.broken = true; gotCube(c); return 'ok'; };
  window.__dbg.ex = ex;
  window.__dbg.inv = () => inv.join(',') + ' eq=' + equipped;
  window.__dbg.ammo = () => ammo;
  window.__dbg.barrel = () => { if (!held || !laserFx) return "none"; const q = new THREE.Quaternion(); held.getWorldQuaternion(q); const d = new THREE.Vector3(0, 0, 1).applyQuaternion(q); const f = laserFx.outer; const bd = new THREE.Vector3(0, 1, 0).applyQuaternion(f.quaternion); return (d.angleTo(bd) * 57.3).toFixed(1) + "deg beamEnd=" + f.position.clone().addScaledVector(bd, f.scale.y).toArray().map(v => v.toFixed(2)).join(","); };
  window.__dbg.doorBoxes = () => { const o = []; env.door.traverse((m) => { if (m.isMesh && /door_(window|panel|inset)/.test(m.parent?.name + m.name)) { const b = new THREE.Box3().setFromObject(m); o.push((m.name || m.parent.name) + (m.userData.isOutline ? "(ol)" : "") + " z " + (b.min.z).toFixed(3) + ".." + b.max.z.toFixed(3)); } }); return o.join("\n"); };
  window.__dbg.props = () => solidProps().map((m) => ({ k: m.userData.kind, x: m.position.x, z: m.position.z, r: propCol(m).r }));
  window.__dbg.tap = (x, y) => { const r = canvas.getBoundingClientRect(); ndc.set((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); tapWorld(); return goal && goal.kind; };
  window.__dbg.goal = () => goal && (goal.kind + ':' + goal.stage + (goal.mode ? ':' + goal.mode : ''));
  window.__dbg.camera = camera;
  window.__dbg.press = (on, part) => (on ? startPress(part) : endPress());

  document.querySelector('#chara-name').textContent = charaName;
  let gameTime = 0;
  // ── 놀다가 캐릭터 바꾸기 (Neo): 왼쪽 위 얼굴이나 설정의 "캐릭터 바꾸기"를 누르면 고르는 창이 뜸. 창이 열린 동안 게임은 멈춤.
  // 공간, 깬 상자, 남은 시간, 라이프, 체력 비율, 주운 도구는 그대로 두고 인형만 갈아 끼움. 레벨, 꾸미기, 금화, 가방, 마법 조각은 저마다 자기 것
  const pickDlg = document.querySelector('#charpick'), pickGrid = pickDlg.querySelector('.grid'), faceBtn = document.querySelector('#facebtn');
  const rigs = { [charaId]: Promise.resolve(chara) }; // 한 번 불러온 인형은 남겨 둠
  let nextRig = null; // 고른 인형 { c, chara }. 다른 연출 중이면 끝나기를 기다렸다가 바꿈
  const SWAP_PHASES = ['play', 'descend', 'release', 'fall', 'land', 'getup', 'look'];
  const canSwap = () => SWAP_PHASES.includes(phase) && !closetScreen.open && !surge && !heroOut && !goal?.held;
  const rigOf = (c) => (rigs[c.id] ||= loadCharacter(c).then((doll) => { closet.attach(doll, c.id); doll.update(gameTime); return doll; }));
  const faceLabel = () => faceBtn.setAttribute('aria-label', `캐릭터 바꾸기. 지금은 ${charaName}`);
  function openPick() {
    endPress(); keys.clear(); if (pickDlg.open) return;
    const now = nextRig?.c.id || charaId;
    pickGrid.replaceChildren(...CHARACTERS.map((c) => {
      const b = document.createElement('button'), img = Object.assign(document.createElement('img'), { alt: '', draggable: false }), nm = document.createElement('b'), lv = document.createElement('small');
      nm.textContent = c.name; lv.textContent = `레벨 ${closet.hero.now(c.id).level}`; b.dataset.char = c.id; b.setAttribute('aria-pressed', String(c.id === now)); b.disabled = true;
      b.append(img, nm, lv);
      rigOf(c).then((doll) => {
        img.src = closet.face(renderer, doll); b.disabled = false;
        b.addEventListener('click', () => { pickDlg.close(); choose(c, doll); });
      }, () => { delete rigs[c.id]; lv.textContent = '못 불러왔어요'; });
      return b;
    }));
    pickDlg.showModal();
  }
  function choose(c, doll) {
    sfx.unlock(); nextRig = c.id === charaId ? null : { c, chara: doll };
    if (nextRig && !canSwap()) tell(`곧 ${c.name} 차례예요`);
  }
  function swapChara() {
    const { c, chara: next } = nextRig, old = chara, was = ex; nextRig = null;
    // 자리와 자세를 그대로 이어받음
    const twin = (o) => { const k = Object.keys(old.joints).find((j) => old.joints[j] === o); return o === old.root ? next.root : k ? next.joints[k] : next.root.getObjectByName(o.name); };
    const gear = old.gear().filter((o) => o !== holderR && o !== holderL && o.parent).map((o) => [o, twin(o.parent)]);
    const parent = old.root.parent; old.root.removeFromParent(); parent.add(next.root);
    next.root.position.copy(old.root.position); next.root.quaternion.copy(old.root.quaternion); next.root.scale.copy(old.root.scale); next.root.visible = old.root.visible;
    next.shadow.position.copy(old.shadow.position); next.shadow.quaternion.copy(old.shadow.quaternion); next.shadow.scale.copy(old.shadow.scale);
    Object.assign(next.extra, was); next.state.stepped = old.state.stepped; next.gear = old.gear; old.gear = () => [];
    chara = window.__chara = window.__dbg.chara = next; ex = window.__dbg.ex = next.extra; charaId = c.id; charaName = c.name;
    next.settle(old.state.name); next.update(gameTime);
    gripHand(holderR, 'hand_R'); gripHand(holderL, 'hand_L'); for (const [o, to] of gear) (to || next.root).add(o);
    // 저마다 따로 가진 것: 날아가던 금화는 이미 앞 캐릭터 지갑에 들어 있으니 모습만 치움
    for (const m of coinsOut) env.group.remove(m.m); coinsOut.length = coinPops.length = 0; tally = 0; gainUntil = 0;
    giftCard.hidden = true; endLevelUp(); goods.clear(); wish = null; aimK = null; goal = null;
    remember(c.id); closetScreen.use(next, c.name); closet.use(c.id); closet.bags.reach(level + 1);
    const others = inv.filter((k) => !MAGIC.includes(k)); inv = [...MAGIC.filter((k) => closet.knows(k)), ...others]; if (MAGIC.includes(equipped)) equipped = null;
    if (!hasSpell()) mana = 0; showMana(true); renderItems(); drawPurse();
    shownHero = closet.hero.now().level; drawXp(); drawFace(); faceLabel(); document.querySelector('#chara-name').textContent = charaName;
    impactRing(pos.x, pos.z, '#ffd83d', 1.2); sfx.magic(0.8); chara.poke(1.2);
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; sparkle(new THREE.Vector3(pos.x + Math.cos(a) * 0.35, pos.y + 0.2 + Math.random() * 1.1, pos.z + Math.sin(a) * 0.35), i % 2 ? '#ffd83d' : '#ffffff', Math.cos(a) * 0.9, 0.8, Math.sin(a) * 0.9, 0.2); }
    say(`짠! ${charaName} 등장!`); lastInput = clock;
  }
  faceBtn.addEventListener('click', () => { faceBtn.blur(); openPick(); }); faceLabel();
  document.querySelector('#rechoose').addEventListener('click', (e) => { e.currentTarget.blur(); openPick(); });
  pickDlg.addEventListener('click', (e) => { if (e.target === pickDlg) pickDlg.close(); }); // 창 바깥을 누르면 닫힘
  pickDlg.querySelector('.no').addEventListener('click', () => pickDlg.close());
  // 모두 지우고 새로 시작: 한 번 더 물어보고, 모든 캐릭터가 모은 것과 단계, 라이프를 비운 뒤 캐릭터 고르기부터 다시. 창이 열린 동안 게임은 멈춤
  const wipeDlg = document.querySelector('#wipe'), wipeYes = wipeDlg.querySelector('.yes');
  document.querySelector('#fresh').addEventListener('click', (e) => {
    e.currentTarget.blur(); endPress(); keys.clear();
    wipeDlg.querySelector('.who').textContent = CHARACTERS.map((c) => c.name).join(', ');
    wipeDlg.showModal();
  });
  for (const dlg of [wipeDlg, pickDlg]) dlg.addEventListener('keydown', (e) => e.stopPropagation()); // 게임 조작 키로 새지 않게
  for (const dlg of [wipeDlg, fullHelp, pickDlg]) dlg.addEventListener('close', () => { lastInput = clock; });
  wipeDlg.querySelector('.no').addEventListener('click', () => wipeDlg.close());
  // 다른 창(탭, 홈 화면 앱)에서 지웠으면 이 창도 새로 엶: 그대로 두면 이 창이 들고 있던 것이 다시 저장됨
  const WIPE_KEY = 'mollang-wiped';
  window.addEventListener('storage', (e) => { if (e.key === WIPE_KEY) location.reload(); });
  wipeYes.addEventListener('click', () => {
    wipeYes.disabled = true;
    for (const k of [TRIES_KEY, HAND_KEY]) localStorage.removeItem(k);
    forgetCharacter(); closet.wipe(); level = 0; localStorage.setItem(SAVE_KEY, '0'); forgetVitals(); setLives(LIVES);
    localStorage.setItem(WIPE_KEY, String(Date.now())); // 다른 창에 알림
    localStorage.setItem('mollang-panel', '0'); // 새 게임을 설정 창이 가리지 않게
    location.reload();
  });
  closeSelect();
  drop();
  let last = 0;
  const frame = (ms) => {
    const t = ms / 1000;
    const real = Math.min(t - last, 0.05);
    last = t;
    if (wipeDlg.open || fullHelp.open || pickDlg.open) return;
    if (nextRig && canSwap()) swapChara();
    if (closetScreen.open) { closetScreen.frame(real); if (!window.__norender) closetScreen.render(); return; } // 옷장을 여는 동안 게임은 멈춤
    if (!giftCard.hidden && performance.now() > cardUntil) giftCard.hidden = true;
    const dt = real * speed;
    gameTime += dt;
    step(dt, gameTime);
    closet.update(dt, gameTime);
    chara.update(gameTime);
    afterPose(dt);
    if (!window.__norender) renderer.render(scene, camera);
  };
  if (!new URLSearchParams(location.search).has('still')) renderer.setAnimationLoop(frame);
  // 테스트용: 시간을 직접 넘겨 그리기
  window.__render = () => (closetScreen.open ? closetScreen.render() : renderer.render(scene, camera));
  Object.assign(window.__dbg, { closet, closetScreen, stars: giftStars, hand: () => handCount, give2: (n) => closet.award(n) });
  window.__sim = (seconds, held = []) => {
    held.forEach((k) => keys.add(k));
    for (let i = 0; i < seconds * 60; i++) frame((last + 1 / 60) * 1000);
    held.forEach((k) => keys.delete(k));
  };
}
start();
