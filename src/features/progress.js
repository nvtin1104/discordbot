export function progressBar(ratio, size = 12) {
  const filled = Math.floor(ratio * size);
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}
