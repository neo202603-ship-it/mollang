// 배경 음악: 음악 파일 없이 Web Audio로 직접 연주하는 밝고 경쾌한 오르골 곡 (이 게임을 위해 새로 지은 곡)
// 효과음 버튼과 따로 켜고 끕니다. 고른 상태는 'mollang-bgm'에 저장돼요.

const BEAT = 60 / 108, BAR = BEAT * 4;
export const VOLUME = 0.28; // 효과음 밑에 살짝 깔리는 크기

// 화음: [베이스, 다섯째 음 베이스, 퉁기는 음들]
const C = [48, 43, [60, 64, 67]], F = [41, 48, [60, 65, 69]], G = [43, 50, [59, 62, 67]], Am = [45, 40, [60, 64, 69]];
// 마디: [화음, [박자, 음] …]
const A = [
  [C, [0, 76], [0.5, 79], [1.5, 84], [2.5, 79], [3, 76]], [F, [0, 81], [0.5, 84], [1.5, 81], [2.5, 79]],
  [C, [0, 79], [1, 76], [1.5, 79], [2.5, 72]], [G, [0, 74], [0.5, 76], [1.5, 79], [2.5, 74]],
  [C, [0, 76], [0.5, 79], [1.5, 84], [2.5, 79], [3, 76]], [F, [0, 81], [0.5, 84], [1.5, 86], [2.5, 84]],
];
const A1 = [...A, [G, [0, 83], [1, 81], [1.5, 79], [2.5, 74]], [G, [0, 74], [1.5, 79]]];
const A2 = [...A, [G, [0, 83], [0.5, 81], [1.5, 79], [2.5, 74]], [C, [0, 72], [0.5, 76], [1, 79], [2, 84]]];
const B = [
  [F, [0, 81], [1, 81], [1.5, 84], [2.5, 81]], [C, [0, 79], [1, 79], [1.5, 84], [2.5, 79]],
  [F, [0, 81], [0.5, 79], [1.5, 77], [2.5, 81]], [C, [0, 79], [1.5, 76]],
  [Am, [0, 76], [1, 76], [1.5, 81], [2.5, 84]], [F, [0, 84], [0.5, 81], [1.5, 77], [2.5, 81]],
  [G, [0, 79], [0.5, 81], [1.5, 83], [2.5, 86]], [G, [0, 83], [1.5, 79]],
];
const REST = [[C], [F], [C], [G]]; // 다시 돌아가기 전에 반주만 네 마디
export const SONG = [...A1, ...A2, ...B, ...A2, ...REST];

const hz = (n) => 440 * 2 ** ((n - 69) / 12);

// 소리가 지나갈 길: 음색을 둥글게 깎고, 은은한 메아리를 더함
export function bgmChannel(ctx, dest) {
  const out = ctx.createGain(), input = ctx.createGain();
  const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 5000; soft.Q.value = 0.3;
  const echo = ctx.createDelay(2), back = ctx.createGain(), wet = ctx.createGain(), dark = ctx.createBiquadFilter();
  echo.delayTime.value = BEAT * 0.75; back.gain.value = 0.2; wet.gain.value = 0.16; dark.type = 'lowpass'; dark.frequency.value = 1500;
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
  voice(ctx, dest, hz(n), t, { attack: 0.012, release: 1.1, vol });
  voice(ctx, dest, hz(n) * 3, t, { attack: 0.006, release: 0.25, vol: vol * 0.18 });
}

export function playBar(ctx, dest, i, t, random = Math.random) {
  const [[bass, fifth, chord], ...tune] = SONG[i % SONG.length];
  // 쿵, 짝, 쿵, 짝: 짧은 베이스와 엇박으로 퉁기는 화음
  voice(ctx, dest, hz(bass), t, { wave: 'triangle', attack: 0.01, release: 0.45, vol: 0.13 });
  voice(ctx, dest, hz(fifth), t + BEAT * 2, { wave: 'triangle', attack: 0.01, release: 0.4, vol: 0.1 });
  for (let b = 0; b < 4; b++) {
    if (b === 3 && random() < 0.3) continue; // 돌 때마다 조금 다르게
    chord.forEach((n, k) => voice(ctx, dest, hz(n), t + (b + 0.5) * BEAT + k * 0.012, { wave: 'triangle', attack: 0.006, release: 0.28, vol: b % 2 ? 0.04 : 0.03 }));
  }
  for (const [beat, n] of tune) bell(ctx, dest, n, t + beat * BEAT + random() * 0.008, 0.1 + random() * 0.02);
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
