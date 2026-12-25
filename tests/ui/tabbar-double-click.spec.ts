// Tab-bar double-click → new tab, driven on the real AppShell via
// the undo-routing4 fixture (same surface as pinned-followups8's
// TabBar leg). Double-clicking the bar's empty area opens a blank
// tab; a single click there, a double-click on a tab, and a
// double-click on a tab's × (which closes on the first click,
// leaving the second to land on vacated empty area) open nothing.

import { expect, test, type Page } from "./fixtures";

const TABLIST = '[role="tablist"][aria-label="Open projects"]';
const TABS = `${TABLIST} [role="tab"]`;

async function tabTitles(page: Page): Promise<string[]> {
  return page.locator(TABS).evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));
}

/** A point on the bar's empty area: inside the tablist, clear of the
 *  tabs (max 224px each) and of the pinned "+" button. */
async function emptyAreaPoint(page: Page): Promise<{ x: number; y: number }> {
  const bar = await page.locator(TABLIST).boundingBox();
  const plus = await page.getByRole("button", { name: "New tab", exact: true }).boundingBox();
  if (!bar || !plus) throw new Error("tab bar geometry unavailable");
  return { x: plus.x - 24, y: bar.y + bar.height / 2 };
}

test("double-clicking the tab bar's empty area opens a new tab", async ({ page }) => {
  test.setTimeout(300000);
  // Same launch-dialog seeding as pinned-followups8: the Welcome
  // selector mounts over blank tabs and intercepts clicks.
  await page.addInitScript(() => {
    try { localStorage.setItem("titer.show-welcome", "false"); } catch { /* storage unavailable */ }
  });
  await page.goto("/tests/ui/undo-routing4.html", { waitUntil: "commit" });
  await expect(page.getByRole("button", { name: "New tab", exact: true })).toBeVisible({
    timeout: 180000,
  });
  await expect.poll(() => tabTitles(page), { timeout: 30000 }).toEqual(["Untitled"]);

  // Single click on the empty area: unchanged, no tab. The 500 ms is
  // a negative-proof window for the wrong thing to happen in.
  const empty = await emptyAreaPoint(page);
  await page.mouse.click(empty.x, empty.y);
  await page.waitForTimeout(500);
  expect(await tabTitles(page)).toEqual(["Untitled"]);

  // Double-click the empty area: one blank tab, made active.
  await page.mouse.dblclick(empty.x, empty.y);
  await expect
    .poll(() => tabTitles(page), { timeout: 30000 })
    .toEqual(["Untitled", "Untitled (2)"]);
  await expect(page.locator(TABS).nth(1)).toHaveAttribute("aria-selected", "true");

  // Double-click a tab itself: activates it, opens nothing.
  await page.locator(TABS).first().dblclick();
  await page.waitForTimeout(500);
  expect(await tabTitles(page)).toEqual(["Untitled", "Untitled (2)"]);
  await expect(page.locator(TABS).first()).toHaveAttribute("aria-selected", "true");

  // Double-click the second tab's ×: the first click closes it; the
  // second lands on the vacated empty area and must not open a
  // replacement tab.
  await page.getByRole("button", { name: "Close Untitled (2)", exact: true }).dblclick();
  await expect.poll(() => tabTitles(page), { timeout: 30000 }).toEqual(["Untitled"]);
  await page.waitForTimeout(500);
  expect(await tabTitles(page)).toEqual(["Untitled"]);
});
