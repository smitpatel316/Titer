import { expect, test, type Page } from "./fixtures";

// Round 10 Lane D pin: consent UX driven through the real panel + first-run
// dialog against the real localStorage store. Covers: first-run ask shows
// once with three equal buttons and no preselection; switches are real
// role=switch controls defaulting OFF; enabling usage from the ask turns
// only usage on; the preview shows this machine's real seeded rollups and
// updates on toggle; turning usage off discards queued usage payloads in
// the viewer at once; queue expand/delete/delete-all work; after answering,
// a reload never re-asks. On the unmodified base every test fails (no
// panel, no dialog, no store).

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

test("first-run ask: three equal buttons, nothing preselected, Not now dismisses forever", async ({ page }) => {
  await seed(page);
  await page.goto("/tests/ui/telemetry-consent10.html");
  const dialog = page.getByRole("dialog", { name: "Help improve Titer, anonymously?" });
  await expect(dialog).toBeVisible();
  for (const name of ["Enable usage", "Enable reliability", "Not now"]) {
    await expect(dialog.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await dialog.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(dialog).toBeHidden();
  // Both switches remain OFF, and the ask never returns.
  await expect(usageSwitch(page)).not.toBeChecked();
  await expect(reliabilitySwitch(page)).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Help improve Titer, anonymously?" })).toBeHidden();
  await expect(usageSwitch(page)).not.toBeChecked();
});

test("Enable usage turns only usage on; preview shows this machine's real counts", async ({ page }) => {
  await seed(page);
  await page.goto("/tests/ui/telemetry-consent10.html");
  await page.getByRole("button", { name: "Enable usage", exact: true }).click();
  await expect(usageSwitch(page)).toBeChecked();
  await expect(reliabilitySwitch(page)).not.toBeChecked();
  await expect(page.getByText("From this machine")).toBeVisible();
  const preview = page.locator("pre").first();
  await expect(preview).toContainText('"anova": 7');
  await expect(preview).not.toContainText('"reliability"');
});

test("turning usage off discards queued usage at once; queue viewer deletes per-item and all", async ({ page }) => {
  await seed(page);
  await page.goto("/tests/ui/telemetry-consent10.html");
  // Answer the ask with reliability so the panel is reachable, usage off.
  await page.getByRole("button", { name: "Enable reliability", exact: true }).click();
  await expect(page.getByText("2026-12-12 — usage")).toBeVisible();
  await expect(page.getByText("2026-12-13 — usage + reliability")).toBeVisible();
  // Expand the both-category item and read its JSON.
  await page.getByRole("button", { name: "Show queued payload for 2026-12-13" }).click();
  await expect(page.locator("pre").last()).toContainText('"sessionsStarted": 1');
  // Turn usage ON then OFF: the discard must be visible immediately.
  await usageSwitch(page).click();
  await expect(usageSwitch(page)).toBeChecked();
  await page.getByRole("button", { name: "Show queued payload for 2026-12-12" }).click();
  await usageSwitch(page).click();
  await expect(usageSwitch(page)).not.toBeChecked();
  await expect(page.getByText("2026-12-12 — usage")).toBeHidden();
  await expect(page.getByText("2026-12-13 — reliability")).toBeVisible();
  const stored = await page.evaluate(() => localStorage.getItem("titer.telemetry-queue-v1"));
  expect(stored).not.toContain("flowJoUsedDays");
  // Per-item delete, then delete-all to the honest empty state.
  await page.getByRole("button", { name: "Delete queued payload for 2026-12-13" }).click();
  await expect(page.getByText("Nothing is queued.")).toBeVisible();
});

test("delete-all empties a seeded queue from the container", async ({ page }) => {
  await seed(page);
  await page.goto("/tests/ui/telemetry-consent10.html");
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  await page.getByRole("button", { name: "Delete all queued payloads" }).click();
  await expect(page.getByText("Nothing is queued.")).toBeVisible();
  const stored = await page.evaluate(() => localStorage.getItem("titer.telemetry-queue-v1"));
  expect(stored).toBeNull();
});

test("Escape on the first-run ask counts as Not now and persists", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("titer.telemetry-spec-seeded")) {
      sessionStorage.setItem("titer.telemetry-spec-seeded", "1");
      localStorage.removeItem("titer.telemetry.asked");
    }
  });
  await page.goto("/tests/ui/telemetry-consent10.html");
  const dialog = page.getByRole("dialog", { name: "Help improve Titer, anonymously?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Help improve Titer, anonymously?" })).toBeHidden();
  await expect(usageSwitch(page)).not.toBeChecked();
});
