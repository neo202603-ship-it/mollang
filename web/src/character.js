import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// 2.5D 말랑 인형 키링 "몰랑이" — Blender에서 만든 mollang.glb를 불러와 툰 재질과 움직임을 입힘
// - 툰 셰이딩(3단 명암) + 화면 공간 외곽선 → 2D 그림 느낌
// - 펠트 결 노이즈 + 가장자리 솜털 빛 → 말랑한 천 인형 재질
// - 스프링으로 꾹 눌림·출렁임, 가방끈에 매달면 대롱대롱 흔들림
// - stepped: 포즈를 초당 fps장만 그려 손그림 애니메이션처럼 끊어 보임

export const DEFAULT_PALETTE = {
  line: '#3a2a2e',
  skin: '#ffe3cf',
  blush: '#ff9d9d',
  hair: '#7a5240',
  eye: '#2e2226',
  mouth: '#b5545c',
  top: '#a8c8e6', // 상의
  collar: '#fffaf0',
  bottom: '#f3ede2', // 바지
  stitch: '#d9a98f',
  loop: '#f08c8c', // 천 고리
  metal: '#c8ccd6',
  strap: '#8d7a68',
};

function makeGradientMap(levels) {
  const data = new Uint8Array(levels.length * 4);
  levels.forEach((v, i) => data.set([v * 255, v * 255, v * 255, 255].map(Math.round), i * 4));
  const tex = new THREE.DataTexture(data, levels.length, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// 말랑한 천 재질: 툰 셰이딩 위에 펠트 결과 솜털 가장자리를 더함
function makePlushMaterial(color, gradientMap, uniforms, { fuzz = 1, grain = 1 } = {}) {
  const mat = new THREE.MeshToonMaterial({ color, gradientMap });
  mat.userData.plush = true;
  // 꾸미기 색: 위쪽으로 갈수록 섞이는 두 번째 색과 반짝이는 별
  const tint = (mat.userData.tint = { color: { value: new THREE.Color('#ffffff') }, k: { value: 0 }, stars: { value: 0 } });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFuzz = uniforms.fuzz;
    shader.uniforms.uTint2 = tint.color; shader.uniforms.uTintK = tint.k; shader.uniforms.uStars = tint.stars;
    shader.uniforms.uFuzzK = { value: fuzz };
    shader.uniforms.uGrain = { value: grain };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vObjPos;
        uniform float uFuzz; uniform float uFuzzK; uniform float uGrain;
        uniform vec3 uTint2; uniform float uTintK; uniform float uStars;
        float plushHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint2, uTintK * smoothstep(-0.24, 0.26, vObjPos.y));
        if (uStars > 0.0) {
          vec3 cell = floor(vObjPos * 17.0), f = fract(vObjPos * 17.0) - 0.5;
          float on = step(0.8, plushHash(cell)), size = 0.12 + 0.2 * plushHash(cell + 7.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.98, 0.85), uStars * on * (1.0 - smoothstep(size * 0.8, size, length(f))));
        }
        float g = plushHash(floor(vObjPos * 220.0)) * 0.6 + plushHash(floor(vObjPos * 90.0)) * 0.4;
        diffuseColor.rgb *= 1.0 - uGrain * 0.045 * g;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float fres = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float fz = smoothstep(0.5, 0.95, fres) * uFuzz * uFuzzK;
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.08 + 0.06, fz * 0.75);
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'plush';
  return mat;
}

function makeOutlineMaterial(color, uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uWidth: uniforms.width, uResolution: uniforms.resolution },
    vertexShader: /* glsl */ `
      uniform float uWidth;
      uniform vec2 uResolution;
      void main() {
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 vn = normalize(normalMatrix * normal);
        vec2 dir = (projectionMatrix * vec4(vn, 0.0)).xy;
        float len = length(dir);
        dir = len > 1e-5 ? dir / len : vec2(0.0);
        clip.xy += dir * uWidth * clip.w * 2.0 / uResolution;
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
  });
}

function addOutline(mesh, material) {
  const g = mesh.geometry.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  const outline = new THREE.Mesh(merged, material);
  outline.name = `${mesh.name || 'part'}_outline`;
  outline.userData.isOutline = true;
  outline.raycast = () => {};
  mesh.add(outline);
}

// 감쇠 스프링 (말랑한 출렁임에 사용)
class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; this.target = 0; }
  step(dt) {
    const a = -this.k * (this.x - this.target) - this.c * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  }
}


const FLAT = /^Plush_(eye|white|blush|stitch|mouth)/;

/**
 * @param {THREE.Object3D} model  GLTFLoader로 불러온 gltf.scene (mollang.glb)
 */
export function createPlushCharacter(model, options = {}) {
  const gradientMap = makeGradientMap(options.toonLevels || [0.66, 0.86, 1.0]);
  const metalMap = makeGradientMap([0.5, 0.85, 1.2]);
  const uniforms = options.uniforms || { // 여러 인형이 함께 쓰면 외곽선 두께와 화면 크기가 한꺼번에 맞음
    width: { value: options.outlineWidth ?? 2.5 },
    resolution: { value: new THREE.Vector2(1280, 720) },
    fuzz: { value: options.fuzz ?? 1 },
  };
  const cache = new Map();
  const convert = (src) => {
    const key = src.name + src.uuid;
    if (cache.has(key)) return cache.get(key);
    let m;
    if (FLAT.test(src.name)) m = new THREE.MeshBasicMaterial({ color: src.color });
    else if (src.name.startsWith('Metal')) m = new THREE.MeshToonMaterial({ color: src.color, gradientMap: metalMap });
    else m = makePlushMaterial(src.color, gradientMap, uniforms, { fuzz: src.name.startsWith('Plush_hair') ? 0.5 : 1 });
    if (src.name === 'Plush_marsh') m.emissive.set('#40363c'); // 어두운 공간에서도 우유빛이 회색으로 죽지 않게
    m.name = src.name;
    cache.set(key, m);
    return m;
  };

  const doll = model.getObjectByName('Mollang') || model;
  const lineMat = makeOutlineMaterial(options.lineColor || doll.userData.line_color || '#3a2a2e', uniforms);
  // 오목한 천 조각(line_back이 적힌 메시)은 뒤집힌 외곽선 조각이 점처럼 비치지 않게 외곽선을 조금 뒤로 물림
  const lineBackMat = makeOutlineMaterial(lineMat.uniforms.uColor.value, uniforms);
  Object.assign(lineBackMat, { polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8 });
  const meshes = [];
  doll.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const flat = FLAT.test(o.material.name);
    o.material = convert(o.material);
    if (!flat) addOutline(o, o.userData.line_back ? lineBackMat : lineMat);
  }
  const J = (n) => doll.getObjectByName(n);
  const hips = J('hips'), head = J('head');
  const arms = { L: J('arm_L'), R: J('arm_R') };
  const legs = [J('leg_L'), J('leg_R')];
  const tail = J('tail'); // 꼬리가 있는 인형만
  const eyes = ['eye_L', 'eye_R', 'eye_hi_L', 'eye_hi_R'].map(J);
  for (const j of [hips, head, arms.L, arms.R, ...legs, ...(tail ? [tail] : [])]) j.userData.rest = j.quaternion.clone();
  let TOP = doll.userData.keyring_top_z ?? 1.59; // 모자를 쓰면 키링 고리가 올라가서 함께 커짐

  // 키링 체인을 마디(경첩)로 나눠 휘어질 수 있게 함: 링 → 체인3 → 고리
  doll.updateMatrixWorld(true);
  const keyring = J('keyring');
  const keyringY = keyring.position.y, baseTop = TOP;
  const hinges = [];
  let parentHinge = keyring;
  let prevY = 0;
  for (const [y, names] of [[0.06, ['split_ring']], [0.15, ['chain_0']], [0.193, ['chain_1']], [0.238, ['chain_2']], [0.283, ['clasp', 'clasp_ring']]]) {
    const h = new THREE.Group();
    h.name = `chain_hinge_${hinges.length}`;
    parentHinge.add(h);
    h.position.set(0, y - prevY, 0);
    prevY = y;
    h.updateMatrixWorld(true);
    for (const n of names) { const o = J(n); if (o) h.attach(o); }
    hinges.push(h);
    parentHinge = h;
  }
  // 머리 뒤로 축 늘어질 때 각 마디가 꺾이는 정도 (라디안)
  const DRAPE = doll.userData.chain_drape ?? [1.5, 0.5, 0.45, 0.45, 0.5];

  const root = new THREE.Group();
  root.name = 'MollangRig';
  const hanger = new THREE.Group(); hanger.name = 'hanger';
  const squash = new THREE.Group(); squash.name = 'squash';
  const posed = new THREE.Group(); posed.name = 'posed'; // 눕기·일어나기용 기울기
  const holder = new THREE.Group(); holder.name = 'doll';
  root.add(hanger); hanger.add(squash); squash.add(posed); posed.add(holder); holder.add(doll);
  // 바깥(게임 코드)에서 덧붙이는 포즈 값
  const extra = { holdL: 0, holdR: 0, tilt: 0, lift: 0, headYaw: 0, headTilt: 0, eyes: 1, drape: 0, press: 0,
    armL: 0, armR: 0, fwdL: 0, fwdR: 0, splay: 0, legSwing: 1, kickL: 0, kickR: 0, blush: 0, headPress: 0, smile: 0, puff: 0 };
  const blushes = [];
  doll.traverse((o) => { if (/^blush_/.test(o.name)) { o.userData.s0 = o.scale.clone(); o.userData.p0 = o.position.clone(); blushes.push(o); } });
  // 볼 빵빵: 얼굴과 같은 천으로 된 볼록이를 볼 자리에 숨겨 두었다가 부풀림
  const cheeks = [];
  const cheekPos = doll.userData.cheek_pos ?? [0.15, 0.17, 0.205];
  { const face = doll.getObjectByName('face'), headJ = doll.getObjectByName('head');
    const mouthM = doll.getObjectByName('mouth');
    if (mouthM) { mouthM.userData.s0 = mouthM.scale.clone(); mouthM.userData.p0 = mouthM.position.clone(); }
    if (face && headJ) for (const sx of [1, -1]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), face.material);
      m.position.set(cheekPos[0] * sx, cheekPos[1], cheekPos[2]);
      m.scale.setScalar(0.001); m.visible = false;
      headJ.add(m); cheeks.push(m);
    } }

  // 가방끈 (매달기 모드)
  const strap = new THREE.Group(); strap.name = 'bagStrap';
  const strapMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.07, 0.035), makePlushMaterial('#8d7a68', gradientMap, uniforms, { fuzz: 0.3 }));
  addOutline(strapMesh, lineMat);
  strap.add(strapMesh);
  root.add(strap);

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 32),
    new THREE.MeshBasicMaterial({ color: '#3a2a2e', transparent: true, opacity: 0.16, depthWrite: false }));
  shadow.name = 'blobShadow';
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  root.add(shadow);

  const state = { name: options.mode || 'idle', stepped: options.stepped ?? true, fps: options.fps ?? 12 };
  const HANG_LIFT = 0.12;
  const sq = new Spring(220, 9);
  const swX = new Spring(9, 1.1);
  const swZ = new Spring(9, 1.1);
  const headW = new Spring(160, 8);
  let hangBlend = state.name === 'hang' ? 1 : 0;
  let simTime = 0;
  let lastFrame = -1;
  const e = new THREE.Euler();
  const qd = new THREE.Quaternion();
  const turn = (j, x, y, z) => j.quaternion.copy(j.userData.rest).multiply(qd.setFromEuler(e.set(x, y, z)));

  function poke(strength = 1) {
    sq.v -= 3.2 * strength;
    headW.v += 4 * strength * (Math.random() < 0.5 ? -1 : 1);
    if (hangBlend > 0.5) {
      swX.v += (Math.random() * 2 - 1) * 2.2 * strength;
      swZ.v += (Math.random() * 2 - 1) * 2.2 * strength;
    }
  }

  function simulate(t, dt) {
    hangBlend += ((state.name === 'hang' ? 1 : 0) - hangBlend) * (1 - Math.exp(-dt * 6));
    const gust = hangBlend * (Math.sin(t * 1.3) * 0.9 + Math.sin(t * 2.9 + 1) * 0.5);
    swZ.v += gust * 0.9 * dt;
    swX.v += hangBlend * Math.sin(t * 1.9 + 2) * 0.6 * dt;
    if (hangBlend < 0.5) { swX.x *= 1 - Math.min(dt * 8, 1); swZ.x *= 1 - Math.min(dt * 8, 1); }
    if (state.name === 'fall') sq.target = 0.12;
    else if (state.name === 'walk') sq.target = Math.abs(Math.sin(t * 7)) * 0.06 - 0.02;
    else if (state.name === 'idle') sq.target = Math.sin(t * 2.4) * 0.018;
    else sq.target = 0;
    sq.target -= extra.press * 0.32; // 마우스로 꾹 누르는 만큼 납작해짐
    headW.target = -swZ.v * 0.05;
    const sub = 4, h = dt / sub;
    for (let i = 0; i < sub; i++) { sq.step(h); swX.step(h); swZ.step(h); headW.step(h); }
    sq.x = THREE.MathUtils.clamp(sq.x, -0.35, 0.3);
  }

  function applyPose(t) {
    const hb = hangBlend;
    // 서 있을 땐 발바닥, 매달렸을 땐 키링 꼭대기가 눌림·회전의 중심
    hanger.position.y = THREE.MathUtils.lerp(0, TOP + HANG_LIFT, hb);
    holder.position.y = THREE.MathUtils.lerp(0, -TOP, hb);
    hanger.rotation.set(swX.x * hb, 0, swZ.x * hb);
    const syv = 1 + sq.x, sxz = 1 / Math.sqrt(syv);
    squash.scale.set(sxz, syv, sxz);

    posed.rotation.x = extra.tilt;
    posed.position.y = extra.lift;
    const walk = state.name === 'walk' ? 1 : 0;
    const wave = state.name === 'wave' ? 1 : 0;
    const fall = state.name === 'fall' ? 1 : 0; // 허우적
    const lie = state.name === 'lie' ? 1 : 0; // 대자로 뻗음
    const ph = t * 7;
    const fl = Math.sin(t * 16);
    const holdAny = Math.max(extra.holdL, extra.holdR);
    turn(hips, 0, 0, walk * Math.sin(ph) * 0.12 * (1 - 0.7 * holdAny));
    turn(legs[0], walk * extra.legSwing * Math.sin(ph) * 0.5 - extra.kickL + hb * (0.15 - swX.x * 0.6) + fall * fl * 0.5, 0, -hb * swZ.x * 0.5 + lie * 0.35 + fall * 0.3 + extra.splay);
    turn(legs[1], -walk * extra.legSwing * Math.sin(ph) * 0.5 - extra.kickR + hb * (0.05 - swX.x * 0.6) - fall * fl * 0.5, 0, -hb * swZ.x * 0.5 - lie * 0.35 - fall * 0.3 - extra.splay);
    const breathe = Math.sin(t * 2.4) * 0.05;
    // 손에 물건을 쥔 팔은 걸을 때 덜 흔듦 (끊어 그리는 애니메이션에서 긴 도구가 덜덜 떨려 보이지 않게)
    turn(arms.L, -walk * Math.sin(ph) * 0.5 * (1 - 0.9 * extra.holdL) - extra.fwdL, 0,
      breathe + extra.armL + wave * (2.0 + Math.sin(t * 10) * 0.35) - hb * (0.2 + swZ.x * 0.7) - sq.x * 1.5 * (1 - 0.8 * extra.holdL) + fall * (2.3 + fl * 0.4) + lie * 1.1);
    turn(arms.R, walk * Math.sin(ph) * 0.5 * (1 - 0.9 * extra.holdR) - extra.fwdR, 0,
      -breathe - extra.armR + hb * (0.2 - swZ.x * 0.7) + sq.x * 1.5 * (1 - 0.8 * extra.holdR) - fall * (2.3 - fl * 0.4) - lie * 1.1);
    turn(head, -sq.x * 0.4 - fall * 0.2, extra.headYaw, headW.x + wave * 0.12 + walk * Math.cos(ph) * 0.05 + extra.headTilt);

    // 꼬리: 가만히 있을 땐 살랑, 걷거나 손을 흔들 땐 크게, 허우적거릴 땐 파닥파닥
    if (tail) turn(tail, walk * Math.cos(ph) * 0.1, Math.sin(t * 2.1) * 0.12 + walk * Math.sin(ph) * 0.3 + wave * Math.sin(t * 9) * 0.25 + fall * fl * 0.3, Math.sin(t * 2.1 + 0.8) * 0.05 - headW.x * 0.5 - sq.x * 0.6);

    // 머리 쓰다듬기: 머리가 살짝 납작, 볼은 빨갛게 커짐
    head.scale.set(1 + extra.headPress * 0.07, 1 - extra.headPress * 0.13, 1 + extra.headPress * 0.07);
    for (const b of blushes) {
      b.scale.copy(b.userData.s0).multiplyScalar(1 + extra.blush * 0.8 + extra.puff * 0.5);
      b.position.copy(b.userData.p0); b.position.z += extra.puff * 0.07; b.position.x *= 1 - extra.puff * 0.05; b.position.y -= extra.puff * 0.01;
    }
    for (const c of cheeks) { c.visible = extra.puff > 0.02; c.scale.set(1.3, 1.15, 1.05).multiplyScalar(Math.max(0.001, extra.puff)); }
    { const mm = doll.getObjectByName('mouth'); if (mm && mm.userData.s0) { mm.scale.copy(mm.userData.s0); mm.scale.x *= 1 - extra.puff * 0.6; mm.position.copy(mm.userData.p0); mm.position.z += extra.puff * 0.02; } }
    // 체인: drape=0이면 곧게 위로, 1이면 머리 뒤로 걸쳐 늘어짐 (걸을 때 흔들흔들)
    const jig = walk * Math.sin(ph + 1.2) * 0.12 + headW.x * 0.6;
    hinges.forEach((h, i) => {
      h.rotation.x = -extra.drape * DRAPE[i] + extra.drape * (i ? Math.abs(Math.sin(ph)) * walk * 0.08 - sq.x * 0.5 : 0);
      h.rotation.z = extra.drape * jig * (i ? 1 : 0.5) + fall * Math.sin(t * 13 + i) * 0.15;
    });

    const squeeze = sq.x < -0.12;
    const blink = t % 3.6 < 0.12;
    for (const ey of eyes) ey.scale.y = squeeze ? 0.18 : blink ? 0.12 : extra.eyes;
    if (extra.smile > 0.5) for (const ey of eyes) ey.scale.y = 0.14; // 웃는 눈(^^)

    strap.visible = (options.showStrap ?? true) && hb > 0.02;
    strap.position.y = hanger.position.y + 0.035;
    strap.scale.setScalar(Math.max(hb, 0.001));
    const lift = Math.min(hanger.position.y - TOP * hb, 0.6);
    shadow.scale.setScalar(1 - lift * 0.6 - sq.x * 0.4);
    shadow.material.opacity = 0.16 * (1 - lift * 0.8);
  }

  function update(time) {
    const dt = Math.min(Math.max(time - simTime, 0), 0.1);
    simTime = time;
    simulate(time, dt);
    if (state.stepped) {
      const f = Math.floor(time * state.fps);
      if (f === lastFrame) return false;
      lastFrame = f;
    }
    applyPose(time);
    return true;
  }
  update(0);

  // 꾸미기 색을 입는 재질: 마시멜로는 몸 전체, 몽실이와 뭉게는 털, 몰랑이는 윗옷
  const tintMats = [...cache.values()].filter((m) => m.name === 'Plush_marsh' || m.name === 'Plush_fur');
  if (!tintMats.length) tintMats.push(...[...cache.values()].filter((m) => m.name === 'Plush_top'));
  const tintBase = tintMats.map((m) => ({ color: m.color.clone(), glow: m.emissive.clone() }));
  function setTint(t) {
    tintMats.forEach((m, i) => {
      m.color.copy(tintBase[i].color); m.emissive.copy(tintBase[i].glow);
      const u = m.userData.tint;
      u.k.value = t?.colors[1] ? 1 : 0; u.stars.value = t?.stars || 0;
      if (!t) return;
      m.color.set(t.colors[0]); m.emissive.multiply(m.color);
      if (t.colors[1]) u.color.value.set(t.colors[1]);
    });
  }
  function setKeyLift(v) { keyring.position.y = keyringY + v; TOP = baseTop + v; }
  // 화면이 바뀔 때: 출렁임 없이 바로 그 자세로
  function settle(name) {
    state.name = name; hangBlend = name === 'hang' ? 1 : 0; lastFrame = -1;
    for (const s of [sq, swX, swZ, headW]) s.x = s.v = 0;
  }

  return {
    root,
    update,
    poke,
    setState: (name) => (state.name = name),
    setResolution: (w, h) => uniforms.resolution.value.set(w, h),
    state,
    uniforms,
    pickables: () => meshes,
    get top() { return TOP; },
    setTint, setKeyLift, settle,
    gear: () => [], // 게임이 손에 든 도구 같은 덧붙인 물건을 돌려주는 함수로 바꿔 끼움
    withResolution(w, h, draw) { const r = uniforms.resolution.value, x = r.x, y = r.y; r.set(w, h); draw(); r.set(x, y); },
    extra,
    shadow,
    addOutline: (mesh) => addOutline(mesh, lineMat),
    makeToon: (color) => makePlushMaterial(color, gradientMap, uniforms, { fuzz: 0.4, grain: 0.5 }),
    joints: { hanger, squash, hips, head, arms, legs },
  };
}
