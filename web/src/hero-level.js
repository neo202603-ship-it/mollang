// 캐릭터 레벨: 논 만큼 경험치가 쌓이고 레벨이 오름. 캐릭터마다 따로 저장하고, "모두 지우고 새로 시작"에서만 지워짐

// 경험치: 공, 캡슐 든 공, 상자는 나오는 금화 수와 같고(bags.js COINS), 직접 조작하는 동안에는 HAND_XP 배. 단계를 깨면 덤
export const HAND_XP = 2;
export const clearXp = (stage) => 30 + 5 * Math.min(stage, 20); // stage: 1부터
/** 레벨 n에서 다음 레벨까지 필요한 경험치 */
export const needXp = (n) => 40 + 15 * (n - 1);
// 레벨로 오르는 능력치 (작게): 체력은 레벨마다 1, 방어력은 5, 15, 25…에서 1, 공격력은 10, 20, 30…에서 1. GROW_MAX 레벨부터는 능력치는 그대로
export const GROW_MAX = 50;
export function levelStats(level) {
  const n = Math.min(level, GROW_MAX);
  return { hp: n - 1, atk: Math.floor(n / 10), def: Math.floor((n + 5) / 10) };
}
/** 모은 경험치 → { level, have, need } (have: 이번 레벨에서 모은 만큼) */
export function levelOf(xp) {
  let level = 1, have = xp;
  while (have >= needXp(level)) have -= needXp(level++);
  return { level, have, need: needXp(level) };
}

const SAVE_KEY = 'mollang-hero-level'; // { 캐릭터: { xp } }
function read() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && typeof s === 'object' ? s : {}; } catch (e) { return {}; }
}
// 레벨이 생기기 전에 놀던 사람: 가 본 가장 높은 단계까지 자동 진행으로 깬 만큼을 처음 한 번 채워 줌
function pastXp(top) {
  let xp = 0;
  for (let s = 1; s < top; s++) xp += Math.min(150, 30 + 25 * (s - 1)) + clearXp(s);
  return xp;
}

/** kinds: 캐릭터 이름들, main: 지금 캐릭터, topOf(kind): 그 캐릭터가 가 본 가장 높은 단계(1부터) */
export function createHeroLevel(kinds, main, topOf) {
  const old = read();
  const saves = Object.fromEntries(kinds.map((k) => [k, { xp: old[k] && Number.isFinite(old[k].xp) ? Math.max(0, Math.floor(old[k].xp)) : pastXp(topOf(k)) }]));
  let kind = main;
  const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(saves)); } catch (e) { /* 저장이 막힌 브라우저 */ } };
  store();
  return {
    use(k) { kind = k; },
    now: (k = kind) => levelOf(saves[k].xp),
    earn(n) { saves[kind].xp += n; store(); },
    stats: () => levelStats(levelOf(saves[kind].xp).level),
    /** 이 캐릭터의 레벨을 처음으로 (되돌릴 수 없음) */
    wipe() { saves[kind] = { xp: 0 }; store(); },
  };
}
