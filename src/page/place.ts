/** The first half of a postcode and the region it is in. */
export interface Place {
  postcode: string;
  region: number;
}

const KEY = "off-peak-place";
const DEFAULT: Place = { postcode: "NG7", region: 9 };

/** The place last used on this device. */
export function rememberedPlace(): Place {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") ?? DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function rememberPlace(place: Place): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // The browser blocks storage, so the visitor types their postcode each time.
  }
}
