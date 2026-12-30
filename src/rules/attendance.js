import { config } from '../config.js';

const DAY_MS = 86_400_000;
const VIETNAM_OFFSET_MS = 7 * 3_600_000; // Việt Nam không có giờ mùa hè

/** Ngày theo giờ Việt Nam, dạng YYYY-MM-DD. */
export const vietnamDay = (now) => new Date(now + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);

export const attendanceDays = (now) => ({ today: vietnamDay(now), yesterday: vietnamDay(now - DAY_MS) });

/** Điểm thưởng thêm cho mỗi người khi máy chủ đạt mục tiêu điểm danh trong ngày. */
export function serverBonus(streak) {
  const { points, streakBonus, maxPoints } = config.serverStreak;
  return Math.min(points + (streak - 1) * streakBonus, maxPoints);
}

export function attendancePoints(streak) {
  const { points, streakBonus, maxStreakBonus } = config.attendance;
  return points + Math.min((streak - 1) * streakBonus, maxStreakBonus);
}
