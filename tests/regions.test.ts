import assert from "node:assert/strict";
import { test } from "node:test";
import { outwardCode } from "../src/shared/regions.ts";

test("takes the first half of however much postcode was typed", () => {
  const cases = { NG7: "NG7", " ng7 2rd ": "NG7", NG72RD: "NG7", sw1a: "SW1A", SW1A1AA: "SW1A", M1: "M1", M11AE: "M1" };
  for (const [entry, code] of Object.entries(cases)) assert.equal(outwardCode(entry), code);
});

test("turns down anything that cannot be a postcode", () => {
  for (const entry of ["", "  ", "NG", "7NG", "../x", "Nottingham"]) assert.equal(outwardCode(entry), null);
});
