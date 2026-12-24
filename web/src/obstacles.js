// ── 길을 막는 장식물 치우기 (Neo): 바닥에 선 것은 모두 부술 수 있음. 속에 무엇이 들었는지에 따라 다르게 사라짐
//  snow 눈과 얼음: 망치로 부서지고, 온풍기와 레이저에 스르르 녹아 물웅덩이가 됨
//  water 물이 든 것: 망치로 터지고, 레이저를 쏘면 부글부글 부풀다가 팡
//  friend 살아 있는 친구: 부서지지 않고 망치 소리에 놀라 깡충깡충 비켜 줌
//  hard 나머지(나무, 돌, 집…): 망치나 호미로만 부서짐
// 체력은 상자처럼 단계 방어력을 따름 (맨몸 망치로 1단계 2~3번, 20단계 4~6번)
const TYPE = { snowman: 'snow', icepillar: 'snow', igloo: 'snow', icearch: 'snow', cactus: 'water', tub: 'water', bucket: 'water', lotus: 'water', penguin: 'friend', deer: 'friend' };
const HP = { snow: 24, water: 24, friend: 1, hard: 30 };
const TOUGH = { stonebridge: 36, lighthouse: 36, rocket: 36, wall: 36, flagtower: 36 };
const LINE = {
  snowman: ['눈사람이 와르르… 미안해!', '눈사람이 스르르 녹았어. 안녕~'], igloo: ['얼음집이 와르르!', '얼음집이 스르르 녹았다!'],
  cactus: ['팡! 선인장에서 물이 터졌다!', '부글부글… 팡! 선인장이 터졌다!'], tub: ['와르르, 온천물이 쏟아졌다!', '보글보글… 팡! 온천이 넘쳤다!'], bucket: ['철퍼덕! 물통이 쏟아졌다!', '보글보글… 팡! 물통이 터졌다!'],
  penguin: ['쿵! 펭귄이 깜짝 놀라 비켜 줬다!'], deer: ['쿵! 순록이 깜짝 놀라 비켜 줬다!'],
};
const ANY = { snow: ['얼음이 와장창!', '스르르 다 녹았다!'], water: ['팡! 물이 터져 나왔다!', '부글부글… 팡!'], hard: ['와장창! 길이 트였다!'] };

export function createObstacles(X) {
  let room = null, live = [], leaving = [];
  const type = (m) => TYPE[m.userData.kind] || 'hard';
  const soft = (m) => ['snow', 'water'].includes(type(m)); // 레이저에 녹거나 터지는 것
  const here = (m) => X.env().floaters.includes(m) && !m.userData.mag; // 마법에 걸린 동안에는 건드리지 않음
  // HP 막대와 damage() 가 쓰는 기록. 장식물마다 하나
  function rec(m) {
    if (!m.userData.rec) m.userData.rec = { prop: m, type: type(m), hpMax: TOUGH[m.userData.kind] || HP[type(m)], shake: 0, heat: 0, x: 0, z: 0 };
    return m.userData.rec;
  }
  function touch(m) { const r = rec(m); if (!live.includes(r)) { r.x = m.position.x; r.z = m.position.z; live.push(r); } return r; }
  function colors(m) {
    const set = new Set(); m.traverse((o) => { if (o.isMesh && !o.userData.isOutline && !o.name.endsWith('_outline') && o.material.color) set.add('#' + o.material.color.getHexString()); });
    return [...set].slice(0, 6);
  }
  function gone(m, hot) {
    const r = rec(m), env = X.env(), p = m.position, h = X.col(m).h, mid = p.clone().setY(Math.min(h * 0.45, 0.6));
    env.floaters.splice(env.floaters.indexOf(m), 1); live = live.filter((q) => q !== r);
    const say = (LINE[m.userData.kind] || ANY[r.type])[hot ? 1 : 0];
    if (r.type === 'friend') { // 바깥쪽으로 깡충깡충
      const L = Math.hypot(p.x, p.z) || 1; leaving.push({ m, x: p.x / L, z: p.z / L, t: 0, s: m.scale.x, vy: 0 }); m.rotation.y = Math.atan2(p.x, p.z);
      X.sfx.spring(0.5); X.say(say); return;
    }
    env.group.remove(m);
    if (r.type === 'snow' && hot) { X.water(p.x, p.z, 0, 70); X.sfx.splash(0.7); }
    else {
      X.shards(mid, colors(m), 20, 0.08); X.ring(p.x, p.z, '#ffffff', 1.1); X.sfx.smash(0.8);
      if (r.type === 'water') { X.water(p.x, p.z, hot ? 80 : 50, 20, mid.y); X.push(p.x, p.z, hot ? 2.4 : 1.4); X.sfx.pop(0.4); X.sfx.splash(1); }
    }
    X.say(say);
  }
  return {
    type, soft, rec, here,
    clear() { live = []; leaving = []; room = X.env().group; },
    /** 망치나 호미로 한 번. 부서졌으면 true */
    hit(m, dmg) {
      if (!here(m)) return true;
      const r = touch(m); r.shake = 1;
      if (!X.damage(r, r.type === 'friend' ? 1e3 : dmg)) { X.shards(m.position.clone().setY(0.4), colors(m), 5, 0.045); X.sfx.bonk(0.9, 0.3); X.sfx.crackle(0.4); return false; }
      gone(m, false); return true;
    },
    /** 레이저와 온풍기의 열. 다 녹거나 터졌으면 true. quiet: 깎인 숫자를 띄우지 않음 */
    heat(m, dmg, dt, quiet = true) {
      if (!here(m)) return true;
      const r = touch(m), h = X.col(m).h; r.heat = 0.3;
      if ((r.puff = (r.puff || 0) - dt) < 0) { r.puff = 0.07; X.puff(m.position.clone().setY(h * (0.3 + Math.random() * 0.6)), '#ffffff', (Math.random() - 0.5) * 0.4, 0.9, (Math.random() - 0.5) * 0.4, 0.4); }
      if (!X.damage(r, dmg, quiet)) return false;
      gone(m, true); return true;
    },
    update(dt, t) {
      if (room !== X.env().group) this.clear();
      for (const r of live) {
        const m = r.prop; if (!here(m)) continue;
        r.shake = Math.max(0, r.shake - dt * 3); r.heat = Math.max(0, r.heat - dt);
        const s0 = m.userData.s0, lost = 1 - (r.hpNow ?? r.hpMax) / r.hpMax, boil = r.type === 'water' && r.heat > 0 ? 1 : 0;
        m.position.x = r.x + Math.sin(t * 60) * 0.05 * r.shake; m.position.z = r.z;
        if (r.type === 'snow' && r.melt == null && r.heat > 0) r.melt = 0;
        if (r.type === 'snow' && r.melt != null) { if (r.heat > 0) r.melt = Math.max(r.melt, lost); m.scale.set(s0 * (1 + 0.22 * r.melt), s0 * (1 - 0.72 * r.melt), s0 * (1 + 0.22 * r.melt)); } // 주저앉으며 녹음
        if (r.type === 'water') { r.swell = (r.swell || 0) + ((boil ? lost : 0) - (r.swell || 0)) * (1 - Math.exp(-dt * 6)); const w = 1 + 0.3 * r.swell, j = Math.sin(t * 40) * 0.05 * r.swell; m.scale.set(s0 * (w + j), s0 * (w - j), s0 * (w + j)); } // 부글부글 부풂
      }
      for (let i = leaving.length - 1; i >= 0; i--) {
        const o = leaving[i], p = o.m.position; o.t += dt;
        p.x += o.x * 2 * dt; p.z += o.z * 2 * dt;
        if (Math.hypot(p.x, p.z) < X.floorR) { p.y = Math.abs(Math.sin(o.t * 9)) * 0.35; } else { o.vy -= 9 * dt; p.y += o.vy * dt; } // 바닥 끝에서는 폴짝 뛰어내림
        o.m.rotation.z = Math.sin(o.t * 9) * 0.12;
        if (p.y < -8) { X.env().group.remove(o.m); leaving.splice(i, 1); }
      }
    },
  };
}
