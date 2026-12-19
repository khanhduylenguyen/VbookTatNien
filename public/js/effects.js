// Hiệu ứng hình: co giãn sân khấu cho vừa màn hình, hoa mai/đào rơi, pháo hoa nền, pháo giấy khi trúng.

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Màn hình ngang: sân khấu 1920x1080 co giãn vừa khít, không bao giờ tràn.
   Màn tỉ lệ khoảng 4:3 (ví dụ LED 4 m x 3 m): sân khấu 1600x1200 để dùng hết chiều cao. */
function fit() {
  const land = innerWidth >= innerHeight;
  const r43 = land && innerWidth / innerHeight < 1.55;
  document.body.classList.toggle('fit', land);
  document.body.classList.toggle('r43', r43);
  if (land) {
    const k = r43 ? Math.min(innerWidth / 1600, innerHeight / 1200) : Math.min(innerWidth / 1920, innerHeight / 1080);
    document.body.style.setProperty('--k', k);
  }
}

/* ---------- Nền Tết ---------- */
const bgc = document.getElementById('bgfx');
const bx = bgc.getContext('2d');
let BW = 0;
let BH = 0;
let R = 1;
let petals = [];
let bursts = [];
let nextBurst = 0;

function sprite(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  draw(c.getContext('2d'), 64);
  return c;
}
function bloom(g, s, petal, mid) {
  g.translate(s / 2, s / 2);
  for (let i = 0; i < 5; i++) {
    g.save();
    g.rotate((i * Math.PI * 2) / 5);
    g.beginPath();
    g.ellipse(0, -s * 0.22, s * 0.17, s * 0.24, 0, 0, Math.PI * 2);
    g.fillStyle = petal;
    g.fill();
    g.restore();
  }
  g.beginPath();
  g.arc(0, 0, s * 0.1, 0, Math.PI * 2);
  g.fillStyle = mid;
  g.fill();
}
function leaf(color) {
  return sprite((g, s) => {
    g.translate(s / 2, s / 2);
    g.beginPath();
    g.ellipse(0, 0, s * 0.15, s * 0.28, 0, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
  });
}
const SPR = [
  sprite((g, s) => bloom(g, s, '#ffd23f', '#e86a1c')), // hoa mai
  sprite((g, s) => bloom(g, s, '#ffd23f', '#e86a1c')),
  sprite((g, s) => bloom(g, s, '#f7a8c2', '#c2185b')), // hoa đào
  leaf('#ffd23f'),
  leaf('#f7a8c2'),
];

function petal(anywhere) {
  const k = Math.max(0.6, Math.min(innerHeight / 900, 1.6));
  const s = (16 + Math.random() * 22) * R * k;
  return {
    x: Math.random() * BW,
    y: anywhere ? Math.random() * BH : -s,
    s,
    vy: (0.35 + Math.random() * 0.75) * R * k,
    ph: Math.random() * 6.28,
    sw: (0.3 + Math.random() * 0.9) * R * k,
    r: Math.random() * 6.28,
    vr: (Math.random() - 0.5) * 0.03,
    a: 0.55 + Math.random() * 0.4,
    img: SPR[Math.floor(Math.random() * SPR.length)],
  };
}
function sizeBg() {
  R = Math.min(window.devicePixelRatio || 1, 1.5);
  BW = bgc.width = Math.round(innerWidth * R);
  BH = bgc.height = Math.round(innerHeight * R);
  const n = Math.round(Math.min(70, 16 + (innerWidth * innerHeight) / 55000));
  petals = Array.from({ length: n }, () => petal(true));
}
function burst(now) {
  const cols = ['#f4cd79', '#ff6b5b', '#f7a8c2', '#ffffff', '#ebe91c'];
  const ps = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    const sp = 70 + Math.random() * 90;
    return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp };
  });
  return { x: BW * (0.08 + Math.random() * 0.84), y: BH * (0.1 + Math.random() * 0.3), t0: now, c: cols[Math.floor(Math.random() * cols.length)], ps };
}
function paint(now, still) {
  bx.clearRect(0, 0, BW, BH);
  if (!still && now > nextBurst) {
    bursts.push(burst(now));
    nextBurst = now + 2200 + Math.random() * 3200;
  }
  bursts = bursts.filter((b) => now - b.t0 < 1800);
  for (const b of bursts) {
    const t = (now - b.t0) / 1000;
    bx.globalAlpha = Math.max(0, 1 - t / 1.8) * 0.65;
    bx.fillStyle = b.c;
    for (const p of b.ps) {
      bx.beginPath();
      bx.arc(b.x + p.vx * t * R, b.y + (p.vy * t + 45 * t * t) * R, 2.2 * R, 0, 6.283);
      bx.fill();
    }
  }
  for (const p of petals) {
    if (!still) {
      p.y += p.vy;
      p.ph += 0.02;
      p.x += Math.sin(p.ph) * p.sw * 0.6;
      p.r += p.vr;
      if (p.y > BH + p.s) Object.assign(p, petal(false));
    }
    bx.globalAlpha = p.a;
    bx.save();
    bx.translate(p.x, p.y);
    bx.rotate(p.r);
    bx.drawImage(p.img, -p.s / 2, -p.s / 2, p.s, p.s);
    bx.restore();
  }
  bx.globalAlpha = 1;
}
function loop(now) {
  paint(now, false);
  requestAnimationFrame(loop);
}

/* ---------- Pháo giấy khi có người trúng ---------- */
const cv = document.getElementById('fx');
const cx = cv.getContext('2d');
let raf = 0;
export function confetti() {
  if (reduceMotion) return;
  const dpr = window.devicePixelRatio || 1;
  const w = (cv.width = innerWidth * dpr);
  const h = (cv.height = innerHeight * dpr);
  const cols = ['#f4cd79', '#ebe91c', '#ffffff', '#e2433a', '#d98b3e'];
  const parts = Array.from({ length: 180 }, () => ({
    x: w / 2 + (Math.random() - 0.5) * w * 0.3,
    y: h * 0.45,
    vx: (Math.random() - 0.5) * 26 * dpr,
    vy: -(Math.random() * 22 + 8) * dpr,
    s: (Math.random() * 8 + 6) * dpr,
    r: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.4,
    c: cols[Math.floor(Math.random() * cols.length)],
  }));
  const t0 = performance.now();
  cancelAnimationFrame(raf);
  const draw = (now) => {
    cx.clearRect(0, 0, w, h);
    for (const p of parts) {
      p.vy += 0.6 * dpr;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      cx.save();
      cx.translate(p.x, p.y);
      cx.rotate(p.r);
      cx.fillStyle = p.c;
      cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      cx.restore();
    }
    if (now - t0 < 3500) raf = requestAnimationFrame(draw);
    else cx.clearRect(0, 0, w, h);
  };
  raf = requestAnimationFrame(draw);
}

export function initEffects() {
  fit();
  sizeBg();
  addEventListener('resize', () => {
    fit();
    sizeBg();
    if (reduceMotion) paint(0, true);
  });
  if (reduceMotion) paint(0, true);
  else requestAnimationFrame(loop);
}
