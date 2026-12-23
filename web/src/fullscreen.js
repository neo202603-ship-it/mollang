// 전체화면: 버튼(.fullq)을 누르면 켜고 끔. 아이폰처럼 브라우저가 막아 둔 곳에서는 대신 할 수 있는 방법을 알려 줌
const SAVE_KEY = 'mollang-full';
const root = document.documentElement;
const request = root.requestFullscreen || root.webkitRequestFullscreen; // webkit: 예전 아이패드와 맥의 Safari
const leave = document.exitFullscreen || document.webkitExitFullscreen;
const allowed = () => !!request && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? false);
const current = () => document.fullscreenElement || document.webkitFullscreenElement || null;
const remember = (on) => { try { localStorage.setItem(SAVE_KEY, on ? '1' : '0'); } catch (e) { /* 저장이 막힌 브라우저 */ } };
const remembered = () => { try { return localStorage.getItem(SAVE_KEY) === '1'; } catch (e) { return false; } };

/** 버튼들을 잇고, 안내 창(dialog)을 돌려줌. 창이 열린 동안 게임을 멈추는 것은 play.js */
export function setupFullscreen() {
  const buttons = [...document.querySelectorAll('.fullq')], help = document.querySelector('#fullhelp');
  const wholeApp = matchMedia('(display-mode: fullscreen)'); // 홈 화면에서 열었거나 F11
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

  function show() {
    const on = !!current();
    // 이미 화면을 다 쓰고 있어서 버튼이 할 일이 없으면 숨김
    const useless = !on && (wholeApp.matches || (standalone && !allowed()));
    for (const b of buttons) {
      b.hidden = useless;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? '전체화면 끄기' : '전체화면으로 보기');
    }
  }
  function openHelp() {
    const iphone = /iPhone|iPod/.test(navigator.userAgent);
    help.querySelector('.iphone').hidden = !iphone; help.querySelector('.other').hidden = iphone;
    if (!help.open) help.showModal();
  }
  // 브라우저는 누른 순간에만 전체화면을 허락하므로 click 안에서 바로 불러야 함
  async function enter() { await request.call(root, { navigationUI: 'hide' }); }

  for (const b of buttons) b.addEventListener('click', async () => {
    b.blur();
    if (current()) { leave.call(document); return; }
    if (!allowed()) { openHelp(); return; }
    try { await enter(); } catch (e) { openHelp(); }
  });
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { remember(!!current()); show(); });
  wholeApp.addEventListener?.('change', show);
  // 지난번에 켜 둔 채였으면 "시작하기"를 누를 때 다시 켬 (캐릭터 바꾸기처럼 새로 열면 브라우저가 전체화면을 끔)
  document.querySelector('#select-go').addEventListener('click', () => {
    if (remembered() && !current() && allowed() && !wholeApp.matches) enter().catch(() => {});
  });

  help.addEventListener('keydown', (e) => e.stopPropagation()); // 게임 조작 키로 새지 않게
  help.querySelector('button').addEventListener('click', () => help.close());
  show();
  return help;
}
