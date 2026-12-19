'use strict';
/*
 * Máy chủ quay số may mắn – Tất niên 2026 – VBOOK HOA KỲ
 * Chỉ dùng thư viện có sẵn của Node.js (bản 22.13 trở lên), không cần "npm install".
 *   - Phục vụ giao diện trong thư mục public/
 *   - API JSON cho việc quay số, lưu kết quả vào SQLite (data/quay-so.db)
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

let sqlite;
try {
  sqlite = require('node:sqlite');
} catch (e) {
  console.error(`\nCần Node.js bản 22.13 trở lên (máy đang dùng ${process.version}).`);
  console.error('Tải bản LTS tại https://nodejs.org, cài xong chạy lại.\n');
  process.exit(1);
}
const Database = sqlite.Database || sqlite.DatabaseSync;

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1'; // đặt HOST=0.0.0.0 nếu muốn máy khác trong mạng LAN truy cập
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const MUSIC_DIR = path.join(DATA, 'nhac');
const MUSIC_FILE = path.join(MUSIC_DIR, 'nhac-quay-so.bin');
const IDLE_FILE = path.join(MUSIC_DIR, 'nhac-cho.bin');
const MAX_JSON = 100 * 1024;
const MAX_MUSIC = 40 * 1024 * 1024;
const DEFAULT_HEADLINE = 'Lộc xuân gõ cửa, may mắn gọi tên';

/* ---------- Cơ sở dữ liệu ---------- */
fs.mkdirSync(DATA, { recursive: true });
const db = new Database(path.join(DATA, 'quay-so.db'));
db.exec(fs.readFileSync(path.join(ROOT, 'db', 'schema.sql'), 'utf8'));
// Nâng cấp cơ sở dữ liệu tạo từ bản cũ: thêm các cột nhạc chờ nếu chưa có (kết quả cũ giữ nguyên)
{
  const cols = new Set(db.prepare('PRAGMA table_info(settings)').all().map((c) => c.name));
  if (!cols.has('idle_on')) db.exec('ALTER TABLE settings ADD COLUMN idle_on INTEGER NOT NULL DEFAULT 1 CHECK (idle_on IN (0, 1))');
  if (!cols.has('idle_name')) db.exec('ALTER TABLE settings ADD COLUMN idle_name TEXT');
  if (!cols.has('idle_type')) db.exec('ALTER TABLE settings ADD COLUMN idle_type TEXT');
}

const q = {
  settings: db.prepare('SELECT * FROM settings WHERE id = 1'),
  excluded: db.prepare('SELECT number FROM excluded_numbers ORDER BY number'),
  draws: db.prepare('SELECT id, number, absent, created_at FROM draws ORDER BY id'),
  given: db.prepare('SELECT COUNT(*) AS c FROM draws WHERE absent = 0'),
  drawById: db.prepare('SELECT id, number, absent FROM draws WHERE id = ?'),
  lastDraw: db.prepare('SELECT id, number, absent FROM draws ORDER BY id DESC LIMIT 1'),
  insertDraw: db.prepare('INSERT INTO draws (number) VALUES (?)'),
  markAbsent: db.prepare('UPDATE draws SET absent = 1 WHERE id = ?'),
  deleteDraw: db.prepare('DELETE FROM draws WHERE id = ?'),
  deleteAllDraws: db.prepare('DELETE FROM draws'),
  archiveDraws: db.prepare(
    "INSERT INTO draw_history (reset_at, number, absent, created_at) SELECT datetime('now','localtime'), number, absent, created_at FROM draws ORDER BY id"
  ),
  updateSettings: db.prepare(
    "UPDATE settings SET num_from = ?, num_to = ?, total_prizes = ?, headline = ?, sound = ?, idle_on = ?, updated_at = datetime('now','localtime') WHERE id = 1"
  ),
  setMusic: db.prepare("UPDATE settings SET music_name = ?, music_type = ?, updated_at = datetime('now','localtime') WHERE id = 1"),
  setIdle: db.prepare("UPDATE settings SET idle_name = ?, idle_type = ?, updated_at = datetime('now','localtime') WHERE id = 1"),
  clearExcluded: db.prepare('DELETE FROM excluded_numbers'),
  addExcluded: db.prepare('INSERT OR IGNORE INTO excluded_numbers (number) VALUES (?)'),
};

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

const toInt = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : NaN);
const pad = (n) => String(n).padStart(3, '0');

/* Các số còn có thể quay: trong khoảng, không bị loại, chưa từng trúng (kể cả vắng mặt) */
function pool(s, excluded, draws) {
  const used = new Set(excluded.concat(draws.map((d) => d.number)));
  const out = [];
  for (let n = s.num_from; n <= s.num_to; n++) if (!used.has(n)) out.push(n);
  return out;
}

function state() {
  const s = q.settings.get();
  const excluded = q.excluded.all().map((r) => r.number);
  const draws = q.draws.all().map((d) => ({ id: d.id, number: d.number, absent: !!d.absent, createdAt: d.created_at }));
  return {
    settings: {
      from: s.num_from,
      to: s.num_to,
      total: s.total_prizes,
      headline: s.headline,
      sound: !!s.sound,
      musicName: s.music_name || null,
      idle: !!s.idle_on,
      idleName: s.idle_name || null,
    },
    excluded,
    draws,
    given: draws.filter((d) => !d.absent).length,
    remaining: pool(s, excluded, draws).length,
  };
}

/* Quay số: chọn ngẫu nhiên (crypto) trong các số còn lại, ghi vào DB trong một giao dịch */
function drawNumber() {
  return tx(() => {
    const s = q.settings.get();
    const given = q.given.get().c;
    if (given >= s.total_prizes) throw httpError(409, `Đã trao đủ ${s.total_prizes} giải.`);
    const p = pool(s, q.excluded.all().map((r) => r.number), q.draws.all());
    if (!p.length) throw httpError(409, 'Đã hết số để quay.');
    const number = p[crypto.randomInt(p.length)];
    const info = q.insertDraw.run(number);
    return { id: Number(info.lastInsertRowid), number, prizeNo: given + 1 };
  });
}

function saveSettings(b) {
  const from = toInt(b.from);
  const to = toInt(b.to);
  const total = toInt(b.total);
  if (!(from >= 1 && to <= 999 && from <= to)) throw httpError(400, 'Khoảng số không hợp lệ (từ 1 đến 999).');
  if (!(total >= 1 && total <= 999)) throw httpError(400, 'Số lượng giải phải từ 1 đến 999.');
  const headline = String(b.headline ?? '').trim().slice(0, 120) || DEFAULT_HEADLINE;
  const sound = b.sound === false ? 0 : 1;
  const idle = b.idle === undefined ? q.settings.get().idle_on : b.idle === false ? 0 : 1;
  const excluded = Array.isArray(b.excluded)
    ? [...new Set(b.excluded.map(toInt).filter((n) => n >= from && n <= to))]
    : null;
  tx(() => {
    q.updateSettings.run(from, to, total, headline, sound, idle);
    if (excluded) {
      q.clearExcluded.run();
      for (const n of excluded) q.addExcluded.run(n);
    }
  });
}

/* ---------- HTTP ---------- */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) tooBig = true;
      else chunks.push(c);
    });
    req.on('end', () => (tooBig ? reject(httpError(413, 'Dữ liệu gửi lên quá lớn.')) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req, MAX_JSON);
  try {
    return JSON.parse(raw.toString('utf8') || '{}');
  } catch (e) {
    throw httpError(400, 'Dữ liệu không đúng định dạng JSON.');
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

const API = [
  ['GET', /^\/api\/state$/, () => state()],
  ['PUT', /^\/api\/settings$/, async (req) => {
    saveSettings(await readJson(req));
    return state();
  }],
  ['POST', /^\/api\/draws$/, () => {
    const d = drawNumber();
    console.log(`[${new Date().toLocaleTimeString('vi-VN')}] Giải thứ ${d.prizeNo}: số ${pad(d.number)}`);
    return { draw: d, state: state() };
  }],
  ['POST', /^\/api\/draws\/(\d+)\/absent$/, (req, m) => {
    const d = q.drawById.get(Number(m[1]));
    if (!d) throw httpError(404, 'Không tìm thấy lượt quay này.');
    if (!d.absent) q.markAbsent.run(d.id);
    console.log(`[${new Date().toLocaleTimeString('vi-VN')}] Số ${pad(d.number)} vắng mặt`);
    return state();
  }],
  ['DELETE', /^\/api\/draws\/last$/, () => {
    const d = q.lastDraw.get();
    if (!d) throw httpError(404, 'Chưa có số nào để hoàn tác.');
    q.deleteDraw.run(d.id);
    console.log(`[${new Date().toLocaleTimeString('vi-VN')}] Hoàn tác số ${pad(d.number)}`);
    return { undone: d.number, state: state() };
  }],
  ['DELETE', /^\/api\/draws$/, () => {
    // Đặt lại tất cả: chuyển kết quả sang bảng lưu trữ rồi xóa, mọi số lại quay được từ đầu
    const cleared = tx(() => {
      const n = q.draws.all().length;
      q.archiveDraws.run();
      q.deleteAllDraws.run();
      return n;
    });
    console.log(`[${new Date().toLocaleTimeString('vi-VN')}] Đặt lại tất cả (${cleared} lượt đã chuyển vào lưu trữ)`);
    return { cleared, state: state() };
  }],
  ['PUT', /^\/api\/music$/, (req) => saveMusicFile(req, MUSIC_FILE, q.setMusic)],
  ['DELETE', /^\/api\/music$/, () => {
    fs.rmSync(MUSIC_FILE, { force: true });
    q.setMusic.run(null, null);
    return state();
  }],
  ['PUT', /^\/api\/idle-music$/, (req) => saveMusicFile(req, IDLE_FILE, q.setIdle)],
  ['DELETE', /^\/api\/idle-music$/, () => {
    fs.rmSync(IDLE_FILE, { force: true });
    q.setIdle.run(null, null);
    return state();
  }],
];

async function saveMusicFile(req, file, setStmt) {
  const buf = await readBody(req, MAX_MUSIC);
  if (!buf.length) throw httpError(400, 'File nhạc rỗng.');
  let name = 'nhac.mp3';
  try { name = decodeURIComponent(req.headers['x-file-name'] || name).slice(0, 200); } catch (e) {}
  const type = String(req.headers['content-type'] || 'audio/mpeg').slice(0, 100);
  fs.mkdirSync(MUSIC_DIR, { recursive: true });
  fs.writeFileSync(file + '.tmp', buf);
  fs.renameSync(file + '.tmp', file);
  setStmt.run(name, type);
  return state();
}

function serveMusic(res, idle) {
  const s = q.settings.get();
  const [file, name, type] = idle ? [IDLE_FILE, s.idle_name, s.idle_type] : [MUSIC_FILE, s.music_name, s.music_type];
  if (!name || !fs.existsSync(file)) return sendJson(res, 404, { error: 'Chưa có file nhạc.' });
  res.writeHead(200, { 'Content-Type': type || 'audio/mpeg', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { return sendJson(res, 400, { error: 'Đường dẫn không hợp lệ.' }); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(PUBLIC, '.' + rel);
  if (!file.startsWith(PUBLIC + path.sep)) return sendJson(res, 403, { error: 'Không được phép.' });
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Không tìm thấy trang.');
    }
    const ext = path.extname(file).toLowerCase();
    const cache = ['.woff2', '.jpg', '.png', '.webp'].includes(ext) ? 'public, max-age=86400' : 'no-cache';
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (pathname === '/api/music' && req.method === 'GET') return serveMusic(res);
    if (pathname === '/api/idle-music' && req.method === 'GET') return serveMusic(res, true);
    if (pathname.startsWith('/api/')) {
      for (const [method, re, handler] of API) {
        const m = pathname.match(re);
        if (m && method === req.method) return sendJson(res, 200, await handler(req, m));
      }
      return sendJson(res, 404, { error: 'Không có API này.' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Phương thức không hỗ trợ.' });
    return serveStatic(req, res, pathname);
  } catch (e) {
    if (!e.status) console.error(e);
    return sendJson(res, e.status || 500, { error: e.status ? e.message : 'Lỗi máy chủ, xem cửa sổ chạy server.' });
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\nCổng ${PORT} đang bị dùng, có thể server đã chạy rồi. Mở http://localhost:${PORT}`);
    console.error('Hoặc chạy với cổng khác, ví dụ: set PORT=3001 (Windows) rồi chạy lại.\n');
  } else {
    console.error(e);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log('==============================================');
  console.log(' VÒNG QUAY MAY MẮN – TẤT NIÊN 2026 – VBOOK HOA KỲ');
  console.log(`  Mở trình duyệt: ${url}`);
  console.log(`  Dữ liệu lưu tại: ${path.join(DATA, 'quay-so.db')}`);
  console.log('  Tắt server: bấm Ctrl + C');
  console.log('==============================================');
  if (process.env.NO_OPEN) return;
  try {
    const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch (e) { /* không mở được trình duyệt thì người dùng tự mở */ }
});

function shutdown() {
  server.close();
  try { db.close(); } catch (e) {}
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
