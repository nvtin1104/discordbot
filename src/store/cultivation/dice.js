/** Các cách bốc ngẫu nhiên dùng chung. */
export function createDice(tools) {
  const { random } = tools;

  const between = (min, max) => min + Math.floor(random() * (max - min + 1));

  /** Chọn khóa ngẫu nhiên theo trọng số, từ các cặp [khóa, trọng số]. */
  function pick(entries) {
    let left = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [key, weight] of entries) {
      left -= weight;
      if (left < 0) return key;
    }
    return entries.at(-1)[0];
  }

  return {
    between, pick,
  };
}
