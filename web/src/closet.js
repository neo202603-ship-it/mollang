import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import closetBytes from './closet.glb';
import { createBags } from './bags.js';
import { createHeroLevel, HERO_MAX } from './hero-level.js';
import { GOODS_BY_ID, GOODS_LEVEL, GOODS_MAX } from './goods.js';

// 몰랑이 꾸미기: 수집 목록과 저장, 인형에 입히기, 옷장(도감) 화면
// 모양은 Blender에서 만든 closet.glb (blender/build_closet.py). cos_<id> 아래 <id>__<관절> 묶음을 그 관절에 붙임

export const SLOTS = [
  { id: 'hat', name: '모자' }, { id: 'face', name: '얼굴' }, { id: 'body', name: '옷' },
  { id: 'charm', name: '키링' }, { id: 'color', name: '색' },
];
export const RARITY = ['보통', '귀한', '특별'];

// rare: 0 보통, 1 귀한, 2 특별. lift: 키링 고리를 모자 위로 올리는 높이
const LIST = [
  { id: 'ribbon', slot: 'hat', name: '분홍 리본', rare: 0 },
  { id: 'sprout', slot: 'hat', name: '새싹', rare: 0 },
  { id: 'beret', slot: 'hat', name: '빨간 베레모', rare: 0, lift: 0.09 },
  { id: 'beanie', slot: 'hat', name: '방울 털모자', rare: 0, lift: 0.07 },
  { id: 'berry', slot: 'hat', name: '딸기 모자', rare: 1, lift: 0.07 },
  { id: 'bunny', slot: 'hat', name: '토끼 귀', rare: 1 },
  { id: 'frog', slot: 'hat', name: '개구리 모자', rare: 1, lift: 0.07 },
  { id: 'crown', slot: 'hat', name: '왕관', rare: 2 },
  { id: 'wizard', slot: 'hat', name: '꼬마 마법사 모자', rare: 2 },
  { id: 'glasses', slot: 'face', name: '동그란 안경', rare: 0 },
  { id: 'rudolph', slot: 'face', name: '루돌프 코', rare: 0 },
  { id: 'heartglasses', slot: 'face', name: '하트 안경', rare: 1 },
  { id: 'starglasses', slot: 'face', name: '별 안경', rare: 2 },
  { id: 'scarf', slot: 'body', name: '줄무늬 목도리', rare: 0 },
  { id: 'bowtie', slot: 'body', name: '나비넥타이', rare: 0 },
  { id: 'bell', slot: 'body', name: '방울 목걸이', rare: 0 },
  { id: 'backpack', slot: 'body', name: '소풍 가방', rare: 1 },
  { id: 'overall', slot: 'body', name: '멜빵바지', rare: 1 },
  { id: 'tutu', slot: 'body', name: '발레 치마', rare: 1 },
  { id: 'raincoat', slot: 'body', name: '노란 우비', rare: 1 },
  { id: 'cape', slot: 'body', name: '영웅 망토', rare: 2 },
  { id: 'wings', slot: 'body', name: '천사 날개', rare: 2 },
  { id: 'c_star', slot: 'charm', name: '별 키링', rare: 0 },
  { id: 'c_berry', slot: 'charm', name: '딸기 키링', rare: 0 },
  { id: 'c_clover', slot: 'charm', name: '네잎클로버 키링', rare: 0 },
  { id: 'c_moon', slot: 'charm', name: '달님 키링', rare: 1 },
  { id: 'c_pudding', slot: 'charm', name: '푸딩 키링', rare: 1 },
  { id: 'c_mini', slot: 'charm', name: '꼬마 키링', rare: 2 },
  { id: 'c_gem', slot: 'charm', name: '하트 보석 키링', rare: 2 },
  { id: 'pinkmilk', slot: 'color', name: '딸기우유색', rare: 0, tint: ['#ffc9d8'] },
  { id: 'mint', slot: 'color', name: '민트색', rare: 0, tint: ['#bff0dc'] },
  { id: 'lemon', slot: 'color', name: '레몬색', rare: 0, tint: ['#fff0a6'] },
  { id: 'lavender', slot: 'color', name: '라벤더색', rare: 1, tint: ['#d9ccff'] },
  { id: 'choco', slot: 'color', name: '초코색', rare: 1, tint: ['#c99a78'] },
  { id: 'cotton', slot: 'color', name: '솜사탕색', rare: 1, tint: ['#ffc2de', '#b5dcff'] },
  { id: 'galaxy', slot: 'color', name: '은하수색', rare: 2, tint: ['#a78bf0', '#ffb5e6'], stars: 1 },
];
// 능력치: 칸과 귀한 정도로 정해짐 [보통, 귀한, 특별]. 얼굴과 키링은 공격력, 옷과 색은 체력과 방어력, 모자는 골고루
const POWER = {
  hat: { hp: [15, 20, 30], atk: [1, 2, 3], def: [1, 2, 3] },
  face: { hp: [5, 10, 20], atk: [2, 3, 4], def: [1, 1, 2] },
  body: { hp: [20, 30, 40], atk: [1, 1, 2], def: [2, 3, 4] },
  charm: { hp: [5, 10, 20], atk: [2, 3, 4], def: [1, 1, 2] },
  color: { hp: [20, 30, 40], atk: [1, 1, 2], def: [1, 2, 3] },
};
for (const it of LIST) { it.hp = POWER[it.slot].hp[it.rare]; it.atk = POWER[it.slot].atk[it.rare]; it.def = POWER[it.slot].def[it.rare]; }
// 마법서 조각: 조각마다 마법이 다름. 가챠에서 한 번 얻으면 가방에 계속 남음
export const MAGIC_LIST = [
  { id: 'lift', name: '둥실 쿵', line: '물건을 들어 올렸다가 떨어뜨려요. 깨지기도 하고 튀어 오르기도 해요.',
    grow: [['별똥 쿵', '별 꼬리를 달고 떨어지고, 쿵 파동이 둘레의 공을 밀어내요'], ['두 번 쿵', '안 깨진 상자와 가챠 공이 튀어 올라 한 번 더 쿵 떨어져요'], ['땅울림', '빛기둥이 솟고, 범위 바로 바깥의 상자에도 금이 가요'], ['무지개 쿵', '가장 넓고 세요. 온통 무지개빛이에요']] },
  { id: 'squash', name: '쪼글 펑', line: '물건을 쪼글쪼글 쪼그라트렸다가 펑 터뜨려요.',
    grow: [['별 폭죽', '터질 때 별이 사방으로 튀고 둘레의 공을 세게 밀어내요'], ['연쇄 펑', '범위 바깥의 가까운 빈 공까지 줄줄이 터져요'], ['소용돌이 펑', '쪼그라드는 동안 둘레의 공을 빨아들였다가 터져요'], ['무지개 펑', '가장 넓고 세요. 온통 무지개빛이에요']] },
  { id: 'gust', name: '휘휘 쏴아', line: '머리 위에 모은 바람을 바닥에 쏟아 퍼뜨려요. 가벼운 것은 날아가고 무거운 것은 충격을 받아요.',
    grow: [['겹바람', '바람이 두 겹으로 퍼지고 공이 더 멀리 날아가요'], ['회오리 셋', '작은 회오리 세 개가 돌아다니며 한 번 더 때려요'], ['번개 회오리', '회오리가 무거운 것에 닿으면 번개가 쳐요'], ['무지개 태풍', '회오리가 다섯 개로 늘고 온통 무지개빛이에요']] },
];
// 마법은 캐릭터 레벨을 따라 자람 (Neo). 세기와 범위는 레벨마다, 새 효과는 MAGIC_STEPS 레벨마다 하나씩 (위의 grow, 동작은 play.js 에서 F.tier)
export const MAGIC_MAX = HERO_MAX, MAGIC_STEPS = [5, 10, 15, 20];
/** 레벨 → 새 효과를 몇 개 얻었는지 (0~4) */
export const magicTier = (lv) => MAGIC_STEPS.filter((n) => lv >= n).length;
/** 가방에 보여 줄 글: 지금 효과와 다음에 얻을 효과 */
export function magicAbout(it, lv) {
  const t = magicTier(lv), now = it.grow[t - 1], next = it.grow[t];
  return `${it.line}${now ? ` 지금은 "${now[0]}": ${now[1]}.` : ''}${next ? ` 레벨 ${MAGIC_STEPS[t]}이 되면 "${next[0]}".` : ''}`;
}
export const BASE = { hp: 100, atk: 10, def: 10 }; // 아무것도 안 입었을 때
// 입고 있으면 생기는 특별한 힘 (가방 설명에 나옴)
export const HAT = { pow: 1.5, reach: 1.3, mana: 1.3 }; // 마법사 모자를 쓰면: 마법이 물체에 주는 데미지, 닿는 지름, 마나가 차는 속도 (Neo)
const PERK = { raincoat: '비가 와도 방어력이 줄지 않아요', wizard: `쓰고 있으면 마법 위력 ${HAT.pow}배, 범위와 마나 속도 ${HAT.reach}배` };
export const BEST = Object.fromEntries(['hp', 'atk', 'def'].map((k) => [k, BASE[k] + Object.values(POWER).reduce((n, p) => n + p[k][2], 0)])); // 가장 좋은 차림
export const COSMETICS = Object.fromEntries(LIST.map((it) => [it.id, it]));

// 마시멜로 치수로 만든 모양을 다른 캐릭터에게 맞추는 값 (크기, 자리). 칸 이름이나 꾸미기 이름으로 적고, 꾸미기 이름이 먼저
const FIT = {
  mollang: {
    hat: { s: [1.05, 1.03, 1.1], p: [0, 0.0, -0.045] },
    face: { s: [0.98, 1, 0.98], p: [0, -0.04, 0.004] },
    charm: { s: [1, 1, 1], p: [0.005, -0.03, 0] },
  },
  monkey: {
    hat: { s: [0.96, 1, 0.94], p: [0, -0.05, 0] },
    face: { s: [0.95, 1, 1], p: [0, 0, 0] },
    // 깊게 눌러쓰는 모자는 눈을 가리지 않게 조금 위로, 토끼 귀는 머리띠가 머리에 붙게
    beanie: { s: [0.96, 0.917, 0.94], p: [0, 0.02, 0] },
    berry: { s: [0.96, 0.917, 0.94], p: [0, 0.02, 0] },
    frog: { s: [0.96, 0.917, 0.94], p: [0, 0.02, 0] },
    bunny: { s: [0.92, 1, 0.94], p: [0, -0.085, 0] },
  },
  sheep: {
    // 모자는 뿔 사이 털에 폭 얹히게, 깊게 눌러쓰는 모자는 눈을 가리지 않게
    hat: { s: [0.96, 1, 0.94], p: [0, -0.06, 0] },
    beanie: { s: [0.96, 0.95, 0.96], p: [0, 0, 0] },
    berry: { s: [0.96, 0.95, 0.96], p: [0, 0, 0] },
    frog: { s: [0.96, 0.95, 0.96], p: [0, 0, 0] },
    bunny: { s: [0.88, 1, 0.94], p: [0, -0.085, 0] },
    overall: { s: [1.07, 1, 1.08], p: [0, 0, 0] },
  },
};

// 이 꾸미기를 입으면 잠깐 숨기는 것 (물체 이름): 겹쳐서 뚫고 나오는 털이나 주머니
const UNDER = {
  sheep: { overall: ['lucky'], tutu: ['lucky'], raincoat: ['lucky', 'collar'], scarf: ['collar'], bowtie: ['collar'], bell: ['collar'], cape: ['collar'] },
  monkey: { beret: ['tuft'], beanie: ['tuft'], berry: ['tuft'], frog: ['tuft'], crown: ['tuft'], wizard: ['tuft'], overall: ['banana'], tutu: ['banana'], raincoat: ['banana'] },
};
// 제 어깨끈이 이미 있으면 복주머니 끈은 숨김 (끈 두 개가 X자로 겹치지 않게)
const OWN_STRAP = { monkey: 'banana', sheep: 'lucky' };

// ───────────────────────── 저장: 캐릭터마다 가진 것, 입은 것, 아직 안 본 새것을 따로 둠
const SAVE_KEY = 'mollang-closet-2'; // { 캐릭터: { owned, wear, fresh, held } }
const OLD_KEY = 'mollang-closet'; // 두 캐릭터가 함께 쓰던 예전 저장 (지우지 않고 읽기만 함)
function read(key) {
  try { const s = JSON.parse(localStorage.getItem(key)); return s && typeof s === 'object' ? s : null; } catch (e) { return null; }
}
function clean(s) {
  if (!s || typeof s !== 'object') return { owned: ['ribbon'], wear: {}, fresh: ['ribbon'], held: [], magic: [], freshMagic: [] }; // 첫 선물
  const known = (a) => (Array.isArray(a) ? a.filter((id) => COSMETICS[id]) : []);
  const spells = (a) => MAGIC_LIST.map((m) => m.id).filter((id) => Array.isArray(a) && a.includes(id));
  const wear = {};
  // wear[칸]: 이름이면 입은 것, null이면 직접 벗은 것, 없으면 아직 고른 적 없음
  for (const { id } of SLOTS) if (s.wear && id in s.wear) wear[id] = COSMETICS[s.wear[id]]?.slot === id ? s.wear[id] : null;
  const owned = [...new Set(known(s.owned))];
  // held: 가방이 꽉 차서 가게에 맡겨 둔 꾸미기. 칸이 생기면 가방으로 들어옴
  return { owned, wear, fresh: known(s.fresh), held: [...new Set(known(s.held))].filter((id) => !owned.includes(id)), magic: spells(s.magic), freshMagic: spells(s.freshMagic) };
}
function loadSaves(kinds, main) {
  const now = read(SAVE_KEY), old = read(OLD_KEY);
  // 함께 쓰던 때 모은 것은 모두에게 남겨 주고, 입고 있던 차림은 마지막에 고른 캐릭터(main)만 이어 입음
  return Object.fromEntries(kinds.map((k) => [k, clean(now?.[k] ?? (old && { ...old, wear: k === main ? old.wear : {} }))]));
}

let templates = null;
async function loadTemplates() {
  if (!templates) {
    const b = closetBytes;
    templates = (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene;
  }
  return templates;
}

/** kinds: 캐릭터 이름들, main: 마지막에 고른(없으면 기본) 캐릭터 */
export async function createCloset(kinds, main) {
  const tpl = await loadTemplates();
  const saves = loadSaves(kinds, main);
  let save = saves[main]; // 지금 노는 캐릭터의 옷장
  const bags = createBags(kinds, main, (k) => saves[k].owned.length + saves[k].magic.length);
  const hero = createHeroLevel(kinds, main, (k) => bags.top(k));
  const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(saves)); } catch (e) { /* 저장이 막힌 브라우저 */ } };
  let trying = null; // 가게에서 메어 보는 가방
  const used = () => save.owned.length + save.magic.length;
  // 맡겨 둔 것을 빈칸만큼 가방에 넣음
  function unpack() {
    const out = save.held.splice(0, Math.max(0, bags.capacity() - used()));
    save.owned.push(...out); save.fresh.push(...out);
    return out;
  }
  const dolls = []; // { chara, fit, parts: {칸: [Object3D]} }
  const listeners = new Set();
  const changed = () => { store(); dolls.forEach(dress); listeners.forEach((f) => f()); };

  const metalMap = (() => {
    const t = new THREE.DataTexture(new Uint8Array([165, 165, 165, 255, 225, 225, 225, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
  })();
  function paint(root, chara) {
    const mats = new Map(), meshes = [];
    root.traverse((o) => o.isMesh && meshes.push(o));
    for (const o of meshes) {
      const src = o.material;
      if (!mats.has(src.name)) {
        const hex = '#' + src.color.getHexString();
        mats.set(src.name, src.name.startsWith('CosFlat') ? new THREE.MeshBasicMaterial({ color: src.color })
          : src.name.startsWith('CosMetal') ? new THREE.MeshToonMaterial({ color: src.color, gradientMap: metalMap, emissive: src.color.clone().multiplyScalar(0.15), flatShading: /^c_gem/.test(o.name) })
            : chara.makeToon(hex));
      }
      o.material = mats.get(src.name);
      if (!src.name.startsWith('CosFlat')) chara.addOutline(o);
    }
    return root;
  }

  // 가방 몸통(pack)은 등에 붙으니 몸과 함께 움직임
  const jointOf = (chara, name) => (name === 'charm' ? chara.joints.head : chara.root.getObjectByName(name === 'pack' ? 'hips' : name));
  function strip(d, slot) {
    for (const p of d.parts[slot] || []) {
      p.removeFromParent();
      p.traverse((o) => { if (!o.isMesh) return; if (o.userData.isOutline) o.geometry.dispose(); else o.material.dispose(); });
    }
    d.parts[slot] = []; d.on[slot] = null;
  }
  function dress(d) {
    const save = saves[d.kind];
    for (const { id: slot } of SLOTS) {
      const id = (slot === 'body' && trying && save.wear.body === 'backpack' ? null : save.wear[slot]) || null; // 가게에서 메어 볼 때는 소풍 가방을 잠깐 벗음
      if (d.on[slot] === id) continue;
      strip(d, slot);
      d.on[slot] = id;
      const it = COSMETICS[id];
      if (slot === 'color') { d.chara.setTint(it ? { colors: it.tint, stars: it.stars || 0 } : null); continue; }
      if (slot === 'hat') d.chara.setKeyLift(it?.lift || 0);
      if (it) mount(d, slot, `cos_${id}`);
      if (slot === 'charm' && !d.parts.charm.length) d.swing = null;
    }
    const under = UNDER[d.kind] || {};
    for (const n of new Set(Object.values(under).flat())) d.chara.root.getObjectByName(n).visible = !SLOTS.some((s) => under[d.on[s.id]]?.includes(n));
    dressBag(d);
  }
  // 메는 가방: 소풍 가방 꾸미기를 입으면 그것이 대신 보이고, 망토를 입으면 망토 위로 조금 물러나서 멤
  function dressBag(d) {
    const body = saves[d.kind].wear.body, id = trying || (body === 'backpack' ? null : bags.worn(d.kind));
    if (d.on.bag !== id) { strip(d, 'bag'); d.on.bag = id; if (id) mount(d, 'bag', `bag_${id}`); }
    for (const g of d.parts.bag || []) if (g.name.endsWith('__pack')) g.position.z = body === 'cape' ? -0.085 : 0;
    const own = d.chara.root.getObjectByName(OWN_STRAP[d.kind] || '');
    if (own) for (const g of d.parts.bag || []) if (g.name === 'wear_pouch__hips') g.visible = !own.visible;
  }
  function mount(d, slot, name) {
    const fit = FIT[d.kind]?.[name.replace(/^(cos|bag)_/, '')] || FIT[d.kind]?.[slot];
    for (const src of tpl.getObjectByName(name).children) {
      const joint = src.name.split('__')[1], g = new THREE.Group();
      g.name = `wear_${src.name}`;
      for (const m of src.children) g.add(m.clone(true));
      if (fit) { g.scale.set(...fit.s); g.position.set(...fit.p); }
      if (joint === 'charm') { g.position.x += src.position.x; g.position.y += src.position.y - 0.5; g.position.z += src.position.z; d.swing = { g, x: 0, v: 0 }; }
      paint(g, d.chara);
      jointOf(d.chara, joint).add(g);
      d.parts[slot].push(g);
    }
  }

  // ── 아이콘: 게임 속 모양 그대로 작게 찍음
  const icons = new Map();
  let iconKit = null;
  function kit() {
    if (!iconKit) {
      const N = 144, rt = new THREE.WebGLRenderTarget(N, N, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
      const scene = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff3fb', 2.1); sun.position.set(2, 5, 4);
      scene.add(sun, new THREE.AmbientLight('#efe6fb', 1.25));
      iconKit = { N, rt, scene, cam: new THREE.PerspectiveCamera(22, 1, 0.01, 20) };
    }
    return iconKit;
  }
  function icon(name, turn, renderer, chara) {
    if (icons.has(name)) return icons.get(name);
    const { scene, cam } = kit();
    const g = paint(tpl.getObjectByName(name).clone(true), chara);
    g.rotation.y = turn;
    scene.add(g); g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const dist = Math.max(s.x, s.y) * 0.56 / Math.tan(THREE.MathUtils.degToRad(11)) + s.z / 2;
    cam.position.set(c.x, c.y + dist * 0.2, c.z + dist); cam.lookAt(c);
    const url = snap(scene, cam, renderer, chara);
    scene.remove(g);
    g.traverse((o) => { if (!o.isMesh) return; if (o.userData.isOutline) o.geometry.dispose(); else o.material.dispose(); });
    icons.set(name, url);
    return url;
  }
  // 배경 없이 작은 정사각형 그림으로 찍음
  function snap(scene, cam, renderer, chara) {
    const { N, rt } = iconKit, prevRT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
    chara.withResolution(N * 1.6, N * 1.6, () => {
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
    });
    const px = new Uint8Array(N * N * 4); renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
    renderer.setRenderTarget(prevRT); renderer.setClearColor(prevC, prevA);
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const x = cv.getContext('2d'), im = x.createImageData(N, N);
    for (let y = 0; y < N; y++) im.data.set(px.subarray((N - 1 - y) * N * 4, (N - y) * N * 4), y * N * 4);
    x.putImageData(im, 0, 0);
    return cv.toDataURL('image/png');
  }
  /** 지금 차림 그대로의 얼굴 그림. 머리만 찍고, 어떤 자세로 있어도 늘 앞에서 눈을 뜬 모습 */
  function face(renderer, chara) {
    const { cam } = kit(), { root, joints: { head } } = chara, scene = new THREE.Scene();
    const eyes = ['eye_L', 'eye_R', 'eye_hi_L', 'eye_hi_R'].map((n) => root.getObjectByName(n)).filter(Boolean), open = eyes.map((e) => e.scale.y);
    const parent = root.parent, shown = root.visible, up = cam.up.clone(), at = (x, y, z) => head.localToWorld(new THREE.Vector3(x, y, z));
    const worn = chara.gear().filter((o) => o.visible); worn.forEach((o) => { o.visible = false; }); // 헬멧 같은 도구는 빼고 꾸미기만
    eyes.forEach((e) => { e.scale.y = 1; });
    scene.add(root); root.visible = true; root.updateMatrixWorld(true);
    const sun = new THREE.DirectionalLight('#fff3fb', 2.1), sky = new THREE.AmbientLight('#efe6fb', 1.25);
    sun.position.copy(at(2, 5, 4)); sun.target.position.copy(at(0, 0, 0)); scene.add(sun, sun.target, sky);
    for (const o of [sun, sky]) o.layers.enable(1);
    head.traverse((o) => o.layers.enable(1)); cam.layers.set(1);
    cam.up.copy(at(0, 1, 0)).sub(at(0, 0, 0)).normalize(); cam.position.copy(at(0, 0.36, 2.6)); cam.lookAt(at(0, 0.32, 0));
    const url = snap(scene, cam, renderer, chara);
    cam.layers.set(0); cam.up.copy(up); head.traverse((o) => o.layers.disable(1));
    eyes.forEach((e, i) => { e.scale.y = open[i]; }); root.visible = shown; worn.forEach((o) => { o.visible = true; });
    if (parent) parent.add(root); else root.removeFromParent();
    root.updateMatrixWorld(true);
    return url;
  }
  /** 아이템 그림 요소 (색은 동그란 물감) */
  const image = (url) => Object.assign(document.createElement('img'), { src: url, alt: '', draggable: false });
  const bagPicture = (id, renderer, chara) => image(icon(`bag_${id}`, Math.PI - 0.4, renderer, chara));
  function picture(id, renderer, chara) {
    const it = COSMETICS[id];
    if (it.slot !== 'color') return image(icon(`cos_${id}`, id === 'backpack' ? Math.PI - 0.5 : it.slot === 'hat' || it.slot === 'body' ? -0.35 : 0, renderer, chara));
    const el = document.createElement('span'); el.className = 'swatch';
    el.style.background = it.tint.length > 1 ? `linear-gradient(${it.tint[1]}, ${it.tint[0]})` : it.tint[0];
    if (it.stars) el.textContent = '✦';
    return el;
  }

  store(); // 예전 저장에서 옮겨 온 것도 바로 남김
  return {
    get save() { return save; },
    bags,
    /** 캐릭터 레벨 (hero-level.js) */
    hero,
    /** 가방에 든 것의 수 */
    get used() { return used(); },
    /** 가방을 사고 맡겨 둔 것을 넣음. 못 사면 null, 샀으면 들어온 꾸미기 이름들 */
    buyBag(id) { if (!bags.buy(id)) return null; trying = null; if (save.wear.body === 'backpack') save.wear.body = null; const out = unpack(); changed(); return out; },
    buyGood(id) { if (!bags.buyGood(id)) return false; changed(); return true; },
    seeGoods() { if (bags.goodsNew) { bags.seeGoods(); changed(); } },
    wearBag(id) { trying = null; if (save.wear.body === 'backpack') save.wear.body = null; // 고른 가방이 보이게 소풍 가방은 벗음
      bags.wear(id); changed(); },
    tryBag(id) { if (trying === id) return; trying = id; dolls.forEach(dress); },
    bagPicture,
    face,
    /** 고른 캐릭터의 옷장으로 바꿈 */
    use(kind) { save = saves[kind]; bags.use(kind); hero.use(kind); listeners.forEach((f) => f()); },
    /** 모든 캐릭터가 모은 것을 처음 상태로 (되돌릴 수 없음). 저장만 비우므로 바로 뒤에 화면을 새로 열어야 함.
     *  예전 저장(OLD_KEY)도 지움: 남겨 두면 나중에 새 캐릭터가 생길 때 거기서 다시 옮겨 옴 */
    wipe() {
      for (const k in saves) { const now = saves[k]; saves[k] = clean(null); if (now === save) save = saves[k]; }
      try { localStorage.removeItem(OLD_KEY); } catch (e) { /* 저장이 막힌 브라우저 */ }
      store(); bags.wipe(); hero.wipe();
    },
    onChange: (f) => listeners.add(f),
    /** 인형에 지금 차림을 입히고, 앞으로 바뀔 때마다 따라 바뀌게 함 */
    attach(chara, kind) { const d = { chara, kind, parts: {}, on: {}, swing: null }; dolls.push(d); dress(d); return d; },
    detach(d) { for (const s of SLOTS) strip(d, s.id); strip(d, 'bag'); dolls.splice(dolls.indexOf(d), 1); },
    has: (id) => save.owned.includes(id),
    knows: (id) => save.magic.includes(id),
    /** 마법서 조각을 가방에 넣음. 자리를 내주고 가게로 간 꾸미기가 있으면 돌려줌 */
    learn(id) { if (save.magic.includes(id)) return null; let moved = null; save.magic.push(id); save.freshMagic.push(id);
      // 조각은 얻자마자 써야 하니 언제나 들어감. 자리가 없으면 안 입은 꾸미기 하나를 가게에 맡김
      if (used() > bags.capacity()) {
        const out = save.owned.findLast((k) => save.wear[COSMETICS[k].slot] !== k);
        if (out) { save.owned = save.owned.filter((k) => k !== out); save.fresh = save.fresh.filter((k) => k !== out); save.held.push(out); moved = COSMETICS[out]; }
      }
      changed();
      return moved;
    },
    seenMagic() { if (save.freshMagic.length) { save.freshMagic = []; changed(); } },
    /** 지금 노는 캐릭터의 능력치: 기본 + 레벨 + 입은 것 */
    stats() {
      const s = { ...BASE }, up = hero.stats();
      for (const k in s) s[k] += up[k];
      for (const { id } of SLOTS) { const it = COSMETICS[save.wear[id]]; if (it) { s.hp += it.hp; s.atk += it.atk; s.def += it.def; } }
      return s;
    },
    wearing: (id) => save.wear[COSMETICS[id].slot] === id,
    wear(id) { if (!save.owned.includes(id)) return; save.wear[COSMETICS[id].slot] = id; changed(); },
    takeOff(slot) { save.wear[slot] = null; changed(); },
    seen(ids) { const n = save.fresh.length; save.fresh = save.fresh.filter((id) => !ids.includes(id)); if (save.fresh.length !== n) changed(); },
    /**
     * 공간을 깬 선물 하나. stars(0~3)는 직접 깬 정도: 별이 많을수록 귀한 것이 잘 나오고(0개와 1개는 같음), 별 3개면 보통은 안 나옴.
     * 이미 가진 것은 나오지 않음. 다 모았으면 null. 가방이 꽉 찼으면 가게에 맡겨 둠(held)
     */
    award(stars, rand = Math.random) {
      const left = [0, 1, 2].map((r) => LIST.filter((it) => it.rare === r && !save.owned.includes(it.id) && !save.held.includes(it.id)));
      if (!left.some((l) => l.length)) return null;
      const odds = [[0.8, 0.18, 0.02], [0.4, 0.48, 0.12], [0, 0.7, 0.3]][Math.max(stars, 1) - 1];
      let x = rand(), r = 0;
      while (r < 2 && x >= odds[r]) x -= odds[r++];
      // 그 등급을 다 모았으면 가까운 등급에서 (별이 많으면 위쪽부터)
      const order = [r, ...(stars > 1 ? [r + 1, r + 2, r - 1, r - 2] : [r - 1, r + 1, r - 2, r + 2])];
      const pool = left[order.find((k) => left[k]?.length)];
      const it = pool[Math.floor(rand() * pool.length)];
      if (used() >= bags.capacity()) { save.held.push(it.id); store(); return { ...it, held: true }; }
      save.owned.push(it.id); save.fresh.push(it.id);
      const slot = it.slot;
      const auto = !(slot in save.wear) && it.id !== 'backpack'; // 아직 고른 적 없는 칸이면 바로 입어 봄 (소풍 가방은 메고 있는 가방을 가리니 빼고)
      if (auto) save.wear[slot] = it.id;
      store(); // 입은 모습과 새것 표시는 선물이 열리는 순간 refresh()로
      return { ...it, auto };
    },
    refresh() { dolls.forEach(dress); listeners.forEach((f) => f()); },
    picture,
    /** 키링 장식 흔들기: tilt는 머리 기울기나 걸음에서 오는 힘 */
    update(dt, time) {
      for (const d of dolls) {
        const s = d.swing; if (!s || !d.on.charm) continue;
        const walk = d.chara.state.name === 'walk' ? Math.sin(time * 7) * 7 : Math.sin(time * 1.7) * 0.5;
        const h = Math.min(dt, 0.05);
        s.v += (walk - 60 * s.x - 3 * s.v) * h; s.x = THREE.MathUtils.clamp(s.x + s.v * h, -0.7, 0.7);
        s.g.rotation.set(s.x * 0.8, 0, Math.max(s.x, -0.1) * 0.7);
      }
    },
    list: LIST,
  };
}

// ───────────────────────── 가방 화면: 위에는 인형, 아래에는 꾸미기 도감, 마법 조각 모음, 가방 가게. 여는 동안 게임은 멈춤
export function createClosetScreen({ closet, chara: first, renderer, canvas, name, onClose, onBuy, magicIcon }) {
  const el = document.querySelector('#closet');
  let chara = first;
  const tabs = el.querySelector('.tabs'), gridEl = el.querySelector('.grid'), info = el.querySelector('.info'), count = el.querySelector('.count'), stats = el.querySelector('.stats'), coins = el.querySelector('.coins b');
  el.querySelector('h2').textContent = `${name} 가방`;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#3b3166');
  const sun = new THREE.DirectionalLight('#fff3fb', 2.1); sun.position.set(2, 5, 4);
  scene.add(sun, new THREE.AmbientLight('#efe6fb', 1.15));
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.07, 48), chara.makeToon('#ffd59e')); disc.position.y = -0.04;
  chara.addOutline(disc);
  const stand = new THREE.Group(); stand.add(disc); scene.add(stand); // 인형이 서는 자리
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  let open = false, tab = 'all', pick = null, keep = null, time = 0, spin = 0, drag = null, waveUntil = 0;

  function resize() {
    if (tab === 'all') layoutAll(); else el.querySelector('.sheet').style.top = '';
    const w = canvas.clientWidth, h = canvas.clientHeight, side = w > h;
    // 도감이 덮지 않는 자리의 가운데에 인형이 오게
    const sheet = el.querySelector('.sheet').getBoundingClientRect();
    if (side && sheet.left < 80) return; // 전체 보기가 화면을 다 덮어서 인형이 안 보임
    const vw = side ? sheet.left : w, vh = side ? h : sheet.top;
    stand.visible = side || vh > 120; // 칸이 화면을 다 쓰면 머리 끝만 삐죽 보이지 않게
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(13));
    const top = 64, need = Math.max(2.2 * h / Math.max(vh - top, 80), 1.25 * h / vw);
    const dist = need / (2 * half);
    camera.position.set(0, 0.78 + dist * 0.12, dist); camera.lookAt(0, 0.74, 0);
    camera.setViewOffset(w, h, side ? (w - vw) / 2 : 0, side ? -top / 2 : (h - vh - top) / 2, w, h);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', () => open && resize());

  function tell(id, locked) {
    if (tab === 'bag') { tellBag(id); return; }
    if (tab === 'all') { tellAll(id); return; }
    info.replaceChildren();
    if (!id) { info.textContent = tab === 'magic' ? `가챠에서 나온 마법서 조각이 모여요. 조각마다 마법이 달라요. 마법은 캐릭터 레벨이 오를수록 세지고, 레벨 ${MAGIC_STEPS.join(', ')}에 새 효과가 생겨요.` : '공간을 깰 때마다 하나씩 모여요. 상자를 직접 깨면 더 귀한 것이 나와요.'; return; }
    const it = COSMETICS[id], b = document.createElement('b');
    b.textContent = locked ? '???' : it.name;
    info.append(b, ` ${RARITY[it.rare]}${locked ? ' · 아직 못 찾았어요' : closet.wearing(id) ? ' · 입고 있어요' : ''} · 체력 +${it.hp}, 공격력 +${it.atk}, 방어력 +${it.def}${PERK[it.id] && !locked ? `. ${PERK[it.id]}` : ''}`);
  }
  // ── 가방 가게: 톡 하면 메어 보고, 아래 버튼으로 삼
  const coinText = (n) => `금화 ${n.toLocaleString('ko-KR')}개`;
  function tellBag(id) {
    if (GOODS_BY_ID[id]) { tellGood(id); return; }
    const { bags, save } = closet, wait = save.held.length;
    info.replaceChildren();
    if (!id) { info.textContent = wait ? `가방이 꽉 차서 꾸미기 ${wait}개를 가게에 맡겨 두었어요. 더 큰 가방을 사면 바로 들어와요.` : '공을 터트리고 상자를 깨면 금화가 모여요. 단계가 오르면 더 큰 가방이 나와요.'; if (!wait && bags.goodsOpen) info.textContent = `카드와 아이템은 게임 화면 맨 아래 도구 줄에서 써요. 종류마다 ${GOODS_MAX}개까지 가질 수 있어요.`; return; }
    const it = bags.list.find((x) => x.id === id), st = bags.status(id), b = document.createElement('b');
    b.textContent = it.name;
    info.append(b, ` ${it.slots}칸${{ have: bags.worn() === id ? ' · 메고 있어요' : ' · 가지고 있어요', level: ` · ${it.level}단계에 가면 살 수 있어요`, coins: ` · 금화가 ${(it.price - bags.coins).toLocaleString('ko-KR')}개 더 필요해요`, ok: '' }[st]}`);
    if (st !== 'ok') return;
    const buy = document.createElement('button'); buy.className = 'buy'; buy.textContent = `${coinText(it.price)}로 사기`;
    buy.addEventListener('click', () => {
      const out = closet.buyBag(id); if (!out) return;
      chara.poke(1); onBuy?.(); draw();
      info.replaceChildren(Object.assign(document.createElement('b'), { textContent: `${it.name}, 이제 내 거!` }), out.length ? ` 맡겨 둔 꾸미기 ${out.length}개도 들어왔어요.` : ` ${it.slots}칸까지 넣을 수 있어요.`);
    });
    info.append(buy);
  }
  // 마법 카드와 특수 아이템: 톡 하면 설명이 나오고, 아래 버튼으로 삼. 여러 개 살 수 있음
  function tellGood(id) {
    const { bags } = closet, it = GOODS_BY_ID[id], st = bags.goodStatus(id), b = document.createElement('b');
    b.textContent = it.name;
    info.replaceChildren(b, ` ${it.line}${it.type === 'card' ? ' 마나 없이 바로 나가고, 한 번 쓰면 사라져요.' : ''}${{ level: ` ${GOODS_LEVEL}단계에 가면 살 수 있어요.`, full: ` ${GOODS_MAX}개를 다 가지고 있어요.`, coins: ` 금화가 ${(it.price - bags.coins).toLocaleString('ko-KR')}개 더 필요해요.`, ok: '' }[st]}`);
    if (st !== 'ok') return;
    const buy = document.createElement('button'); buy.className = 'buy'; buy.textContent = `${coinText(it.price)}로 사기`;
    buy.addEventListener('click', () => { if (!closet.buyGood(id)) return; chara.poke(1); onBuy?.(); draw(); tellGood(id); });
    info.append(buy);
  }
  function goodCells(type) {
    const { bags } = closet;
    return bags.goods.filter((it) => it.type === type).map((it) => {
      const st = bags.goodStatus(it.id), n = bags.stock(it.id), b = document.createElement('button');
      b.className = `cell bag good ${st}${pick === it.id ? ' pick' : ''}`; b.dataset.id = it.id;
      b.setAttribute('aria-label', `${it.name}, ${st === 'level' ? `${GOODS_LEVEL}단계부터` : coinText(it.price)}${n ? `, ${n}개 가짐` : ''}`);
      b.append(Object.assign(document.createElement('img'), { src: magicIcon(it.id) || '', alt: '', draggable: false }), small('nm', it.name), small('price', st === 'level' ? `${GOODS_LEVEL}단계부터` : coinText(it.price)));
      if (n) b.append(small('own', `${n}개`));
      b.addEventListener('click', () => { pick = it.id; closet.tryBag(null); chara.poke(0.4); draw(); tellGood(it.id); });
      return b;
    });
  }
  // 카드와 아이템이 열리기 전에는 가방이 먼저, 열린 뒤에는 카드와 아이템이 먼저
  function shopCells() {
    const goods = [small('sect', '마법 카드'), ...goodCells('card'), small('sect', '특수 아이템'), ...goodCells('item')], bagList = [small('sect', '가방'), ...bagCells()];
    return closet.bags.goodsOpen ? [...goods, ...bagList] : [...bagList, ...goods];
  }
  function bagCells() {
    const { bags } = closet;
    return bags.list.map((it) => {
      const st = bags.status(it.id), b = document.createElement('button');
      b.className = `cell bag ${st}${pick === it.id ? ' pick' : ''}`; b.dataset.id = it.id;
      b.setAttribute('aria-pressed', String(bags.worn() === it.id));
      const n = document.createElement('span'); n.className = 'nm'; n.textContent = it.name;
      const s = document.createElement('span'); s.className = 'slots'; s.textContent = `${it.slots}칸`;
      const p = document.createElement('span'); p.className = 'price';
      p.textContent = st === 'have' ? (bags.worn() === it.id ? '메는 중' : '가짐') : st === 'level' ? `${it.level}단계부터` : coinText(it.price);
      b.append(closet.bagPicture(it.id, renderer, chara), n, s, p);
      b.addEventListener('click', () => {
        pick = it.id;
        if (st === 'have') closet.wearBag(it.id); else closet.tryBag(it.id);
        chara.poke(0.7); draw(); tellBag(it.id);
      });
      return b;
    });
  }
  // ── 전체 보기: 가방의 모든 칸을 한 화면에. 빈칸도 보이고, 못 들어가 가게에 맡긴 것은 아래에 따로
  const small = (cls, text) => Object.assign(document.createElement('span'), { className: cls, textContent: text });
  function tellAll(id) {
    const { save, bags } = closet, left = bags.capacity() - closet.used, b = document.createElement('b');
    info.replaceChildren(b);
    const act = (text, f) => { const x = document.createElement('button'); x.className = 'act'; x.textContent = text; x.addEventListener('click', f); info.append(x); };
    const shop = () => { leaveTab(); go('bag'); };
    if (!id) {
      b.textContent = left > 0 ? `빈칸 ${left}개` : '가방이 꽉 찼어요!';
      info.append(left > 0 ? ' · 물건을 누르면 무엇인지 알려 줘요.' : ' 새로 얻는 꾸미기는 가게에 맡겨 두고, 더 큰 가방을 사면 들어와요.');
      if (left <= 0) act('가방 가게', shop);
      return;
    }
    const spell = MAGIC_LIST.find((m) => m.id === id);
    if (spell) { b.textContent = spell.name; info.append(` 마법 · ${magicAbout(spell, closet.hero.now().level)}`); return; }
    const it = COSMETICS[id], held = save.held.includes(id), on = closet.wearing(id);
    b.textContent = it.name;
    info.append(` ${RARITY[it.rare]} ${SLOTS.find((s) => s.id === it.slot).name} · 체력 +${it.hp}, 공격력 +${it.atk}, 방어력 +${it.def}${PERK[id] ? `. ${PERK[id]}` : ''}${held ? ' · 자리가 없어 가게에 있어요' : ''}`);
    if (held) act('가방 가게', shop);
    else act(on ? '벗기' : '입기', () => { if (on) closet.takeOff(it.slot); else { closet.wear(id); waveUntil = time + 1.5; } chara.poke(0.7); draw(); tellAll(id); });
  }
  function slot(id, held) {
    const { save } = closet, it = COSMETICS[id], spell = !it && MAGIC_LIST.find((m) => m.id === id), b = document.createElement('button');
    const on = !!it && !held && closet.wearing(id), isNew = save.fresh.includes(id) || save.freshMagic.includes(id);
    b.className = `slot ${it ? `r${it.rare}` : 'magic'}${on ? ' on' : ''}${held ? ' held' : ''}${pick === id ? ' pick' : ''}${isNew ? ' fresh' : ''}`;
    b.dataset.id = id; b.dataset.n = 'N';
    b.setAttribute('aria-label', `${(it || spell).name}${on ? ', 입고 있어요' : held ? ', 가게에 맡겨 둠' : ''}${isNew ? ', 새것' : ''}`);
    b.append(it ? closet.picture(id, renderer, chara) : Object.assign(document.createElement('img'), { src: magicIcon(id) || '', alt: '', draggable: false }), small('nm', (it || spell).name));
    if (on) b.append(small('tag', '입음'));
    b.addEventListener('click', () => { pick = id; chara.poke(0.4); draw(); tellAll(id); });
    return b;
  }
  function drawAll(save) {
    const order = new Map(SLOTS.map((s, i) => [s.id, i]));
    const mine = [...save.magic, ...[...save.owned].sort((a, b) => order.get(COSMETICS[a].slot) - order.get(COSMETICS[b].slot))];
    const box = document.createElement('div'); box.className = 'slots-all';
    const empty = Array.from({ length: Math.max(0, closet.bags.capacity() - mine.length) }, () => Object.assign(document.createElement('span'), { className: 'slot empty' }));
    box.append(...mine.map((id) => slot(id)), ...empty);
    gridEl.replaceChildren(box);
    if (save.held.length) {
      const wait = document.createElement('div'); wait.className = 'slots-all wait'; wait.append(...save.held.map((id) => slot(id, true)));
      gridEl.append(small('waiting', `못 들어가서 가게에 맡긴 것 ${save.held.length}개`), wait);
    }
    layoutAll();
  }
  // 세로 화면의 전체 보기: 모든 칸이 스크롤 없이 들어오면 위쪽을 비워 인형을 보여 줌.
  // 칸 이름이 보이는 크기(74px)로 되면 인형을 되도록 크게, 안 되면 칸을 줄여서라도 조금은 보이게, 그래도 안 되면 칸이 화면을 다 씀
  function layoutAll() {
    const sheet = el.querySelector('.sheet'), h = canvas.clientHeight;
    sheet.style.top = '';
    if (canvas.clientWidth > h) { fitSlots(); return; }
    for (const [room, least] of [[0.44, 74], [0.38, 74], [0.32, 74], [0.32, 46], [0.28, 46]]) {
      if (h * room < 200) continue; // 제목 줄 아래로 인형이 보일 만큼은 있어야 함
      sheet.style.top = `${Math.round(h * room)}px`;
      const { size, fits } = fitSlots();
      if (fits && size >= least) return;
    }
    sheet.style.top = '';
    fitSlots();
  }
  // 모든 칸이 스크롤 없이 들어오는 가장 큰 칸 크기를 고름 (너무 작아지면 멈추고 스크롤)
  function fitSlots() {
    const all = [...gridEl.querySelectorAll('.slots-all')]; if (!all.length) return { size: 0, fits: false };
    const css = getComputedStyle(gridEl), gap = 6, w = gridEl.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    const h = gridEl.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - (all.length > 1 ? 40 : 0);
    const size = (cols) => Math.floor((w - gap * (cols - 1)) / cols);
    let cols = Math.max(3, Math.ceil(w / 112));
    const fits = () => all.reduce((sum, b) => sum + Math.ceil(b.children.length / cols) * (size(cols) + gap), 0) <= h;
    while (size(cols + 1) >= 46 && !fits()) cols++;
    gridEl.style.setProperty('--cols', cols); gridEl.style.setProperty('--slot', `${size(cols)}px`);
    gridEl.classList.toggle('tiny', size(cols) < 74);
    return { size: size(cols), fits: fits() };
  }
  const TABS = [{ id: 'all', name: '전체' }, ...SLOTS, { id: 'magic', name: '마법' }, { id: 'bag', name: '가게' }];
  // 마법 조각 모음: 조각을 누르면 무슨 마법인지 알려 줌
  function drawMagic(save) {
    gridEl.replaceChildren(...MAGIC_LIST.map((it) => {
      const have = closet.knows(it.id), b = document.createElement('button');
      b.className = `cell magic${have ? '' : ' locked'}${save.freshMagic.includes(it.id) ? ' fresh' : ''}`; b.dataset.n = 'N'; b.dataset.id = it.id;
      b.setAttribute('aria-label', have ? `${it.name} 마법서 조각` : '아직 못 찾은 마법서 조각');
      const n = document.createElement('span'); n.className = 'nm'; n.textContent = have ? it.name : '???';
      const p = document.createElement('span'); p.className = 'pw'; p.textContent = have ? '마나 가득' : '가챠에서 나와요';
      b.append(Object.assign(document.createElement('img'), { src: magicIcon(it.id) || '', alt: '', draggable: false }), n, p);
      b.addEventListener('click', () => {
        const t = document.createElement('b'); t.textContent = have ? it.name : '???';
        info.replaceChildren(t, have ? ` ${magicAbout(it, closet.hero.now().level)}` : ' 아직 못 찾은 조각이에요. 반짝이는 가챠 캡슐을 열어 보세요.'); chara.poke(0.4);
      });
      return b;
    }));
  }
  function draw() {
    const { save, list, bags } = closet;
    count.textContent = `${closet.used} / ${bags.capacity()}칸`; count.classList.toggle('full', closet.used >= bags.capacity());
    coins.textContent = bags.coins.toLocaleString('ko-KR');
    el.classList.toggle('shop', tab === 'bag'); el.classList.toggle('whole', tab === 'all');
    const st = closet.stats(), lv = closet.hero.now();
    stats.querySelector('.lvl b').textContent = lv.level; stats.querySelector('.lvl small').textContent = lv.max ? '만렙' : `경험치 ${lv.have} / ${lv.need}`;
    stats.querySelector('.lvl u').style.width = `${lv.have / lv.need * 100}%`;
    for (const k of ['hp', 'atk', 'def']) {
      stats.querySelector(`.${k} b`).textContent = st[k];
      stats.querySelector(`.${k} small`).textContent = st[k] > BASE[k] ? `+${st[k] - BASE[k]}` : '';
    }
    tabs.replaceChildren(...TABS.map((s) => {
      const b = document.createElement('button'); b.textContent = s.name; b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(s.id === tab));
      const n = s.id === 'magic' ? save.freshMagic.length : save.fresh.filter((id) => COSMETICS[id].slot === s.id).length;
      if (s.id !== tab && n) { b.classList.add('fresh'); b.dataset.n = n; b.setAttribute('aria-label', `${s.name}, 새것 ${n}개`); }
      if (s.id === 'bag' && tab !== 'bag' && (bags.canGrow || bags.goodsNew)) { b.classList.add('fresh'); b.dataset.n = '!'; b.setAttribute('aria-label', bags.goodsNew ? '가게, 새로 들어온 것이 있어요' : '가게, 살 수 있는 가방이 있어요'); }
      b.addEventListener('click', () => { leaveTab(); go(s.id); });
      return b;
    }));
    if (tab === 'all') { drawAll(save); return; }
    if (tab === 'magic') { drawMagic(save); return; }
    if (tab === 'bag') { gridEl.replaceChildren(...shopCells()); return; }
    const none = document.createElement('button'); none.className = 'cell'; none.setAttribute('aria-pressed', String(!save.wear[tab]));
    { const x = document.createElement('span'); x.className = 'none'; const n = document.createElement('span'); n.className = 'nm'; n.textContent = tab === 'color' ? '원래 색' : '없음'; none.append(x, n); }
    none.addEventListener('click', () => { closet.takeOff(tab); chara.poke(0.4); draw(); tell(); });
    gridEl.replaceChildren(none, ...list.filter((it) => it.slot === tab).map((it) => {
      const have = closet.has(it.id), b = document.createElement('button');
      b.className = `cell r${it.rare}${have ? '' : ' locked'}${save.fresh.includes(it.id) ? ' fresh' : ''}`;
      b.dataset.id = it.id; b.dataset.n = 'N';
      b.setAttribute('aria-pressed', String(closet.wearing(it.id)));
      b.setAttribute('aria-label', have ? it.name : `아직 못 찾은 ${RARITY[it.rare]} 꾸미기`);
      const n = document.createElement('span'); n.className = 'nm'; n.textContent = have ? it.name : '???';
      const p = document.createElement('span'); p.className = 'pw'; p.textContent = `체력+${it.hp}\n공격+${it.atk} 방어+${it.def}`;
      b.append(closet.picture(it.id, renderer, chara), n, p);
      b.addEventListener('click', () => {
        if (!have) { tell(it.id, true); return; }
        if (closet.wearing(it.id)) closet.takeOff(tab); else { closet.wear(it.id); waveUntil = time + 1.5; if (it.id === 'backpack' || it.id === 'wings' || it.id === 'cape') spin = 2.5; }
        chara.poke(0.7); draw(); tell(it.id);
      });
      return b;
    }));
  }
  function go(to) { tab = to; pick = null; draw(); tell(); gridEl.scrollTop = 0; resize(); }
  function leaveTab() {
    if (tab === 'all') { closet.seenMagic(); closet.seen(closet.list.map((it) => it.id)); return; } // 한눈에 다 봤으니 새것 표시를 모두 지움
    if (tab === 'magic') closet.seenMagic();
    else if (tab === 'bag') { pick = null; closet.tryBag(null); closet.seeGoods(); }
    else closet.seen(closet.list.filter((it) => it.slot === tab).map((it) => it.id));
  }

  canvas.addEventListener('pointerdown', (e) => { if (!open) return; e.stopImmediatePropagation(); drag = { id: e.pointerId, x: e.clientX }; }, true);
  window.addEventListener('pointermove', (e) => { if (drag && drag.id === e.pointerId) { spin += (e.clientX - drag.x) * 0.012; drag.x = e.clientX; } });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, (e) => { if (drag && drag.id === e.pointerId) drag = null; });
  canvas.addEventListener('wheel', (e) => { if (open) { e.stopImmediatePropagation(); e.preventDefault(); } }, { capture: true, passive: false });
  window.addEventListener('keydown', (e) => { if (!open) return; e.stopImmediatePropagation(); if (e.key === 'Escape') hide(); }, true);
  el.querySelector('.close').addEventListener('click', () => hide());

  function show(at, slot) {
    if (open) return;
    open = true; time = at; spin = 0; waveUntil = 0;
    tab = slot || 'all'; pick = null;
    const { root, extra } = chara;
    // 게임 속 자세를 적어 두고, 손에 든 것과 신발은 잠깐 숨김
    keep = { parent: root.parent, pos: root.position.clone(), rot: root.rotation.clone(), extra: { ...extra }, state: chara.state.name,
      hidden: chara.gear().filter((o) => o.visible), shadowY: chara.shadow.position.y };
    keep.hidden.forEach((o) => (o.visible = false));
    for (const k of Object.keys(extra)) extra[k] = 0;
    Object.assign(extra, { eyes: 1, legSwing: 1, drape: 1 });
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); chara.shadow.position.y = 0.003;
    stand.add(root);
    chara.settle('idle');
    el.hidden = false; document.body.classList.add('closet-open');
    draw(); tell(); resize();
  }
  function hide() {
    if (!open) return;
    leaveTab();
    open = false; drag = null;
    const { root, extra } = chara;
    keep.parent.add(root); root.position.copy(keep.pos); root.rotation.copy(keep.rot); chara.shadow.position.y = keep.shadowY;
    Object.assign(extra, keep.extra);
    keep.hidden.forEach((o) => (o.visible = true));
    chara.settle(keep.state);
    el.hidden = true; document.body.classList.remove('closet-open');
    onClose?.();
  }
  return {
    show, hide,
    /** 놀다가 캐릭터를 바꾸면 이 화면의 인형도 바꿈 */
    use(next, nextName) { chara = next; el.querySelector('h2').textContent = `${nextName} 가방`; },
    get open() { return open; },
    frame(dt) {
      time += dt;
      chara.state.name = time < waveUntil ? 'wave' : 'idle';
      const rest = tab === 'bag' ? 2.6 : 0; // 가게에서는 등을 보여 줌
      if (!drag) spin -= (spin - rest) * (1 - Math.exp(-dt * (tab === 'bag' ? 4 : 0.9))) * (time < waveUntil ? 0.2 : 1);
      chara.root.rotation.y = spin;
      closet.update(dt, time);
      chara.update(time);
    },
    render: () => renderer.render(scene, camera),
  };
}
