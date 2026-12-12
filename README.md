# Duck Racer

Tối đa **30 người chơi/nhóm mỗi phòng**, mỗi ván mặc định 3 phút. Host hiển thị top 10 trên 10 làn đua, hạng 11–30 ở bảng đuổi theo có thể cuộn; điện thoại hiển thị top 8 hoặc top 7 + chính mình.

Kết thúc ván công bố **top 5 theo thứ tự hạng 5 → 4 → 3 → 2 → 1** trên host và điện thoại. Phòng ít hơn 5 người thì hiển thị đủ số người thực tế, từ hạng thấp nhất đến hạng 1.

Bộ câu hỏi hiện tại gồm **40 câu về kháng chiến chống Pháp (1945–1954) và bước chuyển sang cách mạng hai miền (1954–1960)**. Câu hỏi, đáp án, giải thích và trích dẫn được nhập theo bộ đề người dùng cung cấp; số trang ghi trong nguồn là **trang PDF**, không phải số trang in. Chưa đối chiếu số trang và trích dẫn với tệp PDF giáo trình gốc.

Rương có **8 loại kết quả**: cướp 10% điểm người ngay trên, hoán đổi với người xếp trên, Khiên, rương xui mất 10%, **rương xui mất 50% điểm hiện tại**, **nhân đôi điểm hiện tại**, **cộng 10% điểm hiện tại**, và **chọn bất kỳ đối thủ để họ mất 10% điểm** (không chuyển điểm cho người tấn công). Khiên chặn một lần cướp/hoán đổi/tấn công; không chặn rương xui và không cộng dồn. Điểm phần trăm bị cộng/trừ được làm tròn đến số nguyên (ví dụ 125 điểm gặp rương mất 50% sẽ bị trừ 63, còn 62 điểm). Mỗi lượt vẫn có 3 rương: 1 rương xui (ngẫu nhiên đều giữa mất 10% và mất 50%) + 2 loại tốt khác nhau được chọn từ 6 loại tốt. Khi cần chọn đối thủ, có 10 giây để chọn, hết giờ sẽ tự chọn; mất kết nối có thể vào lại để tiếp tục chọn. Không có đối thủ phù hợp thì nhận Khiên.

```powershell
npm install
npm start          # mở http://localhost:3000/host.html trên máy chiếu
```

- Người chơi quét QR hoặc vào `http://<IP-máy-host>:3000/play.html` rồi nhập mã.
- Nếu cùng Wi-Fi mà không vào được: dùng IP của card Wi-Fi trong `ipconfig` (không dùng IP WSL/VMware hoặc `localhost` trên điện thoại). Có thể mở `http://<IP-Wi-Fi>:3000/host.html` trên máy tính để QR dùng đúng địa chỉ. Nếu vẫn không truy cập được, kiểm tra Windows Firewall có cho phép Node.js và Wi-Fi có bật cô lập thiết bị/Guest Network không.
- Điện thoại phải truy cập được máy host. Cùng Wi-Fi thì `npm start` và dùng IP LAN in ra khi chạy; khác mạng xem cách bên dưới.
- Câu hỏi nằm trong `questions.json`. Sửa trong file CSV (cột: STT, Nhóm, Câu hỏi, Đáp án A-D, Đáp án đúng, Giải thích, Trích dẫn APA 7, Tài liệu tham khảo APA 7, Mức độ đối chiếu, Căn cứ và lưu ý — cột cuối được hiện làm nguồn) rồi nhập lại bằng `npm run import -- "đường-dẫn.csv"`.
- Nhân vật: `public/assets/ducks/01.png`…`40.png` (160x160, nền trong, chân đặt ở y=154). Thêm nhân vật = thêm file `41.png` cùng khung rồi tăng `DUCK_COUNT` trong `public/ducks.js`. Hiệu ứng chạy/tăng tốc/lảo đảo là CSS trong `public/style.css` (`.dk.run`, `.dk.boost`, `.dk.hit`).
- Nền đường đua (3 chặng Bắc → Trung → Nam): `public/assets/bg/bac|trung|nam.webp`. Đổi nền bằng ảnh ngang có dải đường đất cam ở giữa: `python tools/compose-bg.py bac="anh-moi.png"` (cần Pillow; script tự dò đường đất và kéo dài đủ 10 làn).
- Âm thanh: tự tổng hợp bằng Web Audio trong `public/sound.js` (không có file nhạc). Host phát nhạc nền + hiệu ứng, điện thoại chỉ có hiệu ứng. Trình duyệt chặn âm thanh cho tới khi bấm vào trang: trên host bấm nút loa (đang nhấp nháy) trước khi mở phòng.
- Font Montserrat và Baloo 2 lấy từ Google Fonts; nếu máy không có Internet thì tự dùng font hệ thống.

## Chơi khác mạng bằng Cloudflare Tunnel

Máy host cần giữ kết nối Internet và bật trong suốt ván. Máy này đã cài `cloudflared`; máy khác có thể cài theo [hướng dẫn Cloudflare](https://developers.cloudflare.com/tunnel/downloads/).

Terminal 1:

```powershell
npm start
```

Terminal 2:

```powershell
cloudflared tunnel --url http://localhost:3000
```

Lấy link `https://....trycloudflare.com` được in ra. **Trên máy chủ phòng, mở `https://....trycloudflare.com/host.html`** để mã QR tự trỏ ra Internet. Người chơi quét QR hoặc mở `https://....trycloudflare.com/play.html` rồi nhập mã phòng; dùng Wi-Fi khác hoặc 4G/5G đều được. Không cần `.env` khi mở trang host bằng link công khai này. Giữ cả hai terminal chạy.

[Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) không cần tài khoản/domain, nhưng link đổi mỗi lần chạy và không có cam kết uptime. Nếu có `PUBLIC_URL` đang trỏ tới domain cũ, bỏ biến đó trước khi dùng link tạm.

Nếu muốn mở host qua `localhost` mà QR vẫn trỏ ra Internet, tạo `.env` và thay domain bằng link thật:

```dotenv
PUBLIC_URL=https://your-domain.example
```

Dừng server cũ rồi chạy `npm run tunnel`; giữ tiến trình `cloudflared` chạy riêng. `npm run tunnel` chỉ đọc `.env` và chạy server, không tự tạo tunnel.

## Host lâu dài trên Render

Đưa repository lên GitHub, tạo **Web Service** trên [Render](https://render.com/docs/deploy-node-express-app), kết nối repository:

- Build Command: `npm ci --omit=dev`
- Start Command: `npm start`
- Node.js: 24 (đặt `NODE_VERSION=24` trong Environment).
- Chạy **1 instance** vì phòng và điểm đang lưu trong RAM của một tiến trình.
- Mở `https://<ten-service>.onrender.com/host.html`; người chơi dùng QR hoặc `/play.html`. Không cần `PUBLIC_URL` nếu host được mở qua domain công khai; nếu đặt thì phải dùng đúng domain đó.

Máy tính của bạn lúc này chỉ mở màn hình host, không cần chạy Node.js/tunnel. Server restart hoặc redeploy sẽ mất phòng và kết quả. [Gói Free](https://render.com/docs/free) ngủ sau 15 phút không có lưu lượng, mất khoảng một phút để bật lại và có thể restart bất kỳ lúc nào; nếu tổ chức sự kiện cần ổn định, dùng instance trả phí và tránh deploy giữa ván.

## Kiểm tra 30 người chơi

Chạy `npm run test:chests` để kiểm tra cách tính điểm rương, Khiên, danh sách đối thủ và luồng chọn/vào lại qua Socket.IO (test dùng server riêng với rương cố định, không ảnh hưởng game đang chạy).

Terminal 1 (cổng riêng để không ảnh hưởng game đang chạy):

```powershell
$env:PORT="3001"
$env:GAME_MS="60000"
npm start
```

Terminal 2:

```powershell
$env:PORT="3001"
$env:GAME_MS="60000"
npm test -- 30
```

Kiểm tra 30 người vào được, người thứ 31 bị từ chối, câu hỏi/đáp án xáo đúng, rương/hoán đổi/khiên và kết quả cuối ván. Sau khi thử, đóng terminal hoặc xóa `$env:PORT` và `$env:GAME_MS` để về cổng 3000 và ván 3 phút.
