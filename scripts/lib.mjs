import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
export const path = (p) => new URL(p, root);
export const readJson = (p) => JSON.parse(readFileSync(path(p), "utf8"));

export const AIRLINES = ["JL", "NH"];
// 実際に運航する会社。共同運航便ではここが便名の会社と異なる
export const OPERATORS = ["JL", "NU", "NH", "HD", "6J", "7G"];

const isDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? "")) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** 問題点を日本語の文字列で返す。空配列なら合格 */
export function validate(flights, airports) {
  const errors = [];
  const codes = new Set(airports.map((a) => a.code));
  if (codes.size !== airports.length) errors.push("airports.json: 空港コードが重複しています");
  for (const a of airports) if (!/^R[JO][A-Z]{2}$/.test(a.icao ?? "")) errors.push(`airports.json: ${a.code} の4レターコードが不正です`);
  if (new Set(airports.map((a) => a.icao)).size !== airports.length) errors.push("airports.json: 4レターコードが重複しています");
  const seen = new Map();
  if (!Array.isArray(flights) || flights.length === 0) return [...errors, "便データが空です"];
  flights.forEach((f, i) => {
    const at = `${i + 1}件目 ${f.flightNo}`;
    if (!/^[A-Z0-9]{2}[1-9]\d{0,3}$/.test(f.flightNo ?? "")) errors.push(`${at}: 便名の形式が不正です`);
    if (!AIRLINES.includes(f.airline) || !String(f.flightNo).startsWith(f.airline)) errors.push(`${at}: 航空会社が不正です`);
    if (!OPERATORS.includes(f.operator)) errors.push(`${at}: 運航会社 ${f.operator} が不正です`);
    // 共同運航便の番号帯。コールサインの番号（src/callsign.ts）を求める前提になる
    const base = { HD: 4700, "6J": 2400, "7G": 3800 }[f.operator];
    const n = Number(String(f.flightNo).slice(2)) - base;
    if (base && !(n > 0 && n < 100)) errors.push(`${at}: 運航会社 ${f.operator} の番号帯（${base}番台）ではありません`);
    if (!["dep", "arr"].includes(f.direction)) errors.push(`${at}: direction は dep か arr です`);
    if (!codes.has(f.airport)) errors.push(`${at}: 空港コード ${f.airport} が airports.json にありません`);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time ?? "")) errors.push(`${at}: 時刻 ${f.time} が不正です`);
    if (!isDate(f.validFrom) || !isDate(f.validTo) || f.validFrom > f.validTo) errors.push(`${at}: 期間が不正です`);
    // 同じ便名でも曜日・期間で行き先が変わる場合は別レコード。行き先まで同じで期間が重なれば重複
    const key = `${f.flightNo}|${f.direction}|${f.airport}`;
    const prev = seen.get(key) ?? [];
    if (prev.some((p) => p.validFrom <= f.validTo && f.validFrom <= p.validTo)) errors.push(`${at}: 同じ便が期間内で重複しています`);
    seen.set(key, [...prev, f]);
  });
  return errors;
}

export function report(errors, count) {
  if (errors.length) {
    console.error(errors.map((e) => `✕ ${e}`).join("\n"));
    process.exit(1);
  }
  console.log(`✓ 便データ ${count}件 問題なし`);
}
