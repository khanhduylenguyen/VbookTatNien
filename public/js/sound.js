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
