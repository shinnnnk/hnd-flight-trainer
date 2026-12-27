import { readJson, report, validate } from "./lib.mjs";
const flights = readJson("data/flights.json");
report(validate(flights, readJson("data/airports.json")), flights.length);
