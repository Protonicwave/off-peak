import { remember, remembered } from "./memory.ts";

/** The first half of a postcode and the region it is in. */
export interface Place {
  postcode: string;
  region: number;
}

const KEY = "off-peak-place";
const DEFAULT: Place = { postcode: "NG7", region: 9 };

/** The place last used on this device. */
export const rememberedPlace = () => remembered(KEY, DEFAULT);

export const rememberPlace = (place: Place) => remember(KEY, place);
