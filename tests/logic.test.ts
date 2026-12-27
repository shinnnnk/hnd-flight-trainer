import { describe, expect, it } from "vitest";
import flightsJson from "../data/flights.json";
import type { CardRecord, Filter, Flight } from "../src/types";
import { addDays, answer, isLearned, isWeak } from "../src/srs";
import { airportChoices, applyFilter, currentFlights, flightChoices, keyOf, pickSession } from "../src/quiz";
import { callsign } from "../src/callsign";
import { defaults, parseProgress } from "../src/store";

const all = flightsJson as Flight[];
const T = "2026-12-27";
const mk = (flightNo: string, airport: string, o: Partial<Flight> = {}): Flight => ({
  flightNo, airport, airline: flightNo.slice(0, 2) as Flight["airline"], operator: "JL", direction: "dep",
  airportName: airport, time: "07:00", validFrom: "2026-10-25", validTo: "2027-03-27", ...o });

describe("間隔反復", () => {
  it("正解で箱が上がり間隔が延びる", () => {
    let c: CardRecord | undefined; let day = T; const gaps: number[] = [];
    for (let i = 0; i < 5; i++) {
      c = answer(c, true, day);
      gaps.push(Math.round((Date.parse(c.due) - Date.parse(day)) / 864e5));
      day = c.due;
    }
    expect(gaps).toEqual([1, 3, 7, 14, 14]);
    expect(isLearned(c)).toBe(true);
  });
  it("同じ日に繰り返し正解しても箱は上がらない", () => {
    const a = answer(undefined, true, T);
    expect(answer(a, true, T)).toEqual({ ...a, right: 2 });
  });
  it("不正解で箱1に戻り、苦手になる", () => {
    const c = answer({ box: 5, due: "2027-01-10", right: 5, wrong: 0 }, false, T);
    expect(c).toMatchObject({ box: 1, due: T, wrong: 1 });
    expect(isWeak(c)).toBe(true);
  });
  it("年をまたぐ日付計算", () => expect(addDays("2026-12-31", 1)).toBe("2027-01-01"));
});

describe("選択肢", () => {
  it("全便で、4つ・重複なし・正解は1つだけ", () => {
    for (const t of all) for (let i = 0; i < 3; i++) {
      const a = airportChoices(t, all);
      expect([new Set(a).size, a.filter((x) => x === t.airport).length]).toEqual([4, 1]);
      const f = flightChoices(t, all);
      const ok = f.filter((n) => all.some((x) => x.flightNo === n && x.airport === t.airport && x.direction === t.direction));
      expect([new Set(f).size, ...ok]).toEqual([4, t.flightNo]);
    }
  });
  it("曜日で行き先が変わる便は、もう一方の行き先を誤答に出さない", () => {
    const t = mk("JL1", "CTS");
    const pool = [t, mk("JL1", "HKD"), mk("JL3", "ITM"), mk("JL5", "FUK"), mk("JL7", "OKA")];
    for (let i = 0; i < 50; i++) expect(airportChoices(t, pool)).not.toContain("HKD");
  });
  it("同方向・同航空会社の行き先を優先する", () => {
    const t = mk("JL1", "CTS");
    const pool = [t, mk("NH2", "KMJ"), mk("JL3", "ITM"), mk("JL5", "FUK"), mk("JL7", "OKA")];
    expect(airportChoices(t, pool).sort()).toEqual(["CTS", "FUK", "ITM", "OKA"]);
  });
});

describe("出題範囲", () => {
  const f = (o: Partial<Filter>): Filter => ({ ...defaults().settings.filter, ...o });
  const region = (c: string) => (c === "CTS" ? "北海道" : "他");
  it("NH × 羽田着だけ", () => {
    const r = applyFilter(all, f({ airline: "NH", direction: "arr" }), {}, region);
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((x) => x.airline === "NH" && x.direction === "arr")).toBe(true);
  });
  it("地方・空港・苦手", () => {
    expect(applyFilter(all, f({ place: "r:北海道" }), {}, region).every((x) => x.airport === "CTS")).toBe(true);
    expect(applyFilter(all, f({ place: "a:FUK" }), {}, region).every((x) => x.airport === "FUK")).toBe(true);
    const cards = { [keyOf(all[0])]: { box: 1, due: T, right: 0, wrong: 1 } };
    expect(applyFilter(all, f({ weakOnly: true }), cards, region)).toEqual([all[0]]);
  });
  it("復習 → 未学習 → 期日前 の順に選ぶ", () => {
    const [a, b, c] = [mk("JL1", "CTS"), mk("JL3", "ITM"), mk("JL5", "FUK")];
    const cards = { [keyOf(a)]: { box: 3, due: "2026-12-30", right: 1, wrong: 0 }, [keyOf(b)]: { box: 1, due: T, right: 0, wrong: 1 } };
    expect(pickSession([a, b, c], cards, 1, T)).toEqual([b]);
    expect(pickSession([a, b, c], cards, 2, T)).not.toContain(a);
  });
  it("期間外の便を除き、全部期限切れなら知らせる", () => {
    const old = mk("JL1", "CTS", { validTo: "2026-12-01" });
    expect(currentFlights([old, mk("JL3", "ITM")], T)).toMatchObject({ flights: [{ flightNo: "JL3" }], expired: [] });
    expect(currentFlights([old], T)).toMatchObject({ flights: [old], expired: ["JL"] });
    // 片方の会社だけ期限切れでも、その会社の便を残して知らせる
    const nh = mk("NH5", "FUK", { validTo: "2026-12-01" });
    expect(currentFlights([nh, mk("JL3", "ITM")], T)).toMatchObject({ flights: [{ flightNo: "JL3" }, nh], expired: ["NH"] });
  });
});

describe("記録の読み込み", () => {
  it("書き出したものをそのまま戻せる", () => {
    const p = defaults(); p.cards["JL1|dep|CTS"] = { box: 2, due: T, right: 1, wrong: 0 }; p.days[T] = { n: 1, right: 1 };
    expect(parseProgress(JSON.stringify(p))).toEqual(p);
  });
  it("別のファイルや壊れた記録を拒む", () => {
    expect(parseProgress("x")).toBeNull();
    expect(parseProgress("[]")).toBeNull();
    expect(parseProgress(JSON.stringify({ version: 1, cards: { a: { box: 99 } }, days: {} }))?.cards).toEqual({});
  });
});

describe("コールサイン", () => {
  it("運航会社のコールサインと番号になる", () => {
    expect(callsign(mk("NH32", "ITM", { operator: "NH" }))).toBe("ANA32");
    expect(callsign(mk("NH2411", "KMJ", { operator: "6J" }))).toBe("SNJ11");
    expect(callsign(mk("NH3873", "KKJ", { operator: "7G" }))).toBe("SFJ73");
    expect(callsign(mk("NH4711", "CTS", { operator: "HD" }))).toBe("ADO11");
  });
  it("JTA運航のJAL便", () => expect(callsign(mk("JL971", "ISG", { operator: "NU" }))).toBe("JTA971"));
  it("実データで重複しない", () => {
    expect(new Set(all.map((f) => callsign(f))).size).toBe(all.length);
  });
});
