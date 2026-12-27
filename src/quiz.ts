import type { CardRecord, Filter, Flight } from "./types";
import { isWeak } from "./srs";

type Cards = Record<string, CardRecord>;
type Rng = () => number;

/** 期間はキーに含めない。ダイヤ改正後も便名と行き先が同じなら記録を引き継ぐ */
export const keyOf = (f: Flight) => `${f.flightNo}|${f.direction}|${f.airport}`;

export function shuffle<T>(xs: readonly T[], rng: Rng = Math.random): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function uniqueBy<T>(xs: T[], key: (x: T) => string): T[] {
  return [...new Map(xs.map((x) => [key(x), x])).values()];
}

/** 今日有効な便。期限の切れた航空会社は、その会社の全便を残して expired で知らせる（黙って出題から消さない） */
export function currentFlights(all: Flight[], today: string): { flights: Flight[]; expired: string[] } {
  const now = all.filter((f) => f.validFrom <= today && today <= f.validTo);
  const expired = [...new Set(all.map((f) => f.airline))].filter((al) => !now.some((f) => f.airline === al));
  return { flights: uniqueBy([...now, ...all.filter((f) => expired.includes(f.airline))], keyOf), expired };
}

export function applyFilter(flights: Flight[], f: Filter, cards: Cards, regionOf: (code: string) => string): Flight[] {
  return flights.filter((x) =>
    (f.airline === "all" || x.airline === f.airline) &&
    (f.direction === "all" || x.direction === f.direction) &&
    (f.place === "all" || f.place === `a:${x.airport}` || f.place === `r:${regionOf(x.airport)}`) &&
    (!f.weakOnly || isWeak(cards[keyOf(x)])));
}

/** 期日の来た復習 → 未学習 → 期日前（期日の近い順）の優先度で選び、出題順は混ぜる */
export function pickSession(pool: Flight[], cards: Cards, count: number, today: string, rng: Rng = Math.random): Flight[] {
  const rank = (x: Flight): string => {
    const c = cards[keyOf(x)];
    if (!c) return "1";
    return c.due <= today ? `0${c.due}` : `2${c.due}`;
  };
  const sorted = shuffle(pool, rng).map((x) => ({ x, r: rank(x) }))
    .sort((a, b) => (a.r < b.r ? -1 : a.r > b.r ? 1 : 0));
  return shuffle(sorted.slice(0, count).map((s) => s.x), rng);
}

/** 紛らわしい順（同方向・同航空会社 → 同方向 → その他）に候補を並べる */
function byCloseness(target: Flight, all: Flight[], rng: Rng): Flight[] {
  const far = (x: Flight) => (x.direction !== target.direction ? 2 : 0) + (x.airline !== target.airline ? 1 : 0);
  return shuffle(all, rng).sort((a, b) => far(a) - far(b));
}

/** 便名→空港の選択肢（空港コード4つ）。同じ便名の別の行き先は正解になりうるので除く */
export function airportChoices(target: Flight, all: Flight[], rng: Rng = Math.random): string[] {
  const valid = new Set(all.filter((x) => x.flightNo === target.flightNo && x.direction === target.direction).map((x) => x.airport));
  valid.add(target.airport);
  const wrong = [...new Set(byCloseness(target, all, rng).map((x) => x.airport))].filter((a) => !valid.has(a));
  return shuffle([target.airport, ...wrong.slice(0, 3)], rng);
}

/** 空港→便名の選択肢（便名4つ）。問題文が「羽田発・JAL」と限定するので、同方向・同社だけから選ぶ */
export function flightChoices(target: Flight, all: Flight[], rng: Rng = Math.random): string[] {
  const same = all.filter((x) => x.airline === target.airline && x.direction === target.direction);
  const valid = new Set(same.filter((x) => x.airport === target.airport).map((x) => x.flightNo));
  const num = (s: string) => Number(s.slice(2));
  // 番号の近い便を優先しつつ、毎回同じ顔ぶれにならないよう上位から抽選
  const near = [...new Set(same.map((x) => x.flightNo))].filter((n) => !valid.has(n))
    .sort((a, b) => Math.abs(num(a) - num(target.flightNo)) - Math.abs(num(b) - num(target.flightNo)))
    .slice(0, 10);
  return shuffle([target.flightNo, ...shuffle(near, rng).slice(0, 3)], rng);
}
