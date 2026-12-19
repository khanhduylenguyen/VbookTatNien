// Âm thanh: tiếng "ting" khi dừng số, hồi kèn chúc mừng, nhạc khi quay (nhạc có sẵn hoặc file nhạc riêng).
// Tất cả phát qua Web Audio để chạy ổn định trên mọi trình duyệt.

let enabled = () => true;
/** app.js truyền vào hàm cho biết âm thanh đang bật hay tắt */
export function bindSound(fn) { enabled = fn; }

let ac = null;
let noiseBuf = null;
function actx() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function tone(f, t, d, type, vol, out, cut) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.value = f;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  let n = o.connect(g);
  if (cut) {
    const fl = ac.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = cut;
    n = n.connect(fl);
  }
  n.connect(out || ac.destination);
  o.start(t);
  o.stop(t + d + 0.03);
}

function noise(t, d, vol, hp, out) {
  const s = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  s.buffer = noiseBuf;
  f.type = 'highpass';
  f.frequency.value = hp;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f).connect(g).connect(out || ac.destination);
  s.start(t);
  s.stop(t + d + 0.03);
}

function kick(t, out) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(0.7, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.2);
}

export function beep(f, d, type, vol) {
  if (!enabled()) return;
  try { actx(); tone(f, ac.currentTime, d, type || 'square', vol || 0.05); } catch (e) { /* bỏ qua */ }
}

/** Tiếng "ting" khi từng chữ số dừng */
export function ding(i) { beep([784, 988, 1175][i] || 880, 0.4, 'triangle', 0.14); }

/** Hồi kèn và chũm chọe khi ra kết quả */
export function fanfare() {
  if (!enabled()) return;
  try {
    actx();
    const t = ac.currentTime;
    const out = ac.createGain();
    out.gain.value = 0.6;
    out.connect(ac.destination);
    [67, 71, 74, 79].forEach((m, i) => tone(hz(m), t + i * 0.1, 0.22, 'sawtooth', 0.08, out, 2600));
    [55, 67, 71, 74, 79].forEach((m) => tone(hz(m), t + 0.42, 1.4, 'sawtooth', 0.06, out, 2200));
    noise(t + 0.42, 1.3, 0.2, 5000, out);
    kick(t + 0.42, out);
  } catch (e) { /* bỏ qua */ }
}

/* ---------- Nhạc khi quay ---------- */
let mus = null;
let fileBuf = null;
let loadSeq = 0;
const ARP = [0, 4, 7, 9, 7, 4, 2, 4];
const BASS = [43, 48, 50, 43];

// Nhạc có sẵn (tự soạn): trống, bass và giai điệu ngũ cung, lặp theo 4 ô nhịp
function note(i, t) {
  const out = mus.master;
  const bar = Math.floor(i / 16) % 4;
  if (i % 4 === 0) {
    kick(t, out);
    tone(hz(BASS[bar] - (i % 8 ? 0 : 12) + 12), t, 0.22, 'triangle', 0.28, out);
  }
  if (i % 8 === 4) noise(t, 0.14, 0.35, 1500, out);
  noise(t, 0.03, i % 2 ? 0.06 : 0.1, 7000, out);
  if (mus.tense) noise(t + 0.05, 0.05, 0.1 + 0.05 * (i % 4), 2500, out);
  tone(hz((mus.tense ? 79 : 67) + ARP[i % 8] + [0, 5, 7, 0][bar]), t, 0.09, 'square', 0.05, out, 3200);
}

export function musicStart() {
  if (!enabled()) return;
  musicStop(true);
  try {
    actx();
    const master = ac.createGain();
    master.connect(ac.destination);
    if (fileBuf) {
      const src = ac.createBufferSource();
      src.buffer = fileBuf;
      master.gain.value = 1;
      src.connect(master);
      src.start();
      mus = { master, src, file: true, timer: 0 };
      return;
    }
    master.gain.value = 0.42;
    mus = { master, next: ac.currentTime + 0.05, step: 0, tense: false, timer: 0 };
    mus.timer = setInterval(() => {
      while (mus && !mus.file && mus.next < ac.currentTime + 0.15) {
        note(mus.step, mus.next);
        mus.next += 0.1;
        mus.step++;
      }
    }, 25);
  } catch (e) {
    mus = null;
  }
}

/** Khi số bắt đầu dừng: nhạc có sẵn lên cao và dồn trống */
export function musicTense() { if (mus && !mus.file) mus.tense = true; }

/** Quay liên tục nhiều số: nhạc có sẵn trở lại nhịp thường cho số kế tiếp */
export function musicCalm() { if (mus && !mus.file) mus.tense = false; }

export function musicStop(quick) {
  if (!mus) return;
  const m = mus;
  mus = null;
  clearInterval(m.timer);
  const t = ac.currentTime;
  const fade = m.file && !quick ? 0.35 : 0.06;
  m.master.gain.setTargetAtTime(0, t, fade);
  if (m.src) { try { m.src.stop(t + fade * 6); } catch (e) { /* bỏ qua */ } }
}

export const musicOn = () => !!mus;

/**
 * Nạp file nhạc riêng (Blob) để phát khi quay; truyền null để dùng nhạc có sẵn.
 * report(text) nhận dòng trạng thái để hiện lên màn hình.
 */
export async function setMusic(blob, name, report) {
  const seq = ++loadSeq;
  fileBuf = null;
  if (!blob) { report('Đang dùng nhạc có sẵn'); return false; }
  report(`Đang nạp file: ${name}…`);
  try {
    actx();
    const data = await blob.arrayBuffer();
    const buf = await ac.decodeAudioData(data);
    if (seq !== loadSeq) return false;
    // chỉ giữ 90 giây đầu cho nhẹ máy, mỗi lượt quay chỉ khoảng 7 giây
    const len = Math.min(buf.length, Math.round(buf.sampleRate * 90));
    const cut = ac.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) cut.copyToChannel(buf.getChannelData(c).subarray(0, len), c);
    fileBuf = cut;
    report(`Đang dùng file: ${name}`);
    return true;
  } catch (e) {
    if (seq === loadSeq) report(`Không đọc được file "${name}". Hãy thử file MP3 khác. Tạm dùng nhạc có sẵn.`);
    return false;
  }
}

let lastTick = 0;
/** Tiếng tích tắc khi số đang chạy (chỉ khi không có nhạc) */
export function tick() {
  if (musicOn()) return;
  const now = performance.now();
  if (now - lastTick > 85) { beep(1400, 0.03, 'square', 0.03); lastTick = now; }
}

/* ---------- Nhạc chờ (phát nhỏ khi chưa quay) ----------
 * Nhạc Tết có sẵn: giai điệu ngũ cung tự soạn, tiếng gảy kiểu đàn tranh, trống và mõ nhẹ, lặp khoảng 38 giây.
 * Hoặc file nhạc riêng (MP3…), phát lặp lại bằng thẻ <audio> để không tốn bộ nhớ.
 */
let idleEnabled = () => true;
/** app.js truyền vào hàm cho biết nhạc chờ đang bật hay tắt */
export function bindIdle(fn) { idleEnabled = fn; }

const STEP = 0.3; // nốt móc đơn, khoảng 100 nhịp/phút
// 16 ô nhịp, mỗi ô 8 nốt móc đơn; 0 = nghỉ (số là cao độ MIDI, thang ngũ cung Sol)
const MELODY = [
  74, 0, 76, 74, 71, 0, 67, 69,   71, 0, 0, 0, 74, 0, 71, 69,
  67, 0, 69, 71, 74, 0, 76, 79,   76, 0, 0, 0, 0, 0, 74, 76,
  79, 0, 76, 74, 76, 0, 74, 71,   74, 0, 0, 0, 71, 0, 69, 67,
  69, 0, 71, 69, 67, 0, 64, 67,   67, 0, 0, 0, 0, 0, 0, 0,
  79, 0, 81, 79, 76, 0, 74, 76,   79, 0, 0, 0, 83, 0, 81, 79,
  76, 0, 79, 76, 74, 0, 71, 74,   76, 0, 0, 0, 0, 0, 74, 76,
  79, 0, 76, 74, 71, 0, 74, 76,   74, 0, 0, 0, 71, 0, 69, 71,
  67, 0, 69, 71, 74, 0, 71, 69,   67, 0, 0, 0, 0, 0, 0, 0,
];
const ROOTS = [43, 50, 40, 45, 40, 50, 45, 43, 40, 43, 45, 50, 40, 43, 50, 43];

let idle = null;      // đang phát: { kind: 'synth', master, timer, next, step } hoặc { kind: 'file' }
let idleAudio = null; // thẻ <audio> của file nhạc chờ riêng
let idleUrl = '';
let idleFadeT = 0;
let idleWant = false; // đã yêu cầu bật nhạc chờ (có thể đang chờ trình duyệt cho phát tiếng)

// Tiếng gảy dây: tắt dần như đàn tranh, nốt dài có luyến nhẹ từ dưới lên
function pluck(m, t, vol, out, bend) {
  const f = hz(m);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(4200, t);
  lp.frequency.exponentialRampToValueAtTime(1400, t + 0.6);
  g.connect(lp).connect(out);
  [[1, 'triangle', 1], [2, 'sine', 0.35], [3, 'sine', 0.12]].forEach(([k, type, v]) => {
    const o = ac.createOscillator();
    const og = ac.createGain();
    o.type = type;
    if (bend) {
      o.frequency.setValueAtTime(f * k * 2 ** (-2 / 12), t);
      o.frequency.exponentialRampToValueAtTime(f * k, t + 0.09);
    } else o.frequency.setValueAtTime(f * k, t);
    og.gain.value = v;
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + 1.25);
  });
}

function idleNote(i, t) {
  const out = idle.master;
  const s = i % 128;
  const bar = Math.floor(s / 8);
  const k = s % 8;
  const root = ROOTS[bar];
  const m = MELODY[s];
  if (m) pluck(m, t, 0.16, idle.mel, MELODY[s + 1] === 0 && MELODY[s + 2] === 0 && MELODY[s + 3] === 0);
  if (k === 0 || k === 4) tone(hz(root), t, 0.55, 'sine', 0.22, out);
  if (k === 2 || k === 6) pluck(root + 24 + (k === 2 ? 7 : 0), t, 0.035, out);
  if (k === 0 && bar % 2 === 0) kick(t, idle.soft);
  if (k === 3 || k === 7) tone(k === 3 ? 1250 : 1600, t, 0.045, 'sine', 0.07, out);
  if (s % 32 === 0) noise(t, 0.5, 0.04, 6500, out);
}

function clearIdleFade() { clearInterval(idleFadeT); idleFadeT = 0; }

// Đổi âm lượng thẻ <audio> từ từ, xong thì gọi done
function fadeAudio(a, to, ms, done) {
  clearIdleFade();
  const from = a.volume;
  const t0 = performance.now();
  idleFadeT = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
    if (k >= 1) { clearIdleFade(); if (done) done(); }
  }, 40);
}

/** Bật nhạc chờ (nhỏ dần lên trong khoảng 1,5 giây). Gọi lại khi đang phát thì không sao. */
export function idleStart() {
  if (!enabled() || !idleEnabled()) return idleStop(true);
  idleWant = true;
  try {
    if (idleAudio) {
      const a = idleAudio;
      idle = { kind: 'file' };
      if (a.paused) { a.volume = 0; a.play().catch(() => { idle = null; }); }
      fadeAudio(a, 0.55, 1500);
      return;
    }
    if (idle && idle.kind === 'synth') {
      idle.master.gain.setTargetAtTime(0.3, ac.currentTime, 0.4);
      return;
    }
    actx();
    if (ac.state !== 'running') {
      // trình duyệt chưa cho phát tiếng: bật ngay khi được phép (sau lần bấm chuột/phím đầu tiên)
      ac.resume().then(() => { if (idleWant && !idle) idleStart(); }, () => {});
      return;
    }
    const master = ac.createGain();
    master.gain.setValueAtTime(0.0001, ac.currentTime);
    master.gain.setTargetAtTime(0.3, ac.currentTime, 0.4);
    master.connect(ac.destination);
    const soft = ac.createGain();
    soft.gain.value = 0.45;
    soft.connect(master);
    // giai điệu có tiếng vang nhẹ cho thoáng
    const mel = ac.createGain();
    mel.connect(master);
    const dl = ac.createDelay(1);
    dl.delayTime.value = STEP * 1.5;
    const fb = ac.createGain();
    fb.gain.value = 0.28;
    const wet = ac.createGain();
    wet.gain.value = 0.35;
    mel.connect(dl);
    dl.connect(fb).connect(dl);
    dl.connect(wet).connect(master);
    idle = { kind: 'synth', master, soft, mel, next: ac.currentTime + 0.1, step: 0, timer: 0 };
    const me = idle;
    me.timer = setInterval(() => {
      if (idle !== me) return clearInterval(me.timer);
      while (me.next < ac.currentTime + 0.2) {
        idleNote(me.step, me.next);
        me.next += STEP;
        me.step++;
      }
    }, 30);
  } catch (e) {
    idle = null;
  }
}

/** Tắt nhạc chờ: nhỏ dần trong khoảng 0,6 giây (quick: gần như tắt ngay) */
export function idleStop(quick) {
  idleWant = false;
  if (!idle) return;
  const m = idle;
  idle = null;
  if (m.kind === 'file') {
    if (idleAudio) {
      const a = idleAudio;
      fadeAudio(a, 0, quick ? 120 : 600, () => { if (!idle) a.pause(); });
    }
    return;
  }
  clearInterval(m.timer);
  const t = ac.currentTime;
  m.master.gain.cancelScheduledValues(t);
  m.master.gain.setTargetAtTime(0, t, quick ? 0.04 : 0.18);
  setTimeout(() => { try { m.master.disconnect(); } catch (e) { /* bỏ qua */ } }, 2500);
}

export const idleOn = () => !!idle;

/**
 * Nạp file nhạc chờ riêng (Blob); truyền null để dùng nhạc Tết có sẵn.
 * report(text) nhận dòng trạng thái để hiện lên màn hình.
 */
export function setIdleMusic(blob, name, report) {
  const was = !!idle;
  idleStop(true);
  if (idleAudio) { idleAudio.pause(); idleAudio.removeAttribute('src'); idleAudio = null; }
  if (idleUrl) { URL.revokeObjectURL(idleUrl); idleUrl = ''; }
  if (!blob) {
    report('Đang dùng nhạc Tết có sẵn');
    if (was) idleStart();
    return Promise.resolve(false);
  }
  report(`Đang nạp file: ${name}…`);
  return new Promise((resolve) => {
    const a = new Audio();
    idleUrl = URL.createObjectURL(blob);
    a.loop = true;
    a.preload = 'auto';
    a.volume = 0;
    const ok = () => {
      a.removeEventListener('error', bad);
      idleAudio = a;
      report(`Đang dùng file: ${name}`);
      if (was) idleStart();
      resolve(true);
    };
    const bad = () => {
      a.removeEventListener('canplay', ok);
      URL.revokeObjectURL(idleUrl);
      idleUrl = '';
      report(`Không đọc được file "${name}". Hãy thử file MP3 khác. Tạm dùng nhạc Tết có sẵn.`);
      if (was) idleStart();
      resolve(false);
    };
    a.addEventListener('canplay', ok, { once: true });
    a.addEventListener('error', bad, { once: true });
    a.src = idleUrl;
  });
}
