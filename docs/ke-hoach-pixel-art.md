# Tiên Lộ · Kế hoạch chuyển sang pixel art

**Trạng thái** — Đã triển khai cục bộ 80 PNG pixel art tiên hiệp 16-bit. Bộ mới giữ bố cục, chữ tiếng Việt và cách chơi của Discord Activity. Các kích thước và tọa độ dưới đây là quy cách dùng khi cập nhật hình.

## 1. Làm mẫu ở màn Tu sĩ

Dựng một cảnh có thể thử đồ ngay trong chế độ Xem trước. Tu sĩ tóc búi, dây buộc đỏ, áo chàm đứng dưới tán tùng. Màu giấy ngà `#F7ECDD` giúp tách dáng người khỏi núi xa. Dùng mực `#24231F` cho đường viền, chàm `#4A5962` cho phần tối của áo, ngọc `#205C4B` cho linh khí và son `#A43421` cho tua kiếm. Mỗi chất liệu dùng 3–4 mức sáng. Giữ vùng sau mặt và tay ít chi tiết.

- Vẽ lại trên lưới 128 × 192 px. Thử ba trạng thái gồm tay không, áo chàm với kiếm đeo hông, áo viền son với phi kiếm. Chồng thêm hào quang Thủy để kiểm tra độ rõ trên nền sáng.
- Ảnh thân hiện có sẵn kiếm. Tách cả chuôi lẫn vỏ ra khỏi lớp thân, vẽ lại bàn tay và nếp áo bị che. Khi tháo kiếm phải thấy tay áo liền nét. Khi đeo kiếm, ngón tay phải nằm đúng trên chuôi.
- Vẽ hai biểu tượng ở kích thước thật. Kiếm thường có vỏ và tua đỏ, phi kiếm có lưỡi trần và vệt khí. Cả hai phải nhận ra được khi thu nhỏ và khi bỏ màu.
- So sánh màn Tu sĩ cũ và mới ở 390 × 844 và 1280 × 720. Chỉ nhân rộng sau khi kiểm tra khuôn mặt, đường viền, tay cầm kiếm và hai biểu tượng ngay trong giao diện.

## 2. Hoàn thiện 80 ảnh

Đã đối chiếu 80 đường dẫn riêng biệt trong `ASSET_MANIFEST` với 77 WebP và 3 SVG trong `cloudflare/public/assets/ink/`. Giữ các khóa hiện có. Xuất PNG không mất dữ liệu vào `cloudflare/public/assets/pixel/` và giữ nguyên bộ gốc để đối chiếu.

| Nhóm | Số ảnh | Kích thước (px) | Quy cách |
|---|---:|---|---|
| `layers`, `alt` | 19 | 128 × 192 | Một thân, 9 ô, mỗi ô 2 kiểu. Giữ cùng gốc tọa độ và phần trong suốt quanh từng lớp. |
| `gear`, `variant` | 11 | 32 × 32 | Vẽ 9 ô đồ cùng biến thể phi kiếm và giày. Phân biệt hình dáng trước khi tô màu. |
| `elements`, `veins`, `realms`, `races` | 21 | 32 × 32 | Vẽ 6 hệ gồm vô hệ, 6 linh mạch, 4 nhóm cảnh giới và 5 chủng tộc. Kiểm tra cả ở ô kỹ năng 22 px. |
| `ui` | 11 | 32 × 32, riêng cổng 96 × 64 | Giữ hình dễ đọc trên thanh điều hướng. Chừa khoảng cho đồng hồ bí cảnh. |
| `art` | 3 | 480 × 320, 480 × 270, 64 × 64 | Bản đồ 3:2, nền tu sĩ 16:9 và vân giấy lặp liền mạch. |
| `scenes`, `thumbs` | 12 | 384 × 168 và 192 × 84 | Vẽ 6 cảnh và tinh chỉnh 6 bản nhỏ. Giữ điểm nhấn trong vùng không bị cắt trên thẻ địa điểm. |
| `brush` | 3 | 96 × 96, 150 × 32, 24 × 32 | Vẽ vòng hào quang kiêm dấu chọn, vệt nền nút và triện. |

Ghép từ sau ra trước theo thứ tự hiện tại. Sau hào quang và thân là phi kiếm, áo, giày, đai, vũ khí, mũ, túi, ngọc và nhẫn. Căn hai bộ theo cùng vị trí búi tóc, vai, tay, thắt lưng và gót chân. Xuất từng lớp trên cả khung, không cắt sát từng món. Tô lại cụm điểm ảnh ở tóc, mép vải và lưỡi kiếm để tránh viền nhòe khi phóng lớn.

## 3. Giữ đúng sáu địa danh trên bản đồ

Dùng tọa độ phần trăm từ `src/catalog/dia-diem.json` làm chuẩn. Cột điểm vẽ chỉ để căn tranh trên lưới 480 × 320, làm tròn tới pixel gần nhất. Giao diện vẫn đặt nút theo phần trăm trên toàn ảnh.

| Thắng cảnh | Tâm nút X, Y | Điểm vẽ X, Y | Dấu hiệu nhận diện |
|---|---|---|---|
| Cầu Vân Hải | 19%, 65% | 91, 208 | Cầu đá cong, tán phong đỏ và thác |
| Động Băng Nguyệt | 22%, 36% | 106, 115 | Cửa động xanh ngọc, tinh thể băng |
| Mắt biển Triều Sinh | 57%, 80% | 274, 256 | Vòng xoáy lớn và một cánh buồm |
| Lầu Vọng Tiên | 49%, 15% | 235, 48 | Đảo nổi, thác thẳng và hạc trắng |
| Đài Vấn Đạo | 84%, 22% | 403, 70 | Đài đá tròn, tùng nghiêng, mặt trời son |
| Khe nứt Tinh Hà | 86%, 54% | 413, 173 | Vực sao chàm tím giữa cột đá vỡ |

Chừa góc trên trái cho cấp thế giới và khoảng trống giữa bản đồ cho cổng bí cảnh. Vẽ cổng, trạng thái khóa và tên địa điểm ở lớp giao diện riêng để chúng thay đổi theo dữ liệu máy chủ.

## 4. Tích hợp và kiểm tra

1. **Nối ảnh mới.** Cập nhật `src/features/activity.js` để bản mẫu và bản Discord dùng chung đường dẫn. Đổi cả favicon và ảnh chờ trong `cloudflare/index.html`, các nền và mặt nạ trong `cloudflare/client/styles.css`. Giữ nguyên dữ liệu người chơi và các lệnh bot.
2. **Giữ nét khi đổi kích thước.** Dùng `image-rendering: pixelated` cho ảnh game. Toàn bộ lớp nhân vật dùng chung kích thước và vị trí hiển thị. Ưu tiên bội số nguyên khi đủ chỗ. Thay hiệu ứng phóng biểu tượng khi rê chuột bằng đổi viền. Cho phi kiếm dịch từng pixel và kiểm tra vòng hào quang ở các góc xoay để tránh nhòe.
3. **Xử lý ảnh lỗi.** Trong `cloudflare/client/app.ts`, nhận diện thân bằng vai trò của ảnh thay vì chuỗi `base.webp`. Nếu thiếu biến thể, dùng lớp chuẩn. Nếu thiếu thân, hiển thị biểu tượng tu sĩ và ẩn các lớp đồ rời. Chặn vòng lặp khi ảnh dự phòng cũng lỗi.
4. **Kiểm tra tự động.** Mở rộng `test/activity-ui.test.js` để kiểm tra đủ khóa, tệp PNG hợp lệ, kích thước, độ trong suốt và hai bộ đủ 9 ô. Chạy `npm test` ở gốc, sau đó `npm run typecheck`, `npm test` và `npm run build` trong `cloudflare/`.
5. **Kiểm tra trên màn hình.** Xem cả 5 tab, Kho asset và màn chờ ở hai kích thước mẫu cùng một cửa sổ ngang hẹp. Thử ô trống, từng kiểu đồ, phối hai bộ, Khôi phục, 6 màu hào quang, tự động và tắt. Kiểm tra cả khi giảm chuyển động. Ở cấp 1, 7, 15 và 16, thử mở từng thắng cảnh, xem điều kiện khai thác và mở bí cảnh. Xác nhận các thao tác thử đồ giữ nguyên chiến lực và túi.

**Điều kiện chuyển sang bộ mới** — Cả 80 ảnh tải được trong Kho asset, không còn yêu cầu ảnh thủy mặc khi chạy bình thường, trang bị khớp thân trên cả hai cỡ màn hình và 6 điểm bấm mở đúng cảnh. Nếu có lỗi, khôi phục đồng thời đường dẫn trong danh sách ảnh, HTML và CSS. Giữ nguyên logo bot, ảnh đại diện Discord và các tài nguyên ngoài bộ ảnh của Activity.
