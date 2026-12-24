import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPlushCharacter } from './character.js';
import mollangBytes from './mollang.glb';
import marshBytes from './marshmallow.glb';
import monkeyBytes from './monkey.glb';
import sheepBytes from './sheep.glb';

// 게임을 시작할 때 캐릭터를 고르는 화면. 고른 캐릭터의 인형(createPlushCharacter 결과)을 돌려줌

export const CHARACTERS = [
  { id: 'marshmallow', name: '마시멜로', bytes: marshBytes }, // 주인공 (처음에 골라져 있음)
  { id: 'mollang', name: '몰랑이', bytes: mollangBytes },
  { id: 'monkey', name: '몽실이', bytes: monkeyBytes },
  { id: 'sheep', name: '뭉게', bytes: sheepBytes },
];
const SAVE_KEY = 'mollang-character-2'; // 주인공이 마시멜로로 바뀌면서 예전 기억은 쓰지 않음

const uniforms = { width: { value: 2.5 }, resolution: { value: new THREE.Vector2(1280, 720) }, fuzz: { value: 1 } }; // 모든 인형이 함께 씀: 놀다가 캐릭터를 바꿔도 먼저 만든 물건의 외곽선이 그대로 맞음

export async function loadCharacter({ bytes }) {
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return createPlushCharacter(gltf.scene, { uniforms, showStrap: false });
}

export function remember(id) { try { localStorage.setItem(SAVE_KEY, id); } catch (e) { /* 저장이 막힌 브라우저 */ } }
/** 마지막에 고른 캐릭터를 잊음: 주인공이 다시 골라져 있음 */
export function forgetCharacter() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 저장이 막힌 브라우저 */ } }
function remembered() { try { return localStorage.getItem(SAVE_KEY); } catch (e) { return null; } }

/** 처음에 골라져 있을 캐릭터: 마지막에 고른 캐릭터, 없으면 주인공 */
export const firstCharacter = () => (CHARACTERS.find((c) => c.id === remembered()) || CHARACTERS[0]).id;

export async function selectCharacter(renderer, canvas, closet) {
  // 주소에 ?char=marshmallow 처럼 적으면 고르는 화면 없이 바로 시작
  const direct = CHARACTERS.find((c) => c.id === new URLSearchParams(location.search).get('char'));
  if (direct) {
    const chara = await loadCharacter(direct);
    closet.attach(chara, direct.id); closet.use(direct.id);
    return { ...direct, chara };
  }

  const screen = document.querySelector('#select');
  const buttons = [...screen.querySelectorAll('[data-char]')];
  const go = screen.querySelector('#select-go');
  document.body.classList.add('selecting');
  screen.hidden = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3b3166');
  const sun = new THREE.DirectionalLight('#fff3fb', 2.1);
  sun.position.set(2, 5, 4);
  scene.add(sun, new THREE.AmbientLight('#efe6fb', 1.15));
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);

  const dolls = await Promise.all(CHARACTERS.map(loadCharacter));
  const outfits = dolls.map((chara, i) => closet.attach(chara, CHARACTERS[i].id)); // 저마다 자기 옷장에서 입은 모습으로
  const GAP = 0.86; // 캐릭터 사이 거리
  const stands = dolls.map((chara, i) => {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.07, 48), chara.makeToon('#c9b8ff'));
    disc.position.y = -0.04;
    chara.addOutline(disc);
    chara.extra.drape = 1;
    g.add(disc, chara.root);
    scene.add(g);
    return { g, disc, size: 1 };
  });

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, pr = renderer.getPixelRatio();
    renderer.setSize(w, h, false);
    dolls.forEach((d) => d.setResolution(w * pr, h * pr));
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const low = h < 520; // 가로로 눕힌 휴대폰: 아래 버튼 자리를 비우려고 더 멀리, 조금 위로
    // 세로 화면에서는 두 줄로 나눠 크게 보여 줌
    const cols = h > w * 1.2 ? Math.ceil(dolls.length / 2) : dolls.length, rows = Math.ceil(dolls.length / cols);
    const pair = buttons[0].parentElement, cell = pair.clientHeight / rows;
    const wide = ((cols - 1) / 2 * GAP + 0.5) / (half * camera.aspect); // 폭에 들어오는 거리
    // 두 줄일 때는 한 칸 높이에 캐릭터(1.5)와 이름 단추(92px)가 함께 들어오는 거리
    const dist = Math.max(wide, rows > 1 ? h * 1.5 / (2 * half * (cell - 92)) : (low ? 1.5 : 1.15) / half);
    const unit = h / (2 * half * dist); // 거리 1이 화면에서 몇 픽셀인지
    const step = cell / unit;
    stands.forEach(({ g }, i) => {
      const row = Math.floor(i / cols), n = Math.min(cols, dolls.length - row * cols);
      g.position.set((i % cols - (n - 1) / 2) * GAP, -row * step, 0);
    });
    // 이름 단추가 저마다 자기 캐릭터 바로 아래에 오게
    pair.style.gridTemplateColumns = `repeat(${cols}, ${GAP * unit}px)`;
    // 두 줄일 때는 첫 줄 발판이 첫 칸 이름 단추 바로 위에 오도록 맞춤
    const mid = rows > 1 ? (pair.offsetTop + cell - 92 - h / 2) / unit : low ? 0.2 : 0.6;
    camera.position.set(0, mid + dist * (rows > 1 ? 0.12 : 0.14), dist);
    camera.lookAt(0, mid, 0);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  let time = 0, picked = 0, pickedAt = 0;
  function pick(i, greet) {
    picked = i; pickedAt = greet ? time : -9;
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    stands.forEach((s, j) => s.disc.material.color.set(i === j ? '#ffd59e' : '#7f74b5'));
    if (greet) dolls[i].poke(0.8);
  }
  pick(CHARACTERS.findIndex((c) => c.id === firstCharacter()), false);

  let last = null;
  renderer.setAnimationLoop((ms) => {
    const dt = last === null ? 0 : Math.min((ms - last) / 1000, 0.05);
    last = ms; time += dt;
    dolls.forEach((d, i) => {
      const s = stands[i];
      s.size += ((i === picked ? 1.06 : 0.86) - s.size) * (1 - Math.exp(-dt * 9));
      s.g.scale.setScalar(s.size);
      d.setState(i === picked && time - pickedAt < 1.6 ? 'wave' : 'idle');
      d.update(time);
    });
    closet.update(dt, time);
    renderer.render(scene, camera);
  });

  buttons.forEach((b, i) => b.addEventListener('click', () => pick(i, true)));
  buttons.forEach((b, i) => { b.querySelector('span').append(Object.assign(document.createElement('small'), { textContent: `레벨 ${closet.hero.now(CHARACTERS[i].id).level}` })); });
  go.disabled = false;
  go.textContent = '시작하기';
  await new Promise((done) => go.addEventListener('click', done, { once: true }));

  go.disabled = true;
  go.textContent = '준비 중…';
  // 게임을 불러오는 동안 화면이 멈추기 전에 글자가 먼저 바뀌도록 한 장 그리고 넘어감
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  renderer.setAnimationLoop(null);
  window.removeEventListener('resize', resize);
  const chosen = CHARACTERS[picked], chara = dolls[picked];
  remember(chosen.id); closet.use(chosen.id);
  scene.remove(...stands.map((s) => s.g));
  outfits.forEach((o, i) => i !== picked && closet.detach(o));
  stands.forEach((s, i) => {
    s.g.remove(dolls[i].root);
    (i === picked ? s.disc : s.g).traverse((o) => o.isMesh && o.geometry.dispose());
    if (i !== picked) dolls[i].root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  });
  chara.extra.drape = 0;
  chara.setState('idle');
  return { ...chosen, chara };
}

export function closeSelect() {
  document.querySelector('#select').hidden = true;
  document.body.classList.remove('selecting');
}
