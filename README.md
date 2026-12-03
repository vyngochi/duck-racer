# Duck Racer

```powershell
npm install
npm start          # mở http://localhost:3000/host.html trên máy chiếu
```

- Người chơi quét QR hoặc vào `http://<IP-máy-host>:3000/play.html` rồi nhập mã.
- Điện thoại phải truy cập được máy host. Cùng Wi-Fi thì `npm start` và dùng IP LAN in ra khi chạy; khác mạng (4G) thì dùng Cloudflare Tunnel (route `HTTP` → `localhost:3000`), ghi domain vào file `.env` (`PUBLIC_URL=https://...`) rồi chạy `npm run tunnel`.
- Câu hỏi nằm trong `questions.json`. Sửa trong file CSV (cột: STT, Nhóm, Câu hỏi, Đáp án A-D, Đáp án đúng, Giải thích, Trích dẫn APA 7, Tài liệu tham khảo APA 7, Mức độ đối chiếu, Căn cứ và lưu ý — cột cuối được hiện làm nguồn) rồi nhập lại bằng `npm run import -- "đường-dẫn.csv"`.
- Nhân vật: `public/assets/ducks/01.png`…`40.png` (160x160, nền trong, chân đặt ở y=154). Thêm nhân vật = thêm file `41.png` cùng khung rồi tăng `DUCK_COUNT` trong `public/ducks.js`. Hiệu ứng chạy/tăng tốc/lảo đảo là CSS trong `public/style.css` (`.dk.run`, `.dk.boost`, `.dk.hit`).
- Nền đường đua (3 chặng Bắc → Trung → Nam): `public/assets/bg/bac|trung|nam.webp`. Đổi nền bằng ảnh ngang có dải đường đất cam ở giữa: `python tools/compose-bg.py bac="anh-moi.png"` (cần Pillow; script tự dò đường đất và kéo dài đủ 10 làn).
- Âm thanh: tự tổng hợp bằng Web Audio trong `public/sound.js` (không có file nhạc). Host phát nhạc nền + hiệu ứng, điện thoại chỉ có hiệu ứng. Trình duyệt chặn âm thanh cho tới khi bấm vào trang: trên host bấm nút loa (đang nhấp nháy) trước khi mở phòng.
- Font Montserrat và Baloo 2 lấy từ Google Fonts; nếu máy không có Internet thì tự dùng font hệ thống.
- `GAME_MS=15000 npm start` rồi `npm test` để chạy thử 35 bot trong 15 giây.
