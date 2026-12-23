// 에너지 효과음: 파일 없이 Web Audio로 직접 합성
// 브라우저 정책상 첫 키 입력이나 클릭 뒤에 소리가 켜집니다.

const SCALES = {
  major: [0, 2, 4, 7, 9, 12, 14, 16],
  minor: [0, 3, 5, 7, 10, 12, 15, 17],
};
// 기운별 음색
export const VOICES = {
  flame: { wave: 'sawtooth', base: 293.66, scale: 'minor', sweep: 1100, sparkle: 0.05 },
  sun: { wave: 'triangle', base: 523.25, scale: 'major', sweep: 1800, sparkle: 0.08 },
  drop: { wave: 'sine', base: 392.0, scale: 'major', sweep: 700, sparkle: 0.07, bubbly: true },
  star: { wave: 'square', base: 783.99, scale: 'major', sweep: 2200, sparkle: 0.045 },
  leaf: { wave: 'sine', base: 440.0, scale: 'major', sweep: 900, sparkle: 0.1 },
  moon: { wave: 'triangle', base: 329.63, scale: 'minor', sweep: 800, sparkle: 0.14 },
  bolt: { wave: 'square', base: 246.94, scale: 'minor', sweep: 3200, sparkle: 0.035 },
  wind: { wave: 'sine', base: 349.23, scale: 'major', sweep: 1400, sparkle: 0.06, bubbly: true },
};

export function createSfx() {
  let ctx = null, master = null, out = null, noiseBuf = null;
  let muted = false;
  let laser = null;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      out = ctx.createDynamicsCompressor();
      master.connect(out).connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); // 아이폰은 다른 앱에 다녀오면 'interrupted'
    return ctx;
  }

  // 다른 앱이나 탭으로 가면 소리도 멈추고, 돌아오면 이어서
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else ensure();
  });

  const env = (g, t, a, peak, d) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  };

  function tone(freq, { wave = 'sine', at = 0, attack = 0.01, dur = 0.3, vol = 0.2, to = null, filter = null } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + attack + dur);
    const g = ctx.createGain();
    env(g, t, attack, vol, dur);
    let node = o;
    if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; node.connect(f); node = f; }
    node.connect(g).connect(master);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  function noise({ at = 0, dur = 0.5, vol = 0.2, type = 'bandpass', from = 400, to = 3000, q = 1.2, attack = 0.05 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    env(g, t, attack, vol, dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + attack + dur + 0.05);
  }

  const note = (v, step) => v.base * Math.pow(2, SCALES[v.scale][step % SCALES[v.scale].length] / 12 + Math.floor(step / SCALES[v.scale].length));

  return {
    unlock: ensure,
    get output() { return ctx && { ctx, dest: out }; }, // 배경 음악이 나갈 길 (효과음 끄기와 상관없음)
    setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.55; },
    get muted() { return muted; },

    // 기운 구슬 등장: 맑은 두 음
    appear(shape) {
      if (!ensure()) return;
      const v = VOICES[shape];
      tone(note(v, 0) / 2, { wave: 'sine', dur: 0.6, vol: 0.12 });
      tone(note(v, 4) / 2, { wave: 'sine', at: 0.12, dur: 0.8, vol: 0.1 });
    },
    // 닿음: 반짝 올라가는 아르페지오
    touch(shape) {
      if (!ensure()) return;
      const v = VOICES[shape];
      [0, 2, 4, 5].forEach((s, i) => tone(note(v, s), { wave: v.wave, at: i * 0.06, dur: 0.25, vol: v.wave === 'square' || v.wave === 'sawtooth' ? 0.05 : 0.13, filter: 5000 }));
    },
    // 퍼짐: 휙 하고 퍼지는 바람
    spread(shape) {
      if (!ensure()) return;
      noise({ dur: 0.55, vol: 0.22, from: 2500, to: 500, q: 0.8, attack: 0.02 });
      tone(VOICES[shape].base / 4, { wave: 'sine', dur: 0.5, vol: 0.18, to: VOICES[shape].base / 8 });
    },
    // 회오리: 올라가는 바람 + 떨리는 음 + 색마다 다른 반짝이
    swirl(shape, seconds = 2.8) {
      if (!ensure()) return;
      const v = VOICES[shape];
      noise({ dur: seconds, vol: 0.2, from: 300, to: v.sweep * 2, q: 2.5, attack: 0.4 });
      // 강한 바람: 낮게 우르릉 + 높게 휘이잉 두 겹 더
      noise({ dur: seconds, vol: 0.22, type: 'lowpass', from: 120, to: 420, q: 0.7, attack: 0.3 });
      noise({ at: 0.2, dur: seconds - 0.2, vol: 0.09, from: 1800, to: 5200, q: 6, attack: 0.5 });
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = v.wave;
      o.frequency.setValueAtTime(v.base / 2, t);
      o.frequency.exponentialRampToValueAtTime(v.base * 1.5, t + seconds);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 7;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = v.base * 0.03;
      lfo.connect(lfoGain).connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v.wave === 'sine' || v.wave === 'triangle' ? 0.09 : 0.035, t + 0.6);
      g.gain.setValueAtTime(v.wave === 'sine' || v.wave === 'triangle' ? 0.09 : 0.035, t + seconds - 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      o.connect(f).connect(g).connect(master);
      o.start(t); lfo.start(t);
      o.stop(t + seconds + 0.05); lfo.stop(t + seconds + 0.05);
      // 반짝이: 점점 높아지는 음들
      const n = Math.round(seconds / v.sparkle);
      for (let i = 0; i < n; i++) {
        const step = Math.floor((i / n) * 8) + Math.floor(Math.random() * 3);
        const at = i * v.sparkle + Math.random() * 0.03;
        if (v.bubbly) tone(note(v, step), { wave: 'sine', at, dur: 0.09, vol: 0.06, to: note(v, step) * 1.6 });
        else tone(note(v, step) * 2, { wave: v.wave === 'sawtooth' ? 'triangle' : v.wave, at, dur: 0.12, vol: v.wave === 'square' ? 0.018 : 0.04, filter: 6000 });
      }
    },
    // 사라짐: 스르르 내려가는 음
    fade(shape) {
      if (!ensure()) return;
      const v = VOICES[shape];
      tone(v.base, { wave: 'sine', dur: 0.5, vol: 0.1, to: v.base / 3 });
      noise({ dur: 0.4, vol: 0.08, from: 3000, to: 800, q: 1 });
    },
    // 홀이 채워질 때: 칸마다 한 음씩 올라가는 종소리
    fill(index, shape) {
      if (!ensure()) return;
      const v = VOICES[shape] || VOICES.star;
      const f = 523.25 * Math.pow(2, [0, 2, 4, 7, 9][index % 5] / 12);
      tone(f, { wave: 'sine', dur: 0.9, vol: 0.16, attack: 0.005 });
      tone(f * 2, { wave: 'sine', at: 0.01, dur: 0.6, vol: 0.05, attack: 0.005 });
      tone(f * 3, { wave: v.wave === 'square' ? 'triangle' : 'sine', at: 0.02, dur: 0.35, vol: 0.03 });
    },
    // 문 열림: 화음 아르페지오 + 낮은 바람
    doorOpen() {
      if (!ensure()) return;
      [261.63, 329.63, 392.0, 523.25, 659.25, 783.99].forEach((f, i) => tone(f, { wave: 'triangle', at: i * 0.09, dur: 1.4 - i * 0.1, vol: 0.09 }));
      tone(130.81, { wave: 'sine', dur: 1.6, vol: 0.18, attack: 0.2 });
      noise({ dur: 1.4, vol: 0.12, from: 200, to: 1800, q: 1.5, attack: 0.3 });
    },
    // 문으로 들어감: 위로 빨려 올라가는 소리
    enter() {
      if (!ensure()) return;
      noise({ dur: 1.1, vol: 0.22, from: 400, to: 6000, q: 2, attack: 0.2 });
      tone(220, { wave: 'sine', dur: 1.1, vol: 0.14, to: 1760, attack: 0.1 });
      [0, 4, 7, 12, 16].forEach((st, i) => tone(523.25 * Math.pow(2, st / 12), { wave: 'sine', at: 0.3 + i * 0.1, dur: 0.4, vol: 0.06 }));
    },
    // 공 부딪힘: 통! (작은 공일수록 높게)
    bonk(strength = 0.6, radius = 0.2) {
      if (!ensure()) return;
      const f = 300 * (0.2 / radius);
      tone(f, { wave: 'sine', dur: 0.14, vol: 0.22 * strength, to: f * 0.55, attack: 0.003 });
      tone(f * 2.4, { wave: 'triangle', dur: 0.05, vol: 0.05 * strength, attack: 0.002 });
    },
    // 공이 펑! 터짐 (큰 공일수록 낮고 크게)
    pop(radius = 0.25) {
      if (!ensure()) return;
      const k = Math.min(1, radius / 0.5);
      noise({ dur: 0.35 + k * 0.3, vol: 0.4, type: 'lowpass', from: 6000, to: 300, q: 0.6, attack: 0.002 });
      tone(160 - k * 60, { wave: 'sine', dur: 0.3, vol: 0.4, to: 40, attack: 0.002 });
      noise({ at: 0.05, dur: 0.6 + k * 0.4, vol: 0.12, from: 1500, to: 400, q: 0.8, attack: 0.02 }); // 바람 빠지는 소리
    },
    // 송풍기: 위이잉 (dur초)
    fan(dur = 3) {
      if (!ensure()) return;
      noise({ dur, vol: 0.1, from: 500, to: 900, q: 2.5, attack: 0.3 });
      tone(110, { wave: 'sawtooth', dur, vol: 0.025, to: 130, attack: 0.3 });
    },
    // 스프링: 보잉~
    spring(v = 1) {
      if (!ensure()) return;
      const f = 160 + Math.random() * 40;
      tone(f, { wave: 'triangle', dur: 0.25 + v * 0.3, vol: 0.06 + v * 0.14, to: f * (2.6 + v), attack: 0.004 });
      tone(f * 1.5, { wave: 'sine', at: 0.03, dur: 0.2 + v * 0.3, vol: 0.03 + v * 0.06, to: f * 5 });
    },
    // 번개 쾅: 쩍 갈라지는 소리 + 낮은 우르릉
    zap(v = 1) {
      if (!ensure()) return;
      noise({ dur: 0.12, vol: 0.28 * v, type: 'highpass', from: 3000, to: 1200, q: 0.7, attack: 0.002 });
      noise({ at: 0.03, dur: 0.9, vol: 0.22 * v, type: 'lowpass', from: 600, to: 90, q: 0.8, attack: 0.02 });
      tone(90, { wave: 'sawtooth', at: 0.02, dur: 0.5, vol: 0.06 * v, to: 40, attack: 0.005 });
    },
    // 지지직: 짧은 전기 튀는 소리
    crackle(v = 1) {
      if (!ensure()) return;
      for (let i = 0; i < 3; i++) noise({ at: i * 0.035 + Math.random() * 0.02, dur: 0.03, vol: 0.12 * v, type: 'bandpass', from: 4000 + Math.random() * 2000, to: 2500, q: 3, attack: 0.001 });
    },
    // 휙 던지기
    toss() {
      if (!ensure()) return;
      noise({ dur: 0.25, vol: 0.12, from: 600, to: 2400, q: 1.5, attack: 0.02 });
    },
    // 공이 바닥 밖으로 떨어질 때: 휘이— 하고 멀어짐
    fallAway(r = 0.25) {
      if (!ensure()) return;
      const f = 900 - r * 900;
      tone(f, { wave: 'sine', dur: 0.7, vol: 0.05, to: f * 0.35, attack: 0.02 });
    },
    // 고무 오리 삑
    squeak(i = 0) {
      if (!ensure()) return;
      const f = 1100 + i * 180;
      tone(f, { wave: 'square', dur: 0.14 + i * 0.06, vol: 0.07, to: f * 1.5, attack: 0.005 });
      tone(f * 2, { wave: 'sine', dur: 0.12 + i * 0.06, vol: 0.04, to: f * 2.6, attack: 0.005 });
    },
    // 우산 펼침: 퐁 + 천 펄럭
    umbrella() {
      if (!ensure()) return;
      tone(320, { wave: 'sine', dur: 0.18, vol: 0.14, to: 760, attack: 0.004 });
      noise({ dur: 0.25, vol: 0.12, from: 2500, to: 900, q: 0.8, attack: 0.01 });
    },
    // 파티 피리: 뿌우우~ 하고 김빠지게
    // 바람 기운: 휘이잉 하고 지나가는 바람 소리
    whoosh(v = 1) {
      if (!ensure()) return;
      noise({ dur: 1.1, vol: 0.09 * v, from: 300, to: 1400, q: 0.7, attack: 0.35 });
      noise({ at: 0.3, dur: 0.9, vol: 0.06 * v, from: 1600, to: 500, q: 1.2, attack: 0.25 });
    },
    // 레이저: 지이이잉~ 계속 나는 소리 (켜고 끄기)
    laserStart() {
      if (!ensure() || laser) return;
      const t = ctx.currentTime;
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o1.type = 'sawtooth'; o1.frequency.value = 330; o2.type = 'square'; o2.frequency.value = 663;
      lfo.frequency.value = 14; lg.gain.value = 40; lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
      f.type = 'lowpass'; f.frequency.value = 2400;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.06);
      o1.connect(f); o2.connect(f); f.connect(g).connect(master);
      o1.start(t); o2.start(t); lfo.start(t);
      laser = { o1, o2, lfo, g };
    },
    laserStop() {
      if (!ctx || !laser) return;
      const t = ctx.currentTime, L = laser; laser = null;
      L.g.gain.cancelScheduledValues(t); L.g.gain.setValueAtTime(L.g.gain.value, t); L.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      for (const o of [L.o1, L.o2, L.lfo]) o.stop(t + 0.15);
    },
    // 구슬공기총: 퐁! 하고 짧게 공기 빠지는 소리
    gun() {
      if (!ensure()) return;
      noise({ dur: 0.08, vol: 0.12, from: 2600, to: 900, q: 0.8, attack: 0.005 });
      tone(900, { wave: 'square', dur: 0.06, vol: 0.05, to: 300 });
    },
    horn() {
      if (!ensure()) return;
      tone(420, { wave: 'sawtooth', dur: 1.0, vol: 0.06, to: 470, attack: 0.04 });
      tone(424, { wave: 'square', dur: 1.0, vol: 0.03, to: 466, attack: 0.04 });
      tone(470, { wave: 'sawtooth', at: 1.0, dur: 0.35, vol: 0.05, to: 260, attack: 0.01 });
    },
    // 금화: 짤랑
    coin(step = 0) { // 이어서 모을수록 조금씩 높아짐
      if (!ensure()) return;
      const up = 2 ** (step / 24);
      tone(1318.5 * up, { wave: 'triangle', dur: 0.07, vol: 0.045, attack: 0.003 });
      tone(1975.5 * up, { wave: 'triangle', at: 0.06, dur: 0.22, vol: 0.045, attack: 0.003 });
    },
    // 몰랑이 부위별 반응 소리
    part(kind) {
      if (!ensure()) return;
      if (kind === 'head') { // 쓰담: 사락 + 포근한 음
        noise({ dur: 0.25, vol: 0.06, from: 2500, to: 1200, q: 0.8, attack: 0.05 });
        tone(660, { wave: 'sine', dur: 0.3, vol: 0.07, to: 780 });
      } else if (kind === 'cheek') { // 볼: 뾰옥 올라가는 소리
        tone(520, { wave: 'sine', dur: 0.18, vol: 0.18, to: 1250, attack: 0.005 });
      } else if (kind === 'tummy') { // 배: 간질간질 웃음
        [0, 1, 2, 3].forEach((i) => tone(780 + (i % 2) * 180, { wave: 'triangle', at: i * 0.07, dur: 0.06, vol: 0.07 }));
      } else if (kind === 'arm') { // 손: 짝! 하이파이브
        noise({ dur: 0.08, vol: 0.22, type: 'bandpass', from: 2400, to: 1800, q: 1.2, attack: 0.002 });
        tone(880, { wave: 'triangle', at: 0.03, dur: 0.15, vol: 0.05 });
      } else if (kind === 'leg') { // 발: 콩!
        tone(330, { wave: 'sine', dur: 0.16, vol: 0.2, to: 700, attack: 0.004 });
      } else if (kind === 'key') { // 키링: 찰랑
        [2093, 2637, 3136].forEach((f, i) => tone(f, { wave: 'sine', at: i * 0.04, dur: 0.35, vol: 0.035 }));
      } else if (kind === 'tag') { // 택: 안 돼~
        tone(392, { wave: 'triangle', dur: 0.14, vol: 0.12 });
        tone(311, { wave: 'triangle', at: 0.16, dur: 0.2, vol: 0.12 });
      }
    },
    // 물벼락: 촤아아— (부드러운 물소리)
    splash(dur = 1.2) {
      if (!ensure()) return;
      noise({ dur, vol: 0.12, type: 'lowpass', from: 2400, to: 700, q: 0.6, attack: 0.03 });
      noise({ dur: dur * 0.8, vol: 0.05, type: 'bandpass', from: 1400, to: 900, q: 1.2, attack: 0.05 });
      for (let i = 0; i < 5; i++) tone(500 + Math.random() * 500, { wave: 'sine', at: 0.1 + i * 0.13, dur: 0.06, vol: 0.04, to: 900 + Math.random() * 400, attack: 0.005 });
    },
    // 부르르르: 몸을 털 때
    shakeOff() {
      if (!ensure()) return;
      noise({ dur: 0.6, vol: 0.05, type: 'bandpass', from: 1800, to: 1200, q: 0.8, attack: 0.02 });
      for (let i = 0; i < 8; i++) tone(260 + (i % 2) * 30, { wave: 'triangle', at: i * 0.07, dur: 0.05, vol: 0.035, attack: 0.005, filter: 900 });
    },
    // 고무 트럼펫: 빠앙~ (둥글고 부드럽게: 낮은 삼각파 두 개 + 살짝 걸러낸 바람 소리)
    honk(v = 1) {
      if (!ensure()) return;
      const f = 233 + Math.random() * 20;
      tone(f, { wave: 'triangle', dur: 0.32, vol: 0.13 * v, to: f * 0.96, attack: 0.03, filter: 1400 });
      tone(f * 1.5, { wave: 'triangle', dur: 0.3, vol: 0.06 * v, to: f * 1.45, attack: 0.03, filter: 1600 });
      tone(f * 0.5, { wave: 'sine', dur: 0.3, vol: 0.08 * v, attack: 0.03 });
      noise({ dur: 0.18, vol: 0.03 * v, type: 'lowpass', from: 900, to: 500, q: 0.7, attack: 0.02 });
    },
    // 미니 자동차 태엽 감기: 드르륵
    ratchet(n = 6) {
      if (!ensure()) return;
      for (let i = 0; i < n; i++) tone(900 + (i % 2) * 120, { wave: 'triangle', at: i * 0.06, dur: 0.03, vol: 0.05, attack: 0.002, filter: 2500 });
    },
    // 자동차 달리는 소리: 위이잉 (점점 작아짐)
    whirr(dur = 3) {
      if (!ensure()) return;
      tone(320, { wave: 'triangle', dur, vol: 0.04, to: 160, attack: 0.05, filter: 1200 });
      noise({ dur, vol: 0.025, from: 700, to: 400, q: 2, attack: 0.05 });
    },
    // 캡슐 든 공: 속에서 톡, 토독… 낮고 둥글게 (거슬리지 않게 아주 작게)
    capRattle(v = 1) {
      if (!ensure()) return;
      tone(210, { wave: 'sine', dur: 0.12, vol: 0.05 * v, to: 170, attack: 0.012, filter: 700 });
      tone(180, { wave: 'sine', at: 0.11, dur: 0.14, vol: 0.035 * v, to: 150, attack: 0.012, filter: 600 });
    },
    // 쪽잠: 짧게 색 들이쉬고 피유 내쉼
    snooze() {
      if (!ensure()) return;
      noise({ dur: 0.3, vol: 0.045, from: 500, to: 1100, q: 1.1, attack: 0.14 });
      tone(330, { wave: 'sine', at: 0.4, attack: 0.08, dur: 0.3, vol: 0.035, to: 235 });
    },
    // 기지개 켜며 하품: 올라갔다가 길게 내려옴
    yawn() {
      if (!ensure()) return;
      tone(300, { wave: 'triangle', attack: 0.18, dur: 0.3, vol: 0.07, to: 520, filter: 1400 });
      tone(520, { wave: 'triangle', at: 0.45, attack: 0.05, dur: 0.75, vol: 0.07, to: 240, filter: 1400 });
      noise({ dur: 1.1, vol: 0.035, from: 1300, to: 400, q: 0.8, attack: 0.3 });
    },
    // 마법: 또로롱 올라가는 종소리
    magic(v = 1) {
      if (!ensure()) return;
      [0, 4, 7, 11, 14].forEach((n, i) => tone(587.33 * 2 ** (n / 12), { wave: 'triangle', at: i * 0.07, dur: 0.35, vol: 0.09 * v, attack: 0.005 }));
      noise({ dur: 0.7, vol: 0.03 * v, from: 2500, to: 6000, q: 2, attack: 0.1 });
    },
    // 레벨 업: 빰빠밤— 짧은 팡파르에 반짝이는 꼬리
    levelUp() {
      if (!ensure()) return;
      [[523.25, 0, 0.14], [659.25, 0.12, 0.14], [783.99, 0.24, 0.14], [1046.5, 0.36, 0.8]].forEach(([f, at, dur]) => {
        tone(f, { wave: 'square', at, dur, vol: 0.05, filter: 3600, attack: 0.005 }); tone(f / 2, { wave: 'triangle', at, dur, vol: 0.11, attack: 0.005 });
      });
      tone(783.99, { wave: 'triangle', at: 0.36, dur: 0.8, vol: 0.07, attack: 0.005 });
      for (let i = 0; i < 7; i++) tone(1568 * 2 ** ([0, 4, 7, 12, 16, 19, 24][i] / 12), { wave: 'sine', at: 0.45 + i * 0.06, dur: 0.25, vol: 0.035, attack: 0.003 });
    },
    // 쪼글: 꾸깃꾸깃 구겨지며 낮아지는 소리
    crumple(i = 0) {
      if (!ensure()) return;
      for (let k = 0; k < 4; k++) noise({ at: k * 0.045, dur: 0.05, vol: 0.13, from: 2600 - i * 300, to: 1200, q: 1.5, attack: 0.002 });
      tone(520 + i * 160, { wave: 'sine', dur: 0.22, vol: 0.08, to: 300 + i * 130, attack: 0.005 });
    },
    // 와장창: 유리나 사탕이 깨지는 소리
    smash(v = 1) {
      if (!ensure()) return;
      noise({ dur: 0.3, vol: 0.2 * v, type: 'highpass', from: 3000, to: 1800, q: 0.7, attack: 0.002 });
      for (let i = 0; i < 6; i++) tone(1500 + Math.random() * 2200, { wave: 'triangle', at: 0.02 + i * 0.045, dur: 0.12, vol: 0.05 * v, attack: 0.002 });
    },
    // 시계: 똑, 딱. 마지막 10초는 조금 또렷하게
    tick(loud) {
      if (!ensure()) return;
      tone(loud ? 1174.7 : 880, { wave: 'triangle', dur: 0.07, vol: loud ? 0.1 : 0.055, attack: 0.002 });
    },
    // 시간 끝: 땡 하고 힘없이 내려가는 세 음
    timeUp() {
      if (!ensure()) return;
      tone(1046.5, { wave: 'triangle', dur: 0.5, vol: 0.14, attack: 0.003 });
      [392, 349.2, 293.7].forEach((f, i) => tone(f, { wave: 'triangle', at: 0.4 + i * 0.24, dur: 0.34, vol: 0.12, to: f * 0.94 }));
    },
    // 뚝 착지: 말랑한 '뽁'
    thud(strength = 1) {
      if (!ensure()) return;
      tone(190, { wave: 'sine', dur: 0.22, vol: 0.4 * strength, to: 55, attack: 0.005 });
      noise({ dur: 0.12, vol: 0.12 * strength, type: 'lowpass', from: 900, to: 200, q: 0.7, attack: 0.005 });
      tone(620, { wave: 'triangle', at: 0.02, dur: 0.08, vol: 0.05 * strength, to: 380 });
    },
  };
}
