# Tiên Lộ · Kế hoạch chuyển đổi sang Pixel Art Farming RPG Tu Tiên

**Trạng thái:** Đã hoàn tất toàn bộ **Giai đoạn 0 → 5** (118 PNG/APNG 32 màu ấm áp, font VT323 tiếng Việt, kho đồ + trang bị tương tác đầy đủ API & kiểm thử, bản đồ/thắng cảnh/nền 32 màu, âm thanh Web Audio API và cập nhật README).  
**Phạm vi thay thế:** Tài liệu này thay thế hướng mỹ thuật thủy mặc trong `docs/ke-hoach-discord-activity.md` và mở rộng quy cách ảnh trong `docs/ke-hoach-pixel-art.md` sang phong cách pixel art ấm áp kiểu farming RPG (lấy cảm hứng tinh thần ấm áp, gần gũi như Stardew Valley, nhưng giữ 100% chủ đề tu tiên và tự tạo toàn bộ tài nguyên gốc).

---

## 1. Kết quả khảo sát hiện trạng mã nguồn

### 1.1. Kiến trúc đang chạy (Cloudflare + Node)
- **Giao diện client (`cloudflare/index.html`, `cloudflare/client/`):**
  - Đang dùng thuần TypeScript + CSS (`app.ts`, `game.ts`, `details.ts`, `discord.ts`, `styles.css`), đóng gói bằng Vite (`@cloudflare/vite-plugin`), không dùng game engine ngoài.
  - Đang tải font `Noto Serif` và `Playfair Display` từ Google Fonts (không phải font pixel, lại phụ thuộc mạng ngoài/CSP Discord).
  - Giao diện hiện tại theo phong cách sơn mài tối (Bát Hoang), bố cục overworld + 6 nút tròn góc dưới phải + cụm nhân vật góc dưới trái + `<dialog id="sheet">` mở từng mục. Chưa có Hotbar 5 mục cố định ở cạnh dưới và chưa có phím tắt `1–5`.
  - Màn **Trang bị** (`charGear`) và **Túi đồ** (`charBag`) hiện chỉ **đọc** (chưa có lưới ô vuông, chưa có bộ lọc/sắp xếp, chưa kéo thả, chưa có tooltip so sánh chỉ số, chưa có hành động mặc/tháo/dùng/nâng cấp/sửa/bán/vứt ngay trong Activity; vẫn nhắc người chơi dùng `/trangbi` hoặc `/tuido`).
  - Tính năng **Thử ngoại hình** từng được mô tả trong `README.md` nhưng bản `game.ts`/`details.ts` hiện tại chưa có trạng thái thử đồ tạm (`previewOverrides`) tách biệt với đồ thật.
- **Lớp nghiệp vụ & API dùng chung (`src/features/activity.js`):**
  - `snapshot()` trả về dữ liệu người chơi, 9 ô trang bị đang mặc (`equipmentSlots`), túi đồ (`bag.items` đang cắt `.slice(0, 40)` và **chưa trả về danh sách trang bị chưa mặc `loose`** từ `store.gear()`).
  - `act()` hiện chỉ hỗ trợ **4 hành động**: `join_secret_realm`, `raise_stat`, `harvest_vein`, `claim_resonance`.
- **Cổng HTTP:**
  - Bản Cloudflare (`cloudflare/src/activity.ts` + `cloudflare/src/index.ts`): xác thực OAuth2 + session token HMAC-SHA256; `POST /api/activity/action` hiện chỉ lọc 3 khóa payload `["eventId", "stat", "item"]`.
  - Bản Node (`src/node/activity-server.js`): phục vụ tệp tĩnh từ bản build `cloudflare/` và nối thẳng `createActivity({ store })`. Bảng `MIME` hiện chưa có `.woff2` (cần bổ sung ở Giai đoạn 1 khi đóng gói font pixel).
- **Luật chơi & Store trong `src/`:**
  - Trang bị (`src/rules/gear.js`, `src/store/gear.js`, `src/features/gear.js`): 9 ô mặc (`vu_khi`, `phi_kiem`, `ao`, `mu`, `giay`, `dai`, `ngoc`, `nhan`, `tui`) + 1 ô phụ `dan` (Đan dụ yêu). Có sẵn các hàm giao dịch nguyên tử: `gear`, `wearGear`, `takeOff`, `loadLure`, `upgradeGear`, `upgradeSlot`, `repairGear`, `sellGear`, `buyGear` (và hàm nội bộ `discard`).
  - Túi đồ & vật phẩm (`src/rules/items.js`, `src/store/cultivation/bag.js`, `src/store/cultivation/items.js`, `src/features/shop.js`): có sẵn `bag`, `useItem`, `sellAll`, `discardAll`, `clearBag`, `mergeCore`.
  - Luyện khí (`src/features/forge.js`, `src/store/forge.js`): có kho khoáng thạch 4 phẩm chất và phân giải trang bị thừa (`salvage`).
  - Địa điểm (`src/catalog/dia-diem.json`): 6 địa danh với tọa độ phần trăm cố định khớp `WORLD_VEINS`.
- **Tài nguyên hiện có & kiểm thử:**
  - `cloudflare/public/assets/pixel/` đang có **84 tệp PNG** (nhiều tệp dạng APNG có `acTL`), được đối chiếu tự động trong `test/activity-ui.test.js`.
  - Bộ test hiện có: `npm test` ở gốc (`test/*.test.js`), `npm run typecheck`, `npm test`, `npm run build` trong `cloudflare/` (`cloudflare/test/bot.test.ts`).

### 1.2. Ràng buộc kỹ thuật & Đề xuất thư viện
- **Không thêm game engine hay thư viện JS bên ngoài.** Toàn bộ giao diện tiếp tục dùng TypeScript + CSS thuần, HTML5 Drag & Drop kết hợp Pointer Events (hỗ trợ cả chuột lẫn chạm), và **Web Audio API** (tự tổng hợp âm thanh click/UI, không cần file âm thanh bên thứ ba).
- **Font pixel tiếng Việt (giấy phép mở, tự đóng gói trong repo):**
  - Đóng gói **VT323** (giấy phép **SIL OFL 1.1**, hỗ trợ đầy đủ 3 subset `latin`, `latin-ext`, `vietnamese`) dưới dạng `.woff2` trong `cloudflare/public/fonts/` kèm tệp `OFL.txt`.
  - Tăng cỡ chữ hợp lý cho VT323 (vì VT323 có nét cao và hẹp: dùng cỡ `16px–20px` cho nội dung/nhãn và `22px–28px` cho tiêu đề/số liệu HUD) kèm `font-smooth: never; -webkit-font-smoothing: none`. Loại bỏ hoàn toàn `<link>` Google Fonts khỏi `cloudflare/index.html` để tuân thủ CSP của Discord Activity và chạy offline trên Node.
- **Giữ nguyên 100% luật chơi, schema SQLite và lệnh Discord bot.** Không đụng `.env`, không sửa dữ liệu thật, không `git commit`/`push`/deploy.

---

## 2. Định hướng mỹ thuật & Quy chuẩn Pixel Art

### 2.1. Bảng màu chung 32 màu (Ấm áp · Gỗ · Giấy da · Xanh lá · Ngọc · Vàng ấm)
Nguyên tắc: viền đậm nhất quán (`#261712` / `#3B241A`), nguồn sáng cố định từ **trên trái (top-left)**, độ tương phản rõ giữa chữ tối trên nền giấy da ấm và chữ sáng trên thanh gỗ đậm.

| Nhóm | Vai trò | Mã màu (Hex) |
|---|---|---|
| **Viền & Gỗ đậm** (6) | Viền sprite, khung gỗ 9-slice, bóng đổ | `#1E120E`, `#2E1C14`, `#4A2D1E`, `#6B4229`, `#8C5835`, `#B07447` |
| **Giấy da & Kem ấm** (5) | Nền bảng, ô túi, thẻ thông tin, chữ sáng | `#FFF6E3`, `#F4E4C1`, `#E4CCA0`, `#CFAF7C`, `#AE8B5B` |
| **Xanh lá & Cỏ núi** (5) | Tán tùng, đồng cỏ, mái hiên, trạng thái tích cực | `#1D3B26`, `#2E5E36`, `#4A8746`, `#73B354`, `#A7D674` |
| **Xanh ngọc & Linh khí** (5) | Thanh linh khí, suối nước, linh mạch, nút chính | `#163B3A`, `#21615B`, `#318C7E`, `#55BAA4`, `#93E0C8` |
| **Vàng ấm & Hổ phách** (4) | Linh thạch, tinh lực, viền chọn, Thiên phẩm | `#7A4A12`, `#B8761E`, `#E5A93B`, `#FBE07A` |
| **Son & Cảnh báo** (3) | Dấu triện, nút nguy hiểm, đồ hỏng, debuff | `#5C1D1B`, `#A83228`, `#E05A47` |
| **Đá & Phẩm cấp phụ** (4) | Đá núi, trạng thái khóa, Huyền/Địa phẩm | `#49464E`, `#787482`, `#5A6DB8`, `#8B56A8` |

*Quy ước viền 5 phẩm cấp trang bị (khớp `GEAR_GRADES` 0–4):*
- Phẩm 0 (**Phàm phẩm**): `#787482` (xám đá)
- Phẩm 1 (**Hoàng phẩm**): `#4A8746` / `#B8761E` (vàng đất ấm `#C98B2B`)
- Phẩm 2 (**Huyền phẩm**): `#5A6DB8` (lam huyền)
- Phẩm 3 (**Địa phẩm**): `#8B56A8` (tím địa)
- Phẩm 4 (**Thiên phẩm**): `#E5A93B` + ánh sáng `#FBE07A` (vàng kim)

### 2.2. Tỉ lệ pixel, phóng nguyên & Khung 9-slice
- **Một mật độ pixel thống nhất:**
  - Biểu tượng (trang bị, vật phẩm, hệ, linh mạch, UI): gốc `32×32 px`, hiển thị ở `32px` (×1) hoặc `64px` (×2).
  - Lớp nhân vật: giữ đúng `128×192 px` cho cả thân (`base`) và 9×2 lớp trang bị, cùng điểm neo (tâm ngang `x = 64`, gót chân `y = 176`, búi tóc `y = 42`, vai `y = 74`, tay cầm kiếm `x = 40, y = 114`, thắt lưng `y = 116`). Hiển thị ở bội số nguyên `1×` (`128×192`) trên màn hẹp `360×640` và `2×` (`256×384`) trên màn rộng `1280×720`.
  - Bản đồ: `480×320 px` (tỉ lệ 3:2), thắng cảnh `384×168 px`, ảnh thu nhỏ `192×84 px`.
- **Hiển thị sắc nét:** Áp dụng `image-rendering: pixelated` cho mọi `<img>` pixel art, khung 9-slice và nền pixel; không dùng `transform: scale()` lẻ làm méo lưới điểm ảnh.
- **Khung gỗ / giấy da 9-slice:** Dùng `border-image` với lát cắt chuẩn pixel (`12px` trên ảnh `48×48`), phân biệt rõ 3 lớp thị giác: khung gỗ ngoài, nền giấy da trong, và ô vuông lõm cho lưới hành trang / trang bị.

---

## 3. Thiết kế Giao diện, HUD, Hotbar và Kho đồ

### 3.1. HUD cố định trên cùng
Hiển thị gọn, dễ đọc ở cả `360×640`, `768×432`, `1280×720`:
- **Linh thạch** (biểu tượng ngọc + số định dạng `vi-VN`).
- **Tinh lực** (thanh vàng ấm `now/max`).
- **Cấp thế giới** (huy hiệu cấp + năm tu tiên, bấm để mở Tiến độ thế giới).
- **Linh khí** (thanh xanh ngọc `%` hoặc `Viên mãn` + cảnh giới/tầng hiện tại).
- **Cụm tiện ích nhỏ góc phải:** nút Bật/Tắt âm thanh click, nút Đồng bộ, nút Cài đặt (bật/tắt giảm chuyển động), và nhãn **Xem trước** (có nút đổi cấp mẫu 1 / 7 / 15 / 16 khi ở chế độ demo).

### 3.2. Hệ thống nút 4 trạng thái & Âm thanh
Mọi nút tương tác chuẩn hóa 4 trạng thái thị giác rõ ràng:
1. **Thường (`normal`):** khung gỗ/ngọc nổi nhẹ, viền sáng trên trái.
2. **Hover (`:hover`):** sáng hơn 1 bậc màu trong bảng 32 màu, viền vàng ấm.
3. **Nhấn (`:active`):** dịch nội dung xuống `2px`, bóng đáy thu lại như nhấn nút gỗ thật.
4. **Khóa (`:disabled`):** chuyển tông xám đá, có biểu tượng ổ khóa nhỏ và **luôn hiển thị lý do khóa** (dòng ghi chú bên dưới nút hoặc tooltip khi rê chuột/chạm).

Âm thanh UI tạo bằng **Web Audio API** (tiếng gỗ gõ khi bấm nút, tiếng chuyển tab, tiếng trang bị/mở túi, tiếng xác nhận/lỗi), có công tắc tắt/bật lưu ở `localStorage` (`xianxia-sound`).

### 3.3. Hotbar dưới màn hình & Phím tắt
Thanh gỗ 5 ô căn giữa cạnh dưới màn hình (tương thích cảm ứng tối thiểu `44×44px` trên di động):

| Phím | Mục | Biểu tượng | Nội dung chính |
|---|---|---|---|
| `1` | **Tu sĩ** | `ui/profile.png` | Nhân vật `128×192` ở giữa, **9 ô trang bị bao quanh** (5 trái, 4 phải), chế độ **Thử ngoại hình** tách biệt với **Mặc**, bảng chỉ số chiến đấu & cộng điểm tiềm năng, công pháp/kỹ năng/thần thông. |
| `2` | **Hành trang** | `ui/loadout.png` | Lưới ô vuông kho đồ (gồm cả **trang bị chưa mặc** và **vật phẩm/đan dược**), thanh sức chứa `used/capacity`, lọc & sắp xếp, tooltip so sánh chỉ số, kéo thả vào 9 ô trang bị hoặc chạm để mở bảng hành động. |
| `3` | **Bản đồ** | `ui/world.png` | Bản đồ pixel 6 địa danh theo `src/catalog/dia-diem.json`, ngắm thắng cảnh, khai thác linh mạch, nhận cộng hưởng, cổng bí cảnh nổi trên bản đồ. |
| `4` | **Bí cảnh** | `ui/secret.png` | Danh sách cổng bí cảnh đang mở của máy chủ, đồng hồ đếm ngược, nút tiến vào chung lượt với bot Discord. |
| `5` | **Thiên Đạo** | `ui/social.png` | Nhật ký Thiên Đạo (Toàn giới / Cá nhân), danh sách NPC đạo hữu, bảng xếp hạng Cảnh giới & Linh thạch. |
| `Esc` | Đóng bảng | — | Đóng hộp xác nhận → đóng tooltip/panel chi tiết → đóng bảng đang mở. Tự bỏ qua khi người dùng đang gõ trong ô tìm kiếm. |

### 3.4. Kho đồ & Trang bị tương tác trực tiếp
- **Lưới ô vuông kho đồ:**
  - Mỗi ô hiển thị biểu tượng `32×32`, **viền màu theo phẩm** (0–4 với trang bị; phẩm 1–9 quy về 5 nhóm màu với đan; 4 phẩm chất với khoáng), góc dưới phải hiện số lượng (`×5`) hoặc cấp nâng (`+5`), góc trên trái hiện dấu `!` đỏ nếu độ bền `0` (hỏng) hoặc biểu tượng khóa nếu chưa đủ cảnh giới mặc.
  - Thanh sức chứa `used / capacity` (cảnh báo màu son khi gần đầy hoặc đầy), kèm số `Huyền Thiết` hiện có để người chơi biết đủ nâng cấp hay không.
  - **Lọc:** Tất cả · Trang bị · Đan dược · Nguyên liệu · Đặc biệt (kèm ô tìm theo tên không dấu/có dấu).
  - **Sắp xếp:** Theo phẩm giảm dần · Theo loại/ô · Theo số lượng · Theo tên A–Z.
- **9 ô trang bị quanh nhân vật (mặc vào đổi hình ngay):**
  - Trái (5 ô): `Mũ`, `Áo`, `Đai lưng`, `Giày`, `Vũ khí`.
  - Phải (4 ô): `Phi Kiếm`, `Ngọc bội`, `Nhẫn trữ vật`, `Túi trữ vật`.
  - Kèm 1 ô phụ nhỏ phía dưới: `Đan dụ yêu` (`lureSlot`) để xem/lắp/tháo đúng luật `/trangbi`.
  - **Kéo thả & Chạm:**
    - Desktop: kéo trang bị từ lưới Hành trang thả vào đúng ô trang bị để **Mặc** (hoặc kéo từ ô trang bị thả ra lưới Hành trang để **Tháo**). Ô đích sáng viền xanh ngọc nếu hợp lệ, đỏ kèm lý do nếu sai ô/thiếu cảnh giới.
    - Mobile & bàn phím: chạm/chọn một ô bất kỳ để mở thẻ chi tiết + dãy nút hành động rõ ràng.
- **Tooltip so sánh chỉ số:**
  - Khi rê chuột hoặc chọn một trang bị chưa mặc trong Hành trang, hiển thị song song chỉ số của món đang chọn với món **đang mặc ở cùng ô** (tính bằng đúng `pieceBonus` / `pieceCapacity` trên server): số tăng tô xanh lá (`+12% Công`), số giảm tô son (`-2% Thủ`), kèm yêu cầu cảnh giới, độ bền, linh tính, chỉ số ẩn.
  - Với đan dược: hiển thị tác dụng thực tế theo cảnh giới hiện tại (`pillFor`), ghi chú khoảng phẩm hấp thu trọn vẹn (`pillRange`).
- **Tách biệt hoàn toàn "Thử ngoại hình" và "Mặc":**
  - Nút **Mặc** gửi API `wear_gear` lên server (thay đổi dữ liệu thật).
  - Nút **Thử ngoại hình** chỉ đổi lớp hiển thị tạm trên client (`previewOverrides`), hiện dải thông báo `"Đang thử ngoại hình (không đổi chỉ số)"` cùng nút **Khôi phục**. Không bao giờ gửi request ghi.
- **Bảng hành động & Xác nhận / Khóa theo luật bot:**

| Hành động | Áp dụng cho | Xác nhận? | Điều kiện khóa (hiển thị lý do rõ) |
|---|---|---|---|
| **Mặc** (`wear_gear`) | Trang bị chưa mặc | Không | Chưa đủ cảnh giới (`Cần <Cảnh giới>`); đổi đồ làm túi quá tải. |
| **Tháo** (`take_off_gear`) | Trang bị đang mặc / Ô đan | Không | Túi không đủ sức chứa (`Túi đầy, cần giải phóng <n> ô`). |
| **Dùng đan** (`use_item`) | Vật phẩm có `use` | Không | Không phải vật phẩm dùng tay (`Tự dùng khi đột phá/trong trận`); hết lượt ngày (`5 đan linh khí` / `3 Hồi Lực Đan`); tinh lực đã đầy; không có trạng thái xấu; đã có buff/trận pháp/đan chiến đấu cao hơn; chưa đủ cảnh giới đan ngộ tính hoặc đạt giới hạn cả đời; chưa tu công pháp đặc biệt (với Yêu Đan). |
| **Lắp đan dụ yêu** (`load_lure`) | Đan dụ yêu trong túi | Không | Ô đan đã đầy hoặc túi không đủ chỗ đổi loại đan. |
| **Nâng cấp món** (`upgrade_gear`) | Trang bị đang mặc | Không | Trang bị chưa mặc (`Cần mặc trang bị trước khi nâng cấp`); đã đạt cấp tối đa `+10`; thiếu linh thạch; thiếu Huyền Thiết. |
| **Nâng cấp ô** (`upgrade_slot`) | 9 ô + ô đan | Không | Đã đạt cấp tối đa `10`; thiếu linh thạch; thiếu Huyền Thiết. |
| **Sửa** (`repair_gear`) | Bộ trang bị đang mặc | Không | Mọi trang bị đang mặc còn nguyên vẹn (`Độ bền đã đầy`); thiếu linh thạch; món chưa mặc (`Cần mặc để sửa cùng bộ đang mặc`). |
| **Bán** (`sell_gear` / `sell_item`) | Trang bị chưa mặc / Vật phẩm có `sell` | **Có** (hiện giá thu mua) | Trang bị đang mặc (`Cần tháo trước khi bán`); vật phẩm không có giá thu mua (`Vật phẩm này không thể bán`). |
| **Vứt** (`discard_item`) | Vật phẩm trong túi (vứt hết 1 loại như `/tuido`) | **Có** (cảnh báo mất vĩnh viễn) | Trang bị đang mặc (`Cần tháo trước khi xử lý`); trang bị chưa mặc (**khóa nút Vứt**, lý do: `Trang bị chỉ có thể bán hoặc phân giải ở /luyenkhi`). |

---

## 4. Thiết kế API mới & Bảo mật phía Server

### 4.1. Mở rộng `snapshot()` trong `src/features/activity.js`
Giữ toàn bộ trường cũ để không phá vỡ test hiện hành, bổ sung:
- `cultivator.looseGear`: mảng trang bị chưa mặc đầy đủ thông tin (`id`, `slot`, `name`, `grade`, `gradeName`, `level`, `durability`, `maxDurability`, `broken`, `bonuses`, `capacityBonus`, `size`, `realmNeed`, `canWear`, `wearBlockReason`, `sellPrice`, `icon`, `isAlt`, `model`, `flying`, `unique`, `spiritLevel`, `hiddenStat`).
- `cultivator.equipmentSlots[*]`: bổ sung `equipped.id`, `equipped.capacityBonus`, `equipped.repairCost`, `equipped.upgradeCost`, `slotUpgradeCost`, `canUpgradeGear` + `upgradeGearReason`, `canUpgradeSlot` + `upgradeSlotReason`, `canTakeOff` + `takeOffReason`.
- `cultivator.lureSlot`: trạng thái ô đan dụ yêu (`item`, `label`, `count`, `capacity`, `slotLevel`, `slotUpgradeCost`).
- `cultivator.bag`: bổ sung `ore` (số Huyền Thiết), `repairAllCost`, `pillRange` (`{ low, high }`), bỏ giới hạn cắt 40 món ở `items`, thêm cho từng item: `category`, `icon`, `usable`, `useBlockReason`, `sellPrice`, `canSell`, `canDiscard`, `isSpecial`, `purity`, `absorbNote`.

### 4.2. Danh sách Action mới trên `POST /api/activity/action`
Mở rộng `act()` trong `src/features/activity.js`, `ActivityPayload` trong `cloudflare/src/activity.ts` và `src/node/activity-server.js`:

| Action | Payload | Hàm `store` dùng lại | Kiểm tra server |
|---|---|---|---|
| `wear_gear` | `{ gearId, requestId }` | `store.wearGear(g, u, gearId)` | `gearId` nguyên dương, đúng chủ, chưa mặc, đủ cảnh giới, đủ sức chứa. |
| `take_off_gear` | `{ slot, requestId }` | `store.takeOff(g, u, slot)` | `slot` thuộc `ALL_SLOTS`, đang mặc đồ, túi đủ chỗ. |
| `load_lure` | `{ item, requestId }` | `store.loadLure(g, u, item)` | `item` thuộc `LURES`, có trong túi, ô chưa đầy / đổi được. |
| `use_item` | `{ item, requestId }` | `store.useItem(g, u, item, now)` | `isItem(item)`, còn số lượng, mọi luật giới hạn ngày/buff/cảnh giới. |
| `upgrade_gear` | `{ slot, requestId }` | `store.upgradeGear(g, u, slot)` | `slot` hợp lệ, đang mặc, `< maxLevel`, đủ linh thạch & Huyền Thiết. |
| `upgrade_slot` | `{ slot, requestId }` | `store.upgradeSlot(g, u, slot)` | `slot` thuộc `ALL_SLOTS`, `< maxLevel`, đủ linh thạch & Huyền Thiết. |
| `repair_gear` | `{ requestId }` | `store.repairGear(g, u)` | Có món bị mòn, đủ linh thạch. |
| `sell_gear` | `{ gearId, requestId }` | `store.sellGear(g, u, gearId)` | `gearId` nguyên dương, đúng chủ, **chưa mặc**. |
| `sell_item` | `{ item, requestId }` | `store.sellAll(g, u, item)` | `isItem(item)`, `ITEMS[item].sell > 0`, còn số lượng. |
| `discard_item` | `{ item, requestId }` | `store.discardAll(g, u, item)` | `isItem(item)`, còn số lượng. |

### 4.3. Cơ chế chống bấm đúp & toàn vẹn dữ liệu
1. **Giao dịch SQLite nguyên tử:** mọi thao tác ghi đều chạy trong `transaction()` của `store`, kiểm tra `points >= cost` và `count >= need` trực tiếp trong câu `UPDATE`.
2. **Idempotency theo `requestId` & khóa nút client:** Client khóa nút ngay khi đang gửi (`v.busy = true`) và **dùng lại đúng `requestId`** khi gửi lại cùng một thao tác (retry). Phía server, `createActivity` giữ bộ đệm `Map` theo khóa `${guildId}:${userId}:${requestId}` (TTL 15 giây, tự dọn mục hết hạn) để từ chối thực thi lặp nếu nhận trùng `requestId`.
3. **Xác thực chủ sở hữu:** trên Cloudflare, `userId` và `guildId` chỉ lấy từ `ActivitySession` đã ký HMAC-SHA256, không tin dữ liệu body; `gearId` chỉ truy vấn được trong phạm vi `(guild_id, user_id)`.
4. **Chế độ Xem trước (`demo`):** `simulate()` trên client mô phỏng đủ các hành động kho đồ/trang bị trên state tạm trong bộ nhớ trình duyệt để kiểm thử UI ngay cả ngoài Discord, không ghi xuống SQLite.

---

## 5. Danh sách toàn bộ ảnh cần tạo (118 tệp PNG)

Tất cả ảnh được tự tạo mới 100% theo bảng màu 32 màu ấm áp (ánh sáng trên trái, viền đậm), lưu tại `cloudflare/public/assets/pixel/` và ánh xạ đầy đủ trong `ASSET_MANIFEST`. Không chép hay tải sprite từ game khác.

### 5.1. Nhóm A — 84 ảnh vẽ lại (giữ nguyên đường dẫn & kích thước hiện có)

| Nhóm | Đường dẫn | Số lượng | Kích thước (px) | Ghi chú quy cách |
|---|---|---:|---|---|
| `layers` | `layers/base.png` + 9 ô (`vu_khi`, `phi_kiem`, `ao`, `mu`, `giay`, `dai`, `ngoc`, `nhan`, `tui`) | 10 | `128×192` | Trong suốt, cùng điểm neo; tách rõ tay và chuôi kiếm; có hoạt ảnh thở nhẹ (APNG 2–4 khung). |
| `alt` | `alt/{9 ô}` | 9 | `128×192` | Bộ ngoại hình phẩm cao (Địa/Thiên phẩm) khớp chính xác cùng điểm neo với `layers`. |
| `gear` | `gear/{9 ô}` | 9 | `32×32` | Biểu tượng rõ hình dáng ở cỡ nhỏ, có viền đậm. |
| `variant` | `variant/kiem.png`, `variant/giay.png` | 2 | `32×32` | Biến thể phi kiếm & giày phẩm cao. |
| `elements` | `elements/{kim,moc,thuy,hoa,tho,vo}.png` | 6 | `32×32` | Huy hiệu ngũ hành & vô hệ dễ phân biệt ở 22–32px. |
| `veins` | `veins/{2,4,6,8,10,15}.png` | 6 | `32×32` | 6 tinh thể linh mạch theo cấp mở. |
| `realms` | `realms/{pham,linh,tien,dao}.png` | 4 | `32×32` | 4 cấp huy hiệu cảnh giới. |
| `races` | `races/{nhan,yeu,linh,ma,co}.png` | 5 | `32×32` | Chân dung chibi pixel 5 chủng tộc NPC. |
| `ui` (cũ) | `ui/{profile,loadout,world,secret,social,jade,furnace,crane,book,lotus}.png` + `ui/gate.png` | 11 | `32×32` (`gate`: `96×64`) | Bộ biểu tượng Hotbar & thế giới phong cách gỗ/ngọc ấm. |
| `art` | `map.png`, `bg.png`, `paper.png` | 3 | `480×320`, `480×270`, `64×64` | Bản đồ 6 địa danh theo `dia-diem.json`, nền sân tu luyện ấm áp có tán tùng & đèn lồng, vân giấy da liền mạch. |
| `scenes` | `scenes/{6 địa danh}.png` | 6 | `384×168` | 6 thắng cảnh pixel art tông ấm/tự nhiên. |
| `thumbs` | `thumbs/{6 địa danh}.png` | 6 | `192×84` | 6 ảnh thu nhỏ cho thẻ địa điểm. |
| `brush` | `ring.png`, `stroke.png`, `seal.png` | 3 | `96×96`, `150×32`, `24×32` | Vòng hào quang pixel, dải tiêu đề gỗ/lụa, dấu triện. |
| `chrome` (cũ) | `chrome/{frame,medallion,plaque,bar}.png` | 4 | `48×48`, `48×48`, `96×32`, `128×24` | Vẽ lại sang chất liệu gỗ ấm + đinh đồng + giấy da. |

### 5.2. Nhóm B — 34 ảnh bổ sung mới (UI 9-slice, biểu tượng Kho đồ & HUD)

| Nhóm | Đường dẫn mới | Số lượng | Kích thước (px) | Công dụng |
|---|---|---:|---|---|
| `chrome` (mới) | `chrome/panel-wood.png`, `chrome/panel-parchment.png`, `chrome/slot-bg.png`, `chrome/slot-selected.png`, `chrome/btn-normal.png`, `chrome/btn-hover.png`, `chrome/btn-active.png`, `chrome/btn-disabled.png`, `chrome/hotbar.png`, `chrome/tooltip.png` | 10 | `48×48` / `36×36` / `48×24` / `64×48` | Khung 9-slice gỗ & giấy da, ô lưới hành trang, 4 trạng thái nút pixel, nền Hotbar và Tooltip. |
| `items` (mới) | `items/pill-qi.png`, `items/pill-buff.png`, `items/pill-heal.png`, `items/pill-battle.png`, `items/pill-break.png`, `items/pill-special.png`, `items/core.png`, `items/herb.png`, `items/ore.png`, `items/huyen-thiet.png`, `items/talisman.png`, `items/formation.png`, `items/treasure.png`, `items/scroll.png` | 14 | `32×32` | Biểu tượng phân loại cho mọi vật phẩm trong lưới Kho đồ (thay emoji thô). |
| `ui` (mới) | `ui/will.png`, `ui/qi.png`, `ui/sound-on.png`, `ui/sound-off.png`, `ui/lock.png`, `ui/repair.png`, `ui/upgrade.png`, `ui/sell.png`, `ui/trash.png`, `ui/preview.png` | 10 | `32×32` | Biểu tượng HUD (tinh lực, linh khí, âm thanh) và nút hành động Kho đồ / Thử ngoại hình. |

---

## 6. Lộ trình 5 giai đoạn & Tiêu chí nghiệm thu

| Giai đoạn | Nội dung triển khai | Điều kiện hoàn thành |
|---|---|---|
| **Giai đoạn 0** *(hiện tại)* | Khảo sát toàn bộ mã nguồn, đối chiếu luật chơi, chốt bảng màu 32 màu, font, cấu trúc API và danh sách 118 ảnh cần tạo trong `docs/ke-hoach-pixel-farm.md`. | Chỉ tạo `docs/ke-hoach-pixel-farm.md`, không sửa tệp nào khác; dừng chờ duyệt. |
| **Giai đoạn 1** | Áp dụng bảng màu 32 màu, đóng gói font `VT323` (OFL, đủ `latin`, `latin-ext`, `vietnamese`) vào `cloudflare/public/fonts/` (cập nhật `MIME` `.woff2` ở Node), tạo bộ khung gỗ/giấy da 9-slice + nút 4 trạng thái, dựng HUD mới (linh thạch, tinh lực, cấp thế giới, linh khí), Hotbar 5 mục (phím `1–5`, `Esc`) và màn **Tu sĩ** mẫu kèm **Thử ngoại hình**. | Chạy tốt ở `360×640`, `768×432`, `1280×720`; tiếng Việt đủ dấu sắc nét; không còn gọi Google Fonts; `typecheck` & `build` pass; có ảnh chụp màn Tu sĩ ở `360×640` và `1280×720`. |
| **Giai đoạn 2** | Dựng **Kho đồ & Trang bị** hoàn chỉnh (lưới ô vuông, viền phẩm, sức chứa, lọc, sắp xếp, 9 ô quanh nhân vật, tooltip so sánh, kéo thả + chạm, hộp xác nhận bán/vứt, nút khóa kèm lý do). Bổ sung toàn bộ API mới + chống bấm đúp ở `src/features/activity.js`, `cloudflare/src/activity.ts`, `src/node/activity-server.js`. Viết test cho từng API mới (thiếu linh thạch, món không tồn tại, bấm đúp, sai chủ/sai guild, túi đầy, chưa đủ cảnh giới). | `npm test` ở gốc và `npm run typecheck`, `npm test`, `npm run build` trong `cloudflare/` đều pass 100%. |
| **Giai đoạn 3** | Vẽ lại toàn bộ nhân vật (`128×192`, 1 thân + 18 lớp trang bị cùng điểm neo) và toàn bộ biểu tượng (`32×32`: trang bị, vật phẩm, hệ, linh mạch, chủng tộc, cảnh giới, UI) theo bảng màu 32 màu ấm áp. Cập nhật `test/activity-ui.test.js` kiểm tra đủ 118 PNG, đúng kích thước, có kênh trong suốt. | Mọi trang bị mặc vào khớp tay/vai/tóc trên nhân vật; `activity-ui.test.js` pass. |
| **Giai đoạn 4** | Vẽ lại bản đồ pixel 6 địa danh (`480×320`) đúng tọa độ `src/catalog/dia-diem.json`, 6 thắng cảnh & 6 ảnh thu nhỏ; hoàn thiện UI màn **Bản đồ**, **Bí cảnh**, **Thiên Đạo** theo phong cách gỗ/giấy da ấm; hoạt ảnh nhẹ tôn trọng `prefers-reduced-motion`. | Cả 6 điểm bấm khớp vị trí ở mọi kích thước khung; cấp 1, 7, 15, 16 hiển thị đúng; giảm chuyển động tắt sạch hoạt ảnh. |
| **Giai đoạn 5** | Thêm âm thanh Web Audio API (tiếng click/UI tắt bật được), tinh chỉnh hoạt ảnh & độ phản hồi, kiểm thử chéo bản Cloudflare và bản Node trên 3 độ phân giải `360×640`, `768×432`, `1280×720`, cập nhật `README.md`. | Toàn bộ kiểm thử ở gốc và `cloudflare/` pass; tài liệu cập nhật đầy đủ; không chạm `.env` hay dữ liệu thật. |

---

## 7. Quyết định đã chốt khi duyệt kế hoạch

1. **Font:** Dùng **VT323 (SIL OFL 1.1)** đóng gói `.woff2` cục bộ trong `cloudflare/public/fonts/` (đủ 3 subset `latin`, `latin-ext`, `vietnamese`) kèm `OFL.txt`.
2. **Trang bị chưa mặc:** Khóa nút Vứt, ghi rõ lý do, chỉ cho bán hoặc phân giải.
3. **Vật phẩm trong túi:** Bán/vứt hết một loại như `/tuido`, chưa cho chọn số lượng lẻ.
4. **Chống bấm đúp:** Client khóa nút khi đang gửi và dùng lại đúng `requestId` khi gửi lại cùng một thao tác; server kiểm tra `requestId` kết hợp giao dịch SQLite nguyên tử.
5. **Thử ngoại hình:** Triển khai ngay từ Giai đoạn 1 trong màn Tu sĩ.
