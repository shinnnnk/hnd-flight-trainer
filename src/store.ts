import type { CardRecord, Progress, Settings } from "./types";

// github.io は他のアプリと保存場所を共有するため、名前を付けて区別する
const KEY = "hnd-flight-trainer:v1";

export const defaults = (): Progress => ({
  version: 1, cards: {}, days: {},
  settings: { mode: "toAirport", count: 20, autoNext: true, filter: { airline: "all", direction: "all", place: "all", weakOnly: false } },
});

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const isDay = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
const oneOf = <T>(x: unknown, xs: readonly T[], d: T): T => (xs.includes(x as T) ? (x as T) : d);

/** 形式の合わない部分は捨てて読み込む。別物のファイルなら null */
export function parseProgress(text: string): Progress | null {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isObj(raw) || raw.version !== 1 || !isObj(raw.cards) || !isObj(raw.days)) return null;
  const p = defaults();
  for (const [k, c] of Object.entries(raw.cards)) {
    if (isObj(c) && isCount(c.box) && c.box >= 1 && c.box <= 5 && isDay(c.due) && isCount(c.right) && isCount(c.wrong))
      p.cards[k] = { box: c.box, due: c.due, right: c.right, wrong: c.wrong } satisfies CardRecord;
  }
  for (const [k, d] of Object.entries(raw.days))
    if (isDay(k) && isObj(d) && isCount(d.n) && isCount(d.right)) p.days[k] = { n: d.n, right: d.right };
  const s = isObj(raw.settings) ? raw.settings : {};
  const f = isObj(s.filter) ? s.filter : {};
  p.settings = {
    mode: oneOf(s.mode, ["flash", "toAirport", "toFlight"] as const, "toAirport"),
    count: oneOf(s.count, [10, 20, 50], 20),
    autoNext: s.autoNext !== false,
    filter: {
      airline: oneOf(f.airline, ["all", "JL", "NH"] as const, "all"),
      direction: oneOf(f.direction, ["all", "dep", "arr"] as const, "all"),
      place: typeof f.place === "string" ? f.place : "all",
      weakOnly: f.weakOnly === true,
    },
  } satisfies Settings;
  return p;
}

export function load(): Progress {
  try {
    const text = localStorage.getItem(KEY);
    return (text && parseProgress(text)) || defaults();
  } catch { return defaults(); }
}

/** 保存できなければ false */
export function save(p: Progress): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}
