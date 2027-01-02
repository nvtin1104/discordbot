# xianxiabot

Bot Discord biến máy chủ thành thế giới tu tiên. Thành viên nhắn tin, treo voice để tích linh khí, đột phá qua 13 cảnh giới từ Luyện Khí đến Đạo Tổ. Không cần boost máy chủ.

- **Tu luyện:** linh căn, thể chất, công pháp, kỹ năng, thần thông, danh vọng và tâm tính.
- **Tự diễn ra khi trò chuyện:** lịch luyện, cơ duyên, kiếp nạn, thương nhân, đấu giá và sự kiện nhóm.
- **Thế giới sống:** kỳ ngộ tặng mọi người theo giờ, dị tượng, tính cách tự quyết và NPC tự tu luyện, kết bạn, đồng hành, song tu.
- **Chế tạo:** 47 loại đan, 1.468 vũ khí, trang bị và đồ dùng, có công thức linh mạch riêng.
- **Cả máy chủ:** cấp thế giới, nhật ký Thiên Đạo, chuỗi điểm danh, bảng xếp hạng.
- **Giải trí:** tỉ thí, xì dách, oẳn tù tì, tài xỉu, bầu cua và dự đoán bằng linh thạch ảo.
- **Quản trị:** kênh setup có bảng cài đặt, chào thành viên mới, role theo cảnh giới, trợ lý AI (bản Cloudflare).

Có hai cách chạy, dùng chung luật chơi trong `src/`:

| Bản | Chạy ở đâu | Dữ liệu | Trợ lý AI |
|---|---|---|---|
| Node.js | Máy của bạn, chỉ online khi đang chạy | File SQLite trong `data/` | Không |
| Cloudflare | Worker và Durable Object, online liên tục | SQLite của Durable Object | Có |

**Mục lục:** [Cài đặt](#cài-đặt) · [Chạy trên Cloudflare](#chạy-trên-cloudflare) · [Lệnh](#lệnh) · [Kênh setup](#kênh-setup) · [Trợ lý AI](#trợ-lý-ai-chỉ-có-trên-bản-cloudflare) · [Tu luyện](#tu-luyện) · [Linh thạch](#linh-thạch) · [Luật xì dách](#luật-xì-dách) · [Luật các game khác](#luật-các-game-khác) · [Cấu trúc mã nguồn](#cấu-trúc-mã-nguồn) · [Dữ liệu và test](#dữ-liệu-và-test)

## Cài đặt

1. Vào [Discord Developer Portal](https://discord.com/developers/applications), tạo application, mở mục **Bot** và lấy token. Nên bật **Server Members Intent** ở cùng trang để bot chào thành viên mới (xem bên dưới).
2. Chép `.env.example` thành `.env`, rồi điền token vào `DISCORD_TOKEN`. Không chia sẻ hoặc commit file này.
3. Ở **OAuth2 → URL Generator**, chọn scope `bot` và `applications.commands`, cùng các quyền **View Channels, Send Messages, Embed Links, Manage Roles, Manage Channels**. Mở link để mời bot.
4. Chạy bot (cần Node.js 22.13 trở lên):

   ```
   npm install
   npm start
   ```

Bot chỉ online khi lệnh này đang chạy. Cảnh báo `SQLite is an experimental feature` là bình thường. Bot thử nghiệm nên dùng token và file dữ liệu riêng, đặt ở `DB_FILE` trong `.env`, ví dụ `data/dev.db`.

## Chạy trên Cloudflare

Cần tài khoản Cloudflare và Node.js 22.19 trở lên. Làm bước 1 và 3 ở phần Cài đặt trước, rồi:

```
cd cloudflare
npm install
npx cf auth login
npm run deploy -- --secrets-file ../.env
```

`--secrets-file` đưa `DISCORD_TOKEN` lên Worker, chỉ cần ở lần deploy đầu hoặc khi đổi token. Các lần sau chạy `npm run deploy`. Tên Worker và lịch chạy nằm ở `cloudflare/cloudflare.config.ts`.

- Bot tự kết nối trong khoảng 5 phút sau khi deploy. Mở `/status` ở địa chỉ Worker để bật ngay và xem tình trạng kết nối.
- Đừng chạy hai bản cùng lúc với một token, bot sẽ trả lời và tính linh khí hai lần.
- **Chuyển dữ liệu từ bản Node.js:** tắt bot trên máy, rồi chạy lệnh dưới trong thư mục `cloudflare`. Chỉ nhập được khi bản Cloudflare chưa có thành viên nào.

  ```
  node --env-file=../.env scripts/import.mjs ../data/bot.db <địa chỉ Worker>
  ```

  Sao lưu thư mục `data/` trước khi chuyển. Lệnh chỉ đọc file nguồn, giữ dữ liệu tu luyện, quan hệ NPC/người chơi, thế giới, lịch sử, lò luyện và sự kiện/dự đoán. Ván cược và đấu giá đang dở được hủy: hoàn tiền người đặt cược/trả giá, hoàn vật phẩm người bán và hạn mức tự trả giá. Không chạy lại bot Node khi Worker đã hoạt động. Sau khi nhập, đối chiếu hồ sơ, túi đồ, linh thạch, NPC và cấp thế giới trước khi mở cho người chơi.

## Tiên Lộ · Discord Activity

**Tiên Lộ** là giao diện game pixel art tu tiên tông ấm áp (bảng 32 màu gỗ, giấy da, xanh lá, xanh ngọc, vàng ấm; khung 9-slice; font pixel tiếng Việt **VT323** đóng gói cục bộ kèm âm thanh click Web Audio API bật/tắt được).

Thanh điều hướng **Hotbar 5 mục** ở cạnh dưới hỗ trợ phím tắt `1–5` và `Esc` đóng bảng:
- **`1` · Tu sĩ:** Nhân vật `128×192` với 9 ô trang bị xung quanh, mặc vào đổi hình ngay. Hỗ trợ **Thử ngoại hình** tách biệt hoàn toàn với **Mặc** (kèm **Khôi phục** và thử hào quang ngũ hành), cộng điểm tiềm năng, xem công pháp, kỹ năng và thần thông.
- **`2` · Hành trang:** Lưới ô vuông có số lượng, viền theo phẩm, thanh sức chứa, tìm kiếm/lọc/sắp xếp, so sánh chỉ số với đồ đang mặc, kéo thả hoặc chạm để **Mặc**, **Tháo**, **Lắp đan dụ yêu**, **Dùng đan**, **Nâng cấp món/ô**, **Sửa hết**, **Bán** và **Vứt** (bán/vứt có hộp thoại xác nhận; mọi thao tác ghi đều do server kiểm tra chủ sở hữu, linh thạch, sức chứa và chống bấm đúp).
- **`3` · Bản đồ:** Bản đồ pixel 6 địa danh theo `src/catalog/dia-diem.json`. Ngắm cả 6 thắng cảnh ngay từ cấp 1; khai thác linh mạch mở ở cấp 2, 4, 6, 8, 10, 15 và nhận cộng hưởng khi đủ 3 đạo hữu.
- **`4` · Bí cảnh:** Danh sách cổng đang mở của máy chủ, ghi danh chung một lượt với tin nhắn Discord, bot tự chốt thưởng khi đóng.
- **`5` · Thiên Đạo:** Nhật ký Thiên Đạo (toàn giới / cá nhân), đạo hữu NPC và bảng xếp hạng.

Bộ tài nguyên gồm **118 tệp PNG/APNG pixel art gốc** trong `cloudflare/public/assets/pixel/` (sinh lại được bằng `scripts/generate-pixel-sprites.mjs` và `scripts/generate-pixel-world.mjs`), ánh xạ trong `ASSET_MANIFEST` ở `src/features/activity.js`. Xem [kế hoạch pixel art tu tiên](docs/ke-hoach-pixel-farm.md).

- **Bật trên Cloudflare Workers:**
  1. Trong [Discord Developer Portal](https://discord.com/developers/applications) → **OAuth2**, lấy **Client Secret** và thêm `DISCORD_CLIENT_SECRET` vào `.env` rồi deploy (`npm run deploy -- --secrets-file ../.env`).
  2. Vào **Activities → Settings** bật **Enable Activities**, sau đó ở **Activities → URL Mappings** trỏ prefix `/` tới domain Worker của bạn (ví dụ `xianxiabot.<subdomain>.workers.dev`).
  3. Khi thành viên mở Activity trong kênh Discord, ứng dụng tự đăng nhập qua `@discord/embedded-app-sdk` (`/api/activity/token`) và đồng bộ dữ liệu thật từ Durable Object.
- **Xem trước cục bộ trên trình duyệt:**
  - Bản Cloudflare: `cd cloudflare && npm run dev` rồi mở địa chỉ dev server.
  - Bản Node.js: chạy `cd cloudflare && npm run build`, sau đó ở thư mục gốc chạy `npm run activity` và mở `http://127.0.0.1:8788`. Khi mở ngoài Discord, giao diện tự bật chế độ Xem trước đầy đủ dữ liệu mẫu và tương tác.

## Lệnh

| Lệnh | Công dụng |
|---|---|
| `/hoso [thanhvien]` | Xem cảnh giới, linh khí, linh thạch. Có nút mở chỉ số (cộng điểm tiềm năng), tính cách và quan hệ, danh sách cảnh giới và lịch sử linh thạch |
| `/dotpha` | Xem yêu cầu và đột phá, chọn 3 loại Trúc Cơ và 9 phẩm Kim Đan |
| `/trangbi` | Xem, thay, nâng cấp, sửa và bán trang bị; lắp đan dụ yêu |
| `/tithi doithu [cuoc]` | Mời một người tỉ thí, trận đấu hiện dần từng lượt. Tăng danh vọng, tâm tính và thuần thục (thắng 30, thua 20), không thưởng linh thạch. Trận đầu mỗi ngày của cặp còn thêm 5 thân thiết, tỉ thí không gây cừu hận. Có thể đặt cược 10–1.000.000 linh thạch mỗi bên, người thắng lấy hết, lời mời hiện tỉ lệ thắng ước tính của hai bên |
| `/npc` | Gặp các NPC trong vùng: trò chuyện, tặng quà, mời đồng hành, song tu, kết đạo lữ |
| `/anoan` | Sổ ân oán: kẻ đang muốn trả thù, bề trên và yêu thú ghi hận, người thân thiết |
| `/tangqua daohuu` | Tặng vật phẩm cho đạo hữu để thêm thân thiết, mỗi người nhận tối đa 3 món một ngày |
| `/songtu daohuu` | Mời một người cùng vận công, cả hai được linh khí. Người kia phải đồng ý |
| `/congphap` | Xem, đổi và mua công pháp |
| `/kynang` | Xem, lắp và mua kỹ năng |
| `/cuahang` | Xem cửa hàng, mua đan dược và bùa chú |
| `/luyendan` | Xem đan phương và độ thông thạo, khai lò, bật tắt tự luyện |
| `/luyenkhi` | Xem vũ khí và khí phổ, luyện vũ khí, trang bị, đồ dùng; xem và bán khoáng thạch, phân giải trang bị |
| `/thiendao` | Nhật ký Thiên Đạo của cả máy chủ hoặc của riêng bạn |
| `/tuido` | Xem sức chứa, phẩm đan hợp cảnh giới, dùng đan dược, bán hoặc vứt vật phẩm |
| `/thegioi` | Xem cấp độ thế giới, phần thưởng, khai thác linh mạch và mở công thức |
| `/top loai` | 10 người đứng đầu theo cảnh giới hoặc linh thạch |
| `/xidach cuoc` | Chơi xì dách với bot |
| `/banxidach cuoc [moi1-3]` | Mở bàn xì dách 2-6 người, mời người khác cùng đấu với nhà cái |
| `/oantuti doithu cuoc` | Thách một người oẳn tù tì |
| `/taixiu cua cuoc` | Đoán tổng 3 xúc xắc |
| `/baucua con cuoc` | Bầu cua tôm cá |
| `/chuyenlinhthach thanhvien soluong` | Chuyển linh thạch cho người khác |
| `/caidat setup [kenh]` | Tạo kênh setup có bảng cài đặt |
| `/caidat thiendao [kenh] [tat]` | Tạo, đổi hoặc tắt kênh Thiên Đạo |
| `/caidat linhthach` | Cộng hoặc trừ linh thạch của thành viên |
| `/caidat kenh` | Chọn kênh bot: nơi dùng lệnh |
| `/caidat role-moc` | Tặng role khi đạt cảnh giới |
| `/caidat xoa-moc` | Bỏ một mốc |
| `/caidat xem` | Xem cài đặt |

`/caidat` mặc định chỉ dành cho người có quyền Manage Server. Khi đã chọn kênh bot, mọi lệnh khác chỉ dùng được ở kênh đó, kể cả với quản trị viên. Nếu chưa chọn, lệnh dùng được ở mọi kênh và bot thông báo ngay tại kênh thành viên đang chat; lên tầng nhờ voice thì không thông báo.

Muốn dùng role mốc, hãy kéo role của bot lên trên các role đó. Bot không nhận role có quyền riêng.

## Kênh setup

`/caidat setup` tạo kênh riêng `setup-bot`, chỉ quản trị viên, bot và người gọi lệnh nhìn thấy. Muốn dùng kênh có sẵn thì thêm `kenh:`. Trong kênh có bảng để:

- chọn kênh bot, kênh thông báo, kênh chào mừng và kênh dự đoán (bỏ chọn để tắt);
- sửa và xem thử lời chào, đặt mục tiêu chuỗi máy chủ;
- tạo dự đoán và chốt kết quả.

Bot cũng báo ở đây khi có người đổi cài đặt hoặc khi dự đoán cần chốt. Chỉ người có quyền Manage Server bấm được các nút này.

**Cách chia kênh nên dùng:** kênh Thiên Đạo (`/caidat thiendao kenh:`) để bot báo sự kiện và mọi chuyện tu luyện; kênh bot, ví dụ `động-phủ` (`/caidat kenh`), chỉ để dùng lệnh, chơi game và bình chọn dự đoán. Khi đã có kênh Thiên Đạo, bot không tự đăng gì khác vào kênh bot, trừ khi không gửi được vào Thiên Đạo.

**Kênh thông báo:** chỉ dùng khi chưa có kênh Thiên Đạo. Là nơi báo tin chung: sự kiện nhóm, nhân linh khí, đột phá, mốc tầng, chuỗi máy chủ và tin thế giới reset. Chưa chọn thì các tin này về kênh bot. Muốn thành viên chỉ đọc và bấm nút, hãy tắt quyền Send Messages của @everyone ở kênh đó và bật riêng cho bot. Người có quyền Administrator vẫn nhắn được vì Discord không chặn được quyền này, nên khi kênh đã khóa chat, bot tự xóa tin của mọi người trong đó và không tính linh khí. Việc này cần cấp cho bot quyền **Manage Messages** ở kênh đó.

**Chào thành viên mới:** cần chọn kênh chào mừng. Bot dùng Server Members Intent nếu đã bật, bật xong hãy khởi động lại bot. Nếu chưa bật, bot dựa vào tin nhắn hệ thống báo có người vào, nên máy chủ phải bật tin nhắn này ở **Server Settings → Engagement** và bot phải xem được kênh đó. Người bot chưa từng gặp được tặng 100 linh thạch, vào lại không nhận thêm.

**Dự đoán:** quản trị nhập câu hỏi, 2-10 phương án, linh thạch thưởng và thời gian đóng. Bot đăng vào kênh dự đoán, chưa chọn thì vào kênh bot; thành viên bấm chọn miễn phí và đổi được cho đến khi đóng. Khi quản trị chốt kết quả, người đoán đúng được cộng linh thạch. Không hoàn tác được sau khi chốt. Tối đa 5 dự đoán chờ kết quả cùng lúc.

## Trợ lý AI (chỉ có trên bản Cloudflare)

Tag bot kèm câu hỏi ở bất kỳ kênh nào bot gửi tin được, hoặc trả lời tin nhắn của bot. AI biết luật chơi, hồ sơ của người hỏi, bảng xếp hạng, dự đoán và sự kiện đang chạy, và nhớ 5 câu gần nhất trong 15 phút. AI cũng biết người hỏi đã điểm danh chưa, lò có đang luyện không, được dùng lệnh ở kênh nào và có quyền dùng lệnh không.

Ai cũng nhờ AI tra cứu được, AI chỉ đọc chứ không đổi gì:

- Đồ của chính mình: túi đồ, trang bị, đan phương, khí phổ, công pháp, kỹ năng, đủ nguyên liệu luyện gì, chuyện và linh thạch gần đây. Câu trả lời hiện công khai ở kênh đang chat.
- Bất kỳ vật phẩm, đan phương, vũ khí, trang bị, công pháp, kỹ năng, thể chất nào, gõ không dấu cũng được. AI so luôn với đồ người hỏi đang có.
- Hồ sơ của người khác khi tag họ, giống `/hoso`. Túi đồ của người khác thì không xem được.

Tên lệnh trong câu trả lời bấm được. Lệnh chỉ chạy khi chọn từ bảng lệnh của Discord: ai tag bot kèm một lệnh gõ bằng chữ thì bot chỉ cách dùng ngay, không tốn lượt hỏi. Thành viên cần quyền **Use Application Commands** ở kênh dùng lệnh.

Người có quyền Manage Server còn nhờ được AI:

- tạo dự đoán: `@bot tạo dự đoán T1 hay GenG thắng, thưởng 200, đóng sau 2 tiếng`;
- tạo sự kiện: nhân linh khí cả máy chủ (tối đa ×3, từ 10 phút đến 24 giờ) hoặc mở ngay cơ duyên, bí cảnh, yêu thú tập kích, động phủ, truyền thừa, tẩy thể, thí luyện, đại năng giảng đạo;
- đổi kênh bot, kênh thông báo, kênh chào mừng, kênh dự đoán, lời chào, mục tiêu chuỗi và role mốc.

AI chỉ soạn bản nháp. Không có gì thay đổi cho đến khi quản trị bấm **Xác nhận** trong 10 phút. AI không cộng trừ linh thạch của thành viên và không chốt kết quả dự đoán.

Mỗi người hỏi được 20 câu mỗi ngày. Cả bot dừng ở 8.000 Neurons mỗi ngày để nằm trong mức miễn phí 10.000 của Cloudflare Workers AI, đặt lại lúc 7h sáng giờ Việt Nam. Mức miễn phí này dùng chung cho cả tài khoản Cloudflare. Các con số và model nằm ở `ai` trong `src/config.js`.

Nội dung tin tag bot, tên hiển thị và số liệu trong game được gửi tới Workers AI để trả lời. AI có thể trả lời sai.

## Tu luyện

Có 13 cảnh giới, mỗi cảnh giới 12 tầng: Luyện Khí, Trúc Cơ, Kim Đan, Nguyên Anh, Hóa Thần, Luyện Hư, Hợp Thể, Đại Thừa, Độ Kiếp, Chân Tiên, Kim Tiên, Đại La, Đạo Tổ. Mỗi tầng chia bốn kỳ theo linh khí: sơ kỳ, trung kỳ, hậu kỳ, viên mãn. Lên kỳ và lên tầng đều tăng chỉ số chiến đấu.

**Linh khí** (trước khi nhân với tốc độ tu luyện):

- Nhắn tin 750–1.250, tối đa một lần mỗi phút. Điểm danh 5.000.
- Treo voice 500 mỗi phút. Ở một mình hoặc tắt tiếng được 250, treo bao lâu cũng được. Kênh AFK không tính.
- Linh khí nhắn tin và voice còn nhân thêm ×1,3 sau mỗi cảnh giới.
- Tốc độ tăng theo cảnh giới, linh căn, thể chất, công pháp và chỉ số.
- Đầy tầng 12 là viên mãn. Linh khí vẫn tích trữ tiếp và được dùng cho cảnh giới sau khi đột phá.

**Cấp thế giới:** linh khí ai nhận được, từ bất kỳ nguồn nào, cũng cộng vào linh khí của thế giới. Có 10 cấp từ Phàm Trần đến Đại Đạo Viên Mãn, sau đó là Thiên Ngoại Thiên tầng 1, 2, 3... không giới hạn, mỗi tầng cần gấp 1,5 lần linh khí của mốc trước. Lên cấp thì cả máy chủ được cộng thêm linh khí vĩnh viễn (từ +5% đến +100%, mỗi tầng Thiên Ngoại Thiên thêm 5%), và mọi người nhắn tin hoặc treo voice trong 3 ngày gần nhất nhận linh thạch cùng vật phẩm. Bot báo ở kênh Thiên Đạo hoặc kênh thông báo, xem tiến độ ở `/thegioi`. Mất linh khí không làm thế giới tụt cấp. Mốc và phần thưởng chỉnh ở `src/catalog/the-gioi.json`.

**Linh mạch thế giới:** mở dần ở cấp 2, 4, 6, 8, 10 và 15. Vào `/thegioi` → Linh mạch & công thức. Mỗi người có hoạt động tu luyện trong ngày được chọn khai thác một mạch đã mở, nhận nguyên liệu không chiếm ô túi. Khi có ít nhất 3 người khác nhau cùng khai thác trong máy chủ, mỗi người tham gia có thể nhận thêm 1 nguyên liệu cùng loại. Đổi ngày lúc 0h giờ Việt Nam. Mỗi mốc mở thêm 1 đan phương và 1 khí phổ tự học; vẫn cần đủ phẩm nghề, nguyên liệu, tinh lực và thời gian luyện. Máy chủ đã đạt mốc trước bản nâng cấp được mở công thức và khai thác ngay, không phát lại phần thưởng lên cấp cũ.

| Cấp | Nguyên liệu | Đan phương | Khí phổ |
| --- | --- | --- | --- |
| 2 | Linh Mạch Tinh Sa | Linh Mạch Đan | Linh Mạch Phù |
| 4 | Địa Linh Ngọc | Địa Linh Đan | Địa Mạch Tinh Phù |
| 6 | Thiên Địa Tinh | Thiên Minh Đan | Thiên Địa Tụ Linh Trận |
| 8 | Tiên Mạch Nguyên Tinh | Tiên Nguyên Đan | Tiên Môn Hộ Giới Trận |
| 10 | Đạo Văn Tinh | Đạo Văn Đan | Đại Đạo Tụ Linh Trận |
| 15 | Hỗn Độn Nguyên Tinh | Hỗn Độn Nguyên Đan | Hỗn Độn Sát Trận |

**Lịch năm:** thế giới tính năm từ lúc khai thiên, mỗi ngày thật là một năm, sang năm lúc 0h giờ Việt Nam. Xem ở `/thegioi`. Máy chủ có từ trước thì tính từ dấu vết cũ nhất còn lưu.

**Danh vọng:** càng nổi danh mua hàng càng rẻ và càng dễ gặp cơ duyên, thương nhân. Giảm giá áp dụng cho cửa hàng, thương nhân, công pháp, kỹ năng và trang bị phàm phẩm, không áp dụng cho đấu giá.

| Bậc | Danh vọng | Giảm giá | Cơ duyên |
|---|---|---|---|
| Vô Danh | 0 | 0% | 0% |
| Sơ Lộ Phong Mang | 30 | 3% | +5% |
| Hữu Danh Chi Sĩ | 120 | 6% | +10% |
| Danh Chấn Nhất Phương | 350 | 9% | +15% |
| Danh Động Thiên Hạ | 900 | 12% | +20% |
| Uy Chấn Bát Hoang | 2.000 | 16% | +30% |
| Vạn Cổ Lưu Danh | 4.500 | 20% | +40% |

Có danh vọng nhờ tỉ thí (thắng 3, thua 1; mỗi cặp tính một trận mỗi ngày, mỗi người chỉ được tính 3 trận mỗi ngày), đột phá thành công (10 × thứ tự cảnh giới mới), đẩy lùi yêu thú tập kích (2), qua bí cảnh (1), hạ yêu thú tinh anh (1) hoặc Yêu Vương (5).

**Tâm tính:** rèn từ thất bại, tăng tỉ lệ đột phá và tốc độ tu luyện.

| Bậc | Tâm tính | Tu luyện | Đột phá |
|---|---|---|---|
| Phàm Tâm | 0 | 0% | 0% |
| Tĩnh Tâm | 50 | +3% | +2% |
| Kiên Tâm | 200 | +6% | +4% |
| Minh Tâm | 600 | +10% | +6% |
| Thông Tuệ | 1.500 | +14% | +9% |
| Vô Trần | 3.500 | +19% | +12% |
| Đạo Tâm Bất Diệt | 8.000 | +25% | +15% |

Có tâm tính khi đột phá thất bại (15), thua tỉ thí (3, thắng được 1), gặp kiếp nạn mà không được Hộ Thân Phù che chở (2), thất bại trong sự kiện nhóm (2), thua yêu thú khi lịch luyện (1), luyện hỏng một mẻ đan hoặc một món khí (1). Cả danh vọng và tâm tính chỉ tăng, xem ở `/hoso`.

**Cấp độ chỉ số phụ:** vào `/hoso` → **Cấp độ & nội tại chỉ số**. Mỗi chỉ số tự tiến lên cấp 1–7 ở các mốc 0, 10, 25, 50, 100, 200, 400 điểm. Giữ nguyên hiệu ứng mỗi điểm; bonus cấp dùng mức hiện tại (không cộng lặp các cấp dưới). Nội tại tự mở ở 25 và 100 điểm, không phải trang bị hay tiêu điểm. Nhân vật cũ được hưởng ngay theo số điểm đang có. Các thông số nằm ở `src/catalog/chi-so-phu.json`.

| Chỉ số | Buff cấp tối đa | Nội tại mốc 25 điểm (hiệu ứng tăng tới cấp 7) | Nội tại mốc 100 điểm (hiệu ứng tăng tới cấp 7) |
| --- | --- | --- | --- |
| Ngộ tính | +25% linh khí chat, +25 điểm % thuần thục/EXP nghề | Đan Tâm Thông Tuệ: +8 điểm % thành công luyện đan/luyện khí, tăng 30% tần suất tự luyện đan | Nhất Niệm Thành Pháp: giảm 16% thời gian luyện |
| Căn cốt | +25% linh khí voice, +50 tinh lực tối đa | Sinh Sinh Bất Tức: hồi tinh lực nhanh hơn 30% | Địa Mạch Thần Hành: +25% tần suất lịch luyện, giảm 20% tinh lực chuyến đi, +8% tốc độ tu luyện chung |
| Khí vận | +30% tần suất cơ duyên/thương nhân/NPC/thiên phú và trọng số chia cơ duyên, +6 điểm % thành công đột phá | Tầm Bảo Linh Cảm: +25% cơ hội chiến lợi phẩm phụ khi lịch luyện | Phúc Tinh Hộ Mệnh: giảm 20% tần suất kiếp nạn |
| Thể phách | +25% HP, giảm 20% linh khí mất | Kim Thân Hộ Mạch: khiên đầu trận bằng 12% HP | Bất Diệt Chi Thể: giảm 40% hao mòn trang bị và tinh lực mất do thất bại/kiếp nạn |

Tần suất tăng theo hệ số tương đối, không phải điểm phần trăm; ví dụ xác suất tự luyện đan chat 15% có thể tăng lên 19,5%. Các giới hạn xác suất thành công, điều kiện khai lò, vật liệu dự trữ, giới hạn nhận thưởng và giới hạn mỗi ngày vẫn được áp dụng.

**Ngộ tính:** mỗi điểm thêm 2% thuần thục của công pháp, kỹ năng, luyện đan, luyện khí, cùng linh khí nhắn tin, công và linh lực như trước. Không cộng bằng điểm tiềm năng; tăng nhờ đan hiếm, cơ duyên chỉ số và phúc thưởng thế giới. Đan gặp khi lịch luyện (1% mỗi chuyến) hoặc cơ duyên riêng, không bán, không luyện được, không chiếm chỗ trong túi. Bot chỉ cho gặp loại vừa cảnh giới và còn dùng được. Riêng phần từ đan tối đa 32 điểm (+64%):

| Đan | Ngộ tính | Cảnh giới | Số viên cả đời |
|---|---|---|---|
| Khai Trí Đan | +1 | Luyện Khí | 5 |
| Minh Ngộ Đan | +2 | Kim Đan | 4 |
| Tuệ Căn Đan | +3 | Luyện Hư | 3 |
| Thiên Ngộ Đan | +5 | Chân Tiên | 2 |

Ai đã cộng điểm tiềm năng vào ngộ tính từ bản trước được trả lại hết điểm khi cập nhật.

**Linh căn:** ai cũng bắt đầu bằng **Tứ linh căn sơ cấp**, 4 hệ ngẫu nhiên trong Kim, Mộc, Thủy, Hỏa, Thổ. Càng ít hệ tu càng nhanh (Ngũ ×1, Tứ ×1,1, Tam ×1,2, Song ×1,3, Đơn ×1,4), nhân thêm phẩm cấp (Sơ ×1, Trung ×1,1, Cao ×1,25, Thiên ×1,5). Linh căn không mua được, chỉ thay đổi nhờ cơ duyên và phương thuốc ở `/hoso`, mục Thể chất & linh căn:

| Phương thuốc | Tác dụng | Dị vật |
|---|---|---|
| Thăng Linh Phương | Nâng một phẩm cấp | Thiên Linh Quả (3, 8, 20) |
| Trừ Linh Phương | Loại bỏ một hệ, còn ít nhất một | Hóa Linh Hoa (3 khi đang có 4 hệ, rồi 8, 20) |
| Hoán Linh Phương | Đổi một hệ | Hỗn Nguyên Linh Dịch (2) |
| Bổ Linh Phương | Bổ sung một hệ | Ngũ Sắc Thạch (2) |

Mỗi lần luyện tốn thêm 1 Yêu Đan. Phương thuốc học từ Linh Căn Cổ Phương. Cổ phương và dị vật rơi ở cơ duyên, bí cảnh và Yêu Vương. Tẩy Tủy Đan cũng chỉ nhặt được, đổi ngẫu nhiên các hệ và giữ nguyên số hệ, phẩm cấp.

**Thể chất:** ai cũng bắt đầu bằng Phàm Thể. Thể chất phẩm Linh, Thánh, Thần tăng tốc đánh, chiến đấu, tu luyện hoặc khí vận khi gặp cơ duyên. Thể chất theo hệ mạnh ×1,3 khi trùng hệ với cả linh căn và công pháp, ×0,7 khi không trùng thứ nào. Hoán Cốt Đan đổi sang thể chất khác cùng phẩm, Phàm Thể không dùng được.

**Cơ duyên đổi thể chất, linh căn:** 4% mỗi lần gặp cơ duyên riêng (30 lần không trúng thì lần sau chắc chắn trúng), 5% mỗi người qua bí cảnh, và khi đột phá: 5% ở cảnh giới thường, tới 20% bằng Thiên đạo Trúc Cơ và 25% bằng Kim Đan phẩm 9. Bot so sánh cũ và mới để bạn chọn **Dung hợp** hoặc **Từ bỏ** trong 24 giờ, xem lại ở `/hoso`.

**Công pháp:** ai cũng có Dẫn Khí Quyết. Học được nhiều nhưng mỗi lúc chỉ chủ tu một, đổi lại phải chờ 6 giờ. Công pháp có phẩm Hoàng, Huyền, Địa, Thiên, cộng tốc độ và chiến đấu. Hợp hệ linh căn thì mạnh hơn, linh căn càng ít hệ càng lợi; không hợp chỉ được một nửa. Nhắn tin và treo voice tăng thuần thục, tối đa cấp 10. Học công pháp mới cùng hệ được kế thừa một nửa thuần thục. Hoàng phẩm mua 800 linh thạch, phẩm cao học từ Bí Tịch.

**Bình cảnh:** viên mãn cảnh giới rồi thì tự chuyển sang tu công pháp. Mỗi lần nhận linh khí tốn 1 tinh lực, thuần thục ×5, dừng khi tinh lực còn 30. Lúc đó linh khí chỉ tích trữ một nửa nếu còn cần cho phẩm cấp đột phá cao hơn, đủ rồi thì ngừng; hết tinh lực thì linh khí tích trữ như thường. Công pháp chủ tu đại thành thì tu công pháp phẩm cao nhất còn lại. Mỗi lần học công pháp tốn 10 tinh lực: mua thì phải đủ, học từ Bí Tịch, truyền thừa hoặc đan thì trừ tới hết.

**Kỹ năng:** lắp tối đa 3 kỹ năng, mở ô ở cấp công pháp 1, 4 và 8, tự tung khi hồi xong. Kỹ năng phải cùng hệ với công pháp chủ tu hoặc vô hệ, và lên cấp cùng công pháp. Kim xuyên thủ, Mộc hồi máu, Thủy làm chậm, Hỏa thiêu đốt, Thổ tạo khiên. Kỹ năng chính (600) và bị động (1.000) mua ở `/kynang`; kỹ năng phụ và tuyệt kỹ học từ Ngọc Giản rơi ở bí cảnh, cơ duyên và Yêu Vương.

**Đột phá** cần đủ các yêu cầu sau, số lượng tăng theo cảnh giới (xem ở `/dotpha`):

- viên mãn tầng 12, có đan dược của cảnh giới đó và đủ Yêu Đan;
- tự luyện thành công ít nhất một mẻ đúng loại đan đột phá (không tính đan mua/tặng, đọc đan phương trùng hoặc mẻ hỏng); đan đang sở hữu có thể là viên mua được;
- ở máy chủ đủ số ngày (từ 1 đến 240);
- làm xong 1 đến 3 loại hoạt động, tính từ lúc viên mãn: nhắn tin, treo voice, mở mic nói chuyện khi có từ 2 người, hoặc live stream / bật camera trong voice.

**Phẩm cấp:** chỉ Trúc Cơ và Kim Đan chia phẩm cấp. Đủ linh khí, thiên tài địa bảo và đan dược của phẩm nào thì được chọn phẩm đó. "Về sau" là phần linh khí mọi tầng sau này cần thêm.

| Phẩm cấp | Linh khí cần | Vật phẩm cần thêm | Tỉ lệ | Tốc độ | HP | Công, thủ | Về sau |
|---|---|---|---|---|---|---|---|
| Nhân đạo Trúc Cơ | ×1 | không | gốc | +2% | +5% | +3% | 0% |
| Địa đạo Trúc Cơ | ×1,5 | 1 Địa Mạch Linh Nhũ | -10% | +5% | +12% | +8% | +5% |
| Thiên đạo Trúc Cơ | ×2,2 | 2 Địa Mạch Linh Nhũ, 1 Thiên Tinh Thạch, 1 Ngưng Nguyên Đan | -20% | +12% | +25% | +15% | +12% |
| Kim Đan phẩm 1 (Nhân) | ×1 | không | gốc | +2% | +6% | +4% | 0% |
| Kim Đan phẩm 5 (Địa) | ×1,7 | 2 Địa Mạch Linh Nhũ, 1 Thiên Tinh Thạch, 1 Ngưng Nguyên Đan | -10% | +12% | +22% | +14% | +10% |
| Kim Đan phẩm 9 (Thiên) | ×3 | 4 Địa Mạch Linh Nhũ, 2 Thiên Tinh Thạch, 2 Cửu Khiếu Kim Liên, 3 Ngưng Nguyên Đan | -25% | +30% | +60% | +36% | +30% |

Thiên đạo Trúc Cơ và Kim Đan phẩm 7–9 cần thêm 1 loại hoạt động. Đủ 9 phẩm xem ở `/dotpha` hoặc `canh-gioi.json`. Các cảnh giới khác không chia phẩm: mỗi lần được +3% tốc độ, +8% HP, +5% công và thủ, 4 tiềm năng, và căn cơ Trúc Cơ, Kim Đan càng cao thì phần này càng nhiều (tối đa ×2,5).

**Thiên tài địa bảo** rơi khi lịch luyện, hạ yêu thú tinh anh (11%) hoặc Yêu Vương (70%), gặp cơ duyên và bí cảnh. Ngưng Nguyên Đan mua ở `/cuahang`.

**Thần thông:** mỗi lần đột phá thành công lĩnh ngộ một môn ngẫu nhiên, không trùng, tự có tác dụng. Loại bị động có tác dụng trong trận (hút máu, phản đòn, khiên, xuyên thủ, hồi sinh, trảm sát), loại còn lại chỉ tăng chỉ số. Có bốn phẩm giai: Phàm ×1, Linh ×1,5, Thánh ×2,2, Thần ×3,2. Ở Trúc Cơ và Kim Đan, phẩm cấp càng cao càng dễ ra phẩm giai cao. Ở cảnh giới khác thì theo cảnh giới và **chuyên tâm**: nửa theo cấp công pháp chủ tu, nửa theo số ngày không đổi công pháp (đầy sau 30 ngày).

Có thể thất bại: mất đan và một phần linh khí, giữ thiên tài địa bảo, không tụt cảnh giới, chờ 3 giờ rồi thử lại với tỉ lệ cao hơn.

**Đan 9 phẩm:** 18 loại đan dưới đây chia phẩm 1 (thấp nhất) đến phẩm 9. Cửa hàng chỉ bán phẩm 1; phẩm cao phải luyện hoặc nhặt được. Đan có từ trước được tính là phẩm 1. Đan cần để đột phá, đan dụ yêu và các đan đặc biệt không chia phẩm.

| Đan | Tác dụng | Phẩm 1 | Phẩm 9 |
|---|---|---|---|
| Tụ Khí Đan | Linh khí | 20.000 | 60.000 |
| Bồi Nguyên Đan | Linh khí | 100.000 | 300.000 |
| Tụ Linh Đan | Mọi linh khí, 2 giờ | +50% | +100% |
| An Thần Đan, Ngộ Đạo Đan | Linh khí treo voice, nhắn tin, 2 giờ | +100% | +200% |
| Phá Chướng Đan | Tỉ lệ đột phá lần tới | +15% | +30% |
| Hộ Mạch Đan | Giảm linh khí mất khi đột phá thất bại | 50% | 75% |
| Hồi Lực Đan | Tinh lực | 50 | 100 |
| Hồi Linh Đan | Linh lực trong trận, tự dùng khi cạn | 60 | 120 |
| Hồi Huyết Đan | HP trong trận, tự dùng khi còn dưới 35%, mỗi trận 1 viên | 4% | 12% |
| Cuồng Huyết Đan, Kim Thân Đan, Huyễn Bộ Đan, Thiết Cốt Đan | Công, giảm thương, né đòn, HP trong 1 giờ | +3% | +9% |
| Tật Phong Đan, Ngưng Giáp Đan | Tốc đánh, thủ trong 1 giờ | +2%, +4% | +6%, +12% |
| Ngộ Pháp Đan | Thuần thục công pháp chủ tu và kỹ năng đang lắp | 100 | 300 |
| Hỗn Nguyên Đan | Linh khí | 300.000 | 900.000 |

- **Hấp thu theo tu vi:** mỗi cảnh giới chỉ hấp thu trọn vẹn một khoảng phẩm đan. Thấp hơn khoảng thì mỗi phẩm mất 20% tác dụng, còn ít nhất 40%; cao hơn thì chỉ như phẩm cao nhất của khoảng. Chỉnh ở `settings.absorb` trong `vat-pham.json`. `/tuido` và `/cuahang` ghi sẵn tác dụng đúng với cảnh giới của người xem.

  | Cảnh giới | Phẩm hấp thu trọn vẹn |
  |---|---|
  | Luyện Khí, Trúc Cơ | 1–3 |
  | Kim Đan, Nguyên Anh | 2–4 |
  | Hóa Thần, Luyện Hư | 3–5 |
  | Hợp Thể, Đại Thừa | 4–6 |
  | Độ Kiếp, Chân Tiên | 5–7 |
  | Kim Tiên, Đại La | 6–8 |
  | Đạo Tổ | 7–9 |

- **Theo cảnh giới:** Tụ Khí Đan, Bồi Nguyên Đan và Hỗn Nguyên Đan mạnh ×1,5 sau mỗi cảnh giới, Hồi Linh Đan tăng theo linh lực tối đa. Các đan khác tính theo % nên tự mạnh theo người dùng. Tất cả vẫn nhân thêm phần hấp thu ở trên.
- **Giới hạn:** mỗi ngày dùng tối đa 5 viên đan tăng linh khí.
- **Đan tăng tốc** cùng phẩm dùng nối tiếp được tối đa 12 giờ. Phẩm cao hơn thì thay viên đang dùng và tính lại thời gian.
- **Đan chiến đấu** dùng ở `/tuido`, mỗi lúc một loại. Đan tự dùng trong trận thì để sẵn trong túi, phẩm cao được dùng trước.

**Luyện đan:** ai cũng luyện được. Cả 47 loại đan, kể cả đan đột phá, đan dụ yêu và 6 đan linh mạch, đều có đan phương với nguyên liệu và số viên mỗi mẻ cố định.

| Độ hiếm | Đan sư | Tỉ lệ gốc | Tinh lực mỗi mẻ | Ví dụ |
|---|---|---|---|---|
| Phàm phẩm | phẩm 1 | 82–90% | 3 | Hồi Linh Đan, Tụ Khí Đan |
| Linh phẩm | phẩm 2 | 70–76% | 5 | Trúc Cơ Đan, đan chiến đấu |
| Huyền phẩm | phẩm 3–4 | 55–66% | 8 | Kết Kim Đan, Tụ Linh Đan |
| Địa phẩm | phẩm 5–6 | 45–50% | 12 | Hóa Thần Đan, đan công pháp đặc biệt |
| Thiên phẩm | phẩm 7–9 | 30–38% | 15 | Độ Kiếp Đan, Cửu Chuyển Tiên Đan |

- **Đan phương:** ai cũng biết sẵn Hồi Linh Đan, Hồi Huyết Đan, Tụ Khí Đan. Loại khác nhận ngẫu nhiên khi lịch luyện hoặc gặp cơ duyên, mua của thương nhân, đấu giá. Nhận là tự học; nhận trùng thì thêm 10 thông thạo. Người đã luyện đan từ bản trước giữ được 13 đan phương cũ.
- **Thông thạo:** mỗi đan phương tính riêng, luyện 5, 15, 35, 70 lần thì lên bậc. Mỗi bậc +4% thành công và +10% cơ hội ra thêm 1 viên.
- **Đan sư:** 9 phẩm, lên bằng kinh nghiệm luyện đan. Mỗi phẩm cao hơn yêu cầu +3% thành công và +3% cơ hội ra thêm 1 viên; đan chia 9 phẩm thì ra phẩm gần với phẩm đan sư. Tỉ lệ thành công tối đa 95%.
- **Tự luyện:** khi đủ đan phương, nguyên liệu và tinh lực, mỗi tin nhắn được tính linh khí có 15%, mỗi phút treo voice có 5% khả năng tự khai lò một mẻ. Bot luyện loại hiếm trước, đã có đủ dùng thì thôi, và luôn chừa nguyên liệu cho lần đột phá tới. Chỉ bật sẵn cho thể chất vừa luyện đan vừa tu luyện được, người khác tự bật ở `/luyendan`.
- **Kinh nghiệm nghề:** luyện món khó hơn thưởng nhiều EXP nghề, món dễ hơn thưởng ít hơn. Thất bại mất nguyên liệu và tinh lực, vẫn tăng thông thạo; nếu đang bị tâm ma có thể mất EXP nghề (không âm). Số mẻ thành công được lưu riêng, dùng cho điều kiện đột phá.
- **Dược liệu:** Linh Thảo, Huyết Sâm, Băng Tâm Thảo, Tử Linh Chi, Long Huyết Thảo, Cửu Thiên Tiên Thảo hái khi lịch luyện, không chiếm chỗ trong túi. Cảnh giới cao dễ gặp loại hiếm hơn. Cửa hàng chỉ bán Linh Thảo.

**Lò luyện:** luyện đan và luyện khí dùng chung một lò, mỗi lúc một món. Nguyên liệu và tinh lực trừ lúc khai lò, bot báo khi luyện xong.

- **Thời gian** của mỗi món một khác: đan từ 5 phút (Hồi Linh Đan) đến 12 giờ (Cửu Chuyển Tiên Đan) mỗi mẻ, khí từ 16 phút đến 35 giờ. Tay nghề cao thì nhanh hơn tối đa 30%.
- **Đang canh lò** thì nhắn tin và treo voice không có linh khí, không tăng thuần thục và không đi lịch luyện. Hoạt động đột phá vẫn được tính. Điểm danh, dùng đan và sự kiện nhóm vẫn cho linh khí.
- **Vừa luyện vừa tu luyện** chỉ có ở thể chất đặc biệt: Dược Vương Thể (luyện đan), Thiên Công Thể (luyện khí), Hỗn Độn Thể (cả hai).
- **Dập lò** được bất cứ lúc nào nhưng mất hết nguyên liệu và tinh lực.

**Công pháp đặc biệt:** 6 công pháp chỉ luyện được bằng đan riêng. Viên đầu học công pháp, mỗi viên sau thêm 300 thuần thục.

| Đan | Công pháp |
|---|---|
| Canh Kim Kiếm Đan | Thái Bạch Kiếm Điển (Kim) |
| Ất Mộc Sinh Đan | Vạn Mộc Trường Sinh Quyết (Mộc) |
| Quý Thủy Huyền Đan | Huyền Minh Chân Thủy Kinh (Thủy) |
| Bính Hỏa Phần Đan | Phần Thiên Cửu Biến (Hỏa) |
| Mậu Thổ Trấn Đan | Bất Động Minh Vương Công (Thổ) |
| Cửu Chuyển Huyền Đan | Cửu Chuyển Huyền Công (vô hệ, Thiên phẩm) |

**Chiến đấu:** HP, công, thủ tăng theo cảnh giới, tầng, kỳ, chỉ số, căn cơ và thần thông. Trận đấu tự diễn ra theo lượt, sát thương mỗi đòn dao động nhiều nên kẻ yếu hơn vẫn có cơ hội. Hệ công pháp khắc hệ đối thủ (Kim → Mộc → Thổ → Thủy → Hỏa → Kim) thì gây thêm 5% sát thương. Ai có tốc đánh cao hơn thì ra đòn nhiều hơn.

**Linh lực:** vào trận với linh lực đầy (gốc 100, thêm 5 mỗi cảnh giới, cộng theo Ngộ tính, công pháp và thần thông), không trừ vào linh khí tu luyện. Kỹ năng chính tốn 25, phụ 40, tuyệt kỹ 55, mỗi lượt hồi 3%. Khi cạn, nhân vật tự dùng Hồi Linh Đan trong túi (60 linh thạch, +60 linh lực, tối đa 2 viên mỗi trận); hết đan thì chỉ đánh thường. Áp dụng cho cả tỉ thí và đánh yêu thú.

**Né đòn và giảm thương:** né đòn (gốc 3%, tối đa 30%) tránh hẳn một đòn cùng hiệu ứng làm chậm, thiêu đốt; tăng theo Khí vận, công pháp, giày và thần thông. Giảm thương (tối đa 35%) bớt sát thương phải chịu; tăng theo Căn cốt, công pháp, y phục và thần thông. Công pháp hệ Thủy né giỏi, hệ Thổ giảm thương nhiều, vô hệ nhiều linh lực nhất.

**Lịch luyện:** không có lệnh, tự diễn ra khi đang hoạt động: mỗi tin nhắn được tính linh khí có 8%, mỗi phút treo voice có 3% khả năng đi một chuyến. Bot báo kết quả ở kênh đang chat, treo voice thì ở kênh bot. Mỗi chuyến tốn 10 tinh lực, không đủ thì không đi. Xem tinh lực ở `/hoso`. Tinh lực tối đa 100 ở Luyện Khí tầng 1, thêm 2 mỗi tầng và 30 mỗi cảnh giới, hồi 1 điểm mỗi 10 phút; muốn hồi nhanh thì dùng Hồi Lực Đan (+50, tối đa 3 viên mỗi ngày). Tinh lực cũng dùng để luyện đan, luyện khí và học công pháp. Trên đường có thể gặp:

| Chuyện gặp | Tỉ lệ |
|---|---|
| Yêu thú chặn đường, đủ sức thì tự đánh, không thì tự bỏ trốn, trốn hụt thì bị đánh trước | 29% |
| Dược liệu | 10% |
| Linh thạch | 10% |
| Bị tập kích: không chạy được, yêu thú ra đòn trước | 11% |
| Vật phẩm: Linh Thảo, Huyền Thiết, thiên tài địa bảo hoặc vật phẩm cơ duyên | 9% |
| Yên bình, được ít linh khí | 9% |
| Đan phương vô chủ, tự học | 5% |
| Mỏ khoáng: khoáng thạch luyện khí 4 phẩm chất, 25% có thêm khí phổ | 8% |
| Thương nhân lang thang | 4% |
| Trang bị | 4% |
| Phiên đấu giá | 1% |

- **Thương nhân** bán một món với 60–85% giá trị, chỉ người gặp mua được trong 30 phút. Bạn chưa quyết thì tính cách có thể tự mua ở 5 phút cuối, xem [Tính cách](#tính-cách-và-giới-tính).
- **Đấu giá** mở cho cả máy chủ trong 10 phút, khởi điểm bằng nửa giá trị, mỗi lần trả thêm ít nhất 10%. Trả giá thì linh thạch bị giữ ngay, bị vượt giá được trả lại. Trả giá trong phút cuối thì phiên kéo dài thêm 1 phút. Mỗi máy chủ một phiên một lúc. Người chơi có thể đăng vật phẩm ở `/tuido`, NPC cũng tham gia trả giá; người bán không được trả giá món của chính mình. Bán được thì nhận linh thạch, không ai mua thì nhận lại vật phẩm.

**Thiên Đạo:** mọi chuyện tu luyện (lịch luyện, luyện đan, đan phương, mua bán, đấu giá, cơ duyên, kiếp nạn, đột phá, tỉ thí, sự kiện nhóm) được ghi lại, xem ở `/thiendao`, giữ khoảng 500 dòng gần nhất. Quản trị dùng `/caidat thiendao` để tạo kênh Thiên Đạo, từ đó các tin này cùng sự kiện nhóm và tin chung tự đăng vào kênh đó thay vì kênh thông báo hoặc kênh đang chat.

Đan dụ yêu chắc chắn gọi ra yêu thú loại tương ứng, nhưng phải lắp vào ô đan ở `/trangbi`. Mỗi chuyến tự đốt 1 viên và luôn đánh, không muốn thì tháo ra:

| Yêu thú | Đan dụ | Giá | Bỏ trốn |
|---|---|---|---|
| Thường | Dụ Yêu Đan | 40 | 80% |
| Tinh anh | Tinh Anh Dụ Đan | 120 | 65% |
| Yêu Vương | Yêu Vương Dụ Đan | 300 | 50% |

Tốc đánh và khí vận giúp bỏ trốn dễ hơn. Thua thì mất thêm 15 tinh lực và trang bị mòn đi, không mất vật phẩm hay trang bị.

Yêu thú mạnh dần theo cảnh giới của người gặp, bù cho trang bị và thần thông. Từ Trúc Cơ, người có vũ khí và trang bị đúng tầm thắng tinh anh khoảng 65%, Yêu Vương khoảng 25%; không mặc trang bị nào thì gần như thua tinh anh. Yêu thú thường luôn dễ.

**Trang bị:** có 6 ô mặc đồ và 1 ô đan. Ai cũng có sẵn Vải Thô Y và Nhẫn Trữ Vật.

| Ô | Tác dụng phàm phẩm |
|---|---|
| Vũ khí | Tùy loại, xem bên dưới |
| Y phục | +4% thủ, +4% HP, +0,7% giảm thương |
| Mũ | +3,5% công, +3% HP |
| Giày | +1,8% tốc đánh, +0,7% né đòn |
| Nhẫn trữ vật | +30 sức chứa |
| Túi trữ vật | +20 sức chứa |
| Đai lưng | +2,5% HP, +1,5% thủ |
| Ngọc bội | +4% linh lực, +0,3% chí mạng |
| Đan dụ yêu | Mang 5 viên, thêm 1 mỗi cấp ô |

- **Phẩm cấp:** Phàm, Hoàng, Huyền, Địa, Thiên, chỉ số nhân ×1, ×2, ×3, ×4, ×6, sức chứa nhân ×1, ×1,5, ×2, ×3, ×4. Phàm phẩm mua 150 linh thạch ở `/cuahang`, phẩm cao rơi khi lịch luyện hoặc tự luyện. Mặc mới Huyền, Địa, Thiên phẩm cần Trúc Cơ, Nguyên Anh, Luyện Hư; đồ đang mặc thì giữ được.
- **Nâng cấp:** cả trang bị (mỗi cấp +5% tác dụng) và ô (mỗi cấp +3%) lên được cấp 10, tốn linh thạch và Huyền Thiết. Cấp ô gắn với ô, đổi trang bị không mất.
- **Độ bền:** từ 120 (Phàm) đến 340 (Thiên), vũ khí hạng cao bền hơn tới ×3. Đồ mặc mòn khi đánh yêu thú, thua thì mòn nhiều hơn. Hỏng thì mất tác dụng đến khi sửa.
- **Bán và vứt đồ:** ở `/tuido`. Đan và món có bán ở cửa hàng được thu mua ít nhất 10% giá, đan phẩm cao được giá hơn. Món nào cũng vứt được, bot hỏi lại trước khi vứt.
- **Sức chứa:** vật phẩm thường cùng loại gộp chung một ô; vật phẩm đặc biệt tính theo số lượng. Dược liệu, khoáng thạch và Yêu Đan không chiếm chỗ. Trang bị đang mặc không tính, đồ cất trong túi tính theo kích thước. Túi đầy thì không mua thêm được món cần ô mới; vật phẩm rơi vượt sức chứa bị bỏ lại.

**Yêu Đan:** có 13 bậc theo cảnh giới; dung hợp 3 viên cùng bậc thành 1 viên bậc kế ở `/tuido`. Đột phá tính tổng số viên các bậc, tiêu bậc thấp trước. Công pháp đặc biệt có thể hấp thu Yêu Đan để nhận linh khí; khi tự hấp thu bot chừa số cần cho đột phá.

**Tu luyện chung:** người không tắt tiếng nghe trong cùng phòng voice được +15% tốc độ tu luyện mỗi người khác (tối đa +75%), hồi thêm tinh lực, tăng chiến lực và thưởng lịch luyện. Lịch luyện chung có cơ hội tăng tinh lực tối đa; khi thiếu tinh lực có thể tự dùng Hồi Lực Đan.

**Vũ khí:** có 1.468 món: 12 loại (Kiếm, Đao, Thương, Côn, Phủ, Cung, Phiến, Chung, Ấn, Cầm, Kính, Tháp) × 13 cảnh giới × 9 hệ, cộng 64 món độc bản. Xem hết ở `/luyenkhi`. Chưa đủ cảnh giới của món đó thì không dùng được.

| Hạng | Cảnh giới | Linh tính khi ra lò | Thời gian luyện |
|---|---|---|---|
| Pháp khí | Luyện Khí, Trúc Cơ | không | 23–50 phút |
| Linh khí | Kim Đan – Hóa Thần | không | 1,4–3,3 giờ |
| Pháp bảo | Luyện Hư – Đại Thừa | 10–80% | 3,6–7,5 giờ |
| Tiên khí | Độ Kiếp – Kim Tiên | 20–90% | 7–16 giờ |
| Thần khí | Đại La, Đạo Tổ | 30–100% | 16–30 giờ |

- **Chỉ số** theo loại, mỗi cảnh giới +5%, nhân tiếp phẩm cấp, cấp nâng và cấp ô như trang bị khác. Cùng hệ với công pháp chủ tu thì ×1,15. Món độc bản ×1,25.
- **Dị hệ:** Lôi (+0,4% chí mạng), Băng (+0,2% giảm thương), Phong (+0,4% tốc đánh), cộng vào chỉ số gốc của loại vũ khí. Cộng hưởng với công pháp hệ gốc: Kim, Thủy, Mộc.
- **Linh tính:** vũ khí có khí linh được thêm một kỹ năng: chiêu tự tung (30 linh lực, hồi 5 lượt) hoặc bị động như hút máu, phản đòn, khiên, xuyên thủ, trảm sát, hồi sinh. Món độc bản luôn có và mang tên kỹ năng riêng. Khí linh lớn lên qua các trận với yêu thú, 5 bậc: Sơ Khai, Thông Linh, Hữu Thức, Hóa Hình, Nhân Khí Hợp Nhất, mỗi bậc +8%.

**Luyện khí** ở `/luyenkhi`: chọn khí phổ, cảnh giới (hoặc phẩm cấp) và hệ, bỏ thêm phụ trợ nếu muốn, rồi khai lò.

- **Khí phổ:** 34 quyển thường (gồm 6 khí phổ linh mạch tự mở theo cấp thế giới) và 64 bản vẽ độc bản. Ai cũng biết sẵn Kiếm và Y phục. Loại khác có ở mỏ khoáng, cơ duyên, thương nhân; bản vẽ độc bản chỉ gặp khi cảnh giới đủ gần, hoặc mua ở đấu giá.
- **Luyện khí sư:** 9 phẩm. Phẩm và độ thông thạo từng khí phổ tăng tỉ lệ thành công, dễ ra vũ khí phẩm cấp cao và luyện nhanh hơn. Trang bị khác vũ khí luôn ra đúng phẩm cấp đã chọn.
- **Nguyên liệu:** Huyền Thiết, khoáng thạch theo hạng (Tinh Thiết, Vạn Niên Hàn Thiết, Thái Ất Tinh Kim, Cửu Thiên Tiên Kim, Hỗn Độn Thạch), tinh thạch theo hệ, từ Linh khí cần thêm Yêu Đan và thiên tài địa bảo. Vũ khí dị hệ, đai lưng và ngọc bội dùng khoáng khác: Thanh Đồng Khoáng, Tử Tinh Ngân, Huyền Minh Ngọc, Tinh Thần Sa, Hồng Mông Tử Kim; phẩm cao cần thêm thiên tài địa bảo riêng. Hỏng thì mất nguyên liệu.
- **Phẩm chất khoáng:** hạ, trung, thượng, cực phẩm, bán được ×1, ×2, ×4, ×10. Phẩm nào cũng dùng được, khoáng có từ trước là hạ phẩm. Tính trung bình các khoáng đã bỏ vào lò, mỗi phẩm trên hạ phẩm: +3% thành công, dễ ra vũ khí phẩm cao hơn, đồ ra lò có sẵn thêm một cấp nâng (đồ dùng thì ra thêm nửa món). Mặc định dùng phẩm thấp trước, chọn được phẩm cao trước. Cảnh giới cao thì dễ đào được khoáng tốt. Huyền Thiết không chia phẩm.
- **Phụ trợ,** bỏ được nhiều loại một lúc, mỗi loại một món:

| Phụ trợ | Tác dụng |
|---|---|
| Địa Hỏa Tinh | +10% thành công |
| Hộ Lô Phù | Hỏng thì giữ lại 70% nguyên liệu |
| Thần Hành Hỏa Phù | Bớt 30% thời gian |
| Tôi Linh Dịch | Tính như khoáng tốt hơn một phẩm |
| Dẫn Linh Hương | +20% sinh linh tính, chỉ cho vũ khí thường từ Pháp bảo |

- Địa Hỏa Tinh và Hộ Lô Phù có bán ở `/cuahang`. Cả năm loại tự luyện được, hoặc nhặt từ cơ duyên; ba loại sau thương nhân cũng bán.
- **Đồ dùng khác:** Phích Lịch Châu để trong túi, tự ném khi gặp tinh anh hoặc Yêu Vương, lấy ngay 15% HP. Trận bàn dùng ở `/tuido`, kéo dài 4 giờ, mỗi lúc một trận: Tụ Linh (+30% tốc độ tu luyện), Sát Phạt (+8% công), Hộ Sơn (+10% thủ).
- **Phân giải:** nút "Kho & phân giải" ở `/luyenkhi`, chọn được nhiều món không mặc một lúc. Thu lại 40% Huyền Thiết và khoáng thạch theo công thức của món đó cùng 50% Huyền Thiết đã nâng cấp; phẩm cấp càng cao càng dễ ra khoáng tốt. Không thu lại Yêu Đan và thiên tài địa bảo. Trang này cũng để xem và bán khoáng thạch.

**Cơ duyên:** khi nhắn tin hoặc treo voice tối đa 8 lần mỗi ngày có thể nhặt được 1–3 vật phẩm, linh thạch, gặp **đại năng chỉ điểm** được 8.000–120.000 linh khí nhân với tốc độ tu luyện hoặc nhận **+1 chỉ số phụ vĩnh viễn** (Ngộ tính, Căn cốt, Khí vận, Thể phách). Nhánh chỉ số có trọng số 4/105,5; mỗi người chỉ nhận một lần/ngày, hết hạn mức thì nhận linh thạch. Ai gặp thì người đó nhận trọn, không chia cho người khác. Bí Tịch, Ngọc Giản và Linh Khí Châu tự dùng ngay, Thanh Tâm Đan tự dùng nếu đang có trạng thái xấu.

**Sự kiện nhóm:** mỗi 2–4 giờ lúc có người hoạt động, bot mở một sự kiện. **Ai nhắn tin hoặc treo voice từ 10 phút trước khi mở đến lúc kết thúc đều tự động tham gia**, người khác vẫn bấm nút được. Chỉ có mặt online mà không hoạt động không tự ghi danh. Hết giờ thì chia theo chỉ số từng người. Linh khí nhận được nhân với tốc độ tu luyện và thêm ×1,4 sau mỗi cảnh giới:

- **Cơ duyên** (3 phút): linh thạch chia theo khí vận và cảnh giới, vật phẩm thì bốc thăm một người.
- **Bí cảnh** (5 phút): độ khó theo tổng chiến lực cả nhóm lúc kết thúc, được 50%, 100% hoặc 150% thưởng, chia theo chiến lực. Có thể rơi vật phẩm, Bí Tịch và Ngọc Giản.
- **Yêu thú tập kích** (5 phút): thắng thì chia thưởng và Yêu Đan. Thua thì mỗi người mất 40% phần linh khí đáng lẽ được chia, có Hộ Thân Phù thì được che chở.

Bí cảnh và tập kích càng đông càng có lợi: mỗi người từ người thứ hai giảm 2% độ khó (tối đa 10%), quỹ thưởng nhân với số người mũ 0,7. Ví dụ 4 người thì quỹ lớn gấp khoảng 2,6 lần.

Năm sự kiện sau (3 phút) thì mỗi người tự thử riêng và **có thể thất bại**. Mỗi điểm chỉ số tương ứng thêm 1% thành công:

| Sự kiện | Thành công | Chỉ số | Được | Thất bại |
| --- | --- | --- | --- | --- |
| Động phủ | 55%, tối đa 85% | Khí vận | Thiên tài địa bảo, linh thạch, 25% thêm một vật phẩm | Mất 3.000 linh khí, nhân như trên |
| Truyền thừa | 30%, tối đa 70% | Ngộ tính | Chọn 1 trong 3 công pháp, sau 6 giờ chưa chọn thì tự nhận cái đầu | Không mất gì |
| Tẩy thể | 20%, tối đa 60% | Căn cốt | Chọn 1 trong 3 thể chất trong 24 giờ, hoặc giữ thể chất cũ | Không mất gì |
| Thí luyện | 50%, tối đa 85% | Thể phách | Linh khí, linh thạch, 35% thêm vật phẩm truyền thừa (Bí Tịch, Ngọc Giản, Đan Phương, Khí Phổ, Linh Căn Cổ Phương) | Mất 40% phần linh khí đáng lẽ được nhận |
| Đại năng giảng đạo | 60%, tối đa 90% | Ngộ tính | 8.000–20.000 linh khí, nhân như trên | Không mất gì |

Sự kiện hiện ở kênh Thiên Đạo, chưa có thì ở kênh thông báo. Nếu chưa chọn cả hai, sự kiện hiện ngay ở kênh đang chat dù lệnh chỉ dùng được ở kênh bot, nên bot cần quyền gửi tin ở kênh đó; nếu không gửi được hoặc chỉ có người treo voice thì hiện ở kênh bot.

**Phúc thưởng toàn máy chủ:** khi sự kiện thành công (bí cảnh từ 100% thưởng, tập kích thắng, thử thách có ít nhất một người qua), mọi tu sĩ đã thực sự tu luyện đều được +1 chỉ số phụ vĩnh viễn, kể cả offline và không tham gia. Cơ duyên/động phủ: Khí vận; bí cảnh/truyền thừa/giảng đạo: Ngộ tính; tẩy thể: Căn cốt; tập kích/thí luyện: Thể phách. Mỗi chỉ số nhận tối đa một lần/ngày trong cả máy chủ, dùng chung hạn mức với thiên cơ chỉ số, làm mới lúc 0h Việt Nam.

**Kiếp nạn:** khi nhắn tin hoặc treo voice có thể gặp tẩu hỏa nhập ma (mất 1–3% linh khí của cảnh giới, giảm 30% tốc độ trong 2 giờ), tâm ma (giảm 20% công và thủ trong 2 giờ), yêu thú đánh lén (thua mất 2%), bị cướp (mất 5% linh thạch, tối đa 300 × thứ tự cảnh giới), bị đánh (mất 15 tinh lực, mòn trang bị) hoặc sét đánh (mất 1,5% linh khí, mòn trang bị). Tối đa 4 lần mỗi ngày. Có thể tụt tầng nhưng không tụt cảnh giới, mỗi ngày mất tối đa 5% linh khí của cảnh giới và không quá 30% linh khí nhận được trong ngày, tính cả khi thua sự kiện nhóm. Luyện Khí tầng 1–3 được miễn. Có Hộ Thân Phù trong túi thì tự chặn một lần.

### Thiên cơ

Mỗi 2–4 giờ, cả ban đêm, một kỳ ngộ hoặc dị tượng được chọn. Kỳ ngộ tức thời vẫn phát cho tu sĩ offline. Dị tượng có thời hạn chỉ bắt đầu khi có người online; nếu chưa có thì giữ nguyên loại và kiểm tra lại sau 5 phút. Máy chủ không ai online hoặc hoạt động suốt 7 ngày thì tạm ngưng. Bot tắt lâu thì khi bật lại chỉ có một lần.

- **Kỳ ngộ** tặng mọi người đã tu luyện, **kể cả khi offline**: linh vũ (3.500–6.500 linh khí, nhân như khi nhắn tin), mưa linh thạch (90–170), tiên nhân ban đan, thương hội phát lộc. Vật phẩm luôn vào túi, kể cả khi túi đầy. Mỗi lần chỉ có một tin, không nhắc tên từng người.
- **Dị tượng** kéo dài 1–2 giờ, xem ở `/thegioi`: linh triều (+25% linh khí), thiên cơ hiển lộ (+50% gặp cơ duyên riêng), đại đạo minh âm (+50% thuần thục), thiên địa an hòa (không gặp kiếp nạn). Không đè lên sự kiện nhân linh khí của quản trị.
- **Thiên cơ chỉ số:** Đạo tâm khai ngộ (+1 Ngộ tính), Địa mạch tẩy tủy (+1 Căn cốt), Phúc tinh chiếu mệnh (+1 Khí vận), Thiên quang tôi thể (+1 Thể phách); kèm 40–80 linh thạch nhân theo cảnh giới. Cùng hạn mức chỉ số toàn máy chủ ở sự kiện nhóm.
- Bot tự xin **Presence Intent** nếu đã được bật trong Discord Developer Portal. Khi có quyền, nhận trạng thái online/idle/dnd của thành viên không phải bot hoặc người đang ở voice. Nếu chưa có quyền, chỉ dựa vào voice thực tế và tu luyện trong 2 phút gần nhất; đó là dấu hiệu hoạt động, không đảm bảo biết chính xác trạng thái online. Buff không mở khi Gateway mất kết nối.

### Tính cách và giới tính

Mỗi người được bốc ngẫu nhiên một tính cách chính và một phụ trong 10 loại: dũng mãnh, cẩn trọng, tham tài, hào sảng, hiếu học, cô độc, đa tình, chính trực, giảo hoạt, tiêu dao. Xem ở `/hoso`, nút **Tính cách & quan hệ**. Tính cách tự quyết:

- gặp yêu thú thì đánh hay chạy, dễ gặp chuyện gì khi lịch luyện, chuyện gì xảy ra khi gặp NPC;
- chọn công pháp nào khi hết giờ chọn truyền thừa;
- **tự mua bán:** mua hàng của thương nhân khi còn 5 phút, trả giá ở 3 phút cuối phiên đấu giá. Mỗi ngày tiêu tối đa 20% số linh thạch đầu ngày, không trả quá giá trị món hàng, mọi lần mua đều ghi vào Thiên Đạo. Mặc định bật, tắt được ở cùng trang.

Bot không bao giờ tự đột phá hoặc tự thay thể chất. Cũng ở trang đó, bạn chọn giới tính (nam, nữ hoặc ẩn, chỉ đổi cách xưng hô) và tắt được lời mời song tu.

### NPC

Mỗi máy chủ có 12 NPC, có tên, giới tính và tính cách riêng. Mỗi người tự làm tối đa 8 việc mỗi ngày: tu luyện, lịch luyện, đột phá, gặp nhau. Họ kết bạn, trở mặt, thành đạo lữ; có thể vẫn lạc, vân du hoặc phi thăng, khi đó người mới đến thay. NPC không vượt người chơi mạnh nhất quá 2 cảnh giới và không vào bảng xếp hạng. Chỉ chuyện lớn được báo, tối đa 6 tin mỗi ngày. Máy chủ vắng 3 ngày thì NPC cũng nghỉ.

NPC thuộc Nhân, Yêu, Linh, Ma và các chủng tộc khác theo danh mục `npc.json`, có hệ số chiến lực và tốc độ riêng. Ngoài điểm tương tác, lưu riêng thiện cảm, cừu hận và nhân duyên; người chơi cũng có thiện cảm/cừu hận theo cặp. Có thể tặng vật phẩm cho NPC ở `/tuido`. Đại năng có thể tự ghé thăm người chơi hoạt động và tặng cơ duyên.

- **Đại năng người chơi:** người từ cảnh giới thứ 7 tự phát cơ duyên (linh khí, linh thạch, vật phẩm hoặc cơ duyên lớn) cho một người hoạt động trong 24 giờ: 1 giờ 30 một lần khi online, 6 giờ một lần khi offline. `src/catalog/dai-nang.json` còn có danh sách `ascend` để đưa một người lên cảnh giới cao nhất ở trạng thái ẩn thế: không cộng linh khí cho thế giới, NPC không mạnh lên theo.
- **Cừu hận và trả thù:** cừu hận tối đa 100. Từ 20, đối phương có thể tìm tới trả thù; đủ 100 thì quyết chiến. Mỗi máy chủ 1–3 giờ một lượt, mỗi lượt nhiều nhất một người gặp chuyện, xong được yên 6 giờ. Không có thù vẫn có thể bị đột kích ngẫu nhiên. Thua chỉ mất 5% linh thạch (có giới hạn).
- **Thù liên kết:** đánh hoặc gây thù với NPC thì bề trên (cha, mẹ, sư tôn), đạo lữ và bằng hữu của họ giận lây. Khi NPC đánh nhau, bề trên của người thua cũng có thể ra mặt. Hạ yêu thú thì cả loài và đại năng yêu thú ghi hận.
- **Thân thiết:** thiện cảm từ 60 NPC có thể tiếp sức khi bạn bị đột kích, từ 100 thành tri âm, thỉnh thoảng mang quà. Vừa tri âm vừa thù từ 50 thì sẽ hòa giải hoặc quyết đấu. Quà đúng sở thích được gấp đôi, tặng đan tăng linh khí còn bồi dưỡng tu vi NPC. Số liệu ở `src/catalog/an-oan.json`.
- **Điểm tương tác:** gặp NPC khi lịch luyện (kết giao, trao đổi, cứu giúp, chỉ điểm, tỉ thí, xung đột), hoặc trò chuyện và tặng quà ở `/npc`. Mỗi NPC 3 lượt mỗi ngày, tổng 10 lượt.
- **Bậc quan hệ:** Quen biết (20), Bằng hữu (80), Tri kỷ (200). Đủ 350 điểm thì kết đạo lữ được, phải bấm xác nhận. Từ Bằng hữu, NPC không vân du hay vẫn lạc nữa.
- **Đồng hành** (từ Bằng hữu): đi cùng 5 chuyến lịch luyện, +10% công và HP.
- **Song tu:** cùng vận công, mỗi người mỗi ngày một lần, được 12.000 linh khí nhân như khi nhắn tin. Với NPC cần Tri kỷ, đạo lữ được thêm 25%. Với người chơi dùng `/songtu`, càng thân càng được nhiều, tối đa thêm 25%.
- **Sự kiện chung:** NPC đột phá cảnh giới hoặc lên tầng 9 thì mở đàn giảng đạo, tối đa một buổi mỗi ngày, mỗi bậc quan hệ thêm 5% tỉ lệ ngộ. Bí cảnh và tập kích có 0–2 NPC giúp, mỗi người tăng 5% sức nhóm và không chia thưởng. Xong thì mọi người tham gia được 3 điểm tương tác.

## Linh thạch

- **Tự điểm danh:** không có lệnh. Lần đầu trong ngày (đổi ngày lúc 0h giờ Việt Nam) một người vào máy chủ, nhắn tin, treo voice hoặc dùng lệnh, nút của bot thì được điểm danh, báo ở kênh Thiên Đạo, chưa có thì ở kênh đang chat hoặc kênh bot.
- Điểm danh 100, thêm 10 cho mỗi ngày liên tiếp (tối đa thêm 100). Lên tầng mới được 40 × thứ tự cảnh giới.
- **Mốc chuỗi:** điểm danh liên tiếp 7, 30, 100 ngày được thưởng thêm 200, 1.000, 5.000 linh thạch.
- **Chuỗi máy chủ:** mỗi ngày đủ số người điểm danh (mặc định 2) thì chuỗi tăng 1 và mỗi người đã điểm danh được 20 linh thạch, thêm 5 cho mỗi ngày của chuỗi (tối đa 100). Người điểm danh sau đó trong ngày cũng được nhận.

Linh thạch chỉ là điểm ảo, không đổi thành tiền hoặc quà có giá trị. Các con số của hệ thống tu tiên nằm trong `src/catalog`, còn lại (điểm danh, linh khí khi hoạt động, game, AI) trong `src/config.js`.

### Dữ liệu tu tiên (`src/catalog`)

| File | Nội dung |
|---|---|
| `luyen-dan.json` | Phẩm đan sư, thông thạo, tự luyện, độ hiếm và đan phương |
| `luyen-khi.json` | Phẩm luyện khí sư, thông thạo, nguyên liệu, thời gian luyện khí, đồ dùng luyện được và phân giải |
| `vu-khi.json` | 1.468 vũ khí, hạng, dị hệ, linh tính và kỹ năng khí linh |
| `giao-dich.json` | Hàng và giá của thương nhân, đấu giá |
| `vat-pham.json` | Đan dược, bùa, dị vật, nguyên liệu và giá |
| `ky-ngo.json` | Cơ duyên, bí cảnh, yêu thú tập kích, động phủ, truyền thừa, tẩy thể, thí luyện, kiếp nạn, cơ duyên nhận thể chất và linh căn |
| `thien-co.json` | Kỳ ngộ tặng mọi người và dị tượng theo giờ |
| `tinh-cach.json` | Tính cách, ảnh hưởng tới lựa chọn tự động, hạn mức tự mua bán |
| `npc.json` | NPC: tên, lời thoại, tốc độ tu luyện, điểm tương tác, đồng hành, song tu |
| `cong-phap.json` | Công pháp, phẩm cấp, tác dụng gốc theo hệ |
| `ky-nang.json` | Kỹ năng |
| `linh-can.json` | Linh căn, phẩm cấp, phương thuốc |
| `the-chat.json` | Thể chất và cộng hưởng |
| `thuoc-tinh.json` | Ngũ hành, bốn chỉ số |
| `canh-gioi.json` | Cảnh giới và chỉ số cơ bản, phẩm cấp Trúc Cơ và Kim Đan, yêu cầu đột phá |
| `than-thong.json` | Thần thông, phẩm giai, chuyên tâm |
| `trang-bi.json` | Trang bị, ô, phẩm cấp |
| `chien-dau.json` | Chỉ số chiến đấu, yêu thú, tỉ thí |
| `lich-luyen.json` | Tinh lực, chuyện gặp trên đường, sức mạnh và phần thưởng của yêu thú |
| `danh-vong.json` | Danh vọng, tâm tính: các bậc và cách nhận |
| `the-gioi.json` | Cấp thế giới, phần thưởng các mốc, lịch năm |
| `cong-thuc.json` | Các công thức tính, chỉ để tra cứu |

Bot đọc thẳng các file này khi khởi động, sửa xong thì chạy lại hoặc deploy. Mục `chuThich` trong mỗi file giải thích từng con số. Đừng đổi tên khóa (ví dụ `truc_co`, `kim_1`) vì khóa đã lưu trong dữ liệu người chơi. Trong `cong-thuc.json`, đổi công thức không làm đổi cách bot tính; `npm test` so phần lớn công thức với mã, trừ các công thức chia thưởng và kỳ ngộ. Một vài mô tả vật phẩm (`note`) ghi sẵn con số, đổi số thì sửa cả mô tả.

**Nâng cấp lên bản có vũ khí:** độ bền tối đa gấp đôi, độ bền đang có được nhân theo. Tự luyện đan chỉ còn bật sẵn cho thể chất vừa luyện đan vừa tu luyện được, người khác bật lại ở `/luyendan`.

**Nâng cấp từ bản level cũ:** điểm cũ thành linh thạch, chuỗi điểm danh giữ nguyên, mọi người tu luyện lại từ Luyện Khí tầng 1. Role mốc theo level không còn tác dụng, hãy đặt lại bằng `/caidat role-moc`.

**Nâng cấp lên bản khó hơn:** linh khí cần tăng gấp đôi, đột phá khó hơn và có kiếp nạn. Lần chạy đầu, bot tự đổi linh khí đang có theo tỉ lệ này nên mọi người giữ nguyên cảnh giới và tầng. Hãy sao lưu dữ liệu trước khi chạy.

**Nâng cấp lên bản có phẩm cấp:** ai đã qua Trúc Cơ, Kim Đan được suy ra phẩm cấp từ những lần đột phá cũ: cấp cao nhất thành loại Trúc Cơ, cấp cao thứ hai thành Kim Đan phẩm 1, 4 hoặc 7. Chỉ số đã cộng, cảnh giới và tầng giữ nguyên. Mỗi lần đột phá cũ được bù một thần thông.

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

## Cấu trúc mã nguồn

| Đường dẫn | Nội dung |
|---|---|
| `src/index.js`, `src/node/` | Khởi động bản Node.js và phần chỉ bản này dùng: discord.js, SQLite, `/xidach`, `/caidat` |
| `src/features/` | Lệnh, nút bấm và tin nhắn của từng tính năng, dùng chung cho hai bản |
| `src/rules/` | Luật chơi và công thức: hàm thuần, không đọc hay ghi dữ liệu |
| `src/store/` | Đọc và ghi dữ liệu, mọi câu SQL nằm ở đây. `store/cultivation/` là phần tu luyện, `index.js` trong đó nối các mảng lại |
| `src/catalog/` | Con số và danh mục của hệ thống tu tiên |
| `src/config.js` | Các con số còn lại: điểm danh, linh khí khi hoạt động, game, AI |
| `cloudflare/` | Bản Cloudflare: kết nối Discord, Durable Object, nhập và reset dữ liệu |
| `docs/thiet-ke-tu-tien.md` | Bản thiết kế ban đầu của thể chất, linh căn, công pháp, kỹ năng. Số đang dùng xem ở `src/catalog` |
| `test/`, `cloudflare/test/` | Test của phần chung và của bản Cloudflare. `test/helpers.js` là phần dùng chung |

Thêm một tính năng thường đi theo thứ tự: số liệu ở `catalog`, công thức ở `rules`, đọc ghi ở `store`, tin nhắn và nút ở `features`, rồi nối lệnh trong `src/features/index.js`. `test/structure.test.js` báo lỗi nếu `rules` gọi tới dữ liệu hoặc `features` tự viết SQL.

## Dữ liệu và test

**Bản Node.js:** dữ liệu nằm trong thư mục `data/`. Tắt bot rồi chép cả thư mục này để sao lưu.

**Migration giữ dữ liệu:** `SCHEMA_VERSION` trong `src/store/cultivation/schema.js` theo dõi sửa dữ liệu tự động khi mở store. Không suy số mẻ đan thành công từ EXP cũ; lịch sử mẻ thành công chưa được lưu theo đan phương trước bản này nên người chơi cũ có thể phải tự luyện lại một mẻ đan của lần đột phá tiếp theo. Tu vi, EXP và đan đã có được giữ nguyên.

**Bản Cloudflare:** `DATA_VERSION` là epoch reset thế giới, không phải phiên bản migration. Mặc định `APPROVED_RESET_VERSION = null`: giữ nguyên người chơi kể cả marker cũ/mất. Chỉ khi chủ động muốn xóa sạch thế giới, đã sao lưu và xác minh bản khôi phục, mới tăng `DATA_VERSION` và đặt `APPROVED_RESET_VERSION` đúng phiên bản đó trong `cloudflare/src/reset.ts`, rồi deploy. Reset xóa người chơi và role mốc đúng một lần, giữ cài đặt kênh, lời chào, mục tiêu chuỗi; sau đó đặt phê duyệt về `null`.

**Deploy thủ công an toàn:** chạy toàn bộ test Node và Cloudflare, kiểm tra kiểu dữ liệu và build Worker. Sao lưu dữ liệu production và thử khôi phục ở môi trường riêng trước khi deploy; không tăng epoch reset khi cập nhật thông thường. Sau deploy kiểm tra `/status`, xác nhận bot kết nối, thử `/hoso`, `/tuido`, `/dotpha`, `/npc` và thử voice/đấu giá trên máy chủ thử nghiệm. Nếu chưa có bản sao lưu đã xác minh, không thực hiện reset hay import production.

Chạy `npm test` ở thư mục gốc để test phần chung, và trong `cloudflare/` để test bản Cloudflare.
