import { expect, test, type Page } from "./fixtures";

// Telemetry consent UX pin, default-on model (Dec 22 2026): driven
// through the real panel + first-run notice against the real
// localStorage store. Covers: a fresh install defaults both switches
// ON with a one-time notice (Keep it on / Turn off); keep-on
// materializes the choice and never re-notifies; turn-off at the
// notice switches both off and purges the seeded queue; Escape keeps
// the default on; toggling a switch off discards its queued payloads
// in the viewer at once; queue expand/delete/delete-all work; and an
// install that declined under the old opt-in ask (ask settled, keys
// absent) stays OFF with no notice. On the pre-default-on base the
// fresh-install tests fail (switches off, ask instead of notice).

const USAGE_ONLY = {
  v: 1, day: "2026-12-12", platform: "macos", arch: "arm64", appVersion: "2.4.0", osMajor: 15,
  usage: { flowJoUsedDays: 1 },
};
const BOTH = {
  v: 1, day: "2026-12-13", platform: "macos", arch: "arm64", appVersion: "2.4.0", osMajor: 15,
  usage: { flowJoUsedDays: 3 }, reliability: { sessionsStarted: 1 },
};
async function seed(page: Page): Promise<void> {
  await page.addInitScript(
    ([usageOnly, both]) => {
      if (!sessionStorage.getItem("titer.telemetry-spec-seeded")) {
        sessionStorage.setItem("titer.telemetry-spec-seeded", "1");
        localStorage.removeItem("titer.telemetry.asked");
        localStorage.removeItem("titer.telemetry-usage");
        localStorage.removeItem("titer.telemetry-reliability");
      }
      localStorage.setItem(
        "titer.telemetry-queue-v1",
        JSON.stringify({ v: 1, lastSentDay: null, payloads: [usageOnly, both] }),
      );
      localStorage.setItem(
        "titer.telemetry-usage-v1",
        JSON.stringify({
          v: 1,
          analysesRunByType: { anova: 7 },
          graphsCreatedByType: {},
          importsByFormat: {},
          exportsByFormat: {},
          tableSizeBuckets: {},
          aiLastDayByClass: {},
          aiCountsByClass: {},
          mcpDistinctCount: 0,
          flowLastDay: null,
          flowJoUsedDays: 2,
        }),
      );
      const pad = (n: number) => String(n).padStart(2, "0");
      const now = new Date();
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      localStorage.setItem(
        "titer.telemetry-reliability-v1",
        JSON.stringify({
          v: 1,
          pendingDay: null,
          days: {
            [today]: {
              sessionsStarted: 3,
              cleanExits: 0,
              crashes: 0,
              errorClasses: {},
              coldStartBucket: {},
              largeOpenBuckets: {},
              updateStages: {},
              refusedLaunches: 0,
            },
          },
        }),
      );
    },
    [USAGE_ONLY, BOTH] as const,
  );
}

const usageSwitch = (page: Page) => page.getByRole("switch", { name: "Share anonymous usage counts" });
const reliabilitySwitch = (page: Page) => page.getByRole("switch", { name: "Share anonymous reliability counts" });
const notice = (page: Page) => page.getByRole("dialog", { name: "Anonymous telemetry is on" });

test("fresh install: notice says telemetry is on, switches default ON, Keep it on settles forever", async ({ page }) => {
  await seed(page);
  await page.goto("/tests/ui/telemetry-consent10.html");
  await expect(notice(page)).toBeVisible();
  await expect(notice(page).getByText(/Never collected:/)).toBeVisible();
  for (const name of ["Keep it on", "Turn off"]) {
    await expect(notice(page).getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expect(usageSwitch(page)).toBeChecked();
  await expect(reliabilitySwitch(page)).toBeChecked();
  // The preview shows this machine's real seeded counts for both kinds.
  await expect(page.getByText("From this machine")).toBeVisible();
  const preview = page.locator("pre").first();
  await expect(preview).toContainText('"anova": 7');
  await expect(preview).toContainText('"sessionsStarted": 3');
  await notice(page).getByRole("button", { name: "Keep it on", exact: true }).click();
  await expect(notice(page)).toBeHidden();
  const stored = await page.evaluate(() => [
    localStorage.getItem("titer.telemetry-usage"),
    localStorage.getItem("titer.telemetry-reliability"),
    localStorage.getItem("titer.telemetry.asked"),
  ]);
  expect(stored).toEqual(["1", "1", "1"]);
  await page.reload();
  await expect(notice(page)).toBeHidden();
  await expect(usageSwitch(page)).toBeChecked();
  await expect(reliabilitySwitch(page)).toBeChecked();
});

test("Turn off at the notice switches both off and purges the queued payloads", async ({ page }) => {
  await seed(page);
  await page.goto("/tests/ui/telemetry-consent10.html");
  await notice(page).getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(notice(page)).toBeHidden();
  await expect(usageSwitch(page)).not.toBeChecked();
  await expect(reliabilitySwitch(page)).not.toBeChecked();
  await expect(page.getByText("Nothing is queued.")).toBeVisible();
  await expect(page.getByText("Nothing is sent while both switches are off.")).toBeVisible();
  const stored = await page.evaluate(() => [
    localStorage.getItem("titer.telemetry-usage"),
    localStorage.getItem("titer.telemetry-reliability"),
  ]);
  expect(stored).toEqual(["0", "0"]);
  await page.reload();
  await expect(notice(page)).toBeHidden();
  await expect(usageSwitch(page)).not.toBeChecked();
});

test("turning usage off discards queued usage at once; queue viewer deletes per-item and all", async ({ page }) => {
  await seed(page);
  await page.goto("/tests/ui/telemetry-consent10.html");
  await notice(page).getByRole("button", { name: "Keep it on", exact: true }).click();
  await expect(page.getByText("2026-12-12 — usage")).toBeVisible();
  await expect(page.getByText("2026-12-13 — usage + reliability")).toBeVisible();
  // Expand the both-category item and read its JSON.
  await page.getByRole("button", { name: "Show queued payload for 2026-12-13" }).click();
  await expect(page.locator("pre").last()).toContainText('"sessionsStarted": 1');
  // Turn usage OFF: the discard must be visible immediately.
  await usageSwitch(page).click();
  await expect(usageSwitch(page)).not.toBeChecked();
  await expect(page.getByText("2026-12-12 — usage")).toBeHidden();
  await expect(page.getByText("2026-12-13 — reliability")).toBeVisible();
  const stored = await page.evaluate(() => localStorage.getItem("titer.telemetry-queue-v1"));
  expect(stored).not.toContain("flowJoUsedDays");
  // Per-item delete empties the queue to the honest empty state.
  await page.getByRole("button", { name: "Delete queued payload for 2026-12-13" }).click();
  await expect(page.getByText("Nothing is queued.")).toBeVisible();
});

test("delete-all empties a seeded queue from the container", async ({ page }) => {
  await seed(page);
  await page.goto("/tests/ui/telemetry-consent10.html");
  await notice(page).getByRole("button", { name: "Keep it on", exact: true }).click();
  await page.getByRole("button", { name: "Delete all queued payloads" }).click();
  await expect(page.getByText("Nothing is queued.")).toBeVisible();
  const stored = await page.evaluate(() => localStorage.getItem("titer.telemetry-queue-v1"));
  expect(stored).toBeNull();
});

test("Escape on the notice keeps the default on and persists", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("titer.telemetry-spec-seeded")) {
      sessionStorage.setItem("titer.telemetry-spec-seeded", "1");
      localStorage.removeItem("titer.telemetry.asked");
      localStorage.removeItem("titer.telemetry-usage");
      localStorage.removeItem("titer.telemetry-reliability");
    }
  });
  await page.goto("/tests/ui/telemetry-consent10.html");
  await expect(notice(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notice(page)).toBeHidden();
  await page.reload();
  await expect(notice(page)).toBeHidden();
  await expect(usageSwitch(page)).toBeChecked();
  await expect(reliabilitySwitch(page)).toBeChecked();
});

test("declined under the old opt-in ask: stays OFF, no notice", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("titer.telemetry-spec-seeded")) {
      sessionStorage.setItem("titer.telemetry-spec-seeded", "1");
      // "Not now" under the old model: ask settled, category keys absent.
      localStorage.setItem("titer.telemetry.asked", "1");
      localStorage.removeItem("titer.telemetry-usage");
      localStorage.removeItem("titer.telemetry-reliability");
    }
  });
  await page.goto("/tests/ui/telemetry-consent10.html");
  await expect(notice(page)).toBeHidden();
  await expect(usageSwitch(page)).not.toBeChecked();
  await expect(reliabilitySwitch(page)).not.toBeChecked();
  await page.reload();
  await expect(notice(page)).toBeHidden();
  await expect(usageSwitch(page)).not.toBeChecked();
});
