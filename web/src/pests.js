import * as THREE from 'three';
import { rng } from './worlds.js';

// ── 방해꾼 (Neo): 주인공의 체력을 깎는 것들. 모두 때리기 전에 티를 내서 피할 수 있고, 데미지는 hurt() 하나로만 줌 (방어력 먼저, 그다음 체력)
//  유성: 바닥에 빨간 동그라미가 뜬 자리에 떨어짐 / 해파리: 다가와서 촉수로 찰싹 / 선인장: 닿으면 따끔
//  밤송이: 굴러다니다 닿으면 따끔, 도구로 깨거나 발로 찰 수 있음 / 먹구름: 따라다니다 번개, 바람(마법, 송풍기)으로 날려 보냄
export const PEST_DMG = { meteor: 18, jelly: 10, storm: 11, bur: 8, cactus: 6 };
// 단계(1부터)마다 나오는 수. gap: 유성 사이 시간(초)
const at = (lv, table) => table.reduce((v, [from, n]) => (lv >= from ? n : v), 0);
export const pestPlan = (lv) => ({
  gap: at(lv, [[1, 40], [2, 30], [4, 24], [7, 19], [12, 16]]),
  bur: at(lv, [[2, 1], [4, 2], [7, 3], [11, 4]]),
  jelly: at(lv, [[3, 1], [9, 2]]),
  cactus: at(lv, [[4, 1], [8, 2]]),
  storm: at(lv, [[5, 1], [16, 2]]),
  power: Math.min(1.25, 1 + (lv - 1) * 0.015), // 단계가 올라갈수록 조금씩 아프게
});
const WARN = { meteor: 1.7, jelly: 1.4, storm: 1.4 }; // 때리기 전에 보여 주는 시간
const REACH = { meteor: 0.8, jelly: 1.15, storm: 0.55 };
const SAFE_T = 2.2; // 한 번 맞은 뒤 다시 안 맞는 시간
const BUR_R = 0.24;

export function createPests(X) {
  const { sfx, floorR } = X;
  let env = null, plan = null, list = [], marks = [], safe = 0, quiet = 0, mercy = false, pace = 1, naps = 0, meteorT = 0, told = {}, count = {}, rand = Math.random;
  const ringGeo = new THREE.RingGeometry(0.93, 1, 48), discGeo = new THREE.CircleGeometry(1, 48);
  const dist = (p) => Math.hypot(p.x - X.pos.x, p.z - X.pos.z);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const once = (k, text) => { if (!told[k]) { told[k] = true; X.tell(text); } };

  // 맞음: 깜짝 놀라 폴짝 뛰며 살짝 밀려남
  function hit(kind, from, line) {
    if (safe > 0 || !X.hittable()) return false;
    safe = SAFE_T; count[kind] = (count[kind] || 0) + 1; X.hurt(PEST_DMG[kind] * plan.power * Math.max(0.4, 0.8 ** naps)); X.ouch(from); X.say(line);
    return true;
  }
  // 위험은 한 번에 하나씩: 다른 표시가 떠 있거나 방금 끝났으면 기다림 (동시에 몰아치지 않게)
  const turn = () => X.free() && !marks.length && quiet <= 0 && safe <= 0;
  // 바닥에 뜨는 위험 표시: 테두리 안이 점점 차오르고, 다 차면 때림
  function mark(kind, x, z, color) {
    const g = new THREE.Group(), r = REACH[kind];
    const mat = (o) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const ring = new THREE.Mesh(ringGeo, mat(0.95)), disc = new THREE.Mesh(discGeo, mat(0.38));
    for (const m of [ring, disc]) { m.userData.shared = true; m.rotation.x = -Math.PI / 2; g.add(m); }
    ring.position.y = 0.035; disc.position.y = 0.03; ring.scale.setScalar(r); disc.scale.setScalar(0.01); g.position.set(x, 0, z); env.group.add(g);
    const M = { kind, x, z, r, t: 0, T: WARN[kind], g, disc, ring }; marks.push(M); return M;
  }
  function unmark(M) { const i = marks.indexOf(M); if (i < 0) return; marks.splice(i, 1); quiet = 2.5; M.g.parent?.remove(M.g); M.ring.material.dispose(); M.disc.material.dispose(); }
  function stepMark(M, dt) { M.t += dt; const u = Math.min(M.t / M.T, 1); M.disc.scale.setScalar(Math.max(0.01, M.r * u)); M.ring.material.opacity = 0.65 + 0.3 * Math.sin(M.t * 16); return u; }

  function spawn(level) {
    env = X.env(); plan = pestPlan(level + 1); rand = rng(level * 53 + 11); list = []; marks = []; safe = quiet = naps = 0; meteorT = Math.max(12, plan.gap * 0.6); told = {}; count = {};
    // 선인장: 사막에는 원래 있고, 다른 공간에는 몇 개 더 심음
    if (!env.floaters.some((m) => m.userData.kind === 'cactus')) for (let i = 0; i < plan.cactus; i++) {
      const [x, z] = X.findSpot(rand, { rMin: 3, gapCube: 1.5, gapCap: 1.4 });
      X.addProp('cactus', x, 0, z, 0.8 + rand() * 0.2);
    }
    // 해파리: 바다에 떠 있던 해파리가 먼저 나서고, 다른 공간에는 새로 떠다님
    const own = env.floaters.filter((m) => m.userData.jelly);
    for (let i = 0; i < plan.jelly; i++) {
      const a = rand() * 6.28, m = own[i] || X.addProp('jelly', Math.cos(a) * 4.5, 2.4, Math.sin(a) * 4.5, 1);
      m.userData.pest = true; m.userData.vis = 1; m.scale.setScalar(m.userData.s0);
      list.push({ kind: 'jelly', m, body: m.children[0], rest: 10 + i * 6, away: 0, M: null, lash: 0, home: 2.4 });
    }
    for (let i = 0; i < plan.bur; i++) {
      const [x, z] = X.findSpot(rand, { rMin: 2.6, gapCube: 0.9, gapCap: 0.9 }), m = X.model('bur');
      X.clearBalls(x, z, BUR_R + 0.05); m.position.set(x, BUR_R, z); env.group.add(m);
      const a = rand() * 6.28; list.push({ kind: 'bur', pest: true, mesh: m, r: BUR_R, dir: a, turn: 2 + rand() * 3, vx: 0, vz: 0, y: 0, vy: 0, spin: 0, daze: 0, dead: false });
    }
    for (let i = 0; i < plan.storm; i++) {
      const m = X.model('storm'); m.position.set((i ? 1 : -1) * 4, 2.95, -2); m.scale.setScalar(0.85); env.group.add(m);
      const body = m.getObjectByName('storm_body'); list.push({ kind: 'storm', m, mat: body.material, dark: body.material.color.clone(), rest: 14 + i * 9, near: 0, M: null, side: i ? 0.5 : -0.5, blown: null });
    }
  }
  function clear() { for (const M of [...marks]) unmark(M); for (const o of list) if (o.rock) o.rock.parent?.remove(o.rock); list = []; }

  // ── 유성
  function callMeteor(x, z) {
    const M = mark('meteor', x, z, '#ff4b3e'), rock = X.model('meteor'), a = Math.random() * 6.28;
    rock.position.set(x + Math.cos(a) * 3, 6.5, z + Math.sin(a) * 3); env.group.add(rock);
    list.push({ kind: 'meteor', M, rock, from: rock.position.clone(), puff: 0 }); sfx.fallAway(0.5);
    once('meteor', '유성이 떨어져요. 빨간 동그라미에서 비켜요');
    if (dist(M) < M.r + 0.3) X.say(pick(['앗, 하늘에서 뭔가 온다!', '유성이다! 피하자!', '머리 위가 뜨거워!']));
  }
  function meteor(o, dt) {
    const u = stepMark(o.M, dt), k = u * u, p = o.rock.position;
    p.set(o.from.x + (o.M.x - o.from.x) * k, o.from.y + (0.25 - o.from.y) * k, o.from.z + (o.M.z - o.from.z) * k);
    o.rock.rotation.x += dt * 5; o.rock.rotation.z += dt * 3;
    if ((o.puff -= dt) < 0) { o.puff = 0.035; X.sparkle(p, pick(['#ffb13d', '#ff6a3d', '#ffe27a']), (Math.random() - 0.5) * 0.4, 0.9, (Math.random() - 0.5) * 0.4, 0.42); }
    if (u < 1) return true;
    const { x, z } = o.M; o.rock.parent?.remove(o.rock); unmark(o.M);
    X.ring(x, z, '#ffb13d', 1.4); X.shards(p, ['#7f5560', '#ff9e33', '#5d3f49'], 12, 0.09); sfx.smash(0.7); sfx.thud(1); X.quake(x, z, 1.7);
    for (const b of list) if (b.kind === 'bur' && Math.hypot(b.mesh.position.x - x, b.mesh.position.z - z) < REACH.meteor) crack(b);
    if (dist({ x, z }) < REACH.meteor) hit('meteor', { x, z }, pick(['으악, 뜨거워!', '쿵! 유성에 맞았어…', '아야야! 별이 왜 떨어져!']));
    return false;
  }

  // ── 해파리: 다가와서 (분홍 동그라미) 촉수를 뒤로 뺐다가 찰싹
  function jelly(o, dt) {
    const m = o.m, u = m.userData;
    if (!env.floaters.includes(m)) { if (o.M) unmark(o.M); return false; } // 마법에 부서짐
    if (u.mag) { if (o.M) { unmark(o.M); o.M = null; } o.rest = Math.max(o.rest, 6); return true; }
    const d = dist(m.position), dx = (X.pos.x - m.position.x) / (d || 1), dz = (X.pos.z - m.position.z) / (d || 1);
    o.rest -= dt * pace; o.away = Math.max(0, o.away - dt);
    const hunting = o.rest <= 0 && !o.away, wantY = o.away ? 3.6 : hunting && d < 2.4 ? 1.25 : o.home;
    u.base += (wantY - u.base) * (1 - Math.exp(-dt * 1.6));
    if (hunting) { // 바라보며 다가옴
      const face = Math.atan2(dx, dz); m.rotation.y += Math.atan2(Math.sin(face - m.rotation.y), Math.cos(face - m.rotation.y)) * (1 - Math.exp(-dt * 5));
    }
    let v = 0;
    if (o.away) v = -0.9; else if (hunting && !o.M && o.lash <= 0) v = d > 0.95 ? 0.5 : d < 0.8 ? -0.4 : 0; else if (!hunting) v = d < 2.6 ? -0.35 : 0;
    m.position.x += dx * v * dt; m.position.z += dz * v * dt;
    const rr = Math.hypot(m.position.x, m.position.z), max = floorR - 0.4; if (rr > max) { m.position.x *= max / rr; m.position.z *= max / rr; }
    if (!o.M && hunting && o.lash <= 0 && d < 1.05 && u.base < 1.6 && turn()) {
      o.M = mark('jelly', m.position.x, m.position.z, '#ff5fae'); sfx.crackle(0.4);
      once('jelly', '촉수가 와요. 분홍 동그라미에서 비켜요'); X.say(pick(['해파리가 화났나 봐!', '촉수가 꿈틀거려…!']));
    }
    let tilt = 0, long = 1;
    if (o.M) {
      const k = stepMark(o.M, dt); tilt = 0.7 * k; long = 1 - 0.15 * k; m.position.x = o.M.x + Math.sin(o.M.t * 45) * 0.02 * k;
      if (k >= 1) {
        const M = o.M; unmark(M); o.M = null; o.lash = 0.55; o.rest = 14 + Math.random() * 5; sfx.whoosh(1);
        if (dist(M) < M.r) { if (hit('jelly', M, pick(['찌릿! 촉수에 맞았어!', '아얏, 따끔따끔해!', '찰싹! 으으, 저려…']))) { o.rest += 8; X.arc(m.position.clone(), new THREE.Vector3(X.pos.x, 0.8, X.pos.z)); } } // 맞혔으면 한참 쉼
      }
    } else if (o.lash > 0) { o.lash -= dt; const k = Math.sin(Math.min(1, (0.55 - o.lash) / 0.55) * Math.PI); tilt = -1.15 * k; long = 1 + 0.55 * k; }
    const e = 1 - Math.exp(-dt * 22); o.body.rotation.x += (tilt - o.body.rotation.x) * e; o.body.scale.y += (long - o.body.scale.y) * e;
    return true;
  }
  function shoo(o, sec) { if (o.M) { unmark(o.M); o.M = null; } o.away = sec; o.rest = sec + 5; sfx.squeak(1); }

  // ── 가시 밤송이: 데굴데굴 돌아다님. 공, 상자, 장식물은 돌아감
  function bur(o, dt) {
    if (o.dead) return false;
    const p = o.mesh.position; o.daze = Math.max(0, o.daze - dt);
    if (o.daze <= 0 && (o.turn -= dt) < 0) { o.turn = 2 + Math.random() * 3; o.dir += (Math.random() - 0.5) * 2.4; }
    const go = o.daze > 0 ? 0 : 0.4, fr = Math.exp(-dt * 1.4); o.vx *= fr; o.vz *= fr;
    const vx = o.vx + Math.sin(o.dir) * go, vz = o.vz + Math.cos(o.dir) * go, x0 = p.x, z0 = p.z;
    p.x += vx * dt; p.z += vz * dt; o.vy -= 9 * dt; o.y = Math.max(0, o.y + o.vy * dt); if (!o.y) o.vy = 0;
    let bump = false;
    const off = (x, z, min) => { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < min && d > 1e-4) { p.x = x + dx / d * min; p.z = z + dz / d * min; bump = true; } };
    for (const b of env.balls) if (!b.held && !b.falling && b.y < 0.3) off(b.mesh.position.x, b.mesh.position.z, b.r + o.r);
    for (const c of env.cubes) if (!c.broken && !c.float) off(c.g.position.x, c.g.position.z, 0.33 + o.r);
    for (const c of env.capsules) if (!c.opened && !c.inBall && !c.away && !c.falling) off(c.g.position.x, c.g.position.z, 0.2 + o.r);
    for (const q of list) if (q !== o && q.kind === 'bur') off(q.mesh.position.x, q.mesh.position.z, o.r * 2);
    if (X.pushFromProps(p, o.r)) bump = true;
    const r = Math.hypot(p.x, p.z), max = floorR - 0.35;
    if (r > max) { if (Math.hypot(o.vx, o.vz) > 1.6) return fling(o); p.x *= max / r; p.z *= max / r; o.dir = Math.atan2(-p.x, -p.z) + (Math.random() - 0.5); }
    else if (bump && o.turn > 0.4) { o.turn = 0.4 + Math.random() * 0.5; o.dir += 1.2 + Math.random(); }
    p.y = o.r + o.y;
    // 얼굴은 화면 쪽을 보고 좌우로 데굴: 얼굴이 늘 보이게 크게 돌지는 않음
    o.spin += Math.hypot(p.x - x0, p.z - z0) / o.r; o.mesh.rotation.set(0.12 * Math.sin(o.spin * 2), 0.35 * Math.sin(o.dir), (o.daze > 0 ? 0.35 : 0.22) * Math.sin(o.daze > 0 ? o.daze * 14 : o.spin * 2));
    const d = dist(p), min = o.r + 0.3;
    if (d < min && X.pos.y < 0.35 && X.hopY() < 0.5 && o.daze <= 0) {
      if (hit('bur', p, pick(['앗, 따가워!', '아얏! 가시다!', '따끔! 밤송이잖아…']))) once('bur', '밤송이는 톡 눌러 깰 수 있어요');
      const nx = (p.x - X.pos.x) / (d || 1), nz = (p.z - X.pos.z) / (d || 1); o.vx = nx * 1.5; o.vz = nz * 1.5; o.vy = 1.6; o.dir = Math.atan2(nx, nz); o.turn = 3;
    }
    return true;
  }
  function crack(o) { if (o.dead) return; o.dead = true; env.group.remove(o.mesh); const p = o.mesh.position; X.shards(p, ['#a4b84f', '#e9e08c', '#b97a4c'], 12, 0.07); X.ring(p.x, p.z, '#e9e08c', 0.7); X.coins(p); sfx.smash(0.5); }
  function fling(o) { crack(o); return false; } // 세게 날아가면 바닥 끝에서 부서짐

  // ── 심술 먹구름: 머리 위로 따라와 (노란 동그라미) 번개. 치고 나면 하얘져서 한동안 쉼
  function storm(o, dt, t) {
    const p = o.m.position;
    if (o.blown) { o.blown.t += dt; p.x += o.blown.x * dt * 6; p.z += o.blown.z * dt * 6; p.y += dt * 1.5; o.m.rotation.z += dt * 5; if (o.blown.t < 1.6) return true; env.group.remove(o.m); return false; }
    o.rest -= dt * pace; const mad = o.rest <= 0;
    let k = 0;
    if (o.M) {
      k = stepMark(o.M, dt); p.x += Math.sin(t * 60) * 0.012;
      if (k >= 1) {
        const M = o.M; unmark(M); o.M = null; o.rest = 18 + Math.random() * 6; o.near = 0;
        X.bolt(new THREE.Vector3(M.x, 0, M.z)); sfx.zap(0.8); X.ring(M.x, M.z, '#ffe14d', 0.8);
        if (dist(M) < M.r) { if (X.umbrella()) X.say('우산이 번개를 막아 줬어!'); else if (hit('storm', M, pick(['찌리릿! 번개 맞았어!', '으갸갸갹!', '머리가 뽀글뽀글해졌어…']))) o.rest += 7; }
      }
    } else {
      // 쉬는 동안엔 옆에서 어슬렁, 화나면 머리 위로
      const tx = X.pos.x + (mad ? 0 : o.side * 5 + Math.sin(t * 0.3) * 1.5), tz = X.pos.z - (mad ? 0.35 : 2.2), dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), v = Math.min(d * 1.5, mad ? 0.75 : 0.6) * dt;
      if (d > 0.02) { p.x += dx / d * v; p.z += dz / d * v; }
      if (mad && d < 0.7 && X.free()) o.near += dt; 
      if (o.near > 1.2 && turn()) { o.near = 0; o.M = mark('storm', X.pos.x, X.pos.z, '#ffd23d'); sfx.crackle(0.6); once('storm', '번개가 쳐요. 노란 동그라미에서 비켜요'); X.say(pick(['우르릉…? 머리 위다!', '먹구름이 또 심술이야!'])); }
    }
    p.y = 2.95 + Math.sin(t * 1.6 + o.side) * 0.07; o.m.scale.setScalar(0.85 * (1 + 0.14 * k));
    o.mat.color.copy(o.dark).lerp(_white, mad ? 0 : THREE.MathUtils.clamp(o.rest / 6, 0, 0.55)); if (k) o.mat.color.lerp(_yellow, 0.35 * (0.5 + 0.5 * Math.sin(t * 40)) * k);
    return true;
  }
  const _white = new THREE.Color('#ffffff'), _yellow = new THREE.Color('#ffe14d');

  const STEP = { meteor, jelly, bur, storm };
  function update(dt, t) {
    if (!plan || !env || env !== X.env()) return;
    // 쓰러져 쪽잠을 잤으면 한동안 봐줌 (연달아 쓰러지지 않게)
    if (X.napping()) { if (!mercy) { mercy = true; naps++; safe = Math.max(safe, 4); meteorT += 12; for (const o of list) if (o.rest != null) o.rest = Math.max(o.rest, 0) + 14; } } else mercy = false;
    if (X.free()) { safe = Math.max(0, safe - dt); if (!marks.length) quiet = Math.max(0, quiet - dt); }
    if (X.calm()) { for (const M of [...marks]) unmark(M); for (const o of list) { o.M = null; if (o.rock) { o.rock.parent?.remove(o.rock); o.gone = true; } } list = list.filter((o) => !o.gone); return; } // 문이 열리면 모두 얌전해짐
    pace = (X.late() ? 0.4 : 1) * Math.max(0.15, 0.6 ** naps); // 남은 시간이 적으면 뜸하게 (못 깨는 단계가 없게)
    if (X.free()) meteorT -= dt * pace;
    if (meteorT < 0 && turn()) {
      meteorT = plan.gap * (0.8 + Math.random() * 0.4);
      // 셋에 둘은 주인공 근처, 나머지는 아무 데나
      const a = Math.random() * 6.28, near = Math.random() < 0.67, r = near ? Math.random() * 0.35 : 1.5 + Math.random() * 3.5; let x = (near ? X.pos.x : 0) + Math.cos(a) * r, z = (near ? X.pos.z : 0) + Math.sin(a) * r;
      const q = Math.hypot(x, z), max = floorR - 0.7; if (q > max) { x *= max / q; z *= max / q; } callMeteor(x, z);
    }
    for (const o of [...list]) if (!STEP[o.kind](o, dt, t)) list.splice(list.indexOf(o), 1);
    // 선인장: 스치기만 해도 따끔
    if (safe <= 0 && X.pos.y < 0.5) for (const m of env.floaters) if (m.userData.kind === 'cactus' && !m.userData.mag && !(m.userData.prick > t) && dist(m.position) < X.propR(m) + 0.34) { if (hit('cactus', m.position, pick(['따끔! 선인장이다!', '아야, 가시에 찔렸어!']))) { m.userData.prick = t + 15; once('cactus', '선인장은 돌아서 가요'); } // 옆에서 일해도 계속 찔리지 않게 한참 쉼
      break; }
  }
  // 도구로 때림 (x, z 둘레 r). 맞은 것이 있으면 true. dmg가 0이면 발로 뻥
  function strike(x, z, r, dmg) {
    let n = 0;
    for (const o of list) {
      if (o.kind === 'bur' && Math.hypot(o.mesh.position.x - x, o.mesh.position.z - z) < r + o.r) {
        n++; const dx = o.mesh.position.x - X.pos.x, dz = o.mesh.position.z - X.pos.z, d = Math.hypot(dx, dz) || 1;
        if (dmg && X.damage(o, dmg)) crack(o); else { const v = dmg ? 1.2 : 3.4; o.vx = dx / d * v; o.vz = dz / d * v; o.vy = 1.8; o.daze = 5; sfx.bonk(0.8, o.r); }
      } else if (o.kind === 'jelly' && Math.hypot(o.m.position.x - x, o.m.position.z - z) < r + 0.35 && o.m.userData.base < 2) { n++; shoo(o, dmg ? 16 : 9); }
    }
    return n > 0;
  }
  // 바람: 밤송이와 해파리는 밀려나고, 먹구름은 멀리 날아가 이 공간에는 다시 안 옴. test(p): 바람이 닿는지
  function blow(test, power = 1) {
    for (const o of list) {
      const p = o.kind === 'bur' ? o.mesh.position : o.kind === 'meteor' ? null : o.m.position; if (!p || !test(p)) continue;
      const dx = p.x - X.pos.x, dz = p.z - X.pos.z, d = Math.hypot(dx, dz) || 1;
      if (o.kind === 'storm') { if (!o.blown) { if (o.M) { unmark(o.M); o.M = null; } o.blown = d > 0.3 ? { t: 0, x: dx / d, z: dz / d } : { t: 0, x: 0.8, z: -0.6 }; sfx.fallAway(0.4); X.say('먹구름이 휘이잉~ 날아갔다!'); } }
      else if (o.kind === 'jelly') { if (!o.away) shoo(o, 14); }
      else { o.vx = dx / d * 5 * power; o.vz = dz / d * 5 * power; o.vy = 2; o.daze = 3; }
    }
  }
  return {
    spawn, clear, update, strike, blow, list: () => list, count: () => count, marks: () => marks, callMeteor, pestOf: (m) => list.find((o) => o.mesh === m || o.m === m),
    burs: () => list.filter((o) => o.kind === 'bur'), groups: () => list.filter((o) => o.kind === 'bur' || o.kind === 'storm' && !o.blown).map((o) => o.mesh || o.m),
    alive: (o) => list.includes(o),
    // 혼자 다닐 때: 위험한 동그라미 안이면 빠져나갈 방향
    dodge() {
      for (const M of marks) {
        const dx = X.pos.x - M.x, dz = X.pos.z - M.z, d = Math.hypot(dx, dz); if (d > M.r + 0.25) continue;
        let nx = d > 0.05 ? dx / d : 1, nz = d > 0.05 ? dz / d : 0;
        const r = Math.hypot(X.pos.x, X.pos.z); if (r > floorR - 1.4 && (nx * X.pos.x + nz * X.pos.z) / r > 0.3) { nx = -X.pos.x / r + nx * 0.2 - X.pos.z / r; nz = -X.pos.z / r + nz * 0.2 + X.pos.x / r; } // 바닥 끝이면 안쪽으로 비스듬히
        return [nx, nz];
      }
      return null;
    },
    // 앞길의 밤송이를 옆으로 비켜 감
    steer(ix, iz) {
      const L = Math.hypot(ix, iz) || 1, ux = ix / L, uz = iz / L;
      for (const o of list) {
        if (o.kind !== 'bur' || o.daze > 0) continue;
        const rx = o.mesh.position.x - X.pos.x, rz = o.mesh.position.z - X.pos.z, along = rx * ux + rz * uz, side = rx * -uz + rz * ux, w = 0.68;
        if (along > -0.1 && along < Math.min(1.3, L - 0.2) && Math.abs(side) < w) { const k = (w - Math.abs(side)) / w * 1.4 * (side >= 0 ? -1 : 1); ix += -uz * k * L; iz += ux * k * L; }
      }
      return [ix, iz];
    },
  };
}
