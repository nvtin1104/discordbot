# discordbot

Bot Discord điểm danh, tính level theo hoạt động, chào thành viên mới, chơi game và dự đoán bằng điểm ảo. Không cần boost máy chủ.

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
| `/level [thanhvien]` | Xem level, XP, điểm và chuỗi ngày |
| `/top loai` | 10 người đứng đầu theo level hoặc điểm |
| `/xidach cuoc` | Chơi xì dách với bot |
| `/banxidach cuoc [moi1-3]` | Mở bàn xì dách 2-6 người, mời người khác cùng đấu với nhà cái |
| `/oantuti doithu cuoc` | Thách một người oẳn tù tì |
| `/taixiu cua cuoc` | Đoán tổng 3 xúc xắc |
| `/baucua con cuoc` | Bầu cua tôm cá |
| `/chuyendiem thanhvien sodiem` | Chuyển điểm cho người khác |
| `/lichsu` | Xem các lần cộng, trừ điểm gần đây |
| `/chuoiserver` | Xem chuỗi điểm danh của cả máy chủ |
| `/caidat setup [kenh]` | Tạo kênh setup có bảng cài đặt |
| `/caidat diem` | Cộng hoặc trừ điểm của thành viên |
| `/caidat kenh` | Chọn kênh bot: nơi dùng lệnh và nhận thông báo lên level |
| `/caidat role-moc` | Tặng role khi đạt level |
| `/caidat xoa-moc` | Bỏ một mốc |
| `/caidat xem` | Xem cài đặt |

`/caidat` mặc định chỉ dành cho người có quyền Manage Server. Khi đã chọn kênh bot, mọi lệnh khác chỉ dùng được ở kênh đó, kể cả với quản trị viên. Nếu chưa chọn, lệnh dùng được ở mọi kênh và bot thông báo ngay tại kênh thành viên đang chat; lên level nhờ voice thì không thông báo.

Muốn dùng role mốc, hãy kéo role của bot lên trên các role đó. Bot không nhận role có quyền riêng.

## Kênh setup

`/caidat setup` tạo kênh riêng `setup-bot`, chỉ quản trị viên, bot và người gọi lệnh nhìn thấy. Muốn dùng kênh có sẵn thì thêm `kenh:`. Trong kênh có bảng để:

- chọn kênh bot, kênh chào mừng và kênh dự đoán (bỏ chọn để tắt);
- sửa và xem thử lời chào, đặt mục tiêu chuỗi máy chủ;
- tạo dự đoán và chốt kết quả.

Bot cũng báo ở đây khi có người đổi cài đặt hoặc khi dự đoán cần chốt. Chỉ người có quyền Manage Server bấm được các nút này.

**Chào thành viên mới:** cần chọn kênh chào mừng. Bot dùng Server Members Intent nếu đã bật, bật xong hãy khởi động lại bot. Nếu chưa bật, bot dựa vào tin nhắn hệ thống báo có người vào, nên máy chủ phải bật tin nhắn này ở **Server Settings → Engagement** và bot phải xem được kênh đó. Người bot chưa từng gặp được tặng 100 điểm, vào lại không nhận thêm.

**Dự đoán:** quản trị nhập câu hỏi, 2-10 phương án, điểm thưởng và thời gian đóng. Bot đăng vào kênh dự đoán, thành viên bấm chọn miễn phí và đổi được cho đến khi đóng. Khi quản trị chốt kết quả, người đoán đúng được cộng điểm. Không hoàn tác được sau khi chốt. Tối đa 5 dự đoán chờ kết quả cùng lúc.

## XP và điểm

- **XP** quyết định level: nhắn tin 15–25 (tối đa một lần mỗi phút), voice 10 mỗi phút khi có từ 2 người, điểm danh 50.
- **Điểm** dùng để chơi bài: điểm danh 100, thêm 10 cho mỗi ngày liên tiếp (tối đa thêm 100), lên level được level mới × 50.
- **Mốc chuỗi:** điểm danh liên tiếp 7, 30, 100 ngày được thưởng thêm 200, 1.000, 5.000 điểm.
- **Chuỗi máy chủ:** mỗi ngày đủ số người điểm danh (mặc định 3) thì chuỗi tăng 1 và mỗi người đã điểm danh được 20 điểm, thêm 5 cho mỗi ngày của chuỗi (tối đa 100). Người điểm danh sau đó trong ngày cũng được nhận.

Điểm chỉ là điểm ảo, không đổi thành tiền hoặc quà có giá trị. Các con số nằm trong `src/config.js`.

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

Dữ liệu nằm trong thư mục `data/`. Tắt bot rồi chép cả thư mục này để sao lưu.

```
npm test
```
