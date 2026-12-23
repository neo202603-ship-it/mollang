import * as THREE from 'three';

// 가게에서 금화로 사는 것: 마법 카드(한 번 쓰면 사라지고 마나 없이 바로 나감)와 특수 아이템
// 목록과 값은 GOODS, 효과는 createGoods 의 USE. 산 개수는 bags.js 가 저장. 모양은 goods.glb (blender/build_goods.py)
// 새로 더하려면: GOODS 에 한 줄, USE 에 효과 하나, build_goods.py 에 prop_<id>

export const GOODS_LEVEL = 20; // 가게에 나오는 단계 (Neo)
export const GOODS_MAX = 3; // 종류마다 가지고 있을 수 있는 개수
const ICE = { r: 4, sec: 10 }, STARS = { n: 5, atk: 40 }, PULL = { n: 3, sec: 3.5, near: 1.15 }, HOUR = 60;
export const GUARD_DEF = 15; // 방패가 더해 주는 방어력

export const GOODS = [
  { id: 'iceCard', type: 'card', name: '얼음 카드', short: '얼음', price: 120, line: `둘레의 공이 ${ICE.sec}초 동안 얼어요. 부딪혀도 힘들지 않고 스르르 비켜요.`, hint: '한 번 더 누르면 공이 얼어요' },
  { id: 'magnetCard', type: 'card', name: '자석 카드', short: '자석', price: 150, line: `가까운 가챠 공과 캡슐을 ${PULL.n}개까지 끌어와요.`, hint: '한 번 더 누르면 가챠를 끌어와요' },
  { id: 'starCard', type: 'card', name: '별똥별 카드', short: '별똥별', price: 300, line: `별이 쏟아져 가까운 상자를 ${STARS.n}개까지 한꺼번에 때려요.`, hint: '한 번 더 누르면 별이 쏟아져요' },
  { id: 'sandglass', type: 'item', name: '모래시계', short: '모래시계', price: 200, line: '남은 시간이 1분 늘어나요.', hint: '한 번 더 누르면 1분 늘어요' },
  { id: 'guard', type: 'item', name: '방패', short: '방패', price: 250, line: '이 단계 동안 방어력이 두꺼워져요. 같은 단계를 다시 해도 남아요.', hint: '한 번 더 누르면 방어력이 올라요' },
  { id: 'lifeHeart', type: 'item', name: '하트', short: '하트', price: 400, line: '라이프를 1개 채워요. 라이프는 3개까지예요.', hint: '한 번 더 누르면 라이프가 차요' },
];
export const GOODS_BY_ID = Object.fromEntries(GOODS.map((g) => [g.id, g]));

/** g: play.js 가 넘겨주는 것들 (지금 값은 모두 함수로 물어봄) */
export function createGoods(g) {
  const { pos, sfx, say, tell, bags } = g;
  const flat = (p) => Math.hypot(p.x - pos.x, p.z - pos.z);
  const shows = [], stars = [], frozen = new Map(); // 머리 위에 뜬 모습, 떨어지는 별, 언 공 → 얼음 껍질
  let pull = null;
  const iceGeo = new THREE.IcosahedronGeometry(1, 2);
  const iceMat = new THREE.MeshToonMaterial({ color: '#bfe9ff', emissive: '#2f7fb5', transparent: true, opacity: 0.5, depthWrite: false, flatShading: true });

  // 저마다 { ok, no }: ok() 가 거짓이면 no 를 알리고 쓰지 않음 (사라지지 않음)
  const USE = {
    iceCard: {
      find: () => g.env().balls.filter((b) => !b.held && !b.falling && flat(b.mesh.position) < ICE.r), no: '가까이에 얼릴 공이 없어요',
      run(balls) {
        for (const b of balls) {
          b.ice = ICE.sec; b.vx = b.vz = 0;
          if (frozen.has(b)) continue;
          const m = new THREE.Mesh(iceGeo, iceMat); m.userData.shared = true; m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
          g.env().group.add(m); frozen.set(b, { m, t: -flat(b.mesh.position) * 0.09, room: g.env().group });
        }
        g.ring(pos.x, pos.z, '#8fdcff', ICE.r); sfx.smash(0.4); sfx.fill(5, 'drop');
        say('꽁꽁 얼어라!'); tell(`공이 ${ICE.sec}초 동안 얼었어요`);
      },
    },
    magnetCard: {
      find() {
        const e = g.env();
        return [...e.balls.filter((b) => b.cap && !b.held && !b.falling).map((o) => ({ o, p: o.mesh.position })), ...e.capsules.filter((c) => !c.opened && !c.inBall && !c.away && !c.falling && !g.busy(c)).map((o) => ({ o, p: o.g.position }))]
          .filter((x) => flat(x.p) > PULL.near + 0.3).sort((a, b) => flat(a.p) - flat(b.p)).slice(0, PULL.n);
      }, no: '끌어올 가챠가 없어요',
      run(L) { pull = { L, t: 0, room: g.env().group, acc: 0 }; g.ring(pos.x, pos.z, '#ff7f96', 3); sfx.whoosh(1); say('이리 와라, 가챠!'); tell(`가챠 ${L.length}개를 끌어와요`); },
    },
    starCard: {
      find: () => g.env().cubes.filter(hittable).sort((a, b) => flat(a.g.position) - flat(b.g.position)).slice(0, STARS.n), no: '때릴 상자가 없어요',
      run(L) {
        L.forEach((c, i) => stars.push({ c, t: -0.35 - i * 0.24, m: null, room: g.env().group }));
        sfx.magic(1); say('별아, 쏟아져라!'); tell(`별이 상자 ${L.length}개를 때려요`);
      },
    },
    sandglass: { find: () => g.running(), no: '지금은 시간이 멈춰 있어요', run() { g.addTime(HOUR); sfx.fill(4, 'star'); say('휴, 시간을 벌었다!'); tell('남은 시간이 1분 늘었어요'); } },
    guard: { find: () => !bags.guarded(g.level()), no: '방패를 이미 쓰고 있어요', run() { bags.setGuard(g.level()); g.armor(); g.ring(pos.x, pos.z, '#7fb0ff', 1.6); sfx.fill(2, 'sun'); say('튼튼해졌다!'); tell('이 단계 동안 방어력이 올라가요'); } },
    lifeHeart: { find: () => g.lives() < g.LIVES, no: '라이프가 이미 가득해요', run() { g.addLife(); sfx.fill(4, 'sun'); say('힘이 난다!'); tell('라이프가 1개 찼어요'); } },
  };
  function hittable(c) { return !c.broken && !c.sky && !c.fallY; }

  // 한 번 누르면 고르고, 4초 안에 또 누르면 씀 (비싼 것을 잘못 눌러 쓰지 않게)
  let armed = null, armedAt = 0;
  const drop = (m) => { m.parent && m.parent.remove(m); };
  function hit(s) {
    const c = s.c, p = c.g.position;
    g.ring(p.x, p.z, '#ffe14d', 1.3);
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; g.sparkle(p.clone(), i % 2 ? '#ffe14d' : '#ffffff', Math.cos(a) * 2.2, 1 + Math.random(), Math.sin(a) * 2.2, 0.22); }
    if (!hittable(c) || !g.env().cubes.includes(c)) return;
    c.shake = 1; sfx.thud(0.9);
    if (g.damage(c, STARS.atk)) g.breakCube(c, '별똥별이 쾅! 상자가 깨졌다!'); else { g.crack(c, 6); sfx.crackle(0.6); }
  }
  return {
    get armed() { return armed; },
    /** 도구 줄의 버튼을 누름 */
    tap(id) {
      if (!g.live()) return;
      if (armed !== id) { armed = id; armedAt = g.now(); tell(`${GOODS_BY_ID[id].short}: ${GOODS_BY_ID[id].hint}`); g.redraw(); return; }
      this.use(id);
    },
    use(id) {
      if (!g.live() || !bags.stock(id)) return false;
      armed = null;
      const U = USE[id], T = U.find();
      if (!T || T.length === 0) { tell(U.no); g.redraw(); return false; }
      bags.useGood(id);
      const m = g.model(id); g.env().group.add(m); shows.push({ m, t: 0, card: GOODS_BY_ID[id].type === 'card', room: g.env().group });
      g.poke(0.6); U.run(T); g.redraw();
      return true;
    },
    clear() {
      for (const L of [shows, stars]) { for (const s of L) if (s.m) drop(s.m); L.length = 0; }
      for (const f of frozen.values()) drop(f.m); frozen.clear(); pull = null; armed = null;
    },
    get active() { return { stars: stars.length, frozen: frozen.size, pull: !!pull }; },
    update(dt, t) {
      const room = g.env().group;
      if (armed && g.now() - armedAt > 4) { armed = null; g.redraw(); }
      for (let i = shows.length - 1; i >= 0; i--) {
        const s = shows[i]; s.t += dt; const u = s.t / 1.5;
        if (u >= 1 || s.room !== room) { drop(s.m); shows.splice(i, 1); continue; }
        const k = Math.min(1, u * 6), out = Math.max(0, (u - 0.8) / 0.2);
        const f = g.facing(), side = 0.72; // 말풍선에 가리지 않게 머리 옆(화면 오른쪽)에
        s.m.position.set(pos.x + Math.cos(f) * side, pos.y + 0.85 + 0.2 * k, pos.z - Math.sin(f) * side); s.m.scale.setScalar(1.25 * k * (1 + 0.25 * Math.sin(k * Math.PI)) * (1 - out));
        s.m.rotation.y = f + (s.card ? (1 - Math.min(1, u * 2.2)) ** 2 * 9 : Math.sin(u * 9) * 0.25);
        if (Math.random() < dt * 18) g.sparkle(s.m.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0)), '#ffe9a3', 0, 0.5, 0, 0.13);
      }
      for (const [b, f] of [...frozen]) {
        f.t += dt; b.ice -= dt;
        if (b.ice <= 0 || f.room !== room || b.falling || !g.env().balls.includes(b)) {
          if (f.room === room) for (let i = 0; i < 2; i++) g.sparkle(f.m.position.clone(), '#d8f4ff', (Math.random() - 0.5) * 1.5, 0.8, (Math.random() - 0.5) * 1.5, 0.14);
          b.ice = 0; drop(f.m); frozen.delete(b); continue;
        }
        const k = Math.max(0.001, Math.min(1, f.t * 5)), melt = Math.min(1, b.ice / 1.2); // 가까운 공부터 얼고, 끝날 때 얇아짐
        f.m.position.copy(b.mesh.position); f.m.scale.setScalar(b.r * k * (1.02 + 0.12 * melt));
      }
      if (pull) {
        pull.t += dt; pull.acc += dt * 26;
        const puff = pull.acc >= 1; if (puff) pull.acc = 0;
        pull.L = pull.L.filter(({ o, p }) => (o.mesh ? g.env().balls.includes(o) && !o.held && !o.falling : !o.opened && !o.falling && !o.away && !g.busy(o)) && flat(p) > PULL.near + (o.r || 0));
        if (pull.room !== room || pull.t > PULL.sec || !pull.L.length) pull = null;
        else for (const { o, p } of pull.L) {
          const d = flat(p) || 1, nx = (pos.x - p.x) / d, nz = (pos.z - p.z) / d, v = 2.6 * Math.min(1, pull.t * 2.5);
          if (o.mesh) { o.home ??= { x: p.x, z: p.z }; o.tx ??= 0; o.tz ??= 0; o.tvx ??= 0; o.tvz ??= 0; o.home.x = p.x + nx * v * 0.12; o.home.z = p.z + nz * v * 0.12; o.vx = nx * v; o.vz = nz * v; }
          else { o.vx = nx * 1.5; o.vz = nz * 1.5; }
          if (puff) g.sparkle(new THREE.Vector3(p.x, 0.35, p.z), '#ff7f96', nx * 2, 0.2, nz * 2, 0.18);
        }
      }
      for (let i = stars.length - 1; i >= 0; i--) {
        const s = stars[i]; s.t += dt;
        if (s.room !== room) { stars.splice(i, 1); continue; }
        if (s.t < 0) continue;
        if (!s.m) { s.m = g.star(); room.add(s.m); s.to = s.c.g.position.clone(); s.from = s.to.clone().add(new THREE.Vector3(2.6, 6.5, -2.2)); sfx.toss(); }
        const u = Math.min(1, s.t / 0.55);
        s.m.position.lerpVectors(s.from, s.to, u * u * 0.5 + u * 0.5); s.m.rotation.z += dt * 9; s.m.rotation.y += dt * 5;
        g.sparkle(s.m.position.clone(), i % 2 ? '#ffd84d' : '#fff3c4', (Math.random() - 0.5) * 0.4, 0.4, (Math.random() - 0.5) * 0.4, 0.3);
        if (u >= 1) { drop(s.m); stars.splice(i, 1); hit(s); }
      }
    },
  };
}
