import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { Forecast } from "../../src/shared/forecast.ts";
import { PAST_NOW, pastForecast } from "../past.ts";

const HOUR = 60 * 60 * 1000;

/** Opens the page at PAST_NOW with a stand-in for Off-Peak's own API. Null means the request fails. */
async function open(page: Page, forecast: Forecast | null = pastForecast(9), now = PAST_NOW) {
  const served = { forecast };
  await page.clock.install({ time: now });
  await page.route("/api/forecasts/*", (route) => {
    if (route.request().url().endsWith("/1")) return route.fulfill({ json: pastForecast(1) });
    return served.forecast ? route.fulfill({ json: served.forecast }) : route.fulfill({ status: 503, json: {} });
  });
  await page.route("/api/evenings", (route) => route.fulfill({ json: [] }));
  await page.route("/api/postcodes/*", (route) => {
    const postcode = route.request().url().split("/").at(-1);
    if (postcode === "IV1") return route.fulfill({ json: { region: 1 } });
    if (postcode === "LE1") return route.abort();
    if (postcode === "CF1") return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/");
  return served;
}

const headline = (page: Page) => page.getByRole("heading", { level: 1 });
const slider = (page: Page) => page.getByRole("slider", { name: "Start time" });
const day = (page: Page, name: string) => page.getByRole("group", { name: "Best start each day" }).getByRole("button", { name });
const block = (page: Page) => page.locator(".block");
const choose = (page: Page, label: string, option: string) => page.getByLabel(label).selectOption(option);
/** The middle of a half hour on the hill. */
async function middle(page: Page, slot: number) {
  const hill = (await page.locator(".hill").boundingBox())!;
  return [hill.x + ((slot + 0.5) / 96) * hill.width, hill.y + hill.height - 60] as const;
}
async function findRegion(page: Page, postcode: string) {
  await page.getByLabel("First half of your postcode").fill(postcode);
  await page.getByRole("button", { name: "Find region" }).click();
}

test("answers straight away for a 2 hour wash in the East Midlands", async ({ page }) => {
  await open(page);
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  await expect(page.locator("#answer")).toContainText("Done by 1:30pm, with 51% less carbon than starting now.");
  await expect(page.getByText("Forecast collected at 2:30pm today. It reaches 2:30pm on Wednesday.")).toBeVisible();
  await expect(page.locator(".ask")).toContainText("When should I run a ");
  await expect(page.locator(".flag")).toHaveText("11:30am51% less carbon");
  await expect(page.locator(".day")).toHaveText(["Today9pm27% less", "Tomorrow11:30am51% less", "Wednesday11:30am34% less"]);
  await expect(day(page, "Tomorrow")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".night")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Carbon Intensity API" })).toBeVisible();
  await page.getByText("See every half hour as a table").click();
  await expect(page.getByRole("row")).toHaveCount(97);
});

test("fits the whole forecast across the screen, or 24 hours of it on a phone", async ({ page }, { project }) => {
  await open(page);
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  const [hill, view] = await Promise.all([".hill", ".view"].map((part) => page.locator(part).boundingBox()));
  expect(hill!.width / view!.width).toBeCloseTo(project.name === "phone" ? 2 : 1);
  const spare = await page.evaluate(() => document.documentElement.clientWidth - document.documentElement.scrollWidth);
  expect(spare).toBe(0);
});

test("says what the hill measures and where each day starts", async ({ page }, { project }) => {
  await open(page);
  await expect(page.getByRole("heading", { name: "How clean electricity will be in the East Midlands" })).toBeVisible();
  await expect(page.getByText("Higher is cleaner.")).toBeVisible();
  await expect(page.locator(".label:visible")).toHaveText(project.name === "phone" ? ["Tomorrow", "midday"] : ["Now", "Tomorrow", "midday", "Wednesday"]);
});

/** Labels that overlap each other or leave the panel. */
const clashes = (page: Page) => page.evaluate(() => {
  const panel = document.querySelector(".view")!.getBoundingClientRect();
  const found: string[] = [];
  for (const kind of [".flag", ".label", ".day strong"]) {
    const labels = [...document.querySelectorAll(kind)].map((label) => ({ text: label.textContent, box: label.getBoundingClientRect() })).filter(({ box }) => box.width);
    labels.forEach(({ text, box }, i) => {
      if (box.left < panel.left || box.right > panel.right || (kind !== ".day strong" && box.top < panel.top)) found.push(`${text} leaves the panel`);
      for (const other of labels.slice(i + 1)) {
        if (box.left < other.box.right && other.box.left < box.right && box.top < other.box.bottom && other.box.top < box.bottom) found.push(`${text} overlaps ${other.text}`);
      }
    });
  }
  return found;
});

test("keeps its labels apart at every time of day", async ({ page }) => {
  const served = await open(page);
  for (let i = 0; i < 48; i += 1) {
    const now = PAST_NOW + (i * HOUR) / 2;
    served.forecast = { ...pastForecast(9), collectedAt: now, start: now };
    await page.clock.setFixedTime(now);
    await page.reload();
    await expect(page.locator(".facts")).toBeVisible();
    expect(await clashes(page), new Date(now).toISOString()).toEqual([]);
  }
});

test("stands the best time on its own part of the hill", async ({ page }) => {
  await open(page);
  const [flag, grip] = await Promise.all([".flag", ".grip"].map((part) => page.locator(part).boundingBox()));
  const [first, last] = [await middle(page, 42), await middle(page, 45)];
  for (const part of [flag!, grip!]) expect(part.x + part.width / 2).toBeCloseTo((first[0] + last[0]) / 2, 0);
  expect(flag!.y + flag!.height).toBeLessThanOrEqual(grip!.y);
});

test("keeps its labels apart wherever the block is", async ({ page }) => {
  await open(page);
  await choose(page, "When it could run", "day or night");
  await slider(page).press("Home");
  const later = page.getByRole("button", { name: "Later" });
  while (await later.isEnabled()) {
    expect(await clashes(page), await page.locator(".try").innerText()).toEqual([]);
    await later.click();
  }
});

test("says what it is doing while the forecast loads", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.clock.install({ time: PAST_NOW });
  await page.route("/api/forecasts/*", async (route) => {
    await held;
    await route.fulfill({ json: pastForecast(9) });
  });
  await page.goto("/");
  await expect(headline(page)).toHaveText("Checking the forecast");
  await expect(page.locator(".hill")).toHaveCount(0);
  const height = (await slider(page).boundingBox())!.height;
  release();
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  expect((await slider(page).boundingBox())!.height).toBe(height);
});

test("drops a forecast still loading when the region changes", async ({ page }) => {
  await open(page);
  await page.route("/api/forecasts/9", () => {});
  await page.reload();
  await expect(headline(page)).toHaveText("Checking the forecast");
  const dropped = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/api/forecasts/9"));
  await findRegion(page, "IV1");
  await dropped;
  await expect(headline(page)).toHaveText("Any time is fine");
});

test("says so when the forecast is short", async ({ page }) => {
  await open(page, { ...pastForecast(9), values: [185, 194, 207, 215, 219, 226, 231] });
  await expect(headline(page)).toHaveText("Start now");
  await expect(page.getByText("The forecast only reaches 6pm today.")).toBeVisible();
  await expect(page.locator(".day")).toHaveText(["TodayNowNo waiting"]);
  await expect(page.locator(".try")).toHaveText("Higher is cleaner. Drag the block to try another time.");
});

test("explains a block that cannot move, until a shorter job frees it", async ({ page }) => {
  await open(page, { ...pastForecast(9), values: [215, 219, 226, 231] });
  const help = page.locator(".try");
  await expect(help).toHaveText("This is the only daytime start that fits before the forecast ends at 4:30pm today. Try a shorter job, or check back later.");
  await expect(slider(page)).toHaveCSS("cursor", "default");
  await choose(page, "How long it takes", "1½ hour");
  await expect(help).toContainText("Drag the block");
  await expect(slider(page)).toHaveCSS("cursor", "grab");
  await expect(page.getByRole("button", { name: "Later" })).toBeEnabled();
});

test("shows how old the last good forecast is", async ({ page }) => {
  await open(page, pastForecast(9), PAST_NOW + 9 * HOUR);
  await expect(page.getByText("This forecast is 9 hours old.")).toBeVisible();
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
});

test("recovers by itself, and keeps its forecast when a later request fails", async ({ page }) => {
  const served = await open(page, null);
  await expect(headline(page)).toHaveText("No forecast at the moment");
  await expect(slider(page)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("button", { name: "Earlier" })).toBeDisabled();
  await slider(page).press("ArrowRight");
  await slider(page).click({ force: true });
  await expect(block(page)).toHaveCount(0);

  served.forecast = pastForecast(9);
  await page.clock.runFor(15_000);
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");

  served.forecast = null;
  const failed = page.waitForResponse((response) => response.status() === 503);
  await page.clock.runFor(5 * 60_000);
  await failed;
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
});

test("says any time is fine where electricity stays clean", async ({ page }) => {
  await open(page);
  await findRegion(page, "IV1");
  await expect(headline(page)).toHaveText("Any time is fine");
  await expect(page.locator("#region")).toHaveText("Showing IV1: North Scotland");
  await expect(block(page)).toHaveCount(0);
  await expect(day(page, "Wednesday")).toHaveText("WednesdayAny timeVery clean");
  await expect(page.locator(".try")).toHaveText("Drag along the hill to plan a time anyway.");
  await page.getByRole("button", { name: "Later" }).click();
  await expect(page.locator(".try")).toHaveText("3pm today: just as clean, done by 5pm.");
  await expect(block(page)).toHaveCount(1);
});

test("explains a postcode it cannot use and keeps the answer it had", async ({ page }) => {
  await open(page);
  const field = page.getByLabel("First half of your postcode");
  const messages = {
    BT1: "No forecast for BT1. Off-Peak covers England, Scotland and Wales.",
    hello: "No forecast for HELLO.",
    "": "Enter the first half of your postcode, such as NG7.",
    LE1: "Off-Peak cannot look up that postcode at the moment.",
    CF1: "Off-Peak cannot look up that postcode at the moment.",
  };
  for (const [postcode, message] of Object.entries(messages)) {
    await findRegion(page, postcode);
    await expect(page.locator("#region")).toContainText(message);
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("aria-invalid", "true");
  }
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  await field.fill("NG7");
  await expect(page.locator("#region")).toHaveText("Showing NG7: East Midlands");
  await expect(page.getByRole("button", { name: "Find region" })).toHaveCount(0);
  await findRegion(page, "IV1");
  await expect(page.locator("#region")).toHaveText("Showing IV1: North Scotland");
});

test("ignores the answer to a postcode that has been replaced", async ({ page }) => {
  await open(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("/api/postcodes/SW1A", async (route) => {
    await held;
    await route.fulfill({ json: { region: 13 } });
  });
  await findRegion(page, "SW1A");
  await findRegion(page, "IV1");
  await expect(headline(page)).toHaveText("Any time is fine");
  const late = page.waitForResponse("/api/postcodes/SW1A");
  release();
  await (await late).finished();
  await expect(page.locator("#region")).toHaveText("Showing IV1: North Scotland");
});

test("names the postcode in use while another is typed, and when the region stays the same", async ({ page }) => {
  await open(page);
  const showing = page.locator("#region");
  await expect(showing).toHaveText("Showing NG7: East Midlands");
  await page.getByLabel("First half of your postcode").fill("DE1");
  await expect(showing).toHaveText("Showing NG7: East Midlands");
  await page.route("/api/postcodes/DE1", (route) => route.fulfill({ json: { region: 9 } }));
  await findRegion(page, "DE1 2AB");
  await expect(showing).toHaveText("Showing DE1: East Midlands");
  await expect(page.getByLabel("First half of your postcode")).toHaveValue("DE1");
  await findRegion(page, "BT1");
  await expect(showing).toContainText("Still showing DE1: East Midlands");
});

test("remembers the last postcode it found", async ({ page }) => {
  await open(page);
  await findRegion(page, "IV1");
  await expect(headline(page)).toHaveText("Any time is fine");
  await findRegion(page, "BT1");
  await expect(page.locator("#region")).toContainText("No forecast for BT1.");
  await page.reload();
  await expect(page.locator("#region")).toHaveText("Showing IV1: North Scotland");
  await expect(page.getByLabel("First half of your postcode")).toHaveValue("IV1");
  await expect(headline(page)).toHaveText("Any time is fine");
});

test("works in a browser that blocks storage", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } });
  });
  await open(page);
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  await findRegion(page, "IV1");
  await expect(headline(page)).toHaveText("Any time is fine");
});

test("allows the night only when asked, with the fire service warning", async ({ page }) => {
  await open(page);
  const daytime = page.getByLabel("When it could run");
  const warning = page.getByText("Dorset and Wiltshire Fire and Rescue");
  await expect(daytime).toHaveValue("day");
  await expect(warning).toHaveCount(0);
  await daytime.selectOption("day or night");
  await expect(page.locator(".night")).toHaveCount(0);
  await expect(headline(page)).toHaveText("Start at 2am on Wednesday");
  await expect(warning).toBeVisible();
  await choose(page, "What you are running", "car charge");
  await expect(daytime).toHaveValue("any");
  await expect(warning).toHaveCount(0);
  await choose(page, "What you are running", "drying load");
  await expect(daytime).toHaveValue("day");
});

test("changes the length in half hours, from 30 minutes to 12 hours", async ({ page }) => {
  await open(page);
  const lengths = await page.getByLabel("How long it takes").getByRole("option").allTextContents();
  expect([lengths.length, lengths[0], lengths[4], lengths.at(-1)]).toEqual([24, "30 minute", "2½ hour", "12 hour"]);
  await choose(page, "How long it takes", "8 hour");
  await expect(page.locator(".ask")).toContainText("When should I run an ");
  await expect(page.locator("#answer")).toContainText("Done by 3pm,");
});

test("lets people compare times with buttons and keys", async ({ page }) => {
  await open(page);
  const tried = page.locator(".try");
  await page.getByRole("button", { name: "Earlier" }).click();
  await expect(tried).toHaveText(/^11am tomorrow: \d+% less carbon than starting now, done by 1pm\.$/);
  await expect(page.locator(".was-best")).toHaveCount(1);
  await page.getByRole("button", { name: "Later" }).click();
  await expect(page.locator(".block.tried")).toHaveCount(0);

  await slider(page).press("Home");
  await expect(tried).toHaveText("Starting now: done by 5pm.");
  await expect(page.locator(".flag")).toHaveText("Now");
  await expect(page.getByRole("button", { name: "Earlier" })).toBeDisabled();
  await slider(page).press("End");
  await expect(page.getByRole("button", { name: "Later" })).toBeDisabled();
  await slider(page).press("a");
  await slider(page).press("ArrowLeft");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^midday on Wednesday: \d+% less carbon than starting now/);
  await day(page, "Tomorrow").click();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "11:30am tomorrow, the best time");
});

test("moves the block to a day's best start, and a phone's view with it", async ({ page }) => {
  await open(page);
  const first = await block(page).elementHandle();
  for (const [name, slot] of [["Today", 13], ["Wednesday", 90], ["Tomorrow", 42]] as const) {
    await day(page, name).click();
    await expect(page.locator(".view")).toHaveClass(/sliding/);
    await expect(day(page, name)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".day[aria-pressed=true]")).toHaveCount(1);
    await expect(async () => {
      const grip = (await page.locator(".grip").boundingBox())!;
      const [x] = await middle(page, slot + 1.5);
      expect(Math.abs(grip.x + grip.width / 2 - x)).toBeLessThan(1);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(page.viewportSize()!.width);
    }).toPass();
  }
  // Only the same element can slide. A new one would appear in place.
  expect(await block(page).evaluate((now, before) => now === before, first)).toBe(true);
  await expect(block(page)).toHaveCSS("transition-property", "clip-path");
  await slider(page).press("ArrowLeft");
  await expect(page.locator(".view")).not.toHaveClass(/sliding/);
});

test("moves the block at once for people who ask for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await day(page, "Today").click();
  await expect(block(page)).toHaveCSS("transition-duration", "0s");
});

test("lets people drag the block, or press where the job should start", async ({ page }) => {
  await open(page);
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  const tried = page.locator(".try");
  await slider(page).scrollIntoViewIfNeeded();
  await page.mouse.move(...await middle(page, 43));
  await page.mouse.down();
  await page.mouse.move(...await middle(page, 39));
  await expect(tried).toContainText("9:30am tomorrow: ");
  await page.mouse.up();
  await page.mouse.move(...await middle(page, 45));
  await expect(tried).toContainText("9:30am tomorrow: ");

  await page.mouse.click(...await middle(page, 50));
  await expect(tried).toContainText("3:30pm tomorrow: ");
  await slider(page).dispatchEvent("pointercancel");
});

test("keeps a phone's view still during a drag, then shows the day it ended on", async ({ page }, { project }) => {
  test.skip(project.name !== "phone", "A wide screen shows the whole forecast");
  await open(page);
  await day(page, "Today").click();
  const left = async () => Math.round((await page.locator(".hill").boundingBox())!.x);
  await expect.poll(left).toBe(0);
  await slider(page).scrollIntoViewIfNeeded();
  await page.mouse.move(...await middle(page, 14));
  await page.mouse.down();
  await page.mouse.move(...await middle(page, 36));
  await expect(page.locator(".try")).toContainText("8am tomorrow: ");
  expect(await left()).toBe(0);
  await page.mouse.up();
  await expect.poll(left).toBe(Math.round((-19 / 48) * 375));
});

test("puts the time being tried back to the best one when the question changes", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Earlier" }).click();
  await expect(page.locator(".block.tried")).toHaveCount(1);
  await choose(page, "How long it takes", "2½ hour");
  await expect(page.locator(".block.tried")).toHaveCount(0);
});

test("goes by wind and solar when the carbon forecast runs short, and says so", async ({ page }) => {
  const values = [9000, 9100, 9200, 9300, 9400, 12_000, 12_500, 12_500, 12_000, 9000, 8000, 7000, 6000];
  await open(page, { ...pastForecast(9), values, backup: true });
  await expect(headline(page)).toHaveText("Start at 5pm today");
  await expect(page.locator(".notice")).toContainText("This is a rougher guide than usual.");
  await expect(page.getByRole("heading", { name: "Wind and solar power across Great Britain" })).toBeVisible();
  await expect(page.locator(".flag")).toHaveText("5pm");
  await expect(page.locator(".day")).toHaveText(["Today5pmCleanest"]);
  expect(await clashes(page)).toEqual([]);
  await page.getByText("See every half hour as a table").click();
  await expect(page.getByRole("columnheader", { name: "GW of wind and solar" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "9.1", exact: true })).toBeVisible();
});

test("adds the chosen start to a calendar, unless it is now", async ({ page }) => {
  await open(page);
  const link = page.getByRole("link", { name: "Add to calendar" });
  const saved = async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(download.suggestedFilename()).toBe("off-peak.ics");
    return readFileSync(await download.path(), "utf8");
  };
  expect(await saved()).toContain("DTSTART:20261124T113000Z");
  await choose(page, "What you are running", "car charge");
  await page.getByRole("button", { name: "Earlier" }).click();
  expect(await saved()).toContain("SUMMARY:Start the car charge");
  await slider(page).press("Home");
  await expect(link).toHaveCount(0);
});

test("publishes the accuracy record, misses included", async ({ page }) => {
  await open(page);
  await expect(page.getByText("No evening has been checked yet.")).toBeVisible();

  const at = Date.parse("2026-11-22T18:00Z");
  const result = { start: at + 17 * HOUR, suggested: 100, sixPm: 200, best: 80 };
  await page.route("/api/evenings", (route) => route.fulfill({
    json: [{ at, backup: true, result }, { at: at - 24 * HOUR, backup: false, result: null }],
  }));
  await page.reload();
  const accuracy = page.locator("#accuracy");
  await expect(accuracy).toContainText("Over 1 evening, the suggested start had 50% less carbon than starting at 6pm.");
  await accuracy.getByText("See every evening as a table").click();
  await expect(accuracy.getByRole("row").nth(1)).toHaveText(/22 Nov 2026.*11am the next day \(backup\).*50% less.*60% less/);
  await expect(accuracy.getByRole("row").nth(2)).toHaveText(/21 Nov 2026.*No answer/);
  const spare = await page.evaluate(() => document.documentElement.clientWidth - document.documentElement.scrollWidth);
  expect(spare).toBe(0);

  await page.route("/api/evenings", (route) => route.fulfill({ status: 503, json: {} }));
  await page.reload();
  await expect(accuracy).toContainText("The record cannot be loaded at the moment.");
});
