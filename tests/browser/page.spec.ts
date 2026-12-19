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
const strip = (page: Page) => page.getByRole("slider", { name: "Start time" });
async function findRegion(page: Page, postcode: string) {
  await page.getByLabel("First half of your postcode").fill(postcode);
  await page.getByRole("button", { name: "Find region" }).click();
}

test("answers straight away for a 2 hour wash in the East Midlands", async ({ page }) => {
  await open(page);
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  await expect(page.locator("#answer")).toContainText("would finish at 1:30pm, with 51% less carbon than starting now.");
  await expect(page.getByText("Forecast collected at 2:30pm today. It reaches 2:30pm on Wednesday.")).toBeVisible();
  await expect(page.locator(".tab.set")).toHaveCount(4);
  await expect(page.locator(".reading")).toHaveText(["Now", "11:30am 51% less"]);
  await expect(page.locator(".plate").filter({ hasText: "Night" })).toHaveCount(4);
  await expect(page.getByRole("link", { name: "Carbon Intensity API" })).toBeVisible();
  await page.getByText("See every half hour as a table").click();
  await expect(page.getByRole("row")).toHaveCount(97);
});

test("fits the screen in two rows of 24 hours, or four of 12 on a phone", async ({ page }, { project }) => {
  await open(page);
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  const tops = await page.locator(".half").evaluateAll((halves) => halves.map((half) => half.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(project.name === "phone" ? 4 : 2);
  const spare = await page.evaluate(() => document.documentElement.clientWidth - document.documentElement.scrollWidth);
  expect(spare).toBe(0);
});

test("says what the bars measure and which day each row starts in", async ({ page }, { project }) => {
  await open(page);
  await expect(page.getByRole("heading", { name: "Carbon from electricity in the East Midlands: shorter bars are cleaner" })).toBeVisible();
  await expect(page.locator(".days span:visible")).toHaveText(project.name === "phone"
    ? ["Today", "Tomorrow", "Tomorrow", "Tomorrow", "Wednesday", "Wednesday"]
    : ["Today", "Tomorrow", "Tomorrow", "Wednesday"]);
});

/** Labels that overlap each other or leave the panel. */
const clashes = (page: Page) => page.evaluate(() => {
  const panel = document.querySelector(".casing")!.getBoundingClientRect();
  const found: string[] = [];
  for (const kind of [".reading", ".days span", ".axis span"]) {
    const labels = [...document.querySelectorAll(kind)].map((label) => ({ text: label.textContent, box: label.getBoundingClientRect() })).filter(({ box }) => box.width);
    labels.forEach(({ text, box }, i) => {
      if (box.left < panel.left || box.right > panel.right || box.top < panel.top) found.push(`${text} leaves the panel`);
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

test("writes the best time over its own bars", async ({ page }) => {
  await open(page);
  const reading = (await page.locator(".reading.is-best").boundingBox())!;
  const bars = await page.locator(".bar.best").evaluateAll((all) => [all[0]!.getBoundingClientRect().left, all.at(-1)!.getBoundingClientRect().right]);
  expect(Math.abs(reading.x - bars[0]!)).toBeLessThan(16);
  expect(reading.x).toBeLessThan(bars[1]!);
});

test("keeps its readings apart wherever the tabs are", async ({ page }) => {
  await open(page);
  await page.getByLabel("Daytime only").uncheck();
  await strip(page).press("Home");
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
  await expect(page.locator(".half")).toHaveCount(4);
  await expect(page.getByText("No forecast yet")).toHaveCount(0);
  release();
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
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
  await expect(page.getByText("No forecast yet").first()).toBeVisible();
  await expect(page.locator(".half")).toHaveCount(2);
});

test("explains tabs that cannot move, until a shorter job frees them", async ({ page }) => {
  await open(page, { ...pastForecast(9), values: [215, 219, 226, 231] });
  const help = page.locator(".try");
  await expect(help).toHaveText("This is the only daytime start that fits before the forecast ends at 4:30pm today. Try a shorter job, or check back later.");
  await expect(strip(page)).toHaveCSS("cursor", "default");
  await page.getByRole("button", { name: "30 minutes shorter" }).click();
  await expect(help).toContainText("Slide the blue tabs");
  await expect(strip(page)).toHaveCSS("cursor", "pointer");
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
  await expect(strip(page)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("button", { name: "Earlier" })).toBeDisabled();
  await strip(page).press("ArrowRight");
  await strip(page).click({ force: true });
  await expect(page.locator(".tab.set")).toHaveCount(0);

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
  await expect(page.locator(".tab.set")).toHaveCount(0);
  await page.getByRole("button", { name: "Later" }).click();
  await expect(page.getByText("Starting at 3pm today: just as clean, finishing at 5pm.")).toBeVisible();
  await expect(page.locator(".tab.set")).toHaveCount(4);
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
  const daytime = page.getByLabel("Daytime only");
  const warning = page.getByText("Dorset and Wiltshire Fire and Rescue");
  await expect(daytime).toBeChecked();
  await expect(warning).toHaveCount(0);
  await daytime.uncheck();
  await expect(headline(page)).toHaveText("Start at 2am on Wednesday");
  await expect(warning).toBeVisible();
  await page.getByRole("radio", { name: "Car charge" }).check();
  await expect(daytime).not.toBeChecked();
  await expect(warning).toHaveCount(0);
  await page.getByRole("radio", { name: "Dry" }).check();
  await expect(daytime).toBeChecked();
  await expect(page.locator("#answer")).toContainText("drying load");
});

test("changes the length in half hours, from 30 minutes to 12 hours", async ({ page }) => {
  await open(page);
  const length = page.locator("output");
  const shorter = page.getByRole("button", { name: "30 minutes shorter" });
  const longer = page.getByRole("button", { name: "30 minutes longer" });
  await expect(length).toHaveText("2 hours");
  await longer.click();
  await expect(length).toHaveText("2½ hours");
  for (let i = 0; i < 4; i += 1) await shorter.click();
  await expect(length).toHaveText("30 minutes");
  await expect(shorter).toBeDisabled();
  for (let i = 0; i < 23; i += 1) await longer.click();
  await expect(length).toHaveText("12 hours");
  await expect(longer).toBeDisabled();
});

test("lets people compare times with buttons and keys", async ({ page }) => {
  await open(page);
  const back = page.getByRole("button", { name: "Back to best time" });
  await expect(back).toBeDisabled();
  await page.getByRole("button", { name: "Earlier" }).click();
  await expect(page.locator(".try")).toContainText("Starting at 11am tomorrow: ");
  await expect(page.locator(".bar.best")).toHaveCount(4);
  await page.getByRole("button", { name: "Later" }).click();
  await expect(back).toBeDisabled();

  await strip(page).press("Home");
  await expect(page.locator(".try")).toContainText("Starting now: ");
  await expect(page.getByRole("button", { name: "Earlier" })).toBeDisabled();
  await strip(page).press("End");
  await expect(page.getByRole("button", { name: "Later" })).toBeDisabled();
  await strip(page).press("a");
  await strip(page).press("ArrowLeft");
  await expect(strip(page)).toHaveAttribute("aria-valuetext", /^Starting at midday on Wednesday: \d+% more carbon than the best time/);
  await back.click();
  await expect(strip(page)).toBeFocused();
  await expect(strip(page)).toHaveAttribute("aria-valuetext", "11:30am tomorrow, the best time");
});

test("lets people drag the blue tabs, or press where the job should start", async ({ page }) => {
  await open(page);
  await expect(headline(page)).toHaveText("Start at 11:30am tomorrow");
  const middle = async (slot: number) => {
    const box = (await page.locator(".tab").nth(slot).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await strip(page).scrollIntoViewIfNeeded();
  await page.mouse.move(...await middle(43));
  await page.mouse.down();
  await page.mouse.move(...await middle(39));
  await expect(page.locator(".try")).toContainText("Starting at 9:30am tomorrow: ");
  await page.mouse.move(2, 2);
  await page.mouse.up();
  await page.mouse.move(...await middle(45));
  await expect(page.locator(".try")).toContainText("Starting at 9:30am tomorrow: ");

  await page.mouse.click(...await middle(4));
  await expect(page.locator(".try")).toContainText("Starting at 4:30pm today: ");
  await strip(page).dispatchEvent("pointercancel");
});

test("puts the time being tried back to the best one when the question changes", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Earlier" }).click();
  await page.getByRole("button", { name: "30 minutes longer" }).click();
  await expect(page.getByRole("button", { name: "Back to best time" })).toBeDisabled();
});

test("goes by wind and solar when the carbon forecast runs short, and says so", async ({ page }) => {
  const values = [9000, 9100, 9200, 9300, 9400, 12_000, 12_500, 12_500, 12_000, 9000, 8000, 7000, 6000];
  await open(page, { ...pastForecast(9), values, backup: true });
  await expect(headline(page)).toHaveText("Start at 5pm today");
  await expect(page.locator(".notice")).toContainText("This is a rougher guide than usual.");
  await expect(page.getByRole("heading", { name: "Wind and solar power across Great Britain: taller bars are cleaner" })).toBeVisible();
  await expect(page.locator(".reading")).toHaveText(["5pm"]);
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
  await page.getByRole("radio", { name: "Car charge" }).check();
  await page.getByRole("button", { name: "Earlier" }).click();
  expect(await saved()).toContain("SUMMARY:Start the car charge");
  await strip(page).press("Home");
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
