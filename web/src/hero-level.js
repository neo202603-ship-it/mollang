// 캐릭터 레벨: 논 만큼 경험치가 쌓이고 레벨이 오름. 캐릭터마다 따로 저장하고, "모두 지우고 새로 시작"에서만 지워짐

// 경험치: 공, 캡슐 든 공, 상자는 나오는 금화 수와 같고(bags.js COINS), 직접 조작하는 동안에는 HAND_XP 배. 단계를 깨면 덤
export const HAND_XP = 2;
export const clearXp = (stage) => 30 + 5 * Math.min(stage, 20); // stage: 1부터
/** 레벨 n에서 다음 레벨까지 필요한 경험치 */
export const needXp = (n) => 40 + 15 * (n - 1);
export const HERO_MAX = 20; // 캐릭터 만렙 (Neo). 마법의 만렙이기도 함 (closet.js 의 MAGIC_GROW)
// 레벨로 오르는 능력치 (작게): 체력은 레벨마다 1, 방어력은 5, 15레벨에서 1, 공격력은 10, 20레벨에서 1
export function levelStats(level) {
  const n = Math.min(level, HERO_MAX);
  return { hp: n - 1, atk: Math.floor(n / 10), def: Math.floor((n + 5) / 10) };
}
/** 모은 경험치 → { level, have, need } (have: 이번 레벨에서 모은 만큼, max: 만렙이라 더 오르지 않음). 만렙 뒤에도 경험치는 저장에 쌓임 */
export function levelOf(xp) {
  let level = 1, have = xp;
  while (level < HERO_MAX && have >= needXp(level)) have -= needXp(level++);
  if (level >= HERO_MAX) return { level, have: 1, need: 1, max: true };
  return { level, have, need: needXp(level) };
}

// 권장 레벨 (Neo): 단계 숫자와 같고 20에서 멈춤. 모자란 만큼 상자와 공이 단단해지고 방해꾼이 아파짐
export const recLevel = (stage) => Math.min(stage, HERO_MAX); // stage: 1부터
// 레벨 1이 10단계에서 라이프를 1개, 20단계에서 2개쯤 잃고 깨도록 맞춘 값. 그 단계에서 라이프를 잃을 때마다 한 칸씩 쉬워지고, 어려움이 다 없어진 뒤에는 보통보다 물러져서(EASE) 결코 못 깨는 일은 없음
const SHORT_PER_LIFE = 9.5, SHORT_TOUGH = 7, SHORT_PAIN = 0.5, EASE = 0.6;
/** 레벨이 모자라 더해지는 어려움 → { short, tough: 단단함 배수, pain: 방해꾼 데미지 배수 }. lost: 이 단계에서 잃은 라이프 수 */
export function shortfall(stage, level, lost) {
  const short = Math.max(0, recLevel(stage) - level), left = short / SHORT_PER_LIFE - lost, k = Math.max(0, left);
  return { short, tough: left < 0 ? Math.max(EASE, 1 + left) : 1 + SHORT_TOUGH * k, pain: 1 + SHORT_PAIN * k };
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
    /** 모든 캐릭터의 레벨을 처음으로 (되돌릴 수 없음) */
    wipe() { for (const k in saves) saves[k] = { xp: 0 }; store(); },
  };
}
