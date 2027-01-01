# Tiên Lộ · Kế hoạch giao diện Discord Activity

**Trạng thái** — Đã triển khai bản đầu và kiểm tra cục bộ trên trình duyệt, Node và Worker. Phần đăng nhập trong Discord cần được kiểm tra trên ứng dụng đã cấu hình OAuth2. Xem hướng dẫn chạy trong README.

Bản đầu có 80 tệp đồ họa trong `cloudflare/public/assets/ink/`. Một tư thế nhân vật dùng hai bộ phối cho chín ô, kèm hào quang riêng. Các món cùng kiểu dùng chung hình. Tranh, biểu tượng và lớp nhân vật dùng WebP. Vòng mực, vệt cọ và dấu triện dùng SVG.

**Trải nghiệm chính** — Mở Activity để thấy tu sĩ của mình đứng trên mỏm đá dưới tán tùng. Chọn một món để thử ngoại hình, chuyển sang bản đồ ngắm cảnh, khai thác linh mạch rồi tiến vào bí cảnh đang mở cùng những người trong máy chủ.

Phạm vi đã chọn gồm nhân vật 2D toàn thân, trang bị và hào quang tách lớp, thắng cảnh, khai thác và bí cảnh chung với bot. Bản đầu giữ luật tu luyện và phát thưởng hiện tại. Việc chọn cảnh chỉ thay đổi góc xem. Di chuyển tiêu hao tinh lực, lưu vị trí, phụ bản tự mở và thay trang bị thật qua Activity nằm ngoài phạm vi này.

## Hướng mỹ thuật · Guofeng Sumi-e

Lấy cảm hứng từ chất thủy mặc trong *Quỷ Cốc Bát Hoang*. Tiên Lộ có nhân vật, địa hình, biểu tượng và bố cục riêng. Mỗi màn mở ra như một phần của cùng một bức họa cuộn. Chừa giấy trắng cho sương, khoảng xa và vùng đặt chữ.

| Sắc độ đề xuất | Cách dùng |
|---|---|
| Giấy ngà `#F7ECDD` | Nền sáng, thớ giấy mịn. Giảm vân ở vùng chữ nhỏ và số liệu. |
| Mực tàu `#24231F` | Chữ, nét viền và tiền cảnh. Dùng mực loãng dần cho núi xa. |
| Chàm xám `#4A5962` | Áo ngoài, bóng đổ và đá. Giữ khoảng giấy sáng trên nếp vải. |
| Lục ngọc `#205C4B` | Nút hành động và thanh linh khí. Pha loãng khi dùng cho mặt nước. |
| Son đỏ `#AF3927` | Dấu triện, tua kiếm, gạch chân mục đang mở và viền lựa chọn. |

### Nét vẽ và bố cục

- **Tu sĩ** — Dáng đứng lệch trọng tâm, tóc búi lỏng, kiếm đeo bên hông. Tập trung nét mảnh vào mặt, bàn tay và chuôi kiếm. Vẽ tà áo bằng vài mảng chàm lớn, kết thúc bằng nét cọ khô để lộ thớ giấy. Dùng túi, trâm, ngọc bội và dây buộc để phân biệt từng bộ đồ.
- **Bản đồ** — Dòng sông dẫn mắt từ núi xa xuống bờ biển. Mỗi điểm có hình dáng riêng như cổng đá, hang nước hoặc cầu cong. Đặt vòng son hở quanh thắng cảnh đang chọn. Cổng bí cảnh có dải lụa son và một vệt sương xuyên qua. Khi cổng đóng, giữ lại phần phong cảnh phía sau.
- **Giao diện** — Dùng một đường mực mảnh chia phần tranh và thông tin. Nút chính là vệt cọ xanh có chữ sáng. Nút phụ viền mực. Chỉ dùng nét thư pháp ở tên Tiên Lộ. Dùng phông có dấu tiếng Việt rõ cho tiêu đề, nhãn và số liệu. Đặt chữ bằng HTML ngoài ảnh để co giãn theo khung Discord.
- **Chuyển động** — Ưu tiên sương trôi chậm, tua kiếm lay nhẹ và nét son hiện khi chọn. Giữ yên khuôn mặt, bàn tay và các điểm tiếp xúc trang bị. Tránh quầng sáng neon, mưa hạt, viền kim loại, hoa văn lặp dày và hiệu ứng làm bóng da.

## 1. Màn hình và thao tác

Giữ một thanh trên cùng hiển thị cấp thế giới, linh thạch, tinh lực và trạng thái kết nối. Khi mở bằng dữ liệu mẫu, luôn hiện nhãn **Xem trước**.

| Mục dưới màn hình | Nội dung lúc mở | Thao tác chính |
|---|---|---|
| Tu sĩ | Nhân vật ở giữa trên mỏm đá, 5 ô bên trái và 4 ô bên phải. Tên, cảnh giới, tầng, kỳ, linh khí và chiến lực nằm bên trái. | Chọn ô để xem phẩm, độ bền, chỉ số và thử ngoại hình. Mở Chỉ số để xem căn cơ, hiệu ứng, cấp chỉ số phụ, nội tại và cộng điểm hợp lệ. |
| Hành trang | Trang bị đang mặc, túi đồ, lò luyện, công pháp, kỹ năng và thần thông. | Chọn trang bị để xem cùng nhân vật. Giữ nguyên bộ lọc và vị trí cuộn khi quay lại. |
| Bản đồ | Sáu vùng, tiến độ thế giới, dị tượng và cổng bí cảnh nếu có. | Chọn điểm trên bản đồ hoặc từ danh sách, ngắm cảnh, khai thác, nhận cộng hưởng. |
| Bí cảnh | Danh sách cổng đang mở, đồng hồ, số đạo hữu, NPC trợ lực và quỹ thưởng dự kiến. | Tiến vào một lần hoặc xem trạng thái đã ghi danh. Khi hết giờ, theo dõi kết quả do bot công bố. |
| Thiên Đạo | Nhật ký máy chủ và cá nhân, NPC, nhân duyên và bảng xếp hạng. | Đổi phạm vi nhật ký, mở thông tin NPC, xem tiến độ toàn máy chủ. |

Giữ **Kho asset** trong mục phụ của giao diện, có nhóm hình, tên và ảnh xem trước. Giữ nút làm mới thủ công. Ở khung hẹp, chuyển phần chi tiết sang bảng kéo từ cạnh dưới, ưu tiên hiển thị trọn nhân vật hoặc bản đồ. Nút quay lại đóng lớp đang mở trước, giữ nguyên điểm đã chọn. Cho phép dùng bàn phím, chạm hoặc chuột. Thể hiện trạng thái khóa bằng cả chữ và biểu tượng.

## 2. Nhân vật 2D và asset

Giữ TypeScript, CSS và trình kết xuất hiện có. Dùng ảnh trong suốt cùng kích thước khung và cùng điểm neo ở chân. Đặt nền và mỏm đá dưới chân nhân vật. Xếp lần lượt hào quang sau lưng, phi kiếm, thân mặc áo cơ bản, giày, áo ngoài, đai, túi, ngọc, mũ, vũ khí, nhẫn và hiệu ứng tiền cảnh. Tách tay áo trước nếu cần để bàn tay cầm đúng chuôi kiếm.

| Nhóm | Tài nguyên và quy tắc |
|---|---|
| Nền và biểu tượng | Vẽ lại hai nền và bộ biểu tượng theo cùng nét mực. Giữ các khóa tra cứu của 2 nền và 30 SVG hiện có trong `cloudflare/public/assets/`. Tách nền giấy dùng chung khỏi từng lớp để thớ giấy không chồng lên nhau. |
| Ngoại hình | Chuẩn bị một tư thế gốc, lớp cho đủ 9 ô và ít nhất 2 bộ phối khác nhau để kiểm tra thay lớp. Dùng mã mẫu của vũ khí, phi kiếm và phẩm trang bị để chọn hình. |
| Hào quang | Dùng một vòng cọ hở sau vai. Thay nét cọ theo cảnh giới và sắc mực theo hệ công pháp. Vô hệ dùng mực xám loãng. Tôn trọng tùy chọn giảm chuyển động, dừng hiệu ứng khi ẩn Activity. |
| Thắng cảnh | Mỗi vùng có một ảnh toàn cảnh và một ảnh thu nhỏ. Bổ sung biểu tượng cổng bí cảnh, trạng thái đã mở và khóa. |
| Thiếu hình | Thử tìm theo mẫu cụ thể, sau đó theo ô và phẩm, cuối cùng dùng hình cơ bản. Thiếu ảnh cảnh thì giữ bản đồ cùng mô tả đọc được. |

Mở rộng `ASSET_MANIFEST` trong `src/features/activity.js` bằng các nhóm đường dẫn theo khóa ổn định. Dùng WebP trong suốt cho lớp nhân vật, WebP hoặc JPG cho phong cảnh và SVG cho biểu tượng. Chỉ nạp trước những hình cần cho màn đầu. Kiểm tra tệp tồn tại, kích thước, điểm neo, thứ tự lớp và ký tự tiếng Việt.

**Thử ngoại hình** tạo một bộ lựa chọn tạm trong trình duyệt, có nhãn riêng và nút **Khôi phục**. Mặc định hiển thị đồ thật từ `cultivator.equipmentSlots`. Dùng mẫu ngoại hình trong danh mục để thử, không giả định danh sách vật phẩm trong túi chứa mọi trang bị dự trữ. Thử đồ giữ nguyên chiến lực, túi và độ bền. Khi đồng bộ, cập nhật bộ thật bên dưới và chỉ giữ những lớp đang thử. Khôi phục trở về dữ liệu thật mới nhất.

## 3. Địa điểm và thế giới

Đề xuất tách địa điểm từ `VEIN_COORDS` sang `src/catalog/dia-diem.json`. Mỗi vùng có mã ổn định, tên, tọa độ phần trăm, tên thắng cảnh, mô tả, khóa ảnh và mã nguyên liệu liên kết với `WORLD_VEINS`. Bảng dưới dùng tên vùng hiện có. Tên thắng cảnh là đề xuất mới. Mốc mở và sản lượng lấy từ `src/catalog/the-gioi.json`.

| Vùng | Thắng cảnh đề xuất | Cấp thế giới mở khai thác | Sản lượng mỗi lượt |
|---|---|---:|---|
| Thanh Vân Sơn Mạch | Cầu Vân Hải giữa thác núi | 2 | 3 × Linh Mạch Tinh Sa |
| Huyền Tuyền U Cốc | Động Băng Nguyệt | 4 | 3 × Địa Linh Ngọc |
| Linh Triều Đại Hải | Mắt biển Triều Sinh | 6 | 2 × Thiên Địa Tinh |
| Bồng Lai Tiên Đảo | Lầu Vọng Tiên trên đảo nổi | 8 | 2 × Tiên Mạch Nguyên Tinh |
| Đại Đạo Thần Phong | Đài Vấn Đạo trên biển mây | 10 | 2 × Đạo Văn Tinh |
| Thiên Ngoại Hỗn Độn | Khe nứt Tinh Hà | 15 | 1 × Hỗn Độn Nguyên Tinh |

Cho ngắm cảnh ngay từ cấp 1. Chọn vùng để xem tranh, mô tả, điều kiện mở, nguyên liệu, đan phương và khí phổ. Đặt điểm tương tác theo vùng ảnh thực sự hiển thị để tọa độ không lệch khi đổi kích thước. Có chế độ danh sách khi màn hình quá hẹp. Vị trí cổng bí cảnh là lớp riêng trên bản đồ, độc lập với cấp mở linh mạch.

**Tiến độ cá nhân** lấy từ `canh-gioi.json`, gồm 13 cảnh giới, 12 tầng mỗi cảnh giới và 4 kỳ. Dùng cùng một nguồn tên Nhân giới, Linh giới và Tiên giới cho bản thật và bản mẫu. Khi viên mãn, hiển thị linh khí tích trữ. Mỗi chỉ số phụ hiển thị cấp hiện tại, mốc tiếp theo, hiệu ứng và nội tại đã mở. Giữ giới hạn cộng điểm của bot.

**Tiến độ máy chủ** hiển thị năm, cấp, tổng linh khí, phần còn thiếu, tốc độ tu luyện và thưởng mốc kế tiếp. Giữ 10 mốc có tên. Tạo thêm mốc kế cận cấp hiện tại, mốc kế tiếp và mốc linh mạch bằng `worldInfo(level)`, loại trùng và sắp tăng dần. Ví dụ cấp 15 là Thiên Ngoại Thiên tầng 5, vẫn có tiến độ lên cấp 16. Chỉ dựng số mốc hữu hạn quanh cấp hiện tại.

**Khai thác** dùng lại `harvest_vein` và `claim_resonance`. Máy chủ xác nhận cấp, hoạt động tu luyện trong ngày và lượt đã dùng. Mỗi người chọn một mạch mỗi ngày trên từng máy chủ. Đủ 3 người khác nhau đã khai thác trên máy chủ thì mỗi người tham gia được nhận thêm 1 nguyên liệu đúng loại của mình một lần. Làm mới lúc 0 giờ Việt Nam. Nút bị khóa luôn ghi nguyên nhân.

## 4. Bí cảnh chung với Discord

1. Bổ sung truy vấn chỉ đọc trong `src/store/events.js` lấy các sự kiện `secretRealm` của đúng máy chủ còn hạn, sắp xếp theo giờ đóng. Trả số người, trạng thái ghi danh của người xem, NPC trợ lực, thời hạn và quỹ thưởng dự kiến.
2. Mở rộng `GET /api/activity/state` với `world.locations` và `world.secretRealms`. Giữ `world.veins` và các trường cũ để hai phiên bản giao diện cùng hoạt động. Dùng chung cách dựng dữ liệu cho bản thật và mẫu.
3. Cổng trên bản đồ và mục Bí cảnh cùng dẫn đến một danh sách. Khi có nhiều cổng, ưu tiên cổng sắp đóng và cho chọn cổng khác. Khi không có cổng, ghi **Chưa có bí cảnh đang mở**. Không tự đặt lịch đếm ngược đợt tiếp theo.
4. Gửi `join_secret_realm` qua `POST /api/activity/action` với `payload.eventId`. Đọc người chơi từ phiên Discord, kiểm tra quyền vào máy chủ và xác nhận đúng loại sự kiện, máy chủ, thời hạn. Dùng lại `joinEvent` và khóa chống ghi danh trùng. Trả về trạng thái mới. Không chấp nhận thông số thưởng do trình duyệt gửi lên.
5. Người được bot tự ghi danh hoặc đã vào qua Discord thấy **Đã tham gia**. Khi yêu cầu đang gửi, khóa nút. Xử lý rõ ba kết quả `ok`, `joined`, `gone`. Nếu mạng bị ngắt, tải lại trạng thái trước khi cho thử lại.
6. Đồng hồ dựa trên `now` của máy chủ và `expiresAt`. Chỉ cập nhật chữ mỗi giây. Giữ chu kỳ đồng bộ nền 30 giây, tải lại khi mở mục, trở về từ nền, sau hành động và khi hết giờ. Bỏ qua phản hồi cũ nếu có yêu cầu mới hơn.
7. Khi hết giờ, khóa nút, hiển thị **Đã đóng · Chờ kết quả** và liên kết tới tin bot nếu có. Chỉ `settleEvents` chốt thưởng. Giữ kết quả tại tin sự kiện Discord, cập nhật hồ sơ và túi sau đồng bộ. Bản đầu không lưu thêm lịch sử thưởng riêng.

## 5. Thứ tự triển khai và nghiệm thu

| Đợt | Công việc | Điều kiện hoàn thành |
|---|---|---|
| 1 · Dữ liệu | Chuẩn hóa kiểu TypeScript cho trạng thái mới, danh mục địa điểm, khóa hình và mốc thế giới. Dựng các mẫu cấp 1, 7, 15 và trên 15. | Mẫu và dữ liệu thật dùng chung cấu trúc. Mỗi linh mạch có đúng một địa điểm và mọi khóa hình hợp lệ. |
| 2 · Tu sĩ | Tách thanh điều hướng, phần hiển thị nhân vật, chi tiết vật phẩm và trạng thái thử đồ khỏi `cloudflare/client/app.ts`. Điều chỉnh `styles.css`. | Nhìn thấy toàn thân, thử và khôi phục được 9 ô. Thiếu một hình vẫn xem được. Không gửi yêu cầu ghi khi thử đồ. |
| 3 · Bản đồ | Dựng sáu cảnh, lớp điểm, tiến độ và hành động khai thác. | Cấp 7 có 3 mạch mở, 3 mạch khóa. Cấp 15 có đủ 6. Cấp 1 vẫn xem được cảnh. Đổi kích thước giữ đúng điểm đã chọn. |
| 4 · Bí cảnh | Nối truy vấn và thao tác với bot, xác thực phiên, đồng bộ hoạt động giữa Discord và Activity. | Hai người vào cùng sự kiện từ hai giao diện, mỗi người chỉ có một lượt ghi danh. Bot chốt một lần. |
| 5 · Kiểm thử | Chạy kiểm thử Node, kiểm tra kiểu, kiểm thử Worker và đóng gói. Thử trên trình duyệt và Discord ở máy chủ thử nghiệm. | Đạt các tình huống bên dưới trước khi phát hành. |

### Các tình huống cần kiểm tra

- Soát tranh ở tỷ lệ gốc và trong khung Discord hẹp. Kiểm tra tay, chuôi và vỏ kiếm, hướng gió trên áo, bóng chân, chi tiết lặp và nét thừa. Cùng một món phải nhận ra được ở cả biểu tượng, hình xem gần và lớp mặc trên người. Kiểm tra dấu tiếng Việt và độ rõ của số trên nền giấy.
- Kiểm tra khung 360 × 640, 768 × 432 và 1280 × 720, tên dài, chạm, bàn phím, giảm chuyển động, tải chậm và ảnh lỗi. Chi tiết không che nút đóng hoặc thao tác chính.
- Kiểm tra ô trống, món hỏng, vũ khí và phi kiếm khác mẫu, đổi hào quang, đồng bộ giữa lúc thử đồ, hết tiềm năng và chỉ số phụ đạt cấp cuối.
- Kiểm tra mốc trước và sau cấp 2, 4, 6, 8, 10 và 15, nhất là chuyển từ cấp 10 lên 11. Kiểm tra chưa tu luyện hôm nay, hai mạch khác nhau trong cùng ngày, 2 lên 3 người, nhận thưởng lần hai và qua nửa đêm.
- Kiểm tra không có cổng, nhiều cổng, tự ghi danh, nhấn đúp, tham gia đồng thời từ Discord, hết giờ đúng lúc bấm, sai máy chủ, sai loại sự kiện, hết phiên và mất kết nối. Mở bản mẫu chỉ thay đổi dữ liệu tạm.
- Kiểm tra lại túi, công pháp, chỉ số phụ, NPC, nhật ký, xếp hạng và kho hình. Chạy `npm test` tại thư mục gốc, sau đó `npm run typecheck`, `npm test` và `npm run build` trong `cloudflare/`.
