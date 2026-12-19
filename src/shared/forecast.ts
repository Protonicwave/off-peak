export const HALF_HOUR = 30 * 60 * 1000;

/** A run of half hours, with no gaps. Times are milliseconds since 1970. */
export interface Forecast {
  collectedAt: number;
  start: number;
  /** One for each half hour from the start: grams of CO2 per kWh, or megawatts of wind and solar in a backup. */
  values: number[];
  /** Whether this is the wind and solar forecast that stands in when the carbon forecast runs short. */
  backup?: true;
  /** Left out when the source does not give it for every half hour. */
  mix?: Mix;
}

/** Where electricity comes from, in the Carbon Intensity API's own words. */
export const FUELS = ["gas", "coal", "imports", "biomass", "hydro", "nuclear", "solar", "wind", "other"] as const;

/** The percentage of supply from each fuel, one for each half hour of the forecast. */
export type Mix = Record<(typeof FUELS)[number], number[]>;

/** One past half hour across Great Britain, in grams of CO2 per kWh. */
export interface Outcome {
  at: number;
  /** The source's latest forecast for it. */
  forecast: number;
  actual: number;
}
