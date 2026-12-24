// Plane 8 lane B — pinned-followups UI pins (seq 780, 783 remainders).
//
// 780: the web fallback menu bar carries ONE Tab stop (roving tabindex)
// with ArrowLeft/Right/Home/End between menus; Enter still opens the
// popup and Escape returns focus to the invoker button. On base every
// menu button is its own Tab stop and arrows do nothing.
// 783: TabBar Alt+ArrowLeft/Right is the keyboard equivalent of dragging
// a project tab (moveTab): order changes, focus stays on the moved tab,
// the move is announced. On base Alt+Arrow falls into the plain-arrow
// branch (focus+activate neighbour) and the order never changes.
// The TabBar leg drives the REAL AppShell via the existing
// undo-routing4 fixture (no new AppShell fixture).

import { expect, test } from "./fixtures";

const BAR = "#titer-fallback-menubar button";

async function tabIndexes(page: import("./fixtures").Page): Promise<number[]> {
  return page.locator(BAR).evaluateAll((els) => els.map((e) => (e as HTMLButtonElement).tabIndex));
}

test("780: fallback menubar is one Tab stop with arrow/Home/End navigation", async ({ page }) => {
  await page.goto("/tests/ui/pinned-followups8.html", { waitUntil: "commit" });
  const buttons = page.locator(BAR);
  await expect(buttons).toHaveCount(4, { timeout: 30000 });
  expect(await buttons.allTextContents()).toEqual(["File", "Edit", "Window", "Help"]);
  // Exactly the first button is tabbable; the rest leave the tab order.
  expect(await tabIndexes(page)).toEqual([0, -1, -1, -1]);

  await buttons.first().focus();
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(buttons.nth(1)).toBeFocused();
  expect(await tabIndexes(page)).toEqual([-1, 0, -1, -1]);
  await page.keyboard.press("ArrowRight");
  await expect(buttons.nth(2)).toBeFocused();
  await page.keyboard.press("End");
  await expect(buttons.nth(3)).toBeFocused();
  await page.keyboard.press("ArrowRight"); // wraps to the first menu
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("ArrowLeft"); // wraps back to the last
  await expect(buttons.nth(3)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(buttons.first()).toBeFocused();

  // Enter still opens the popup; Escape closes it and focus returns to
  // the invoker (roving follows focus back).
  await page.keyboard.press("ArrowRight");
  await expect(buttons.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator('[role="menu"]')).toBeVisible({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await expect(page.locator('[role="menu"]')).toHaveCount(0);
  await expect(buttons.nth(1)).toBeFocused();
  expect(await tabIndexes(page)).toEqual([-1, 0, -1, -1]);
});

async function tabTitles(page: import("./fixtures").Page): Promise<string[]> {
  return page.locator('[role="tablist"][aria-label="Open projects"] [role="tab"]').evaluateAll((els) =>
    els.map((e) => (e.textContent ?? "").trim()),
  );
}

async function focusedText(page: import("./fixtures").Page): Promise<string> {
  return page.evaluate(() => (document.activeElement?.textContent ?? "").trim());
}

// Tab titles are DERIVED from position ("Untitled", "Untitled (2)", … —
// tabInfos uniquifies by index), so three blank tabs read identically
// before and after a reorder. Track the moved tab by identity instead:
// it is the ACTIVE (aria-selected) tab we activated at index 0, and the
// bundle's focus must stay on that same div as it moves.
async function selectedAndFocusedIndex(page: import("./fixtures").Page): Promise<[number, number]> {
  return page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('[aria-label="Open projects"] [role="tab"]'));
    return [
      tabs.findIndex((t) => t.getAttribute("aria-selected") === "true"),
      tabs.indexOf(document.activeElement as Element),
    ];
  });
}

test("783: Alt+Arrow reorders project tabs from the keyboard, focus stays on the moved tab", async ({ page }) => {
  test.setTimeout(300000);
  // Lane F: this spec is about tab reorder, not launch dialogs. The
  // Welcome selector (500 ms decision timer) mounts over blank tabs
  // and intercepts the next New-tab click whenever it lands first —
  // the original double-click raced it. Seed welcome off (guide /
  // What's New are seeded seen in fixtures.ts).
  await page.addInitScript(() => {
    try { localStorage.setItem("titer.show-welcome", "false"); } catch { /* storage unavailable */ }
  });
  await page.goto("/tests/ui/undo-routing4.html", { waitUntil: "commit" });
  const newTab = page.getByRole("button", { name: "New tab", exact: true });
  await expect(newTab).toBeVisible({ timeout: 180000 });
  await newTab.click();
  await newTab.click();
  await expect.poll(() => tabTitles(page), { timeout: 30000 }).toEqual(["Untitled", "Untitled (2)", "Untitled (3)"]);

  // Activate the first tab and focus its div. Alt+Arrow below never
  // switches projects, so nothing steals focus back during the
  // reorder assertions.
  await page.locator('[aria-label="Open projects"] [role="tab"]').first().click();
  // Wait for the activation to settle observably — first tab selected
  // — instead of a readiness sleep (Lane F).
  await expect
    .poll(() => selectedAndFocusedIndex(page), { timeout: 10000 })
    .toEqual([0, expect.any(Number)]);
  await page.locator('[aria-label="Open projects"] [role="tab"]').first().focus();
  await expect.poll(() => focusedText(page), { timeout: 10000 }).toBe("Untitled");

  // Move the active first tab right twice. On base Alt+Arrow lands in
  // the plain-arrow branch (focus+activate the neighbour): the SELECTED
  // tab would jump to a different project and the announcer stays empty.
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(() => selectedAndFocusedIndex(page), { timeout: 10000 }).toEqual([1, 1]);
  await expect(page.getByTestId("tabbar-announcer")).toHaveText("Untitled moved to position 2 of 3");

  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(() => selectedAndFocusedIndex(page), { timeout: 10000 }).toEqual([2, 2]);
  await expect(page.getByTestId("tabbar-announcer")).toHaveText("Untitled (2) moved to position 3 of 3");

  // At the end Alt+ArrowRight is a no-op (no wrap, no crash). The
  // 500 ms is a negative-proof window — asserting nothing happens
  // needs a window for the wrong thing to happen in (Lane F).
  await page.keyboard.press("Alt+ArrowRight");
  await page.waitForTimeout(500);
  expect(await selectedAndFocusedIndex(page)).toEqual([2, 2]);

  // And back left once.
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(() => selectedAndFocusedIndex(page), { timeout: 10000 }).toEqual([1, 1]);
});
