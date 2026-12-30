export const COLOR = 0x5865f2;
export const number = (value) => value.toLocaleString('vi-VN');

/** 5_400_000 -> "1 giờ 30 phút". */
export function durationText(ms) {
  const minutes = Math.round(ms / 60_000);
  const parts = [
    [Math.floor(minutes / 1440), 'ngày'],
    [Math.floor(minutes / 60) % 24, 'giờ'],
    [minutes % 60, 'phút'],
  ];
  return parts.filter(([count]) => count).map((part) => part.join(' ')).join(' ') || 'chưa đến 1 phút';
}

/** Mốc thời gian tương đối của Discord, ví dụ "5 phút nữa". */
export const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
export const mention = (id) => `<@${id}>`;
/** Phần trăm làm tròn tới hàng đơn vị. */
export const percent = (value) => `${Math.round(value * 100)}%`;
/** Hệ số nhân, ví dụ "×1,5". */
export const times = (rate) => `×${number(rate)}`;
