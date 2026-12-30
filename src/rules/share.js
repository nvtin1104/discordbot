/**
 * Chia một số nguyên theo trọng số, tổng các phần luôn đúng bằng `total`.
 * Đủ để chia thì mỗi người được ít nhất 1.
 */
export function split(total, weights) {
  const least = total >= weights.length ? 1 : 0;
  const pool = total - least * weights.length;
  const sum = weights.reduce((all, weight) => all + weight, 0);
  const exact = weights.map((weight) => (pool * weight) / sum);
  const parts = exact.map((value) => Math.floor(value) + least);
  const order = exact.map((value, index) => [value % 1, index]).sort((a, b) => b[0] - a[0]);
  let left = total - parts.reduce((all, part) => all + part, 0);
  for (const [, index] of order) {
    if (left <= 0) break;
    parts[index] += 1;
    left -= 1;
  }
  return parts;
}
