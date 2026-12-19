/** The 14 regions, keyed by the Carbon Intensity API's own numbers and worded to follow "in". */
export const REGIONS: Record<number, string> = {
  1: "North Scotland",
  2: "South Scotland",
  3: "North West England",
  4: "North East England",
  5: "Yorkshire",
  6: "North Wales and Merseyside",
  7: "South Wales",
  8: "the West Midlands",
  9: "the East Midlands",
  10: "the East of England",
  11: "South West England",
  12: "the South of England",
  13: "London",
  14: "South East England",
};

/** The first half of a postcode, or null if the entry cannot be one. */
export function outwardCode(entry: string): string | null {
  const [first = "", second] = entry.toUpperCase().trim().split(/\s+/);
  const code = second === undefined && first.length >= 5 ? first.slice(0, -3) : first;
  return /^[A-Z]{1,2}\d[A-Z\d]?$/.test(code) ? code : null;
}
