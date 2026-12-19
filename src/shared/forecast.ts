export const HALF_HOUR = 30 * 60 * 1000;

/** A run of half hours, with no gaps. Times are milliseconds since 1970. */
export interface Forecast {
  collectedAt: number;
  start: number;
  /** Grams of CO2 per kWh, one for each half hour from the start. */
  values: number[];
}
