# Quay số may mắn – Tất niên 2026 – VBOOK HOA KỲ

Màn hình quay số dự thưởng từ 001 đến 350 cho tiệc Tất niên, chiếu lên máy chiếu hoặc màn LED.

- **Giao diện (FE):** HTML, CSS, JavaScript trong thư mục `public/`
- **Máy chủ (BE):** JavaScript chạy bằng Node.js, file `server.js`
- **Cơ sở dữ liệu:** SQL (SQLite), cấu trúc bảng ở `db/schema.sql`, dữ liệu lưu ở `data/quay-so.db`

Không cần cài thêm thư viện nào (không cần `npm install`), không cần cài phần mềm database, không cần mạng Internet khi chạy.

---

## 1. Cài đặt (làm 1 lần)

1. Cài **Node.js bản LTS** tại https://nodejs.org (cần bản **22.13 trở lên**).
2. Kiểm tra: mở Command Prompt, gõ `node -v`. Thấy `v22.13.0` hoặc số lớn hơn là được.
3. Giải nén thư mục `quay-so-may-man` vào máy tính dùng để chiếu.

## 2. Chạy

**Cách nhanh (Windows):** bấm đúp file **`Chay quay so.bat`**.

**Cách thường:** mở Command Prompt trong thư mục dự án rồi gõ:

```
npm start
```

Trình duyệt sẽ tự mở trang **http://localhost:3000**. Nếu không tự mở, hãy mở Chrome và gõ địa chỉ đó.

- Bấm **F11** (hoặc phím **F**) để vào toàn màn hình.
- **Không tắt** cửa sổ đen đang chạy server trong suốt buổi tiệc. Muốn tắt server thì bấm `Ctrl + C`.

## 3. Sử dụng

| Việc cần làm | Cách làm |
| --- | --- |
| Quay số | Bấm **QUAY** hoặc phím cách. Số chạy khoảng 7 giây rồi tự dừng. |
| Người trúng vắng mặt | Bấm **Vắng mặt, quay lại**. Số đó bị gạch, không quay trúng lại, giải được quay lại. |
| Lỡ bấm nhầm | Bấm **Hoàn tác số cuối** 2 lần. Số vừa quay được trả lại. |
| Số không phát phiếu | **Cài đặt** → ô "Bỏ qua các số", ví dụ `13, 120, 299`. |
| Đổi số lượng giải, khoảng số, câu chúc | **Cài đặt**. Mặc định: 001–350, 100 giải. |
| Nhạc khi quay | **Cài đặt** → "Chọn file nhạc trên máy…" (MP3/WAV). Để trống thì dùng nhạc có sẵn. Bấm **Nghe thử** để kiểm tra. |
| Nhạc chờ (nhạc Tết phát nhỏ khi chưa quay) | Mặc định bật. Bấm QUAY thì nhạc chờ tự nhỏ dần rồi tắt; có kết quả khoảng 3 giây sau thì tự phát lại. Bấm nút **Nhạc chờ** hoặc phím **M** để tắt/bật, ví dụ khi MC phát biểu. Trình duyệt chỉ cho phát tiếng sau lần bấm chuột hoặc bấm phím đầu tiên trên trang. |
| Đổi bài nhạc chờ | **Cài đặt** → "Chọn file nhạc chờ trên máy…" (MP3). Để trống thì dùng nhạc Tết có sẵn (tự soạn, không lời). Bấm **Nghe thử** để kiểm tra. |
| Lấy danh sách người trúng | Bấm **Sao chép** rồi dán vào Zalo. |
| Quay liên tục 5 hoặc 10 số một lần | Chọn **5 số** hoặc **10 số** phía trên nút QUAY rồi bấm QUAY (hoặc phím cách) một lần. Phiếu tự quay ra lần lượt từng số (khoảng 5 giây mỗi số), các số của đợt hiện ở ô **Đợt** bên phải; hết đợt hiện bảng tổng hợp, bấm phím bất kỳ để đóng. Không vượt quá số giải còn lại. |
| Người trúng trong đợt vắng mặt | Bấm **2 lần** vào số đó trong ô **Đợt** ở cột phải. Sau đó chọn **1 số** và bấm QUAY để quay bù. |
| Chiếu lên màn LED 4 m × 3 m (khung 4:3) | Không cần chỉnh gì. Khi màn hình hoặc cửa sổ trình duyệt có tỉ lệ gần 4:3 (ví dụ 1024×768, 1440×1080, 1600×1200), giao diện tự chuyển sang bố cục 4:3, cao hơn và lấp kín màn. Nhờ kỹ thuật LED đặt độ phân giải máy tính đúng với màn LED, rồi mở trình duyệt toàn màn hình (F11). |
| Cho tất cả số đã trúng quay lại được từ đầu (ví dụ sau khi chạy thử) | Bấm **Đặt lại tất cả** ở cột bên phải, bấm 2 lần. Kết quả cũ không mất mà được chuyển vào bảng lưu trữ `draw_history`. |

**Không trùng số:** máy chủ chọn số ngẫu nhiên trong các số còn lại. Cột `number` trong bảng `draws` có ràng buộc `UNIQUE`, nên một số không bao giờ được trúng 2 lần, kể cả khi mở trang ở nhiều cửa sổ. Số chạy nhấp nháy trong lúc quay chỉ là hiệu ứng.

**Dữ liệu không mất:** kết quả, cài đặt và file nhạc được lưu trong thư mục `data/`. Tắt máy, mở lại vẫn còn. Muốn sao lưu, chép cả thư mục `data/` sang chỗ khác.

## 4. Cấu trúc dự án

```
quay-so-may-man/
├── server.js              Máy chủ Node.js: API + phục vụ giao diện
├── package.json           Lệnh "npm start"
├── Chay quay so.bat       Bấm đúp để chạy trên Windows
├── chay.sh                Chạy trên macOS/Linux
├── db/
│   └── schema.sql         Cấu trúc cơ sở dữ liệu (SQL)
├── data/                  Tự tạo khi chạy: quay-so.db và file nhạc
└── public/                Giao diện
    ├── index.html
    ├── css/style.css, fonts.css
    ├── js/app.js          Điều khiển màn hình, gọi API
    ├── js/api.js          Các hàm gọi máy chủ
    ├── js/sound.js        Nhạc và hiệu ứng âm thanh
    ├── js/effects.js      Hoa rơi, pháo hoa, pháo giấy, co giãn màn hình
    ├── img/nen-phieu.jpg  Nền phiếu rút thăm
    └── fonts/             Font Anton và Be Vietnam Pro (giấy phép SIL OFL)
```

## 5. Cơ sở dữ liệu

| Bảng | Nội dung |
| --- | --- |
| `settings` | 1 dòng duy nhất: khoảng số, số lượng giải, câu chúc, bật/tắt âm thanh, tên file nhạc khi quay, bật/tắt và tên file nhạc chờ |
| `excluded_numbers` | Các số bỏ qua, không phát phiếu |
| `draws` | Mỗi lượt quay: số trúng (UNIQUE), vắng mặt hay không, thời gian |
| `draw_history` | Lưu trữ kết quả cũ mỗi lần bấm "Đặt lại tất cả" (cột `reset_at` là lúc đặt lại) |
| `winners` (view) | Danh sách người trúng hợp lệ, đánh số giải thứ 1, 2, 3… |

Xem dữ liệu bằng phần mềm miễn phí **DB Browser for SQLite**: mở file `data/quay-so.db`. Ví dụ câu lệnh:

```sql
SELECT * FROM winners;                         -- danh sách trúng giải
SELECT COUNT(*) FROM draws WHERE absent = 0;   -- số giải đã trao
SELECT * FROM draw_history ORDER BY id;       -- kết quả cũ trước các lần đặt lại
```

## 6. API (cho lập trình viên)

| Phương thức | Đường dẫn | Mô tả |
| --- | --- | --- |
| GET | `/api/state` | Toàn bộ trạng thái: cài đặt, số bỏ qua, các lượt quay, số còn lại |
| PUT | `/api/settings` | Lưu cài đặt `{ from, to, total, headline, sound, idle, excluded: [] }` |
| POST | `/api/draws` | Quay 1 số, trả về `{ draw: { id, number, prizeNo }, state }` |
| POST | `/api/draws/:id/absent` | Đánh dấu vắng mặt |
| DELETE | `/api/draws/last` | Hoàn tác lượt cuối |
| DELETE | `/api/draws` | Đặt lại tất cả: chuyển kết quả vào `draw_history`, mọi số quay lại được. Trả về `{ cleared, state }` |
| GET / PUT / DELETE | `/api/music` | Lấy, tải lên (body là file, header `X-File-Name`), xóa file nhạc khi quay |
| GET / PUT / DELETE | `/api/idle-music` | Tương tự, cho file nhạc chờ |

## 7. Tùy chọn khi chạy

- Đổi cổng: `set PORT=3001` (Windows) hoặc `PORT=3001 npm start` (macOS/Linux).
- Cho máy khác trong cùng mạng LAN mở được (ví dụ điều khiển từ laptop khác): `set HOST=0.0.0.0` rồi chạy, máy kia mở `http://<IP máy chạy server>:3000`.
- Không tự mở trình duyệt: `set NO_OPEN=1`.

## 8. Lỗi thường gặp

- **"Cần Node.js bản 22.13 trở lên"**: cài lại Node.js bản LTS mới.
- **"Cổng 3000 đang bị dùng"**: server đã chạy ở cửa sổ khác, chỉ cần mở http://localhost:3000. Hoặc đổi cổng như mục 7.
- **Trang báo "Không kết nối được máy chủ"**: cửa sổ server đã bị tắt, hãy chạy lại.
- **Không nghe tiếng**: kiểm tra nút "Âm thanh: bật", loa máy tính, và tab Chrome không bị tắt tiếng.

## Đưa lên GitHub Pages (tự động bằng GitHub Actions)

File `.github/workflows/deploy-pages.yml` tự đưa **bản HTML 1 file** (`Quay so may man.html`) lên GitHub Pages mỗi khi đẩy code lên nhánh `main`. Bản Node.js + SQLite cần máy chủ chạy liên tục nên không chạy trên GitHub Pages; hôm tiệc vẫn nên chạy bằng `Chay quay so.bat` trên máy.

1. Đẩy code lên: `git add .` → `git commit -m "..."` → `git push`
2. Lần đầu: trên GitHub vào **Settings → Pages → Source: GitHub Actions**, rồi vào tab **Actions** chạy lại workflow "Đưa màn quay số lên GitHub Pages" (nút *Re-run* hoặc *Run workflow*).
3. Link trang: `https://<tên-tài-khoản>.github.io/<tên-repo>/`

Lưu ý: bản trên GitHub Pages lưu kết quả quay trong trình duyệt của máy đang mở trang. Repo công khai thì ai có link cũng mở được; repo riêng tư thì GitHub Pages cần gói GitHub trả phí.
