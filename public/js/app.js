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
let mode = 'idle';     // idle | spin | stopping | next (chờ quay số kế trong đợt) | done
let timers = [];
let spinT = 0;
const stopped = [false, false, false];
const dig = [$('d0'), $('d1'), $('d2')];

// Quay liên tục: mỗi lần bấm QUAY ra 1, 5 hoặc 10 số (nhớ lựa chọn trên máy này)
let batchSize = 1;
try { const v = Number(localStorage.getItem('vbk-batch')); if ([1, 5, 10].includes(v)) batchSize = v; } catch (e) { /* bỏ qua */ }
let batch = null;      // đợt đang/vừa quay: { no, size, items: [{ id, number, prizeNo, absent }] }
let batchNo = 0;

const isBusy = () => mode === 'spin' || mode === 'stopping' || mode === 'next';
const goLabel = () => (batchSize > 1 ? `QUAY ${batchSize} SỐ` : 'QUAY');

snd.bindSound(() => !S || S.settings.sound);
let idleTest = false;  // đang nghe thử nhạc chờ trong Cài đặt
snd.bindIdle(() => idleTest || !S || S.settings.idle !== false);

// Nhạc chờ: phát nhỏ khi đang chờ quay; tắt khi đang quay hoặc đang nghe thử nhạc quay
let idleT = 0;
function refreshIdle() {
  clearTimeout(idleT);
  if (S && S.settings.sound && (S.settings.idle || idleTest) && !isBusy() && !testT) snd.idleStart();
  else snd.idleStop();
}
function idleSoon(ms) { clearTimeout(idleT); idleT = setTimeout(refreshIdle, ms); }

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
  const busy = isBusy();
  const last = S.draws[S.draws.length - 1];
  $('undo').disabled = !S.draws.length || busy;
  $('resetAll').disabled = !S.draws.length || busy;
  $('absent').disabled = !(mode === 'done' && last && !last.absent);
  $('go').disabled = busy;
  if (!busy) $('go').textContent = goLabel();
  document.querySelectorAll('#seg button').forEach((b) => {
    b.setAttribute('aria-pressed', String(Number(b.dataset.n) === batchSize));
    b.disabled = busy;
  });
  $('snd').textContent = 'Âm thanh: ' + (st.sound ? 'bật' : 'tắt');
  $('snd').setAttribute('aria-pressed', String(st.sound));
  $('mclear').disabled = !st.musicName;
  $('idle').textContent = 'Nhạc chờ: ' + (st.idle ? 'bật' : 'tắt');
  $('idle').setAttribute('aria-pressed', String(st.idle));
  $('iclear').disabled = !st.idleName;
}

// Ô "Đợt này" ở cột phải: các số đã ra của đợt, ô trống cho số chưa quay
function renderBatch() {
  const box = $('batch');
  if (!batch) { box.classList.remove('show'); return; }
  box.classList.add('show');
  $('bno').textContent = batch.no;
  $('bcount').textContent = `${batch.items.length}/${batch.size}`;
  const lastI = batch.items.length - 1;
  const cells = batch.items.map((it, i) => {
    const cls = ['bn', it.absent ? 'out' : '', i === lastI && !it.absent ? 'new' : ''].filter(Boolean).join(' ');
    const tip = it.absent ? 'Vắng mặt' : 'Bấm 2 lần nếu người này vắng mặt';
    return `<button type="button" class="${cls}" data-id="${it.id}" title="${tip}">${pad(it.number)}</button>`;
  });
  for (let i = batch.items.length; i < batch.size; i++) cells.push('<span class="bn wait">…</span>');
  $('bnums').innerHTML = cells.join('');
}

/* ---------- Bảng tổng hợp cuối đợt ---------- */
const summaryOpen = () => $('summary').classList.contains('open');

function openSummary() {
  if (!batch || !batch.items.length) return;
  const items = batch.items;
  $('stitle').textContent = `Đợt ${batch.no} · ${items.length} số trúng thưởng`;
  const sn = $('snums');
  sn.classList.toggle('many', items.length > 5);
  sn.innerHTML = items.map((it, i) =>
    `<div class="${it.absent ? 'out' : ''}" style="--i:${i}"><b>${pad(it.number)}</b><span>${it.absent ? 'Vắng mặt' : `Giải thứ ${it.prizeNo}`}</span></div>`).join('');
  $('summary').classList.add('open');
}

function closeSummary() { $('summary').classList.remove('open'); }

$('summary').addEventListener('click', closeSummary);

/* ---------- Quay số ---------- */
function clearTimers() {
  timers.forEach(clearTimeout);
  timers = [];
}

function start() {
  if (!S || isBusy()) return;
  if (summaryOpen()) return closeSummary();
  const total = S.settings.total;
  if (S.given >= total) return setMsg(`Đã trao đủ ${total} giải. Muốn quay thêm, mở Cài đặt để tăng số lượng giải.`);
  if (!S.remaining) return setMsg('Đã hết số để quay. Mở Cài đặt để đổi khoảng số.');
  clearTimeout(idleT);
  snd.idleStop();
  if (batchSize > 1) {
    // đợt không vượt quá số giải còn lại và số còn quay được
    batch = { no: ++batchNo, size: Math.min(batchSize, total - S.given, S.remaining), items: [] };
    snd.musicStart();
  } else {
    batch = null;
  }
  renderBatch();
  spinOne();
}

function spinOne() {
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
  $('go').classList.add('stop');
  if (batch) {
    const k = batch.items.length + 1;
    $('go').textContent = `ĐANG QUAY ${k}/${batch.size}`;
    snd.musicCalm();
    setMsg(`Đợt ${batch.no}: đang quay số ${k}/${batch.size}...`);
  } else {
    $('go').textContent = 'ĐANG QUAY';
    snd.musicStart();
    setMsg('Đang quay số...');
  }
  render();
  // Hỏi máy chủ số trúng ngay từ đầu; quay 1 số chạy khoảng 2,5 giây, quay liên tục chạy nhanh hơn
  const pending = api.draw().then((r) => ({ ok: true, r }), (e) => ({ ok: false, e }));
  timers.push(setTimeout(() => stop(pending), batch ? 1200 : 2500));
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
  setMsg(batch ? `Đợt ${batch.no}: sắp có số ${batch.items.length + 1}/${batch.size}...` : 'Sắp có kết quả...');
  const res = await pending;
  if (!res.ok) return abort(res.e.message);
  const { draw, state } = res.r;
  const s = pad(draw.number);
  // quay liên tục: mỗi số dừng nhanh hơn để cả đợt không kéo dài
  const T = batch
    ? { a: 300, b: 800, c: 1100, steps: [80, 110, 150, 200], end: 320 }
    : { a: 600, b: 1500, c: 2300, steps: [90, 120, 160, 210, 270, 340, 420], end: 520 };
  timers.push(setTimeout(() => land(0, s[0]), T.a));
  timers.push(setTimeout(() => land(1, s[1]), T.b));
  // chữ số cuối chạy chậm dần rồi mới dừng
  timers.push(setTimeout(() => {
    clearInterval(spinT);
    let t = 0;
    for (const d of T.steps) {
      t += d;
      timers.push(setTimeout(() => {
        dig[2].textContent = rnd(10);
        if (!snd.musicOn()) snd.beep(1100, 0.04, 'square', 0.04);
      }, t));
    }
    timers.push(setTimeout(() => {
      if (!batch) snd.musicStop();
      land(2, s[2]);
      finish(draw, state);
    }, t + T.end));
  }, T.c));
}

function abort(message) {
  clearTimers();
  clearInterval(spinT);
  snd.musicStop(true);
  mode = 'idle';
  dig.forEach((d) => d.classList.remove('spin'));
  const last = S.draws[S.draws.length - 1];
  show(last ? last.number : S.settings.from);
  $('go').classList.remove('stop');
  setMsg(message, true);
  render();
  idleSoon(1500);
  if (batch && batch.items.length) {
    // đợt dừng giữa chừng: vẫn hiện các số đã ra
    batch.size = batch.items.length;
    renderBatch();
    openSummary();
  }
}

function finish(draw, state) {
  S = state;
  $('ticket').classList.add('win');
  $('msg').classList.remove('err');
  const total = S.settings.total;
  const full = S.given >= total ? ` · Đã trao đủ ${total} giải` : '';
  snd.fanfare();
  confetti();
  if (batch) {
    batch.items.push({ id: draw.id, number: draw.number, prizeNo: draw.prizeNo, absent: false });
    renderBatch();
    const k = batch.items.length;
    const more = k < batch.size && S.given < total && S.remaining > 0;
    if (more) {
      $('msg').innerHTML = `<strong>Chúc mừng số ${pad(draw.number)}!</strong>Giải thứ ${draw.prizeNo}/${total} · số ${k}/${batch.size} của đợt ${batch.no}`;
      mode = 'next';
      render();
      timers.push(setTimeout(spinOne, 2000));   // dừng 2 giây cho mọi người đọc số rồi quay tiếp
      return;
    }
    snd.musicStop();
    batch.size = k;
    mode = 'done';
    $('go').classList.remove('stop');
    $('msg').innerHTML = `<strong>Xong đợt ${batch.no}: ${k} số!</strong>Ai vắng mặt: bấm 2 lần vào số đó ở cột phải${full}`;
    renderBatch();
    render();
    const b = batch;
    timers.push(setTimeout(() => { if (batch === b && !isBusy()) openSummary(); }, 1200));
    idleSoon(3500);   // nhạc chờ lên lại sau tiếng chúc mừng
    return;
  }
  mode = 'done';
  $('go').classList.remove('stop');
  $('msg').innerHTML = `<strong>Chúc mừng số ${pad(draw.number)}!</strong>Giải thứ ${draw.prizeNo}/${total}${full}`;
  render();
  idleSoon(3500);   // nhạc chờ lên lại sau tiếng chúc mừng
}

/* ---------- Các nút ---------- */
document.querySelectorAll('#seg button').forEach((b) => b.addEventListener('click', () => {
  if (isBusy()) return;
  batchSize = Number(b.dataset.n);
  try { localStorage.setItem('vbk-batch', String(batchSize)); } catch (e) { /* bỏ qua */ }
  render();
}));

// Bấm 2 lần vào một số của đợt để đánh dấu vắng mặt
let armedId = null;
let armedT = 0;
$('bnums').addEventListener('click', async (e) => {
  const btn = e.target.closest('button.bn');
  if (!btn || !batch || isBusy()) return;
  const id = Number(btn.dataset.id);
  const it = batch.items.find((x) => x.id === id);
  if (!it || it.absent) return;
  if (armedId !== id) {
    armedId = id;
    clearTimeout(armedT);
    renderBatch();
    const again = $('bnums').querySelector(`button[data-id="${id}"]`);
    if (again) { again.classList.add('armed'); again.textContent = 'Vắng?'; }
    armedT = setTimeout(() => { armedId = null; renderBatch(); }, 3000);
    return;
  }
  armedId = null;
  clearTimeout(armedT);
  try {
    S = await api.absent(id);
    it.absent = true;
    renderBatch();
    render();
    setMsg(`Số ${pad(it.number)} vắng mặt. Chọn "1 số" rồi bấm Quay để quay bù giải này.`);
  } catch (err) { setMsg(err.message, true); renderBatch(); }
});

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
  batch = null;
  batchNo = 0;
  closeSummary();
  renderBatch();
  show(S.settings.from);
  $('ticket').classList.remove('win');
  setMsg(`Đã đặt lại ${r.cleared} lượt quay. Tất cả ${S.remaining} số có thể quay lại từ đầu.`);
  render();
}

$('resetAll').addEventListener('click', async () => {
  if (isBusy()) return;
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
    if (batch) {
      const it = batch.items.find((x) => x.id === last.id);
      if (it) { it.absent = true; renderBatch(); }
    }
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
    if (batch) {
      batch.items = batch.items.filter((x) => x.number !== r.undone);
      batch.size = Math.max(batch.items.length, 1);
      if (!batch.items.length) batch = null;
      renderBatch();
    }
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
  return { from: st.from, to: st.to, total: st.total, headline: st.headline, sound: st.sound, idle: st.idle, excluded: S.excluded, ...extra };
}

$('snd').addEventListener('click', async () => {
  const on = !S.settings.sound;
  if (!on) { snd.musicStop(true); snd.idleStop(true); }
  try {
    S = await api.saveSettings(settingsBody({ sound: on }));
    render();
    refreshIdle();
  } catch (e) { setMsg(e.message, true); }
});

// Bật/tắt nhạc chờ (nút trên màn hình hoặc phím M)
async function toggleIdle() {
  if (!S) return;
  const on = !S.settings.idle;
  S.settings.idle = on;
  render();
  refreshIdle();
  if (on && !S.settings.sound) setMsg('Âm thanh đang tắt. Bấm "Âm thanh" để bật thì mới nghe được nhạc chờ.');
  try {
    S = await api.saveSettings(settingsBody({ idle: on }));
    render();
  } catch (e) { setMsg(e.message, true); }
}
$('idle').addEventListener('click', toggleIdle);

/* ---------- Cài đặt ---------- */
let testT = 0;
function stopTest() {
  if (!testT) return;
  clearTimeout(testT);
  testT = 0;
  snd.musicStop();
  $('mtest').textContent = 'Nghe thử';
  refreshIdle();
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
  stopIdleTest();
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
  if (isBusy()) return;
  if (!S.settings.sound) {
    S.settings.sound = true; // bật âm thanh ngay để nghe thử, lưu lên máy chủ sau
    render();
    api.saveSettings(settingsBody()).then((s) => { S = s; render(); }, () => {});
  }
  stopIdleTest();
  snd.musicStart();
  $('mtest').textContent = 'Dừng nghe';
  testT = setTimeout(stopTest, 6000);
  refreshIdle();
});

// Nhạc chờ: chọn file, bỏ file, nghe thử
const ireport = (t) => ($('iname').textContent = t);
let idleTestT = 0;
function stopIdleTest() {
  if (!idleTest) return;
  clearTimeout(idleTestT);
  idleTest = false;
  $('itest').textContent = 'Nghe thử';
  refreshIdle();
}

$('itest').addEventListener('click', () => {
  if (idleTest) return stopIdleTest();
  if (isBusy()) return;
  stopTest();
  if (!S.settings.sound) {
    S.settings.sound = true; // bật âm thanh ngay để nghe thử, lưu lên máy chủ sau
    render();
    api.saveSettings(settingsBody()).then((s) => { S = s; render(); }, () => {});
  }
  idleTest = true;
  snd.idleStart();
  $('itest').textContent = 'Dừng nghe';
  idleTestT = setTimeout(stopIdleTest, 10000);
});

$('ifile').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const ok = await snd.setIdleMusic(f, f.name, ireport);
  if (!ok) return;
  try {
    ireport(`Đang lưu file lên máy chủ: ${f.name}…`);
    S = await api.uploadIdle(f);
    ireport(`Đang dùng file: ${f.name}`);
    render();
  } catch (err) {
    ireport(`Đang dùng file: ${f.name} (chưa lưu được lên máy chủ: ${err.message})`);
  }
});

$('iclear').addEventListener('click', async () => {
  $('ifile').value = '';
  await snd.setIdleMusic(null, '', ireport);
  try {
    S = await api.deleteIdle();
    render();
  } catch (e) { $('formErr').textContent = e.message; }
});

/* ---------- Bàn phím ---------- */
document.addEventListener('keydown', (e) => {
  if ($('sheet').classList.contains('open')) {
    if (e.key === 'Escape') closeCfg();
    return;
  }
  if (summaryOpen()) {
    // bảng tổng hợp đang mở: phím bất kỳ chỉ để đóng bảng, không quay tiếp
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); closeSummary(); }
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
  } else if (e.key === 'm' || e.key === 'M') {
    toggleIdle();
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
  if (S.settings.idleName) {
    const blob = await api.idleMusic();
    if (blob) await snd.setIdleMusic(blob, S.settings.idleName, ireport);
  }
  refreshIdle();
}

// Trình duyệt chỉ cho phát tiếng sau lần bấm chuột hoặc bấm phím đầu tiên: lúc đó nhạc chờ mới bắt đầu
addEventListener('pointerdown', () => { if (!isBusy()) refreshIdle(); }, { capture: true, once: true });
addEventListener('keydown', () => { if (!isBusy()) refreshIdle(); }, { capture: true, once: true });

// Quay lại cửa sổ thì cập nhật số liệu mới nhất (phòng khi mở trang ở nhiều nơi)
addEventListener('focus', async () => {
  if (!S || isBusy()) return;
  try {
    S = await api.state();
    render();
  } catch (e) { /* giữ nguyên */ }
});

initEffects();
boot();
