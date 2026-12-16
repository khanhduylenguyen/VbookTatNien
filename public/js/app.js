// Điều khiển màn hình quay số: hiển thị trạng thái từ máy chủ, chạy hiệu ứng quay, cài đặt.
import { api } from './api.js';
import * as snd from './sound.js';
import { initEffects, confetti } from './effects.js';

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(3, '0');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const hhmm = (t) => (t ? t.slice(11, 16) : '');

let S = null;          // trạng thái lấy từ máy chủ (GET /api/state)
let mode = 'idle';     // idle | spin | stopping | done
let timers = [];
let spinT = 0;
const stopped = [false, false, false];
const dig = [$('d0'), $('d1'), $('d2')];

snd.bindSound(() => !S || S.settings.sound);

/* ---------- Hiển thị ---------- */
function setMsg(text, isError) {
  $('msg').textContent = text;
  $('msg').classList.toggle('err', !!isError);
}

function show(n) {
  const s = pad(n);
  dig.forEach((d, i) => (d.textContent = s[i]));
}

// Các số còn có thể quay (máy chủ vẫn là nơi quyết định số trúng)
function pool() {
  const used = new Set(S.excluded.concat(S.draws.map((d) => d.number)));
  const out = [];
  for (let n = S.settings.from; n <= S.settings.to; n++) if (!used.has(n)) out.push(n);
  return out;
}

function render() {
  if (!S) return;
  const st = S.settings;
  $('pline').textContent = st.headline;
  $('left').textContent = S.remaining;
  $('done').textContent = `${S.given}/${st.total}`;
  let k = 0;
  const rows = S.draws.map((d) => {
    const label = d.absent ? 'Vắng mặt, đã quay lại' : `Giải thứ ${++k}`;
    return `<li class="${d.absent ? 'out' : ''}"><span class="n">${pad(d.number)}</span><span class="p">${label}</span><span class="t">${esc(hhmm(d.createdAt))}</span></li>`;
  });
  $('list').innerHTML = rows.length ? rows.reverse().join('') : '<li class="empty">Chưa có số nào. Kết quả sẽ hiện ở đây.</li>';
  const busy = mode === 'spin' || mode === 'stopping';
  const last = S.draws[S.draws.length - 1];
  $('undo').disabled = !S.draws.length || busy;
  $('resetAll').disabled = !S.draws.length || busy;
  $('absent').disabled = !(mode === 'done' && last && !last.absent);
  $('go').disabled = busy;
  $('snd').textContent = 'Âm thanh: ' + (st.sound ? 'bật' : 'tắt');
  $('snd').setAttribute('aria-pressed', String(st.sound));
  $('mclear').disabled = !st.musicName;
}

/* ---------- Quay số ---------- */
function clearTimers() {
  timers.forEach(clearTimeout);
  timers = [];
}

function start() {
  if (!S || mode === 'spin' || mode === 'stopping') return;
  if (S.given >= S.settings.total) return setMsg(`Đã trao đủ ${S.settings.total} giải. Muốn quay thêm, mở Cài đặt để tăng số lượng giải.`);
  if (!S.remaining) return setMsg('Đã hết số để quay. Mở Cài đặt để đổi khoảng số.');
  mode = 'spin';
  $('ticket').classList.remove('win');
  stopped.fill(false);
  const heads = [...new Set(pool().map((n) => Math.floor(n / 100)))];
  dig.forEach((d) => d.classList.add('spin'));
  clearInterval(spinT);
  spinT = setInterval(() => {
    if (!stopped[0]) dig[0].textContent = heads[rnd(heads.length)];
    if (!stopped[1]) dig[1].textContent = rnd(10);
    if (!stopped[2]) dig[2].textContent = rnd(10);
    snd.tick();
  }, 55);
  $('go').textContent = 'ĐANG QUAY';
  $('go').classList.add('stop');
  snd.musicStart();
  setMsg('Đang quay số...');
  render();
  // Hỏi máy chủ số trúng ngay từ đầu, hiệu ứng quay khoảng 2,5 giây rồi tự dừng
  const pending = api.draw().then((r) => ({ ok: true, r }), (e) => ({ ok: false, e }));
  timers.push(setTimeout(() => stop(pending), 2500));
}

function land(i, ch) {
  stopped[i] = true;
  dig[i].textContent = ch;
  dig[i].classList.remove('spin', 'pop');
  void dig[i].getBBox();
  dig[i].classList.add('pop');
  snd.ding(i);
}

async function stop(pending) {
  mode = 'stopping';
  snd.musicTense();
  setMsg('Sắp có kết quả...');
  const res = await pending;
  if (!res.ok) return abort(res.e.message);
  const { draw, state } = res.r;
  const s = pad(draw.number);
  timers.push(setTimeout(() => land(0, s[0]), 600));
  timers.push(setTimeout(() => land(1, s[1]), 1500));
  // chữ số cuối chạy chậm dần rồi mới dừng
  timers.push(setTimeout(() => {
    clearInterval(spinT);
    let t = 0;
    for (const d of [90, 120, 160, 210, 270, 340, 420]) {
      t += d;
      timers.push(setTimeout(() => {
        dig[2].textContent = rnd(10);
        if (!snd.musicOn()) snd.beep(1100, 0.04, 'square', 0.04);
      }, t));
    }
    timers.push(setTimeout(() => {
      snd.musicStop();
      land(2, s[2]);
      finish(draw, state);
    }, t + 520));
  }, 2300));
}

function abort(message) {
  clearTimers();
  clearInterval(spinT);
  snd.musicStop(true);
  mode = 'idle';
  dig.forEach((d) => d.classList.remove('spin'));
  const last = S.draws[S.draws.length - 1];
  show(last ? last.number : S.settings.from);
  $('go').textContent = 'QUAY';
  $('go').classList.remove('stop');
  setMsg(message, true);
  render();
}

function finish(draw, state) {
  S = state;
  mode = 'done';
  $('go').textContent = 'QUAY';
  $('go').classList.remove('stop');
  $('ticket').classList.add('win');
  const full = S.given >= S.settings.total ? ` · Đã trao đủ ${S.settings.total} giải` : '';
  $('msg').classList.remove('err');
  $('msg').innerHTML = `<strong>Chúc mừng số ${pad(draw.number)}!</strong>Giải thứ ${draw.prizeNo}/${S.settings.total}${full}`;
  snd.fanfare();
  confetti();
  render();
}

/* ---------- Các nút ---------- */
let undoArmed = false;
let undoT = 0;
function armUndo(on) {
  undoArmed = on;
  clearTimeout(undoT);
  $('undo').textContent = on ? 'Bấm lần nữa' : 'Hoàn tác số cuối';
  $('undo').classList.toggle('armed', on);
  if (on) undoT = setTimeout(() => armUndo(false), 3000);
}

// Đặt lại tất cả: bấm 2 lần để tránh lỡ tay
let resetAllArmed = false;
let resetAllT = 0;
function armResetAll(on) {
  resetAllArmed = on;
  clearTimeout(resetAllT);
  $('resetAll').textContent = on ? 'Bấm lần nữa để đặt lại' : 'Đặt lại tất cả';
  $('resetAll').classList.toggle('armed', on);
  if (on) resetAllT = setTimeout(() => armResetAll(false), 4000);
}

async function resetAll() {
  const r = await api.reset();
  S = r.state;
  mode = 'idle';
  show(S.settings.from);
  $('ticket').classList.remove('win');
  setMsg(`Đã đặt lại ${r.cleared} lượt quay. Tất cả ${S.remaining} số có thể quay lại từ đầu.`);
  render();
}

$('resetAll').addEventListener('click', async () => {
  if (mode === 'spin' || mode === 'stopping') return;
  if (!resetAllArmed) return armResetAll(true);
  armResetAll(false);
  try { await resetAll(); } catch (e) { setMsg(e.message, true); }
});

$('go').addEventListener('click', start);

$('absent').addEventListener('click', async () => {
  const last = S && S.draws[S.draws.length - 1];
  if (!last) return;
  try {
    S = await api.absent(last.id);
    mode = 'idle';
    $('ticket').classList.remove('win');
    setMsg(`Số ${pad(last.number)} vắng mặt. Bấm Quay để quay lại giải thứ ${S.given + 1}.`);
    render();
  } catch (e) { setMsg(e.message, true); }
});

$('undo').addEventListener('click', async () => {
  if (!undoArmed) return armUndo(true);
  armUndo(false);
  try {
    const r = await api.undo();
    S = r.state;
    mode = 'idle';
    $('ticket').classList.remove('win');
    setMsg(`Đã hoàn tác số ${pad(r.undone)}, số này có thể quay lại.`);
    render();
  } catch (e) { setMsg(e.message, true); }
});

$('copy').addEventListener('click', async () => {
  let k = 0;
  const txt = 'Kết quả quay số Tất niên 2026 – VBOOK HOA KỲ\n' +
    S.draws.map((d) => (d.absent ? `– ${pad(d.number)} (vắng mặt, đã quay lại)` : `${++k}. ${pad(d.number)}`)).join('\n');
  try {
    await navigator.clipboard.writeText(txt);
    $('copy').textContent = 'Đã chép';
  } catch (e) {
    $('copy').textContent = 'Không chép được';
  }
  setTimeout(() => ($('copy').textContent = 'Sao chép'), 2000);
});

$('full').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (e) { setMsg('Trình duyệt chặn toàn màn hình. Hãy bấm F11.', true); }
});

function settingsBody(extra) {
  const st = S.settings;
  return { from: st.from, to: st.to, total: st.total, headline: st.headline, sound: st.sound, excluded: S.excluded, ...extra };
}

$('snd').addEventListener('click', async () => {
  const on = !S.settings.sound;
  if (!on) snd.musicStop(true);
  try {
    S = await api.saveSettings(settingsBody({ sound: on }));
    render();
  } catch (e) { setMsg(e.message, true); }
});

/* ---------- Cài đặt ---------- */
let testT = 0;
function stopTest() {
  if (!testT) return;
  clearTimeout(testT);
  testT = 0;
  snd.musicStop();
  $('mtest').textContent = 'Nghe thử';
}

let resetArmed = false;
let resetT = 0;
function armReset(on) {
  resetArmed = on;
  clearTimeout(resetT);
  $('reset').textContent = on ? 'Bấm lần nữa để đặt lại' : 'Đặt lại tất cả kết quả';
  if (on) resetT = setTimeout(() => armReset(false), 4000);
}

function openCfg() {
  if (!S) return;
  const st = S.settings;
  $('from').value = st.from;
  $('to').value = st.to;
  $('excl').value = S.excluded.map(pad).join(', ');
  $('total').value = st.total;
  $('headline').value = st.headline;
  $('formErr').textContent = '';
  armReset(false);
  $('sheet').classList.add('open');
  $('from').focus();
}

function closeCfg() {
  stopTest();
  $('sheet').classList.remove('open');
  $('cfg').focus();
}

$('cfg').addEventListener('click', openCfg);
$('close').addEventListener('click', closeCfg);
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeCfg(); });

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const excluded = [...new Set($('excl').value.split(/[^0-9]+/).filter(Boolean).map(Number))];
  try {
    S = await api.saveSettings(settingsBody({
      from: Number($('from').value),
      to: Number($('to').value),
      total: Number($('total').value),
      headline: $('headline').value,
      excluded,
    }));
    render();
    closeCfg();
  } catch (err) {
    $('formErr').textContent = err.message;
  }
});

$('reset').addEventListener('click', async () => {
  if (!resetArmed) return armReset(true);
  armReset(false);
  try {
    await resetAll();
    closeCfg();
  } catch (e) { $('formErr').textContent = e.message; }
});

const report = (t) => ($('mname').textContent = t);

$('mfile').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  stopTest();
  const ok = await snd.setMusic(f, f.name, report);
  if (!ok) return;
  try {
    report(`Đang lưu file lên máy chủ: ${f.name}…`);
    S = await api.uploadMusic(f);
    report(`Đang dùng file: ${f.name}`);
    render();
  } catch (err) {
    report(`Đang dùng file: ${f.name} (chưa lưu được lên máy chủ: ${err.message})`);
  }
});

$('mclear').addEventListener('click', async () => {
  stopTest();
  $('mfile').value = '';
  await snd.setMusic(null, '', report);
  try {
    S = await api.deleteMusic();
    render();
  } catch (e) { $('formErr').textContent = e.message; }
});

$('mtest').addEventListener('click', () => {
  if (testT) return stopTest();
  if (mode === 'spin' || mode === 'stopping') return;
  if (!S.settings.sound) {
    S.settings.sound = true; // bật âm thanh ngay để nghe thử, lưu lên máy chủ sau
    render();
    api.saveSettings(settingsBody()).then((s) => { S = s; render(); }, () => {});
  }
  snd.musicStart();
  $('mtest').textContent = 'Dừng nghe';
  testT = setTimeout(stopTest, 6000);
});

/* ---------- Bàn phím ---------- */
document.addEventListener('keydown', (e) => {
  if ($('sheet').classList.contains('open')) {
    if (e.key === 'Escape') closeCfg();
    return;
  }
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.code === 'Space' || e.key === 'Enter') {
    if (e.target === $('go')) return;
    e.preventDefault();
    if (e.target.tagName === 'BUTTON' || e.target.tagName === 'A') e.target.blur();
    start();
  } else if (e.key === 'f' || e.key === 'F') {
    $('full').click();
  }
});

/* ---------- Khởi động ---------- */
async function boot() {
  try {
    S = await api.state();
  } catch (e) {
    setMsg('Không kết nối được máy chủ. Hãy chạy server (xem README), đang thử lại…', true);
    setTimeout(boot, 3000);
    return;
  }
  const last = S.draws[S.draws.length - 1];
  show(last ? last.number : S.settings.from);
  setMsg('Bấm Quay hoặc phím cách để bắt đầu.');
  render();
  if (S.settings.musicName) {
    const blob = await api.music();
    if (blob) await snd.setMusic(blob, S.settings.musicName, report);
  }
}

// Quay lại cửa sổ thì cập nhật số liệu mới nhất (phòng khi mở trang ở nhiều nơi)
addEventListener('focus', async () => {
  if (!S || mode === 'spin' || mode === 'stopping') return;
  try {
    S = await api.state();
    render();
  } catch (e) { /* giữ nguyên */ }
});

initEffects();
boot();
