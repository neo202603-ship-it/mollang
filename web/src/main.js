import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPlushCharacter } from './character.js';
import glbBytes from './mollang.glb';

async function start() {

const canvas = document.querySelector('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#f4e9d6');

// 조명: 방향광 하나 + 은은한 환경광 (툰 셰이딩은 빛 방향이 분명할수록 예쁨)
const sun = new THREE.DirectionalLight('#fff8ee', 2.2);
sun.position.set(2.5, 4, 3.5);
scene.add(sun);
scene.add(new THREE.AmbientLight('#e8dcff', 0.9));

// 바닥: 그림자 없는 평면 원판 + 외곽선 느낌의 테두리
const ground = new THREE.Mesh(new THREE.CircleGeometry(1.2, 64), new THREE.MeshBasicMaterial({ color: '#e6d3b0' }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const rim = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.225, 64), new THREE.MeshBasicMaterial({ color: '#2a1d24' }));
rim.rotation.x = -Math.PI / 2;
rim.position.y = 0.001;
scene.add(rim);

const gltf = await new GLTFLoader().parseAsync(glbBytes.buffer.slice(glbBytes.byteOffset, glbBytes.byteOffset + glbBytes.byteLength), '');
const chara = createPlushCharacter(gltf.scene);
scene.add(chara.root);
window.__chara = chara;

// 카메라: 원근 / 정사영(2D 게임처럼 원근 없는 화면)
const persp = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
let camera = persp;
const target = new THREE.Vector3(0, 0.88, 0);
const controls = new OrbitControls(camera, canvas);
controls.target.copy(target);
controls.enableDamping = true;
controls.minDistance = 2;
controls.maxDistance = 9;

const VIEWS = {
  front: new THREE.Vector3(0, 0.35, 1),
  quarter: new THREE.Vector3(0.75, 0.35, 0.85),
  side: new THREE.Vector3(1, 0.2, 0.02),
};
function setView(name) {
  const dir = VIEWS[name].clone().normalize();
  camera.position.copy(target).addScaledVector(dir, 5.4);
  controls.target.copy(target);
  controls.update();
}

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  const pr = renderer.getPixelRatio();
  chara.setResolution(w * pr, h * pr);
  persp.aspect = w / h;
  persp.updateProjectionMatrix();
  const half = 1.1;
  ortho.left = (-half * w) / h;
  ortho.right = (half * w) / h;
  ortho.top = half;
  ortho.bottom = -half;
  ortho.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

function useOrtho(on) {
  const next = on ? ortho : persp;
  next.position.copy(camera.position);
  next.quaternion.copy(camera.quaternion);
  camera = next;
  controls.object = camera;
  controls.update();
}

// ── UI
const $ = (s) => document.querySelector(s);
document.querySelectorAll('[data-anim]').forEach((b) =>
  b.addEventListener('click', () => {
    chara.setState(b.dataset.anim);
    document.querySelectorAll('[data-anim]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }),
);
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
$('#stepped').addEventListener('change', (e) => (chara.state.stepped = e.target.checked));
$('#ortho').addEventListener('change', (e) => useOrtho(e.target.checked));
$('#outline').addEventListener('input', (e) => {
  chara.uniforms.width.value = Number(e.target.value);
  $('#outlineVal').textContent = e.target.value;
});
$('#fuzz').addEventListener('input', (e) => (chara.uniforms.fuzz.value = Number(e.target.value)));
$('#poke').addEventListener('click', () => chara.poke(1));
// 인형을 누르면 꾹
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
canvas.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY]));
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  ndc.set((e.clientX / canvas.clientWidth) * 2 - 1, -(e.clientY / canvas.clientHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (ray.intersectObjects(chara.pickables(), false).length) chara.poke(1);
});
$('#export').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([glbBytes], { type: 'model/gltf-binary' }));
  a.download = 'mollang.glb';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

resize();
setView('quarter');

const timer = new THREE.Timer();
function frame(ts) {
  timer.update(ts);
  controls.update();
  chara.update(timer.getElapsed());
  renderer.render(scene, camera);
}
if (!new URLSearchParams(location.search).has('still')) renderer.setAnimationLoop(frame);
window.__render = (t, view) => {
  if (view) setView(view);
  chara.update(t);
  renderer.render(scene, camera);
};
window.__setOrtho = useOrtho;

}
start();
