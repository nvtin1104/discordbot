# discordbot

Bot Discord tu tiên: nhắn tin, treo voice và điểm danh để tích linh khí, đột phá cảnh giới, mua đan dược. Có thêm chào thành viên mới, game và dự đoán bằng linh thạch ảo. Không cần boost máy chủ.

## Cài đặt

1. Vào [Discord Developer Portal](https://discord.com/developers/applications), tạo application, mở mục **Bot** và lấy token. Nên bật **Server Members Intent** ở cùng trang để bot chào thành viên mới (xem bên dưới).
2. Chép `.env.example` thành `.env`, rồi điền token vào `DISCORD_TOKEN`. Không chia sẻ hoặc commit file này.
3. Ở **OAuth2 → URL Generator**, chọn scope `bot` và `applications.commands`, cùng các quyền **View Channels, Send Messages, Embed Links, Manage Roles, Manage Channels**. Mở link để mời bot.
4. Chạy bot (cần Node.js 22.13 trở lên):

   ```
   npm install
   npm start
   ```

Bot chỉ online khi lệnh này đang chạy. Cảnh báo `SQLite is an experimental feature` là bình thường.

## Lệnh

| Lệnh | Công dụng |
|---|---|
| `/diemdanh` | Điểm danh mỗi ngày, đổi ngày lúc 0h giờ Việt Nam |
| `/hoso [thanhvien]` | Xem cảnh giới, linh khí, linh thạch. Có nút mở chỉ số (cộng điểm tiềm năng), danh sách cảnh giới và lịch sử linh thạch |
| `/dotpha` | Xem yêu cầu và chọn cấp đột phá: Nhân đạo, Địa đạo, Thiên đạo |
| `/sanyeu loai` | Đánh yêu thú lấy linh thạch, linh khí, Yêu Đan (10 lần mỗi ngày) |
| `/pk doithu` | Mời một người tỉ thí, không mất linh thạch |
| `/cuahang` | Xem cửa hàng và mua đan dược |
| `/tuido` | Dùng đan dược, bán vật phẩm nhặt được |
| `/top loai` | 10 người đứng đầu theo cảnh giới hoặc linh thạch |
| `/xidach cuoc` | Chơi xì dách với bot |
| `/banxidach cuoc [moi1-3]` | Mở bàn xì dách 2-6 người, mời người khác cùng đấu với nhà cái |
| `/oantuti doithu cuoc` | Thách một người oẳn tù tì |
| `/taixiu cua cuoc` | Đoán tổng 3 xúc xắc |
| `/baucua con cuoc` | Bầu cua tôm cá |
| `/chuyenlinhthach thanhvien soluong` | Chuyển linh thạch cho người khác |
| `/caidat setup [kenh]` | Tạo kênh setup có bảng cài đặt |
| `/caidat linhthach` | Cộng hoặc trừ linh thạch của thành viên |
| `/caidat kenh` | Chọn kênh bot: nơi dùng lệnh và nhận thông báo tu luyện |
| `/caidat role-moc` | Tặng role khi đạt cảnh giới |
| `/caidat xoa-moc` | Bỏ một mốc |
| `/caidat xem` | Xem cài đặt |

`/caidat` mặc định chỉ dành cho người có quyền Manage Server. Khi đã chọn kênh bot, mọi lệnh khác chỉ dùng được ở kênh đó, kể cả với quản trị viên. Nếu chưa chọn, lệnh dùng được ở mọi kênh và bot thông báo ngay tại kênh thành viên đang chat; lên tầng nhờ voice thì không thông báo.

Muốn dùng role mốc, hãy kéo role của bot lên trên các role đó. Bot không nhận role có quyền riêng.

## Kênh setup

`/caidat setup` tạo kênh riêng `setup-bot`, chỉ quản trị viên, bot và người gọi lệnh nhìn thấy. Muốn dùng kênh có sẵn thì thêm `kenh:`. Trong kênh có bảng để:

- chọn kênh bot, kênh chào mừng và kênh dự đoán (bỏ chọn để tắt);
- sửa và xem thử lời chào, đặt mục tiêu chuỗi máy chủ;
- tạo dự đoán và chốt kết quả.

Bot cũng báo ở đây khi có người đổi cài đặt hoặc khi dự đoán cần chốt. Chỉ người có quyền Manage Server bấm được các nút này.

**Chào thành viên mới:** cần chọn kênh chào mừng. Bot dùng Server Members Intent nếu đã bật, bật xong hãy khởi động lại bot. Nếu chưa bật, bot dựa vào tin nhắn hệ thống báo có người vào, nên máy chủ phải bật tin nhắn này ở **Server Settings → Engagement** và bot phải xem được kênh đó. Người bot chưa từng gặp được tặng 100 linh thạch, vào lại không nhận thêm.

**Dự đoán:** quản trị nhập câu hỏi, 2-10 phương án, linh thạch thưởng và thời gian đóng. Bot đăng vào kênh dự đoán, thành viên bấm chọn miễn phí và đổi được cho đến khi đóng. Khi quản trị chốt kết quả, người đoán đúng được cộng linh thạch. Không hoàn tác được sau khi chốt. Tối đa 5 dự đoán chờ kết quả cùng lúc.

## Trợ lý AI (chỉ có trên bản Cloudflare)

Tag bot kèm câu hỏi ở bất kỳ kênh nào bot gửi tin được, hoặc trả lời tin nhắn của bot. AI biết luật chơi, hồ sơ của người hỏi, bảng xếp hạng, dự đoán và sự kiện đang chạy, và nhớ 3 câu gần nhất trong 15 phút.

Người có quyền Manage Server còn nhờ được AI:

- tạo dự đoán: `@bot tạo dự đoán T1 hay GenG thắng, thưởng 200, đóng sau 2 tiếng`;
- tạo sự kiện: nhân linh khí cả máy chủ (tối đa ×3, từ 10 phút đến 24 giờ) hoặc thả ngay một cơ duyên;
- đổi kênh bot, kênh chào mừng, kênh dự đoán, lời chào, mục tiêu chuỗi và role mốc.

AI chỉ soạn bản nháp. Không có gì thay đổi cho đến khi quản trị bấm **Xác nhận** trong 10 phút. AI không cộng trừ linh thạch của thành viên và không chốt kết quả dự đoán.

Mỗi người hỏi được 20 câu mỗi ngày. Cả bot dừng ở 8.000 Neurons mỗi ngày để nằm trong mức miễn phí 10.000 của Cloudflare Workers AI, đặt lại lúc 7h sáng giờ Việt Nam. Mức miễn phí này dùng chung cho cả tài khoản Cloudflare. Các con số và model nằm ở `ai` trong `src/config.js`.

Nội dung tin tag bot, tên hiển thị và số liệu trong game được gửi tới Workers AI để trả lời. AI có thể trả lời sai.

## Tu luyện

Có 13 cảnh giới, mỗi cảnh giới 12 tầng: Luyện Khí, Trúc Cơ, Kim Đan, Nguyên Anh, Hóa Thần, Luyện Hư, Hợp Thể, Đại Thừa, Độ Kiếp, Chân Tiên, Kim Tiên, Đại La, Đạo Tổ.

**Linh khí** (trước khi nhân với tốc độ tu luyện):

- Nhắn tin 750–1.250, tối đa một lần mỗi phút. Điểm danh 5.000.
- Treo voice 500 mỗi phút. Ở một mình hoặc tắt tiếng được 250, kênh AFK không tính.
- Tốc độ tăng theo cảnh giới, linh căn (ngẫu nhiên lúc đầu) và chỉ số.
- Đầy tầng 12 là viên mãn. Linh khí vẫn tích trữ tiếp và được dùng cho cảnh giới sau khi đột phá.

**Đột phá** cần đủ các yêu cầu sau, số lượng tăng theo cảnh giới (xem ở `/dotpha`):

- viên mãn tầng 12, có đan dược của cảnh giới đó và đủ Yêu Đan;
- ở máy chủ đủ số ngày (từ 1 đến 240);
- đủ điểm săn yêu, và từ Trúc Cơ trở lên đủ điểm tỉ thí (thắng 2, thua 1, mỗi cặp tính một trận mỗi ngày);
- làm xong 1 đến 3 loại hoạt động, tính từ lúc viên mãn: nhắn tin, treo voice, mở mic nói chuyện khi có từ 2 người, hoặc live stream / bật camera trong voice.

| Cấp | Linh khí cần | Hoạt động | Tỉ lệ | Thưởng vĩnh viễn mỗi lần |
|---|---|---|---|---|
| Nhân đạo | ×1 | như trên | gốc | +5% HP, +3% công và thủ, 3 tiềm năng |
| Địa đạo | ×1,5 | như trên | -10% | +5% tốc độ, +12% HP, +8% công và thủ, 5 tiềm năng |
| Thiên đạo | ×2,2 | thêm 1 loại | -20% | +12% tốc độ, +25% HP, +15% công và thủ, 8 tiềm năng |

Có thể thất bại: mất đan và một phần linh khí, không tụt cảnh giới, chờ 2 giờ rồi thử lại với tỉ lệ cao hơn.

**Đan tăng tốc** có tác dụng 2 giờ, dùng nối tiếp được tối đa 12 giờ: Tụ Linh Đan (+50% mọi linh khí), An Thần Đan (+100% khi treo voice), Ngộ Đạo Đan (+100% khi nhắn tin).

**Chiến đấu:** HP, công, thủ tăng theo cảnh giới, tầng, chỉ số và cấp đột phá. Trận đấu tự diễn ra theo lượt.

**Cơ duyên:** khi nhắn tin hoặc treo voice có thể nhặt được linh thạch, vật phẩm, tối đa 5 lần mỗi ngày. Mỗi 2–4 giờ lúc có người hoạt động, bot thả một cơ duyên chung, ai bấm trước thì được. Cơ duyên hiện ngay ở kênh đang chat dù lệnh chỉ dùng được ở kênh bot, nên bot cần quyền gửi tin ở kênh đó; nếu không gửi được hoặc chỉ có người treo voice thì hiện ở kênh bot.

## Linh thạch

- Điểm danh 100, thêm 10 cho mỗi ngày liên tiếp (tối đa thêm 100). Lên tầng mới được 40 × thứ tự cảnh giới.
- **Mốc chuỗi:** điểm danh liên tiếp 7, 30, 100 ngày được thưởng thêm 200, 1.000, 5.000 linh thạch.
- **Chuỗi máy chủ:** mỗi ngày đủ số người điểm danh (mặc định 2) thì chuỗi tăng 1 và mỗi người đã điểm danh được 20 linh thạch, thêm 5 cho mỗi ngày của chuỗi (tối đa 100). Người điểm danh sau đó trong ngày cũng được nhận.

Linh thạch chỉ là điểm ảo, không đổi thành tiền hoặc quà có giá trị. Các con số nằm trong `src/config.js`, đan dược và giá trong `src/items.js`, tên cảnh giới trong `src/realms.js`.

**Nâng cấp từ bản level cũ:** điểm cũ thành linh thạch, chuỗi điểm danh giữ nguyên, mọi người tu luyện lại từ Luyện Khí tầng 1. Role mốc theo level không còn tác dụng, hãy đặt lại bằng `/caidat role-moc`.

## Luật xì dách

- A tính 11, 10 hoặc 1. Bạn phải đủ 16 mới được dằn, nhà cái rút đến khi đủ 17.
- Xì bàng (2 lá A) > xì dách (A và 10/J/Q/K) > ngũ linh (5 lá không quá 21) > so điểm. Cả hai cùng quắc, hoặc cùng có một loại bài đặc biệt, thì hòa.
- Hòa chỉ được trả lại 50% cược, làm tròn xuống. Đổi tỉ lệ này ở `tieRefund` trong `src/config.js`.
- Thắng thường lãi 1 lần cược, thắng bằng bài đặc biệt lãi 2 lần.
- Sau 2 phút không bấm, bot tự chơi nốt ván. Bot tắt giữa ván thì cược được hoàn khi bot chạy lại.

## Luật các game khác

- **Bàn xì dách:** cùng luật trên, mỗi người đấu riêng với nhà cái. Bàn tự bắt đầu sau 2 phút nếu có từ 2 người, nếu không thì hoàn cược.
- **Oẳn tù tì:** lựa chọn được giấu đến khi cả hai chọn xong, thắng lấy hết. Hòa thì mỗi người nhận lại 50% cược, từ chối hoặc hết giờ thì hoàn đủ.
- **Tài xỉu:** tài 11-17, xỉu 4-10, thắng lãi 1 lần cược. Ba con giống nhau thì nhà cái ăn.
- **Bầu cua:** mỗi xúc xắc ra con đã đặt lãi 1 lần cược.

Ván nhóm và dự đoán được lưu lại, bot khởi động lại vẫn chơi tiếp được.

## Dữ liệu và test

Bản Cloudflare: tăng `DATA_VERSION` trong `cloudflare/src/reset.ts` rồi deploy sẽ **xóa sạch** dữ liệu và cài đặt, đúng một lần.

Dữ liệu nằm trong thư mục `data/`. Tắt bot rồi chép cả thư mục này để sao lưu.

```
npm test
```
