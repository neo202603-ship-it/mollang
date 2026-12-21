import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPlushCharacter } from './character.js';
import glbBytes from './mollang.glb';
import jellyBytes from './jellyfish.glb';
import propsBytes from './props.glb';
import { createSfx } from './sfx.js';
import { themeFor, rng, makeProp } from './worlds.js';

// 의문의 공간: 몰랑이가 떨어지고 → 일어나 두리번거리고 → WASD로 걷는다

async function start() {
  const canvas = document.querySelector('#view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#1f1a35', 0.085);
  const sun = new THREE.DirectionalLight('#fff3fb', 2.1);
  sun.position.set(2, 5, 3);
  scene.add(sun);
  const amb = new THREE.AmbientLight('#8b78d6', 1.0);
  scene.add(amb);

  const gltf = await new GLTFLoader().parseAsync(glbBytes.buffer.slice(glbBytes.byteOffset, glbBytes.byteOffset + glbBytes.byteLength), '');
  const chara = createPlushCharacter(gltf.scene, { outlineWidth: 2.5, showStrap: false });
  scene.add(chara.root);
  window.__chara = chara;
  window.__dbg = {};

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
  const propTpl = (kind) => propsGltf.scene.getObjectByName(`prop_${kind}`);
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
    tg.fillStyle = th.tiles[0]; tg.fillRect(0, 0, 256, 256);
    tg.fillStyle = th.tiles[1];
    for (const [x, y] of [[0, 0], [128, 128]]) { tg.beginPath(); tg.roundRect(x + 6, y + 6, 116, 116, 22); tg.fill(); }
    tg.fillStyle = th.tiles[2];
    for (const [x, y] of [[128, 0], [0, 128]]) { tg.beginPath(); tg.roundRect(x + 6, y + 6, 116, 116, 22); tg.fill(); }
    const tileTex = new THREE.CanvasTexture(tc);
    tileTex.colorSpace = THREE.SRGBColorSpace;
    tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
    tileTex.repeat.set(7, 7);
    const floorMat = chara.makeToon('#ffffff');
    floorMat.map = tileTex;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(FLOOR_R, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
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
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 9, 40, 1, true), glowMat(th.glow, 0.07));
    beam.position.y = 4.5;
    group.add(beam);

    // 문: 공간마다 다른 자리, 가운데를 바라봄
    const doorAngle = rand() * Math.PI * 2;
    const door = new THREE.Group();
    door.position.set(Math.cos(doorAngle) * 4.2, 0, Math.sin(doorAngle) * 4.2);
    door.lookAt(0, 0, 0);
    door.scale.setScalar(1.6); // 몰랑이 머리가 넉넉히 들어가는 크기
    // Blender로 만든 문(문틀, 문지방, 문짝, 손잡이, 창)을 공간 색으로 물들여 씀
    const doorModel = fromTemplate('door', th.colors, rand, {
      Prop_frame: th.frame,
      Prop_panel: th.panel,
      Prop_panel2: '#' + new THREE.Color(th.panel).multiplyScalar(0.82).getHexString(),
    });
    door.add(doorModel);
    const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 1.64), glowMat(th.doorGlow, 0.15));
    doorGlow.position.set(0, 0.83, -0.02);
    door.add(doorGlow);
    const hinge = doorModel.getObjectByName('door_hinge');
    const doorBeam = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 3.5), glowMat(th.doorGlow, 0));
    doorBeam.position.set(0, 1.4, 0.3);
    door.add(doorBeam);
    group.add(door);

    // 소품
    const floaters = [];
    const count = 12;
    for (let i = 0; i < count; i++) {
      const kind = th.shapes[i % th.shapes.length];
      const m = makeProp(kind, th.colors, chara, rand, assets);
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
    const N = 260;
    const dust = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 7;
      dust.set([Math.cos(a) * r, rand() * 6, Math.sin(a) * r], i * 3);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    const dustMat = new THREE.PointsMaterial({ color: th.dust.color, size: th.dust.size, transparent: true, opacity: 0.85, depthWrite: false });
    group.add(new THREE.Points(dustGeo, dustMat));

    // 바닥에 뒹구는 공 (줄무늬 비치볼)
    const balls = [];
    const ballCount = 5 + Math.floor(rand() * 3);
    for (let i = 0; i < ballCount; i++) {
      const r = 0.16 + rand() * 0.12;
      // Blender 비치볼(반지름 0.25)을 크기에 맞춰 줄이고 공간 색으로 물들임
      const mesh = fromTemplate('ball', [th.colors[i % th.colors.length], th.colors[(i + 1) % th.colors.length]], () => 0);
      mesh.scale.setScalar(r / 0.25);
      mesh.position.y = r;
      let x, z;
      do { const a = rand() * Math.PI * 2, d = 1.4 + rand() * 3.6; x = Math.cos(a) * d; z = Math.sin(a) * d; }
      while (Math.hypot(x - door.position.x, z - door.position.z) < 1.0);
      mesh.position.set(x, r, z);
      mesh.quaternion.setFromEuler(new THREE.Euler(rand() * 6, rand() * 6, rand() * 6));
      group.add(mesh);
      balls.push({ mesh, r, vx: 0, vz: 0, y: 0, vy: 0, cool: 0 });
    }

    env = { group, theme: th, ring, door, doorGlow, doorBeam, hinge, floaters, dustGeo, dustMat, open: 0, balls };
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
  const SHAPES = {
    heart: (g) => { g.beginPath(); g.moveTo(0, 18); g.bezierCurveTo(-30, -2, -16, -26, 0, -10); g.bezierCurveTo(16, -26, 30, -2, 0, 18); g.fill(); },
    bubble: (g) => { g.lineWidth = 5; g.strokeStyle = '#fff'; g.beginPath(); g.arc(0, 0, 17, 0, 7); g.stroke(); g.beginPath(); g.arc(-6, -7, 4, 0, 7); g.fill(); },
    star: (g) => { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 9 : 22, a = (i / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); },
    leaf: (g) => { g.rotate(0.6); g.beginPath(); g.ellipse(0, 0, 9, 20, 0, 0, 7); g.fill(); },
    diamond: (g) => { g.beginPath(); g.moveTo(0, -22); g.lineTo(13, 0); g.lineTo(0, 22); g.lineTo(-13, 0); g.fill(); },
  };
  const ENERGIES = [
    { name: '분홍 기운', color: '#ff8fc7', shape: 'heart', lift: 1.4, spin: 1, swirl: 5.5 },
    { name: '하늘 기운', color: '#7fd6ff', shape: 'bubble', lift: 1.8, spin: -1, swirl: 4.2 },
    { name: '노랑 기운', color: '#ffd84d', shape: 'star', lift: 1.2, spin: 1, swirl: 8.0 },
    { name: '초록 기운', color: '#7dffb0', shape: 'leaf', lift: 1.6, spin: -1, swirl: 6.0 },
    { name: '보라 기운', color: '#c39bff', shape: 'diamond', lift: 2.1, spin: 1, swirl: 5.0 },
  ];
  const glowTex = shapeTex((g) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.shadowBlur = 0; g.fillStyle = gr; g.fillRect(-32, -32, 64, 64);
  });
  for (const e of ENERGIES) {
    e.tex = shapeTex(SHAPES[e.shape]);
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
  let orbEnergy = null, orbAppear = 0, energyIndex = 0, nextOrbAt = -1;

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
  const SW = 90;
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
  let fx = null; // 진행 중인 기운
  let fxSound = 0;
  window.__dbg.orb = orb;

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
  const CAM_OFFSET = new THREE.Vector3(0, 2.1, 4.4);
  const camLook = new THREE.Vector3(0, 0.6, 0);
  camera.position.copy(CAM_OFFSET);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    chara.setResolution(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // ── 소리
  const sfx = createSfx();
  const unlockAudio = () => sfx.unlock();
  window.addEventListener('pointerdown', unlockAudio);
  document.querySelector('#sound').addEventListener('change', (e) => { sfx.setMuted(!e.target.checked); sfx.unlock(); });

  // ── 입력
  const keys = new Set();
  let lastInput = 0; // 마지막 키 입력 시각
  let clock = 0;
  const status = document.querySelector('#status');
  const say = (t) => (status.textContent = t);
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['z', 'w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    keys.add(k);
    sfx.unlock();
    lastInput = clock;
    if (k === ' ' && phase === 'play') { chara.poke(1); sfx.thud(0.5); }
    if (k === 'r') drop();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  // 마우스로 몰랑이 누르기: 꾹 눌리고 → 계속 누르면 밀리다가 → 꽈당 넘어짐
  let pressing = false, knocked = false, pressPart = 'body', hopY = 0, hopV = 0;
  // 누른 부위: 메시 이름으로 구분
  const partOf = (name) =>
    /^(hair|bang_|tuft|ear_)/.test(name) ? 'head'
    : /^(face|eye|mouth|blush)/.test(name) ? 'cheek'
    : /^pocket/.test(name) ? 'tummy'
    : /_L$/.test(name) && /^(hand|sleeve)/.test(name) ? 'armL'
    : /^(hand|sleeve)/.test(name) ? 'armR'
    : /^(leg_|pants)/.test(name) ? 'leg'
    : /^(chain|clasp|fabric_loop|split_ring)/.test(name) ? 'key'
    : /^tag/.test(name) ? 'tag'
    : 'body';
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
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(chara.pickables(), false)[0];
    if (hit && startPress(partOf(hit.object.name))) {
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    }
  });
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
  document.querySelector('#restart').addEventListener('click', (e) => { e.currentTarget.blur(); level = 0; drop(); });

  // ── 연출 상태
  const pos = new THREE.Vector3();
  window.__dbg.pos = pos;
  window.__dbg.env = () => env;
  window.__dbg.setLevel = (n) => { level = n; drop(); };
  let vy = 0, yaw = 0, phase = 'fall', pt = 0, autoMode = false;
  // 진행: 공간 번호(저장됨), 채운 기운, 문
  const SAVE_KEY = 'mollang-level';
  let level = Number(localStorage.getItem(SAVE_KEY) || 0) || 0;
  let filled = [], spawned = 0, order = ENERGIES, doorOpening = false, openAt = -1;
  const holesEl = document.querySelector('#holes');
  const levelEl = document.querySelector('#level');
  const bannerEl = document.querySelector('#banner');
  const fadeEl = document.querySelector('#fade');
  function updateHoles() {
    [...holesEl.children].forEach((h, i) => {
      const e = filled[i];
      h.classList.toggle('filled', !!e);
      h.style.setProperty('--c', e ? e.color : 'transparent');
      h.title = e ? e.name : '빈 홀';
    });
  }
  function showBanner(text) {
    bannerEl.textContent = text;
    bannerEl.classList.remove('show'); void bannerEl.offsetWidth; bannerEl.classList.add('show');
  }
  function startLevel() {
    const th = buildWorld(level);
    localStorage.setItem(SAVE_KEY, String(level));
    filled = []; spawned = 0; doorOpening = false; openAt = -1; reachedFront = false;
    const r = rng(level * 31 + 5);
    order = [...ENERGIES].sort(() => r() - 0.5); // 공간마다 기운 순서가 다름
    updateHoles();
    levelEl.textContent = `공간 ${level + 1} · ${th.name}`;
    showBanner(`공간 ${level + 1} · ${th.name}`);
  }
  const ex = chara.extra;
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
  function updateBalls(dt, dvx, dvz) {
    const B = env.balls;
    const DOLL_R = 0.27;
    for (const b of B) {
      b.cool -= dt;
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
          if (rel < 0) {
            const kick = 1.1 + push * 1.6;
            b.vx += nx * kick - rel * nx * 0.5;
            b.vz += nz * kick - rel * nz * 0.5;
            if (push > 0.4) b.vy = 1.2 + push * 0.6; // 통 튀어 오름
            if (b.cool <= 0) { sfx.bonk(Math.min(1, 0.4 + push * 0.5), b.r); b.cool = 0.25; chara.poke(0.25); }
          }
        }
      }
    }
    // 공끼리
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], c = B[j];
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
    for (const b of B) {
      // 굴러가며 서서히 멈춤
      const sp = Math.hypot(b.vx, b.vz);
      const fr = Math.max(0, 1 - dt * 0.9);
      b.vx *= fr; b.vz *= fr;
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.z += b.vz * dt;
      // 통통 튀기
      if (b.y > 0 || b.vy > 0) {
        b.vy -= 9 * dt; b.y += b.vy * dt;
        if (b.y < 0) { b.y = 0; b.vy = b.vy < -1 ? -b.vy * 0.45 : 0; }
      }
      b.mesh.position.y = b.r + b.y;
      // 바닥 가장자리에서 튕김
      const r = Math.hypot(b.mesh.position.x, b.mesh.position.z), maxR = FLOOR_R - b.r - 0.05;
      if (r > maxR) {
        const nx = b.mesh.position.x / r, nz = b.mesh.position.z / r;
        b.mesh.position.x = nx * maxR; b.mesh.position.z = nz * maxR;
        const vn = b.vx * nx + b.vz * nz;
        if (vn > 0) { b.vx -= 1.7 * vn * nx; b.vz -= 1.7 * vn * nz; }
      }
      // 구르는 회전: 이동 방향에 수직인 축으로 거리/반지름 만큼
      if (sp > 1e-3) {
        axis.set(b.vz, 0, -b.vx).normalize();
        qr.setFromAxisAngle(axis, (sp * dt) / b.r);
        b.mesh.quaternion.premultiply(qr);
      }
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

  function drop() {
    knocked = false; pressing = false; ex.press = 0; pressPart = 'body'; hopY = 0; hopV = 0;
    startLevel();
    clawY = CLAW_START; clawOpen = 0;
    pos.set(0, clawY - pivotOffset(), 0);
    vy = 0; yaw = 0.4; phase = 'descend'; pt = 0;
    Object.assign(ex, { tilt: 0, lift: 0, headYaw: 0, headTilt: 0, eyes: 1, drape: 0 });
    chara.setState('hang');
    qMark.visible = exMark.visible = false;
    document.body.classList.remove('can-play');
    orb.visible = false; nextOrbAt = -1; fx = null;
    swirlPts.visible = tornado.visible = burst.visible = false;
    say('덜컹… 덜컹…');
  }

  function step(dt, t) {
    clock = t;
    pt += dt;
    if (phase === 'descend') {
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
        exMark.visible = false; phase = 'play'; pt = 0;
        document.body.classList.add('can-play');
        say('W A S D 로 걸어 보세요');
        nextOrbAt = t + 2.5;
        lastInput = t;
      }
    } else if (phase === 'play') {
      let ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      let iz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
      if (ix || iz) lastInput = t;
      // 3초 넘게 입력이 없으면 스스로 기운을 찾아감
      const auto = !ix && !iz && t - lastInput > 3;
      if (auto !== autoMode) {
        autoMode = auto;
        document.body.classList.toggle('auto', auto);
        if (auto) say(orb.visible ? `${orbEnergy.name}을 찾아가 볼까?` : env.open >= 1 ? '열린 문으로 가 보자!' : '두리번… 기운이 어디 있지?');
        else say('W A S D 로 걸어 보세요');
      }
      if (auto) {
        if (orb.visible) {
          const dx = orb.position.x - pos.x, dz = orb.position.z - pos.z;
          ix = dx; iz = dz; // 정규화는 아래에서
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
        const speed = (autoMode && !orb.visible && env.open < 1 ? 0.5 : autoMode ? 0.95 : 1.15) * facing;
        pos.x += (ix / len) * speed * dt;
        pos.z += (iz / len) * speed * dt;
        const r = Math.hypot(pos.x, pos.z), maxR = FLOOR_R - 0.5;
        if (r > maxR) { pos.x *= maxR / r; pos.z *= maxR / r; }
        if (chara.state.name !== 'walk') chara.setState('walk');
      } else if (chara.state.name !== 'idle') chara.setState('idle');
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
      // 기운에 닿으면 효과 시작
      if (orb.visible && orbAppear > 0.6 && Math.hypot(orb.position.x - pos.x, orb.position.z - pos.z) < 0.5) {
        fx = orbEnergy;
        orb.visible = false;
        swirlPts.material = fx.pointMat;
        burst.material.color.set(fx.color);
        tornado.material.color.set(fx.color);
        phase = 'energy'; pt = 0;
        chara.setState('idle');
        chara.poke(0.8);
        exMark.visible = true;
        say(`${fx.name}이다!`);
        sfx.touch(fx.shape);
        sfx.spread(fx.shape);
        fxSound = 0;
        if (autoMode) { autoMode = false; document.body.classList.remove('auto'); }
      }
    } else if (phase === 'energy') {
      // 0~0.6 퍼짐 → 0.6~3.4 회오리로 감아 띄움 → 3.4~3.9 사라짐
      const spread = Math.min(pt / 0.6, 1);
      const rise = ease(THREE.MathUtils.clamp((pt - 0.6) / 2.2, 0, 1));
      const fade = 1 - THREE.MathUtils.clamp((pt - 3.4) / 0.5, 0, 1);
      if (pt > 0.5) exMark.visible = false;
      if (pt > 0.6 && chara.state.name !== 'fall') { chara.setState('fall'); say('우와아아—'); }
      if (pt > 0.5 && fxSound === 0) { fxSound = 1; sfx.swirl(fx.shape, 2.9 / speed); }
      if (pt > 3.35 && fxSound === 1) { fxSound = 2; sfx.fade(fx.shape); }
      pos.y = fx.lift * rise + (rise > 0.99 ? Math.sin(pt * 5) * 0.04 : 0);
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
      tornado.material.opacity = 0.24 * Math.min(rise * 3, 1) * fade;
      stripeTex.offset.x -= fx.spin * dt * 1.6;
      if (pt > 3.9) {
        swirlPts.visible = tornado.visible = burst.visible = false;
        phase = 'drop'; pt = 0; vy = 0;
        say('…어?');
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
          const r = Math.hypot(pos.x, pos.z), maxR = FLOOR_R - 0.5;
          if (r > maxR) { pos.x *= maxR / r; pos.z *= maxR / r; }
          ex.tilt = -0.32 * k + Math.sin(pt * 22) * 0.02 * k; // 뒤로 기우뚱 버팀
          if (pt - dt <= 0.55) say('으으… 밀린다!');
        }
        if (pt > 1.5) {
          // 버티다가 꽈당
          phase = 'knock'; pt = 0; knocked = true;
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
    } else if (phase === 'doorScene') {
      const dp = env.door.position, toC = new THREE.Vector3(-dp.x, 0, -dp.z).normalize();
      ex.headYaw *= 1 - Math.min(dt * 6, 1);
      ex.headTilt *= 1 - Math.min(dt * 6, 1);
      if (pt < 3.4) {
        // 문 쪽으로 돌아서서 바라봄
        yaw += wrap(angTo(dp.x, dp.z) - yaw) * (1 - Math.exp(-dt * 4));
        if (chara.state.name !== 'idle') chara.setState('idle');
        if (pt > 1.0 && !doorOpening) {
          doorOpening = true; exMark.visible = false;
          sfx.doorOpen();
          say('문이 열린다…!');
          showBanner('문이 열렸어요');
        }
        if (pt > 2.9 && pt - dt <= 2.9) { chara.poke(0.6); say('들어가 볼까?'); }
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
    } else if (phase === 'enter') {
      if (pt > 0.5) fadeEl.classList.add('on'); // 문 안으로 몇 걸음 들어간 뒤 하얘짐
      // 문 안쪽으로 걸어 들어감 → 하얗게 → 새 공간으로 떨어짐
      const inward = new THREE.Vector3(env.door.position.x, 0, env.door.position.z).normalize();
      yaw = Math.atan2(inward.x, inward.z);
      pos.addScaledVector(inward, dt * 0.8);
      if (pt > 1.5) {
        level++;
        startLevel();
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
        filled.push(fx);
        updateHoles();
        sfx.fill(filled.length - 1, fx.shape);
        if (filled.length >= 5) { say('뚝! …홀이 다 찼어!'); openAt = t + 1.0; }
        else { say(`뚝! 기운 ${filled.length}/5`); nextOrbAt = t + 1.6; }
      }
    }

    // 다음 기운 등장
    if (phase === 'play' && !orb.visible && nextOrbAt > 0 && t > nextOrbAt && spawned < 5) { nextOrbAt = -1; spawnOrb(); }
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

    const dvx = dt > 0 ? (pos.x - prevPos.x) / dt : 0, dvz = dt > 0 ? (pos.z - prevPos.z) / dt : 0;
    if (Math.hypot(pos.x - prevPos.x, pos.z - prevPos.z) < 1) updateBalls(dt, dvx, dvz); // 공간 이동 순간은 건너뜀
    prevPos.copy(pos);
    chara.root.position.copy(pos);
    chara.root.position.y += hopY;
    chara.root.rotation.y = yaw;
    // 그림자는 늘 바닥에
    const h = Math.max(pos.y, 0);
    chara.shadow.position.y = -pos.y - hopY + 0.003;
    chara.shadow.scale.setScalar(Math.max(0.25, 1 - h * 0.12));
    chara.shadow.material.opacity = 0.22 * Math.max(0.2, 1 - h * 0.12);

    jellyTime.value = t;
    for (const m of env.floaters) {
      if (m.userData.jelly) { m.userData.jelly(t, m.userData.base); continue; }
      if (m.userData.grounded) { m.rotation.z = Math.sin(t * 1.1 + m.userData.phase) * 0.04; continue; }
      m.position.y = m.userData.base + Math.sin(t * 0.8 + m.userData.phase) * 0.15;
      m.rotation.x += m.userData.spin.x * dt;
      m.rotation.y += m.userData.spin.y * dt;
    }
    const dd = env.theme.dust;
    const arr = env.dustGeo.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += dt * dd.dir;
      if (dd.wind) arr[i] += dt * dd.wind * (0.6 + Math.sin(i) * 0.4);
      if (arr[i + 1] > 6) arr[i + 1] = 0;
      if (arr[i + 1] < 0) arr[i + 1] = 6;
      if (arr[i] > 7) arr[i] = -7;
    }
    env.dustGeo.attributes.position.needsUpdate = true;
    if (dd.blink) env.dustMat.opacity = 0.55 + Math.sin(t * 3) * 0.35;
    env.ring.material.opacity = 0.5 + Math.sin(t * 2) * 0.2;
    // 부위 반응: 누르지 않을 땐 서서히 원래대로, 콩콩 뛰기
    if (phase !== 'pressed') {
      const d = 1 - Math.exp(-dt * 6);
      ex.armL -= ex.armL * d; ex.armR -= ex.armR * d; ex.kickL -= ex.kickL * d; ex.kickR -= ex.kickR * d;
      ex.headPress -= ex.headPress * d; ex.blush -= ex.blush * (1 - Math.exp(-dt * 1.5));
      if (ex.smile) ex.smile = 0;
      if (phase === 'play' && pressPart === 'key') {
        ex.lift -= ex.lift * (1 - Math.exp(-dt * 12)); ex.tilt -= ex.tilt * d;
        ex.drape += (1 - ex.drape) * d;
        if (ex.lift < 0.005) { ex.lift = 0; pressPart = 'body'; }
      }
    }
    if (hopY > 0 || hopV > 0) {
      hopV -= 14 * dt; hopY += hopV * dt;
      if (hopY <= 0) { hopY = 0; hopV = 0; chara.poke(0.7); sfx.thud(0.3); }
    }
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
    // 둘러보기(줌 아웃): 무언가 발견했을 때, 또는 Z 키를 누르는 동안
    const peek = keys.has('z');
    if (t < revealUntil || peek) {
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
      want = new THREE.Vector3(pos.x, 0, pos.z).addScaledVector(back, 4.2).setY(2.9);
      const door = new THREE.Vector3(dp.x, 1.3, dp.z);
      look = new THREE.Vector3(pos.x, 0.7, pos.z).lerp(door, 0.6);
    }
    // 줌 아웃 중엔 안개를 옅게 해서 멀리서도 또렷하게
    const fogWant = env.theme.fog * (t < revealUntil || peek || doorCam ? 0.45 : 1);
    scene.fog.density += (fogWant - scene.fog.density) * (1 - Math.exp(-dt * 3));
    // 문 장면에서는 카메라와 문 사이를 가리는 떠다니는 소품을 살짝 숨김
    {
      const seg = new THREE.Line3(camera.position, camLook), cp = new THREE.Vector3();
      for (const m of env.floaters) {
        if (m.userData.grounded) continue;
        seg.closestPointToPoint(m.position, true, cp);
        const hide = doorCam && cp.distanceTo(m.position) < 1.3;
        m.userData.vis += ((hide ? 0 : 1) - m.userData.vis) * (1 - Math.exp(-dt * 6));
        m.scale.setScalar(m.userData.s0 * Math.max(m.userData.vis, 0.001));
      }
    }
    camera.position.lerp(want, 1 - Math.exp(-dt * 2.2));
    camLook.lerp(look, 1 - Math.exp(-dt * 3.5));
    camera.lookAt(camLook);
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
  }
  speedBtns.forEach((b) => b.addEventListener('click', (e) => { e.currentTarget.blur(); setSpeed(Number(b.dataset.speed)); }));
  window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'x') setSpeed(speed === 2 ? 1 : 2); });
  setSpeed(speed);
  window.__dbg.setSpeed = setSpeed;
  window.__dbg.fillAll = () => { filled = order.slice(0, 5); spawned = 5; orb.visible = false; nextOrbAt = -1; updateHoles(); openAt = gameTime + 0.3; };
  window.__dbg.phase = () => phase;
  window.__dbg.press = (on, part) => (on ? startPress(part) : endPress());

  drop();
  let last = 0, gameTime = 0;
  const frame = (ms) => {
    const t = ms / 1000;
    const real = Math.min(t - last, 0.05);
    last = t;
    const dt = real * speed;
    gameTime += dt;
    step(dt, gameTime);
    chara.update(gameTime);
    renderer.render(scene, camera);
  };
  if (!new URLSearchParams(location.search).has('still')) renderer.setAnimationLoop(frame);
  // 테스트용: 시간을 직접 넘겨 그리기
  window.__sim = (seconds, held = []) => {
    held.forEach((k) => keys.add(k));
    for (let i = 0; i < seconds * 60; i++) frame((last + 1 / 60) * 1000);
    held.forEach((k) => keys.delete(k));
  };
}
start();
