// Gọi API của máy chủ (server.js). Mọi hàm trả về dữ liệu JSON hoặc ném lỗi có thông báo tiếng Việt.

async function call(method, url, body, headers = {}) {
  const isBlob = body instanceof Blob;
  const opts = { method, headers: { ...headers }, cache: 'no-store' };
  if (body !== undefined) {
    if (isBlob) opts.body = body;
    else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }
  let res;
  try {
    res = await fetch(url, opts);
  } catch (e) {
    throw new Error('Mất kết nối máy chủ. Kiểm tra cửa sổ đang chạy server.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Lỗi máy chủ (${res.status}).`);
  return data;
}

export const api = {
  /** Toàn bộ trạng thái: cài đặt, số bị loại, các lượt quay */
  state: () => call('GET', '/api/state'),
  /** Lưu cài đặt: { from, to, total, headline, sound, idle, excluded: [] } */
  saveSettings: (s) => call('PUT', '/api/settings', s),
  /** Máy chủ chọn số trúng → { draw: { id, number, prizeNo }, state } */
  draw: () => call('POST', '/api/draws'),
  /** Đánh dấu một lượt là vắng mặt */
  absent: (id) => call('POST', `/api/draws/${id}/absent`),
  /** Hoàn tác lượt quay cuối → { undone, state } */
  undo: () => call('DELETE', '/api/draws/last'),
  /** Đặt lại tất cả: kết quả cũ chuyển vào lưu trữ, mọi số quay lại được → { cleared, state } */
  reset: () => call('DELETE', '/api/draws'),
  /** Tải file nhạc lên máy chủ */
  uploadMusic: (file) =>
    call('PUT', '/api/music', file, {
      'Content-Type': file.type || 'audio/mpeg',
      'X-File-Name': encodeURIComponent(file.name),
    }),
  /** Bỏ file nhạc, quay về nhạc có sẵn */
  deleteMusic: () => call('DELETE', '/api/music'),
  /** Lấy file nhạc đã lưu (Blob) hoặc null nếu chưa có */
  music: () => getBlob('/api/music'),
  /** Tải file nhạc chờ lên máy chủ */
  uploadIdle: (file) =>
    call('PUT', '/api/idle-music', file, {
      'Content-Type': file.type || 'audio/mpeg',
      'X-File-Name': encodeURIComponent(file.name),
    }),
  /** Bỏ file nhạc chờ, quay về nhạc Tết có sẵn */
  deleteIdle: () => call('DELETE', '/api/idle-music'),
  /** Lấy file nhạc chờ đã lưu (Blob) hoặc null nếu chưa có */
  idleMusic: () => getBlob('/api/idle-music'),
};

async function getBlob(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    return r.ok ? await r.blob() : null;
  } catch (e) {
    return null;
  }
}
