import type { CardRecord } from "./types";

/** 箱1〜5に入ったあと、次に出題するまでの日数 */
export const INTERVALS = [0, 1, 3, 7, 14];
/** この箱以上を「覚えた」とみなす */
export const LEARNED_BOX = 4;

export function dateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dateKey(new Date(y, m - 1, d + n));
}

/**
 * 正解で1つ上の箱へ、不正解で箱1へ。
 * 期日前の正解では箱を上げない（同じ日に繰り返しただけで「覚えた」にしないため）。
 */
export function answer(prev: CardRecord | undefined, correct: boolean, today: string): CardRecord {
  const c = prev ?? { box: 1, due: today, right: 0, wrong: 0 };
  if (!correct) return { ...c, box: 1, due: today, wrong: c.wrong + 1 };
  if (c.due > today) return { ...c, right: c.right + 1 };
  const box = Math.min(5, c.box + 1);
  return { ...c, box, due: addDays(today, INTERVALS[box - 1]), right: c.right + 1 };
}

export const isLearned = (c?: CardRecord) => !!c && c.box >= LEARNED_BOX;
export const isWeak = (c?: CardRecord) => !!c && c.wrong > 0 && c.box < LEARNED_BOX;
