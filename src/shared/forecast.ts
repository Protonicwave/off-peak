export const HALF_HOUR = 30 * 60 * 1000;

/** A run of half hours, with no gaps. Times are milliseconds since 1970. */
export interface Forecast {
  collectedAt: number;
  start: number;
  /** One for each half hour from the start: grams of CO2 per kWh, or megawatts of wind and solar in a backup. */
  values: number[];
  /** Whether this is the wind and solar forecast that stands in when the carbon forecast runs short. */
  backup?: true;
}
