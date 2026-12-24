// 단계표: 1~20단계의 상자, 공, 도구, 마법, 방해꾼, 기후. 숫자는 Neo와 정한 표 "몰랑이 1~20단계 밸런스와 환경" 과 같음
// 공간의 모양과 색은 worlds.js 의 THEMES (같은 순서). 21단계부터는 11~20단계를 가장 단단하게, 색을 바꿔 되풀이
//  need: 모을 기운(진짜 상자), floats: 그중 공중 상자, empty: 바닥 꽝 상자, water: 물벼락이 든 공중 꽝 상자, balls: 공
//  def: 단단함 (상자와 공의 체력, 공 무게에 곱함), junk: 쓸모없는 물건, laser: 반짝 공(레이저 총), heater: 온풍기 캡슐(눈이나 얼음 장식물이 있는 공간), storm/wind: 번개/바람 기운이 꼭 나옴
//  magicLv: 마법 레벨 (만렙은 closet.js 의 MAGIC_MAX), coins: 문이 열리면 받는 금화
//  pests: gap 유성 사이 시간(초, 0이면 없음), bur 밤송이, jelly 덤비는 해파리, cactus 심는 선인장, storm 먹구름, power 데미지 배수
//  climate: walk 걷기 배수, roll 공이 멈추는 정도(보통 0.5, 작을수록 미끄러움), gust 바람의 세기 (GUST), mana 마나가 차는 배수,
//           rain 비 (RAIN), heal/chill 1초에 오르내리는 체력(chill은 CHILL_STOP 에서 멈춤), tell 처음 알리는 말, seasons 는 SEASON_T 초마다 돌아가며 하나씩
import { MAGIC_MAX } from './closet.js';

// 바람: every 초마다 len 초 동안. 불기 warn 초 전에 풍향계가 돌아 방향을 알려 줌. levels 는 부는 차례대로의 세기(1 살랑, 2 보통, 3 센), 끝까지 가면 뒤의 네 번을 되풀이
// 바람에 밀린 공은 바닥 끝에서 멈추고, 센 바람에만 spill(세기) 개까지 떨어짐 (Neo: 초반에 공이 다 쏟아지면 깨는 맛이 없음)
export const GUST = { every: 20, from: 9, len: 6, warn: 3, levels: [1, 2, 1, 3, 2, 3, 1], power: [0, 0.45, 0.75, 1.1], spill: (gust) => Math.round(1 + 2 * gust) };
export const CHILL_STOP = 0.3;
export const SEASON_T = 40;
export const LAST_STAGE = 20;

// add: 망치, 송곳(2단계부터), 스프링 신발(2단계와 4단계부터) 말고 더 나오는 도구
const ROWS = [
  /*  1 */ { need: 2, floats: 0, empty: 0, balls: 20, def: 0.84, add: [], pests: {}, tip: '망치 캡슐을 찾아 상자를 깨 봐' },
  /*  2 */ { need: 3, floats: 1, empty: 0, balls: 30, def: 0.86, water: 0, add: ['homi'], pests: { tame: true }, climate: { gust: 0.4, tell: '바람이 불면 공이 굴러가요. 풍향계를 봐요' }, tip: '좋은 도구는 공 속에! 송곳으로 펑' },
  /*  3 */ { need: 4, floats: 0, empty: 0, balls: 40, def: 0.88, add: ['homi'], pests: {}, climate: { walk: 0.95, roll: 0.9, tell: '물속이라 걸음이 조금 느리고 공이 금방 멈춰요' }, tip: '새 기운: 바람!' },
  /*  4 */ { need: 4, floats: 1, empty: 0, balls: 50, def: 0.9, add: ['homi'], pests: {}, climate: { gust: 0.6, tell: '바람이 불면 공이 굴러가요. 풍향계를 봐요' }, tip: '새 기운: 번개! 물벼락 꽝 상자는 조심' },
  /*  5 */ { need: 5, floats: 1, empty: 1, balls: 60, def: 0.92, add: ['homi', 'fan'], pests: { gap: 40, bur: 2 }, tip: '유성과 밤송이를 조심해! 새 도구: 송풍기' },
  /*  6 */ { need: 4, floats: 0, empty: 1, balls: 70, def: 0.96, junk: 2, add: ['fan', 'gun'], pests: { gap: 40 }, climate: { heal: 0.003, tell: '달콤한 공기 덕분에 체력이 조금씩 차요' }, tip: '잠깐 쉬어 가는 곳. 새 도구: 구슬공기총' },
  /*  7 */ { need: 5, floats: 1, empty: 1, balls: 80, def: 1.02, heater: true, add: ['homi', 'gun', 'bow'], pests: { gap: 32, bur: 2 }, climate: { chill: 0.003, tell: '추워서 체력이 조금씩 줄어요 (30%까지만)' }, tip: '으슬으슬 추운 곳. 새 도구: 활' },
  /*  8 */ { need: 5, floats: 1, empty: 1, balls: 90, def: 1.08, laser: true, add: ['homi', 'fan', 'bow'], pests: { gap: 30, bur: 1, storm: 1 }, climate: { gust: 0.8, mana: 1.2, tell: '꽃바람이 불면 공이 굴러가요. 마나도 빨리 차요' }, tip: '하늘에 반짝이는 공이! 먹구름은 조심' },
  /*  9 */ { need: 6, floats: 1, empty: 1, balls: 100, def: 1.14, laser: true, add: ['homi', 'gun', 'fan'], pests: { gap: 30, bur: 1, jelly: 1, storm: 1 }, climate: { rain: true, roll: 0.3, tell: '바닥이 젖어서 공이 멀리 미끄러져요' }, tip: '바닥이 미끌미끌, 해파리도 나타났어' },
  /* 10 */ { need: 6, floats: 3, empty: 2, balls: 110, def: 1.2, laser: true, add: ['homi', 'bow', 'gun'], pests: { gap: 24, bur: 1, storm: 2 }, climate: { mana: 1.3, tell: '번개가 치는 곳이라 마나가 조금 빨리 차요' }, tip: '먹구름이 둘! 공중 상자도 3개' },
  /* 11 */ { need: 5, floats: 1, empty: 1, balls: 120, def: 1.24, laser: true, junk: 2, add: ['fan', 'homi', 'gun'], pests: { gap: 30, bur: 3 }, climate: { gust: 0.8, tell: '낙엽 바람이 불어요. 풍향계를 봐요' }, tip: '밤송이가 데굴데굴 굴러다녀' },
  /* 12 */ { need: 6, floats: 1, empty: 1, balls: 130, def: 1.33, laser: true, add: ['homi', 'gun', 'bow'], pests: { gap: 22, bur: 1, jelly: 2 }, climate: { mana: 1.5, tell: '수정의 힘으로 마나가 훨씬 빨리 차요' }, tip: '어두운 동굴에 해파리가 둘' },
  /* 13 */ { need: 6, floats: 1, empty: 2, balls: 140, def: 1.42, laser: true, add: ['homi', 'fan', 'gun'], pests: { gap: 24, bur: 2, jelly: 1, cactus: 2, storm: 1 }, climate: { rain: true, chill: 0.004, tell: '너무 더워서 체력이 조금씩 줄어요 (30%까지만)' }, tip: '덥고 가시 많은 곳. 선인장을 조심해' },
  /* 14 */ { need: 6, floats: 2, empty: 2, balls: 150, def: 1.51, laser: true, heater: true, add: ['homi', 'gun'], pests: { gap: 20, bur: 2, storm: 1 }, climate: { walk: 0.95, roll: 0.15, tell: '빙판이라 공이 잘 멈추지 않아요' }, tip: '꽁꽁 언 빙판! 공이 쌩쌩 미끄러져' },
  /* 15 */ { need: 7, floats: 3, empty: 3, balls: 160, def: 1.6, laser: true, add: ['homi', 'gun'], pests: { gap: 12, bur: 2 }, climate: { chill: 0.006, tell: '뜨거워서 체력이 줄어요 (30%까지만). 유성도 자주 떨어져요' }, tip: '유성이 쏟아져! 빨간 동그라미를 피해' },
  /* 16 */ { need: 5, floats: 0, empty: 1, balls: 170, def: 1.65, junk: 2, add: ['homi', 'fan', 'gun', 'bow'], pests: { gap: 26, bur: 2, jelly: 1 }, climate: { heal: 0.008, tell: '따뜻한 온천 김에 체력이 쑥쑥 차요' }, tip: '따뜻한 온천에서 쉬어 가자' },
  /* 17 */ { need: 7, floats: 2, empty: 2, balls: 180, def: 1.74, laser: true, add: ['homi', 'fan', 'bow'], pests: { gap: 20, bur: 3, jelly: 1, storm: 2 }, climate: { rain: true, gust: 2, tell: '태풍이 와요! 풍향계를 잘 봐요' }, tip: '태풍이 온다! 바람을 조심해' },
  /* 18 */ { need: 7, floats: 2, empty: 2, balls: 185, def: 1.83, laser: true, heater: true, add: ['homi', 'gun', 'bow'], pests: { gap: 18, bur: 2, jelly: 2, storm: 2 }, climate: { mana: 1.5, chill: 0.002, tell: '오로라 덕분에 마나가 빨리 차지만, 추워서 체력이 조금씩 줄어요' }, tip: '오로라 아래 꽁꽁 추운 밤' },
  /* 19 */ { need: 6, floats: 2, empty: 2, balls: 190, def: 1.92, laser: true, add: ['homi', 'fan', 'bow'], pests: { gap: 11, bur: 3, jelly: 1 }, climate: { walk: 0.95, roll: 0.2, tell: '달에서는 공이 잘 멈추지 않아요. 유성을 조심해요' }, tip: '달나라! 유성이 쏟아져' },
  /* 20 */ { need: 7, floats: 3, empty: 3, balls: 195, def: 2.0, laser: true, add: ['homi', 'fan', 'gun'], pests: { gap: 14, bur: 3, jelly: 2, cactus: 2, storm: 2 }, climate: { seasons: [{ id: 'spring', gust: 1, tell: '봄! 꽃바람이 불어요' }, { id: 'summer', chill: 0.003, tell: '여름! 더워서 체력이 조금씩 줄어요' }, { id: 'autumn', gust: 1, tell: '가을! 낙엽 바람이 불어요' }, { id: 'winter', roll: 0.15, tell: '겨울! 바닥이 얼어 공이 미끄러져요' }] }, tip: '네 계절이 번갈아 오는 마지막 고비!' },
];

// 공간 번호: 1~20단계는 그대로, 그다음부터는 11~20단계 공간을 되풀이
export const placeOf = (level) => (level < LAST_STAGE ? level : 10 + ((level - LAST_STAGE) % 10));
export const lapOf = (level) => (level < LAST_STAGE ? 0 : 1 + Math.floor((level - LAST_STAGE) / 10));

// 비 (Neo): 비가 내리면 5초마다 방어력이 1씩 줄고, 우비(꾸미기)를 입거나 꼬마 우산을 펴 들면 줄지 않음. 비를 맞는 동안에는 방어력이 저절로 차지도 않음
export const RAIN = { every: 5, def: 1, coat: 'raincoat' };
/** level 은 0부터 */
export function stageFor(level) {
  const at = placeOf(level), row = ROWS[at], lv = level + 1, lap = lapOf(level), top = Math.min(lv, LAST_STAGE);
  return {
    junk: 1, water: row.floats ? 1 : 0, ...row, climate: row.climate || {},
    def: lap ? ROWS.at(-1).def : row.def,
    tools: ['hammer', ...(lv >= 2 ? ['awl'] : []), ...(lv === 2 || lv >= 4 ? ['springs'] : []), ...row.add],
    magic: [lv >= 4 && 'lift', lv >= 7 && 'squash', lv >= 10 && 'gust'].filter(Boolean),
    wind: lv >= 3, storm: lv >= 4,
    magicLv: Math.min(MAGIC_MAX, Math.ceil(lv / 2)),
    coins: 10 + 2 * top,
    pests: { gap: 0, bur: 0, jelly: 0, cactus: 0, storm: 0, tame: false, ...row.pests, power: 0.8 + 0.5 * (top - 1) / (LAST_STAGE - 1) },
    intro: `기운 ${row.need}개를 모아 문을 열자`,
  };
}
