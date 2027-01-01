/** Thời gian luyện, mili giây. `settings` là phần settings của nghề, `over` là số phẩm cao hơn yêu cầu. */
export function craftMs({ levelSpeed, masterySpeed, maxSpeed }, minutes, count, over, mastery, attributeSpeed = 0) {
  const faster = Math.min(Math.max(0, over) * levelSpeed + (mastery - 1) * masterySpeed, maxSpeed);
  return Math.round(minutes * 60_000 * count * (1 - faster) * (1 - attributeSpeed));
}
