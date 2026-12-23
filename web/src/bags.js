// 메는 가방과 금화: 가방 목록, 지갑, 수납 칸 규칙, 저장
// 모양은 closet.glb 의 bag_<id> (blender/build_closet.py). 꾸미기처럼 캐릭터마다 따로 가짐

import { GOODS, GOODS_BY_ID, GOODS_LEVEL, GOODS_MAX } from './goods.js';

// slots: 넣을 수 있는 칸, price: 금화, level: 가게에 나오는 단계(1부터)
export const BAGS = [
  { id: 'pouch', name: '천 주머니', slots: 8, price: 0, level: 1 },
  { id: 'chick', name: '병아리 배낭', slots: 14, price: 60, level: 2 },
  { id: 'satchel', name: '빨간 책가방', slots: 22, price: 180, level: 4 },
  { id: 'hiker', name: '등산 배낭', slots: 32, price: 400, level: 7 },
  { id: 'trunk', name: '여행 트렁크', slots: 44, price: 700, level: 11 },
  { id: 'starry', name: '별빛 보물 가방', slots: 60, price: 1200, level: 16 },
];
const BY_ID = Object.fromEntries(BAGS.map((b) => [b.id, b]));
export const COINS = { ball: 1, capsule: 3, box: 10 }; // 빈 공, 캡슐 든 공, 상자

const SAVE_KEY = 'mollang-bags'; // { 캐릭터: { coins, owned, wear, top, goods, sawGoods, guard } }. goods: 산 카드와 아이템 개수, guard: 방패를 쓴 단계. top: 가 본 가장 높은 단계 (처음부터 다시 해도 가게는 그대로)
function read() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && typeof s === 'object' ? s : {}; } catch (e) { return {}; }
}
const smallestFor = (n) => BAGS.find((b) => b.slots >= n) || BAGS.at(-1);
function clean(s, used) {
  if (!s || typeof s !== 'object') {
    // 처음: 천 주머니. 가방이 생기기 전에 이미 모아 둔 것이 많으면 다 들어가는 가방을 선물로 줌
    const gift = smallestFor(used);
    return { coins: 0, owned: [...new Set(['pouch', gift.id])], wear: gift.id, top: 1, goods: {}, sawGoods: false, guard: -1 };
  }
  const owned = [...new Set(['pouch', ...(Array.isArray(s.owned) ? s.owned.filter((id) => BY_ID[id]) : [])])];
  const goods = Object.fromEntries(GOODS.map(({ id }) => [id, Math.min(GOODS_MAX, Math.max(0, Math.floor(Number(s.goods?.[id]) || 0)))]).filter(([, n]) => n));
  return { goods, sawGoods: !!s.sawGoods, guard: Number.isInteger(s.guard) ? s.guard : -1, coins: Math.max(0, Math.floor(Number(s.coins) || 0)), owned, wear: owned.includes(s.wear) ? s.wear : owned.at(-1), top: Math.max(1, Math.floor(Number(s.top) || 1)) };
}

/** kinds: 캐릭터 이름들, main: 지금 캐릭터, usedOf(kind): 그 캐릭터가 이미 모은 것의 수 */
export function createBags(kinds, main, usedOf) {
  const old = read();
  const saves = Object.fromEntries(kinds.map((k) => [k, clean(old[k], usedOf(k))]));
  let kind = main;
  const store = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(saves)); } catch (e) { /* 저장이 막힌 브라우저 */ } };
  store();
  const best = (k) => Math.max(...saves[k].owned.map((id) => BY_ID[id].slots));
  return {
    list: BAGS,
    use(k) { kind = k; },
    /** 이 캐릭터의 금화와 가방을 처음 상태로 (되돌릴 수 없음) */
    wipe() { saves[kind] = clean(null, 0); store(); },
    get count() { return saves[kind].owned.length; },
    get coins() { return saves[kind].coins; },
    /** 처음 가 본 단계면 true */
    reach(level) { const first = level > saves[kind].top; if (level > saves[kind].top) { saves[kind].top = level; store(); } return first; },
    top: (k = kind) => saves[k].top,
    earn(n) { saves[kind].coins += n; store(); },
    has: (id) => saves[kind].owned.includes(id),
    worn: (k = kind) => saves[k].wear,
    /** 칸 수는 가진 가방 중 가장 큰 것으로 셈: 작은 가방으로 바꿔 메도 넣어 둔 것이 넘치지 않음 */
    capacity: (k = kind) => best(k),
    /** 'have' 가짐, 'level' 아직 가게에 없음, 'coins' 금화 모자람, 'ok' 살 수 있음 */
    status(id) {
      const b = BY_ID[id];
      return saves[kind].owned.includes(id) ? 'have' : saves[kind].top < b.level ? 'level' : saves[kind].coins < b.price ? 'coins' : 'ok';
    },
    /** 지금 살 수 있는 더 큰 가방이 있는지 */
    get canGrow() { return BAGS.some((b) => b.slots > best(kind) && this.status(b.id) === 'ok'); },
    buy(id) {
      if (this.status(id) !== 'ok') return false;
      const s = saves[kind];
      s.coins -= BY_ID[id].price; s.owned.push(id); s.wear = id; store();
      return true;
    },
    // ── 마법 카드와 특수 아이템 (goods.js)
    goods: GOODS,
    stock: (id) => saves[kind].goods[id] || 0,
    get goodsOpen() { return saves[kind].top >= GOODS_LEVEL; },
    /** 가게에 카드와 아이템이 들어왔는데 아직 안 봤는지 */
    get goodsNew() { return this.goodsOpen && !saves[kind].sawGoods; },
    seeGoods() { if (this.goodsNew) { saves[kind].sawGoods = true; store(); } },
    /** 'level' 아직 가게에 없음, 'full' 더 못 가짐, 'coins' 금화 모자람, 'ok' 살 수 있음 */
    goodStatus(id) { return !this.goodsOpen ? 'level' : this.stock(id) >= GOODS_MAX ? 'full' : saves[kind].coins < GOODS_BY_ID[id].price ? 'coins' : 'ok'; },
    buyGood(id) {
      if (this.goodStatus(id) !== 'ok') return false;
      const s = saves[kind]; s.coins -= GOODS_BY_ID[id].price; s.goods[id] = this.stock(id) + 1; store();
      return true;
    },
    useGood(id) { const s = saves[kind]; if (!s.goods[id]) return; if (!--s.goods[id]) delete s.goods[id]; store(); },
    /** 방패: 쓴 단계에 있는 동안만 (같은 단계를 다시 해도 남음) */
    guarded: (level) => saves[kind].guard === level,
    setGuard(level) { saves[kind].guard = level; store(); },
    wear(id) { if (saves[kind].owned.includes(id)) { saves[kind].wear = id; store(); } },
  };
}
