// data/flights.csv → data/flights.json
import { readFileSync, writeFileSync } from "node:fs";
import { path, readJson, report, validate } from "./lib.mjs";

const COLS = ["flightNo", "direction", "airport", "time", "operator", "validFrom", "validTo"];
const lines = readFileSync(path("data/flights.csv"), "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
const head = lines.shift().split(",").map((s) => s.trim());
if (head.join() !== COLS.join()) {
  console.error(`✕ 1行目は ${COLS.join(",")} にしてください`);
  process.exit(1);
}
const airports = readJson("data/airports.json");
const names = new Map(airports.map((a) => [a.code, a.name]));
const flights = lines.map((line) => {
  const v = line.split(",").map((s) => s.trim());
  const r = Object.fromEntries(COLS.map((c, i) => [c, v[i] ?? ""]));
  const airline = r.flightNo.slice(0, 2);
  return {
    flightNo: r.flightNo, airline, operator: r.operator || airline, direction: r.direction,
    airport: r.airport, airportName: names.get(r.airport) ?? "",
    time: r.time.padStart(5, "0"), validFrom: r.validFrom, validTo: r.validTo,
  };
});
report(validate(flights, airports), flights.length);
writeFileSync(path("data/flights.json"), `[\n${flights.map((f) => "  " + JSON.stringify(f)).join(",\n")}\n]\n`);
