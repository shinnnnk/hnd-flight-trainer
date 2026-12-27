import type { Flight } from "./types";

/**
 * 運航会社ごとのコールサイン（ICAO 3レター）と、共同運航のANA便名に足されている番号。
 * 例: NH2411 = ソラシドエア11便 → SNJ11、NH3873 = スターフライヤー73便 → SFJ73
 */
const RULES: Record<string, { prefix: string; offset: number }> = {
  JL: { prefix: "JAL", offset: 0 },
  NU: { prefix: "JTA", offset: 0 },
  NH: { prefix: "ANA", offset: 0 },
  HD: { prefix: "ADO", offset: 4700 },
  "6J": { prefix: "SNJ", offset: 2400 },
  "7G": { prefix: "SFJ", offset: 3800 },
};
export const PREFIXES = Object.values(RULES).map((r) => r.prefix);

export const prefixOf = (f: Flight) => RULES[f.operator].prefix;
export const numberOf = (f: Flight) => Number(f.flightNo.slice(2)) - RULES[f.operator].offset;
/** 管制官から呼ばれるコールサイン（例: ANA32） */
export const callsign = (f: Flight) => `${prefixOf(f)}${numberOf(f)}`;
