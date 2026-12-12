// Âm thanh tổng hợp bằng Web Audio: nhạc nền chiptune + hiệu ứng. Không cần file mp3, chạy được khi offline.
// Trình duyệt chỉ cho phát tiếng sau 1 lần người dùng bấm/chạm -> mọi lần chạm đều gọi init().
// Cần ducks.js (hàm icon) được nạp trước.
const Sound = (() => {
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const midi = n => 440 * 2 ** ((n - 69) / 12);
  let ctx = null, master, musicBus, sfxBus, noiseBuf, muted = store.get('duck_mute') === '1';
  let mode = null, timer = null, step = 0, nextT = 0, unlockedAt = -1e9;
  const buttons = [];

  function init() {
    if (ctx) { if (ctx.state === 'suspended') { ctx.resume(); unlockedAt = performance.now(); } return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    unlockedAt = performance.now();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = .5; musicBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = .8; sfxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    ctx.onstatechange = updateButtons;
    if (mode) startLoop();
    updateButtons();
  }
  const ready = () => ctx && ctx.state === 'running' && !muted;
  const now = () => ctx.currentTime + .01;

  // 1 nốt: dao động + đường bao âm lượng (bật nhanh, tắt dần)
  function tone(f, t, dur, { type = 'square', vol = .2, to = null, bus = sfxBus } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + .005);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + .02);
  }
  // tiếng ồn có lọc: trống, hi-hat, tiếng vút
  function noise(t, dur, { vol = .2, type = 'highpass', freq = 6000, to = null, bus = sfxBus } = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + .02);
  }
  // chuỗi nốt MIDI cách đều nhau; 0/null = nghỉ
  function seq(notes, gap, opts = {}) {
    const t0 = now();
    notes.forEach((n, i) => n && tone(midi(n), t0 + i * gap, opts.dur || gap * 1.6, opts));
  }

  const SFX = {
    correct: () => seq([88, 93], .07, { vol: .12, dur: .18 }),
    wrong: () => tone(330, now(), .3, { type: 'sawtooth', vol: .08, to: 110 }),
    streak: () => seq([84, 88, 91, 96], .05, { vol: .1, dur: .12 }),
    tick: () => tone(880, now(), .09, { type: 'sine', vol: .25 }),
    go: () => seq([84, 96], .09, { vol: .15, dur: .35 }),
    join: () => tone(520, now(), .12, { type: 'sine', vol: .25, to: 1040 }),
    steal: () => { noise(now(), .28, { vol: .25, type: 'bandpass', freq: 500, to: 4000 }); seq([0, 0, 83, 88], .06, { vol: .1, dur: .15 }); },
    swap: () => { tone(500, now(), .22, { type: 'triangle', vol: .2, to: 1000 }); tone(1000, now(), .22, { type: 'triangle', vol: .2, to: 500 }); },
    double: () => seq([72, 76, 79, 84, 88], .045, { vol: .09, dur: .12 }),
    shield: () => [81, 85, 88].forEach(n => tone(midi(n), now(), .6, { type: 'sine', vol: .12 })),
    blocked: () => { tone(160, now(), .2, { vol: .15, to: 60 }); noise(now(), .12, { vol: .2, type: 'lowpass', freq: 900 }); },
    hurt: () => seq([76, 72, 67], .09, { type: 'triangle', vol: .2, dur: .16 }),
    leader: () => { seq([79, 84, 88, 91, 0, 88, 96], .09, { vol: .12, dur: .2 }); noise(now() + .55, .5, { vol: .08, freq: 5000 }); },
    stage: () => seq([84, 91, 96], .12, { type: 'triangle', vol: .2, dur: .4 }),
    sprint: () => seq([88, 81, 88, 81], .14, { vol: .1, dur: .12 }),
    finish: () => seq([72, 76, 79, 84, 0, 79, 84, 0, 88, 88, 88, 91], .1, { vol: .12, dur: .22 }),
  };
  SFX.streak5 = SFX.streak;
  SFX.lose = SFX.hurt;
  SFX.half = SFX.hurt;
  SFX.bonus = SFX.correct;
  SFX.attack = SFX.steal;

  // ---- nhạc nền: vòng 8 ô nhịp C - G - Am - F, mỗi bước = 1 móc đơn ----
  const MEL = [
    76, 79, 84, 79, 81, 79, 76, 0, 74, 79, 83, 79, 81, 79, 74, 0, 76, 81, 84, 81, 83, 84, 86, 84, 81, 79, 77, 76, 74, 76, 77, 79,
    84, 0, 84, 83, 84, 86, 88, 0, 86, 0, 83, 0, 79, 81, 83, 0, 84, 83, 81, 79, 81, 83, 84, 86, 84, 0, 81, 0, 79, 77, 74, 79,
  ];
  const ROOT = [48, 43, 45, 41, 48, 43, 45, 43];
  const BASS = [0, null, 12, null, 0, 7, 12, null];
  const MODES = {
    lobby: { bpm: 100, lead: 'triangle', drums: false, vol: .1 },
    race: { bpm: 138, lead: 'square', drums: true, vol: .055 },
    sprint: { bpm: 168, lead: 'square', drums: true, vol: .065 },
  };
  function scheduleStep(i, t) {
    const m = MODES[mode], e = 60 / m.bpm / 2;
    const n = MEL[i % MEL.length];
    if (n) tone(midi(n), t, e * .9, { type: m.lead, vol: m.vol, bus: musicBus });
    const b = BASS[i % 8];
    if (b !== null) tone(midi(ROOT[Math.floor(i / 8) % 8] + b), t, e * .8, { type: 'triangle', vol: .16, bus: musicBus });
    if (m.drums) {
      if (i % 4 === 0) tone(150, t, .12, { type: 'sine', vol: .35, to: 40, bus: musicBus });
      if (i % 4 === 2) noise(t, .1, { vol: .12, type: 'bandpass', freq: 1800, bus: musicBus });
      noise(t, .03, { vol: mode === 'sprint' ? .06 : .04, freq: 7000, bus: musicBus });
    } else if (i % 2 === 0) noise(t, .03, { vol: .025, freq: 8000, bus: musicBus });
  }
  function startLoop() {
    if (timer || !ctx) return;
    nextT = ctx.currentTime + .05;
    timer = setInterval(() => {
      if (!mode || ctx.state !== 'running') return;
      if (nextT < ctx.currentTime - .1) nextT = ctx.currentTime + .05; // tab bị ẩn lâu: bỏ qua nốt cũ thay vì phát dồn
      while (nextT < ctx.currentTime + .12) { scheduleStep(step++, nextT); nextT += 60 / MODES[mode].bpm / 2; }
    }, 25);
  }

  function music(m) {
    mode = m;
    if (!m) { clearInterval(timer); timer = null; return; }
    if (ctx) startLoop();
  }
  function sfx(name) {
    if (!ready() || !SFX[name]) return;
    SFX[name]();
  }

  function toggle() {
    muted = !muted;
    store.set('duck_mute', muted ? '1' : '0');
    if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, .05);
    updateButtons();
  }
  function updateButtons() {
    const on = !!ctx && ctx.state === 'running' && !muted;
    for (const b of buttons) {
      b.replaceChildren(icon(on ? 'speaker-high' : 'speaker-slash'));
      b.classList.toggle('off', !on);
      b.title = on ? 'Tắt âm thanh' : 'Bật âm thanh';
      b.setAttribute('aria-label', b.title);
    }
  }
  // gắn nút bật/tắt; lần bấm đầu tiên chỉ mở khoá âm thanh (và bỏ tắt tiếng nếu đang tắt)
  function bind(...els) {
    for (const b of els) {
      buttons.push(b);
      b.addEventListener('click', e => {
        e.stopPropagation();
        init();
        // chính cú bấm này vừa mở khoá âm thanh (pointerdown toàn cục chạy trước) -> chỉ bật, không đảo trạng thái
        const justUnlocked = performance.now() - unlockedAt < 1000;
        if (!justUnlocked || muted) toggle();
      });
    }
    updateButtons();
  }

  addEventListener('pointerdown', init, true);
  addEventListener('keydown', init, true);
  return { init, music, sfx, bind };
})();
