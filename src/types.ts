export type Airline = "JL" | "NH";
export type Direction = "dep" | "arr";
export type Mode = "flash" | "toAirport" | "toFlight";

export interface Airport { code: string; icao: string; name: string; region: string }
export interface Flight {
  flightNo: string; airline: Airline; operator: string; direction: Direction;
  airport: string; airportName: string; time: string; validFrom: string; validTo: string;
}
/** box: 1〜5。due: 次に出題する日 (YYYY-MM-DD) */
export interface CardRecord { box: number; due: string; right: number; wrong: number }
export interface Filter {
  airline: "all" | Airline;
  direction: "all" | Direction;
  /** "all" | "r:地方名" | "a:空港コード" */
  place: string;
  weakOnly: boolean;
}
export interface Settings { mode: Mode; count: number; autoNext: boolean; filter: Filter }
export interface Progress {
  version: 1;
  cards: Record<string, CardRecord>;
  days: Record<string, { n: number; right: number }>;
  settings: Settings;
}
