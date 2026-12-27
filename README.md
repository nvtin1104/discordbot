# discordbot

Bot Discord điểm danh, tính level theo hoạt động và chơi xì dách bằng điểm ảo. Không cần boost máy chủ.

## Cài đặt

1. Vào [Discord Developer Portal](https://discord.com/developers/applications), tạo application, mở mục **Bot** và lấy token. Không cần bật Privileged Intent nào.
2. Chép `.env.example` thành `.env`, rồi điền token vào `DISCORD_TOKEN`. Không chia sẻ hoặc commit file này.
3. Ở **OAuth2 → URL Generator**, chọn scope `bot` và `applications.commands`, cùng các quyền **View Channels, Send Messages, Embed Links, Manage Roles**. Mở link để mời bot.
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
| `/caidat kenh` | Chọn kênh bot: nơi dùng lệnh và nhận thông báo lên level |
| `/caidat role-moc` | Tặng role khi đạt level |
| `/caidat xoa-moc` | Bỏ một mốc |
| `/caidat xem` | Xem cài đặt |

`/caidat` mặc định chỉ dành cho người có quyền Manage Server. Khi đã chọn kênh bot, mọi lệnh khác chỉ dùng được ở kênh đó, kể cả với quản trị viên. Nếu chưa chọn, lệnh dùng được ở mọi kênh và bot thông báo ngay tại kênh thành viên đang chat; lên level nhờ voice thì không thông báo.

Muốn dùng role mốc, hãy kéo role của bot lên trên các role đó. Bot không nhận role có quyền riêng.

## XP và điểm

- **XP** quyết định level: nhắn tin 15–25 (tối đa một lần mỗi phút), voice 10 mỗi phút khi có từ 2 người, điểm danh 50.
- **Điểm** dùng để chơi bài: điểm danh 100, thêm 10 cho mỗi ngày liên tiếp (tối đa thêm 100), lên level được level mới × 50.

Điểm chỉ là điểm ảo, không đổi thành tiền hoặc quà có giá trị. Các con số nằm trong `src/config.js`.

## Luật xì dách

- A tính 11, 10 hoặc 1. Bạn phải đủ 16 mới được dằn, nhà cái rút đến khi đủ 17.
- Xì bàng (2 lá A) > xì dách (A và 10/J/Q/K) > ngũ linh (5 lá không quá 21) > so điểm. Cả hai cùng quắc, hoặc cùng có một loại bài đặc biệt, thì hòa.
- Thắng thường lãi 1 lần cược, thắng bằng bài đặc biệt lãi 2 lần.
- Sau 2 phút không bấm, bot tự chơi nốt ván. Bot tắt giữa ván thì cược được hoàn khi bot chạy lại.

## Dữ liệu và test

Dữ liệu nằm trong thư mục `data/`. Tắt bot rồi chép cả thư mục này để sao lưu.

```
npm test
```
