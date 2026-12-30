# Thiết kế: thể chất, linh căn, công pháp và kỹ năng

Trạng thái: **đã duyệt và đã code**. Một số con số được chỉnh lại sau khi mô phỏng bằng mã thật, số đang dùng nằm trong `src/catalog`.

## 1. Mục tiêu

1. Mọi người bắt đầu bằng **Phàm Thể**. Thể chất và linh căn tốt là thứ gặp được qua cơ duyên.
2. Thể chất có nhiều hướng: tốc đánh, chiến đấu, tu luyện, cơ duyên; và hợp với từng thuộc tính.
3. Mỗi lúc chỉ **chủ tu một công pháp**, đổi được. Công pháp và kỹ năng cùng lên cấp.
4. Kỹ năng tách khỏi công pháp, học được nhiều, nhưng phải **đúng thuộc tính** của công pháp đang tu.

Bốn phần nối với nhau bằng thuộc tính:

```
Linh căn (các hệ) ─┬─ quyết định công pháp nào hợp
                   │
Công pháp (1 hệ) ──┼─ mở ô kỹ năng, chỉ nhận kỹ năng cùng hệ hoặc vô hệ
                   │
Thể chất (1 hệ) ───┴─ cộng hưởng khi trùng hệ với linh căn và công pháp
```

### Khác với bản đang có

| Phần | Đang có | Bản mới |
|---|---|---|
| Thể chất lúc đầu | Bốc ngẫu nhiên 1 trong 6 | Phàm Thể cho tất cả |
| Nhận thể chất | Hoán Cốt Đan | Cơ duyên, được chọn giữ hay đổi |
| Tốc đánh | Không có, hai bên thay phiên | Chỉ số mới, nhanh hơn thì đánh nhiều hơn |
| Kỹ năng | Mỗi công pháp gắn cứng một chiêu | Học riêng, lắp tối đa 3 |
| Khắc hệ | +15% sát thương | +5% (lý do ở mục 6) |

## 2. Thể chất

Phẩm cấp: **Phàm → Linh → Thánh → Thần**.

| Hệ | Linh thể | Thánh thể |
|---|---|---|
| ⚙️ Kim | **Canh Kim Kiếm Thể**: công +4%, chí mạng +2% | **Thái Bạch Kiếm Thể**: công +8%, chí mạng +4% |
| 🌳 Mộc | **Thanh Mộc Linh Thể**: HP +5%, tu luyện +6% | **Trường Sinh Thể**: HP +10%, tu luyện +12% |
| 🌊 Thủy | **Huyền Thủy Linh Thể**: tu luyện +12%, thủ +3% | **Huyền Âm Thể**: tu luyện +22%, thủ +6% |
| 🔥 Hỏa | **Xích Viêm Linh Thể**: công +3%, tốc đánh +2% | **Thuần Dương Thể**: công +6%, tốc đánh +5% |
| 🪨 Thổ | **Hậu Thổ Linh Thể**: thủ +8%, HP +2% | **Đại Địa Bất Diệt Thể**: thủ +14%, HP +5% |
| Tốc đánh, vô hệ | **Phong Linh Thể**: tốc đánh +5% | **Lôi Đình Thể**: tốc đánh +10% |
| Tu luyện, vô hệ | **Ngộ Đạo Thể**: tu luyện +15% | **Tiên Thiên Đạo Thể**: tu luyện +28% |
| Cơ duyên, vô hệ | **Phúc Vận Thể**: khí vận +6 | **Thiên Vận Thể**: khí vận +12 |

**Thần thể**, chỉ có một: **Hỗn Độn Thể**. Hợp mọi hệ; +3% tốc đánh và công, +4% thủ và HP, +20% tu luyện, +6 khí vận.

Khí vận từ thể chất chỉ tính khi gặp và chia cơ duyên, không tính vào đột phá và chí mạng.

### Cộng hưởng

Thể chất có hệ được nhân theo số thứ trùng hệ với nó trong hai thứ: linh căn và công pháp.

| Trùng | Hệ số |
|---|---|
| Không thứ nào | ×0,7 |
| Một | ×1 |
| Cả hai | ×1,3 |

Thể chất vô hệ và Hỗn Độn Thể luôn là ×1.

## 3. Linh căn

Cập nhật sau khi dùng thử, thay cho cách bốc ngẫu nhiên ban đầu:

- Ai cũng bắt đầu bằng **Tứ linh căn sơ cấp**, 4 hệ ngẫu nhiên. Người chơi cũ cũng được đưa về mức này.
- Phẩm cấp tách khỏi số hệ: Sơ, Trung, Cao, Thiên cấp, nhân với tốc độ tu luyện.
- Có thể nâng phẩm cấp, bổ sung, đổi hoặc loại bỏ một hệ, chỉ nhờ cơ duyên hoặc phương thuốc. Không bán bằng linh thạch, nên Tẩy Tủy Đan cũng rời cửa hàng.
- Cơ duyên linh căn chọn một trong bốn thay đổi (nâng cấp và loại bỏ hiếm dần ở bậc cao), không động tới hệ của công pháp chủ tu.
- Phương thuốc học từ Linh Căn Cổ Phương, luyện bằng dị vật và Yêu Đan ở `/hoso`, mục Thể chất & linh căn. Số lượng nằm ở mục `settings` trong `src/catalog/linh-can.json`.

## 4. Cơ duyên nhận thể chất và linh căn

| Nguồn | Tỉ lệ |
|---|---|
| Mỗi lần gặp cơ duyên riêng khi chat hoặc voice | 4% |
| Mỗi người qua bí cảnh | 5% |
| Đột phá | 0–25% theo phẩm cấp (`fortune` ở canh-gioi.json) |

- Trúng thì một nửa là thể chất, một nửa là linh căn.
- Phẩm thể chất: Linh 80%, Thánh 18,5%, Thần 1,5%.
- **Bảo hiểm**: 30 lần cơ duyên riêng liên tiếp không trúng thì lần sau chắc chắn trúng.
- Ước tính với người nhắn 60 tin và voice 2 giờ mỗi ngày: khoảng 12 ngày một lần, trễ nhất khoảng 20 ngày.

**Luôn được chọn.** Bot gửi thông báo kèm nút **Dung hợp** và **Từ bỏ**, so sánh cũ và mới, tính cả cộng hưởng. Chỉ chủ nhân bấm được. Đề nghị giữ 24 giờ và xem lại được ở `/hoso`. Có đề nghị mới khi chưa chọn thì giữ cả hai, tối đa 3.

**Đan đổi**, để cửa hàng không thay thế cơ duyên:

- **Hoán Cốt Đan** đổi sang thể chất khác **cùng phẩm**. Phàm Thể không dùng được.
- **Tẩy Tủy Đan** đổi các hệ, **giữ bậc** linh căn. Hiện nay đan này đổi cả bậc.

## 5. Công pháp và kỹ năng

### Công pháp

- Giữ 20 công pháp hiện có (phẩm Hoàng, Huyền, Địa, Thiên) và tác dụng cộng thêm.
- Học được nhiều nhưng chỉ một công pháp là **chủ tu**: chỉ nó có tác dụng và tăng thuần thục.
- Đổi chủ tu chờ 6 giờ giữa hai lần. Mỗi công pháp giữ cấp riêng.
- Học công pháp mới cùng hệ thì được **kế thừa 50%** thuần thục của công pháp cao nhất trong hệ đó, để nâng phẩm không phải luyện lại từ đầu.
- Cấp chủ tu mở ô kỹ năng: cấp 1 có 1 ô, cấp 4 có 2 ô, cấp 8 có 3 ô.

### Kỹ năng

- Chỉ lắp được kỹ năng **cùng hệ với công pháp chủ tu**, hoặc vô hệ. Công pháp vô hệ chỉ dùng kỹ năng vô hệ.
- Bot nhớ bộ kỹ năng theo từng hệ, đổi công pháp thì tự đổi bộ.
- Kỹ năng đang lắp tăng thuần thục **cùng lúc** với công pháp. Tối đa cấp 5, không vượt quá nửa cấp công pháp (làm tròn lên). Mỗi cấp +5% hiệu quả.
- Trận đấu vẫn tự đánh: kỹ năng tự tung khi hồi xong, ô đầu được ưu tiên.

| Hệ | Phong cách | Chính (hồi 4 lượt) | Phụ (hồi 6) | Tuyệt kỹ (hồi 7) | Bị động |
|---|---|---|---|---|---|
| Kim | Xuyên thủ | Kim Quang Trảm | Vạn Kiếm Tề Phát | Kim Cang Phục Ma | Kiếm Tâm: chí mạng +2% |
| Mộc | Hồi máu | Vạn Đằng Triền | Khô Mộc Phùng Xuân | Thanh Đế Ấn | Sinh Cơ: HP +3% |
| Thủy | Làm chậm | Thủy Tiễn | Băng Phong Thiên Lý | Bắc Minh Thôn Hải | Nhu Thủy: thủ +5% |
| Hỏa | Thiêu đốt | Hỏa Cầu Thuật | Hỏa Long Phá | Cửu Dương Phần Thế | Nhiệt Huyết: tốc đánh +2% |
| Thổ | Khiên | Địa Thứ | Thái Sơn Áp Đỉnh | Thiên Băng Địa Liệt | Bàn Thạch: thủ +5% |
| Vô hệ | Sát thương thuần | Linh Khí Chưởng, Tụ Linh Chỉ | Hư Không Chỉ, Hỗn Nguyên Nhất Khí | Hồng Mông Khai Thiên | Tĩnh Tâm: HP +2% |

Số khởi điểm của kỹ năng chính, đã mô phỏng (mục 6):

| Hệ | Sát thương | Hiệu ứng |
|---|---|---|
| Kim | ×1,4 | Bỏ qua 40% thủ |
| Mộc | ×1,1 | Hồi 4% HP tối đa |
| Thủy | ×1,4 | Giảm 10% tốc đánh đối thủ trong 2 lượt |
| Hỏa | ×1,1 | Đốt 14% công mỗi lượt, 3 lượt |
| Thổ | ×1,1 | Khiên 4,5% HP tối đa |
| Vô hệ | ×1,6 | Không |

**Cách học:** học công pháp thì được kèm kỹ năng của nó (bảng tên trên lấy từ chiêu hiện có). Kỹ năng chính và bị động mua ở `/kynang`; kỹ năng phụ và tuyệt kỹ học từ **Ngọc Giản** rơi ở bí cảnh, săn Yêu Vương và cơ duyên. Ngọc Giản ưu tiên hệ của linh căn (70%). Học trùng thì thành thuần thục.

## 6. Chiến đấu và cân bằng

**Tốc đánh.** Mỗi người có 100 tốc đánh gốc. Mỗi đòn tốn `100 / tốc đánh` thời gian, ai tới lượt trước thì đánh trước. Hơn 10% tốc đánh thì đánh nhiều hơn khoảng 10% số đòn. Tổng tốc đánh cộng thêm tối đa +25%. Chiến lực dùng cho bí cảnh và chia thưởng phải tính cả tốc đánh.

**Hai điều mô phỏng cho thấy** (6.000 trận mỗi dòng, hai bên cùng cảnh giới):

1. Trận đấu hiện nay quá dễ đoán: hơn 8% công là thắng khoảng 90%. Đề xuất nới dao động sát thương từ ±15% lên **±50%**, khi đó còn 79%.
2. **Khắc hệ +15% đang có trong mã quá mạnh**: ngang chỉ số mà khắc hệ thì thắng khoảng 94%. Đề xuất hạ còn **+5%**, thắng 63% khi đã nới dao động.

Tỉ lệ thắng trước người Phàm Thể ngang chỉ số, dao động ±50%:

| Thể chất | Không cộng hưởng | Một | Cả hai |
|---|---|---|---|
| Canh Kim Kiếm Thể (Linh) | 64% | 69% | 73% |
| Hậu Thổ Linh Thể (Linh) | 60% | 65% | 70% |
| Thái Bạch Kiếm Thể (Thánh) | 76% | 82% | 88% |
| Trường Sinh Thể (Thánh) | 68% | 76% | 82% |
| Lôi Đình Thể (Thánh, vô hệ) | | 76% | |
| Hỗn Độn Thể (Thần) | | 82% | |

- Kỹ năng chính của các hệ đấu với nhau nằm trong khoảng 42–59%, chưa hệ nào áp đảo. Hệ Thủy hơi yếu khi đánh nhau vì đã mạnh nhất về tu luyện.
- Có 2 ô kỹ năng thắng người 1 ô 62%, 3 ô thắng 72%.
- Trường hợp chênh nhất: Thánh thể Kim đủ cộng hưởng, 3 kỹ năng và khắc hệ thắng 98% trước Phàm Thể chỉ có 1 kỹ năng. Nhưng Phàm Thể có 3 kỹ năng và hơn 10% công, thủ, HP thì hai bên gần ngang nhau (45% cho Thánh thể), nên chăm luyện vẫn bù được may mắn.

Mô phỏng dùng mô hình rút gọn, chưa gồm phụ, tuyệt kỹ riêng và bị động. Khi code xong phải chạy lại bằng mã thật và chỉnh lại sức mạnh yêu thú, vì dao động mới làm thay đổi tỉ lệ săn thắng.

## 7. Giao diện

| Lệnh | Nội dung |
|---|---|
| `/hoso` | Thêm thể chất, phẩm cấp, mức cộng hưởng, tốc đánh. Nút **Thể chất & linh căn** mở chi tiết và các đề nghị đang chờ |
| `/congphap` | Công pháp chủ tu, đổi, mua; ghi rõ hợp linh căn và cộng hưởng thể chất hay không |
| `/kynang` (mới) | Kỹ năng đã học, lắp vào từng ô, mua. Chỉ hiện hệ đang dùng được để không vượt 25 mục của Discord |

Trận PK hiện thêm hiệu ứng: thiêu đốt, khiên, hồi máu, làm chậm. Trợ lý AI được cập nhật luật mới.

## 8. Dữ liệu

| Thay đổi | Chi tiết |
|---|---|
| `cultivators.physique` | Đổi từ số sang chữ, mặc định `pham` |
| `cultivators.pity`, `technique_at` | Đếm bảo hiểm; thời điểm được đổi công pháp tiếp |
| Bảng `skills` | `guild_id, user_id, skill, exp` |
| Bảng `loadouts` | `guild_id, user_id, element, slot, skill` |
| Bảng `offers` | `id, guild_id, user_id, kind, value, expires_at` |

Bản đang có trong máy chưa deploy và hai file dữ liệu trong `data/` chưa có bảng tu luyện, nên sửa thẳng được mà không cần chuyển đổi thể chất cũ. Nếu bản hiện tại được deploy trước, phải thêm bước đưa mọi người về Phàm Thể. File nhập dữ liệu của Cloudflare cần thêm các cột và bảng này. Không tăng `DATA_VERSION`.

**Mã (đường dẫn lúc thiết kế, nay xem mục Cấu trúc mã nguồn trong README):** thêm `src/physiques.js`, `src/skills.js`, `src/features/skills.js`; sửa `combat.js`, `techniques.js`, `realms.js`, `cultivationStore.js`, `eventStore.js` và các file trong `features/`.

## 9. Thứ tự làm

1. **Chiến đấu**: tốc đánh, dao động, khắc hệ, hiệu ứng kỹ năng; cân lại yêu thú.
2. **Thể chất**: danh mục, Phàm Thể mặc định, cộng hưởng.
3. **Công pháp và kỹ năng**: chủ tu, kế thừa, ô kỹ năng, `/kynang`, Ngọc Giản.
4. **Cơ duyên**: đề nghị, bảo hiểm, linh căn, hai loại đan.
5. **AI, nhập dữ liệu Cloudflare, README, mô phỏng lại**.

**Kiểm tra bắt buộc:** ai cũng bắt đầu Phàm Thể; không lắp được kỹ năng sai hệ, kể cả sau khi đổi công pháp; đề nghị chỉ chủ nhân dùng được, đúng một lần, hết hạn thì thôi; bảo hiểm đúng lần thứ 30; tốc đánh cho đúng tỉ lệ số đòn; mọi cặp hệ thắng nhau trong khoảng 40–60%.

## 10. Cần bạn chốt

Nếu không có ý kiến, mình làm theo cột đề xuất.

| Câu hỏi | Đề xuất |
|---|---|
| Linh căn của người mới vẫn ngẫu nhiên, hay ai cũng bắt đầu bằng Ngũ linh căn? | Đã đổi: ai cũng bắt đầu bằng Tứ linh căn sơ cấp |
| Nhận thể chất mới thì thay cái cũ, hay sưu tầm rồi đổi qua lại? | Thay cái cũ |
| Đổi công pháp chờ bao lâu? | 6 giờ |

## Lịch luyện và trang bị

Thay cho săn yêu bằng bùa (`/sanyeu`). Lịch luyện tự diễn ra ngẫu nhiên khi hoạt động, lệnh `/lichluyen` đã bỏ. Luật và các con số nằm ở mục **Lịch luyện** và **Trang bị** trong `README.md`.
