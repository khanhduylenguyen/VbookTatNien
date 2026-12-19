-- Cơ sở dữ liệu quay số may mắn – Tất niên 2026 – VBOOK HOA KỲ
-- SQLite. Server tự chạy file này khi khởi động, chạy lại nhiều lần cũng không mất dữ liệu.

PRAGMA foreign_keys = ON;

-- Cài đặt chung: chỉ có đúng 1 dòng (id = 1)
CREATE TABLE IF NOT EXISTS settings (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  num_from      INTEGER NOT NULL DEFAULT 1   CHECK (num_from BETWEEN 1 AND 999),
  num_to        INTEGER NOT NULL DEFAULT 350 CHECK (num_to BETWEEN 1 AND 999),
  total_prizes  INTEGER NOT NULL DEFAULT 100 CHECK (total_prizes BETWEEN 1 AND 999),
  headline      TEXT    NOT NULL DEFAULT 'Lộc xuân gõ cửa, may mắn gọi tên',
  sound         INTEGER NOT NULL DEFAULT 1   CHECK (sound IN (0, 1)),
  music_name    TEXT,             -- tên file nhạc đã chọn (NULL = dùng nhạc có sẵn)
  music_type    TEXT,             -- kiểu file, ví dụ audio/mpeg
  idle_on       INTEGER NOT NULL DEFAULT 1   CHECK (idle_on IN (0, 1)),  -- nhạc chờ khi chưa quay: 1 = bật
  idle_name     TEXT,             -- tên file nhạc chờ (NULL = dùng nhạc Tết có sẵn)
  idle_type     TEXT,
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  CHECK (num_from <= num_to)
);

INSERT OR IGNORE INTO settings (id) VALUES (1);

-- Các số không phát phiếu, không bao giờ được quay trúng
CREATE TABLE IF NOT EXISTS excluded_numbers (
  number INTEGER PRIMARY KEY CHECK (number BETWEEN 1 AND 999)
);

-- Kết quả quay. UNIQUE(number) bảo đảm một số không bao giờ trúng hai lần.
CREATE TABLE IF NOT EXISTS draws (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  number      INTEGER NOT NULL UNIQUE CHECK (number BETWEEN 1 AND 999),
  absent      INTEGER NOT NULL DEFAULT 0 CHECK (absent IN (0, 1)),  -- 1 = vắng mặt, đã quay lại
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Lưu trữ: mỗi lần bấm "Đặt lại tất cả", kết quả cũ được chuyển sang đây (không mất)
CREATE TABLE IF NOT EXISTS draw_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  reset_at    TEXT    NOT NULL,   -- thời điểm bấm đặt lại
  number      INTEGER NOT NULL,
  absent      INTEGER NOT NULL,
  created_at  TEXT    NOT NULL    -- thời điểm quay trúng ban đầu
);

-- Xem nhanh danh sách người trúng hợp lệ, đánh số giải thứ 1, 2, 3...
CREATE VIEW IF NOT EXISTS winners AS
SELECT
  ROW_NUMBER() OVER (ORDER BY id) AS prize_no,
  printf('%03d', number)          AS so_du_thuong,
  created_at                      AS thoi_gian
FROM draws
WHERE absent = 0;
