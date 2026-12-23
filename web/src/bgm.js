// 배경 음악: 음악 파일 없이 Web Audio로 직접 연주하는 잔잔한 오르골 곡 (이 게임을 위해 새로 지은 곡)
// 효과음 버튼과 따로 켜고 끕니다. 고른 상태는 'mollang-bgm'에 저장돼요.

const BEAT = 60 / 74, BAR = BEAT * 4;
export const VOLUME = 0.5;

// 화음: [베이스, 패드 음들]
const C = [36, [60, 64, 67, 71]], Am = [33, [57, 60, 64, 67]], F = [41, [57, 60, 64, 65]], G = [43, [55, 59, 62, 64]];
const Em = [40, [55, 59, 62, 64]], Dm = [38, [57, 60, 62, 65]], Gs = [43, [55, 60, 62, 65]], C9 = [36, [55, 60, 62, 64]];
// 마디: [화음, [박자, 음] …]
const A = [
  [C, [0, 76], [1, 79], [2.5, 74]], [Am, [0, 72], [2, 76]],
  [F, [0, 81], [1, 79], [2.5, 76]], [G, [0, 74], [2, 79]],
  [Em, [0, 79], [1, 76], [2.5, 74]], [Am, [0, 72], [1.5, 69], [3, 72]],
];
const A1 = [...A, [Dm, [0, 74], [1, 77], [2.5, 76]], [Gs, [0, 74]]];
const A2 = [...A, [Dm, [0, 77], [1, 76], [2.5, 74]], [C9, [0, 72]]];
const B = [
  [F, [0, 84], [1.5, 81], [3, 79]], [G, [0, 83], [1.5, 79]],
  [Em, [0, 79], [1, 83], [2.5, 79]], [Am, [0, 76], [2, 72]],
  [F, [0, 77], [1, 81], [2.5, 84]], [G, [0, 83], [1.5, 81], [3, 79]],
  [C9, [0, 76], [1, 79], [2.5, 76]], [Gs, [0, 74]],
];
const REST = [[C9], [F], [C9], [Gs]]; // 다시 돌아가기 전에 쉬어 가는 네 마디
export const SONG = [...A1, ...A2, ...B, ...A2, ...REST];

const hz = (n) => 440 * 2 ** ((n - 69) / 12);

// 소리가 지나갈 길: 음색을 둥글게 깎고, 은은한 메아리를 더함
export function bgmChannel(ctx, dest) {
  const out = ctx.createGain(), input = ctx.createGain();
  const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 3200; soft.Q.value = 0.3;
  const echo = ctx.createDelay(2), back = ctx.createGain(), wet = ctx.createGain(), dark = ctx.createBiquadFilter();
  echo.delayTime.value = BEAT * 0.75; back.gain.value = 0.35; wet.gain.value = 0.3; dark.type = 'lowpass'; dark.frequency.value = 1500;
  input.connect(soft).connect(out);
  soft.connect(echo).connect(dark).connect(wet).connect(out);
  dark.connect(back).connect(echo);
  out.connect(dest);
  return { input, out };
}

function voice(ctx, dest, freq, t, { wave = 'sine', attack, hold = 0, release, vol }) {
  const o = ctx.createOscillator(), g = ctx.createGain(), end = t + attack + hold + release;
  o.type = wave; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  if (hold) { g.gain.setValueAtTime(vol, t + attack + hold); g.gain.linearRampToValueAtTime(0, end); }
  else { g.gain.exponentialRampToValueAtTime(0.0001, end - 0.02); g.gain.linearRampToValueAtTime(0, end); }
  o.connect(g).connect(dest);
  o.start(t); o.stop(end + 0.01);
}
// 오르골 한 음: 밑음에 빨리 사라지는 높은 배음을 살짝
function bell(ctx, dest, n, t, vol) {
  voice(ctx, dest, hz(n), t, { attack: 0.012, release: 2.2, vol });
  voice(ctx, dest, hz(n) * 3, t, { attack: 0.006, release: 0.4, vol: vol * 0.12 });
}

export function playBar(ctx, dest, i, t, random = Math.random) {
  const [[bass, pad], ...tune] = SONG[i % SONG.length];
  voice(ctx, dest, hz(bass + 12), t, { wave: 'triangle', attack: 0.08, hold: BAR * 0.4, release: BAR * 0.6, vol: 0.09 });
  for (const n of pad) voice(ctx, dest, hz(n), t, { wave: 'triangle', attack: 0.9, hold: BAR - 0.9, release: 1.2, vol: 0.022 });
  // 화음을 풀어 살랑살랑 (가끔 한 음씩 쉬어서 돌 때마다 조금 다르게 들림)
  [0, 2, 1, 3, 2, 1, 3, 2].forEach((k, s) => {
    if (random() < (s ? 0.35 : 0)) return;
    voice(ctx, dest, hz(pad[k] + 12), t + s * BEAT / 2 + random() * 0.012, { attack: 0.01, release: 1.1, vol: 0.02 + random() * 0.008 });
  });
  for (const [beat, n] of tune) bell(ctx, dest, n, t + beat * BEAT + random() * 0.015, 0.1 + random() * 0.02);
}

export function createBgm(sfx) {
  let on = false, bar = 0, next = 0, ch = null, timer = 0;

  function tick() {
    const a = sfx.output;
    if (!on || !a || a.ctx.state !== 'running') return;
    const { ctx } = a, now = ctx.currentTime;
    if (!ch) {
      ch = bgmChannel(ctx, a.dest);
      ch.out.gain.setValueAtTime(0, now); ch.out.gain.linearRampToValueAtTime(VOLUME, now + 2);
      next = now + 0.1;
    }
    if (next < now) next = now + 0.05;
    while (next < now + 6) { playBar(ctx, ch.input, bar, next); bar = (bar + 1) % SONG.length; next += BAR; } // 화면이 잠깐 버벅여도 끊기지 않게 6초 앞까지 예약
  }
  function stop() {
    if (!ch) return;
    const { ctx } = sfx.output, old = ch, t = ctx.currentTime; ch = null;
    old.out.gain.cancelScheduledValues(t); old.out.gain.setValueAtTime(old.out.gain.value, t); old.out.gain.linearRampToValueAtTime(0, t + 0.4);
    setTimeout(() => old.out.disconnect(), 600);
    bar = 0;
  }
  return {
    get on() { return on; },
    get playing() { return !!ch; },
    set(v) {
      on = v; clearInterval(timer);
      if (on) { timer = setInterval(tick, 400); tick(); } else stop();
    },
  };
}
