// Lane C pins (Plane Round 5, stacked on plane2/navigator-zoom #144):
// seq 316's native-menu leg — the sidebar table row's right-click menu
// ("Add as Source to Graph" submenu) — driven through the real
// ProjectSidebar in the web fixture. popupMenu's web fallback renders
// the same items/actions as an HTML menu, so the candidate list and
// the setGraphSources action are exercised end-to-end here; only
// Tauri's native Menu.new/popup rendering itself is not (Mac GUI
// check for Atlas: right-click a table row in the desktop app, open
// the submenu, pick a graph, confirm it gains the extra source).
import { expect, test, type Page } from "./fixtures";

async function openFixture(page: Page) {
  await page.goto("/tests/ui/navigator-zoom2.html");
  await expect(page.getByRole("button", { name: /Source table Alpha Data/ })).toBeVisible({ timeout: 60000 });
}

test.beforeEach(async ({ page }) => {
  await openFixture(page);
});

async function rightClickRow(page: Page, rowName: RegExp) {
  const row = page.getByRole("treeitem", { name: rowName }).first();
  await expect(row).toBeVisible();
  await row.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible({ timeout: 10000 });
}

test("316 menu: Add as Source to Graph adds the table via the popup menu", async ({ page }) => {
  await rightClickRow(page, /Beta Data/);
  const addItem = page.getByRole("menuitem", { name: /Add as Source to Graph/ });
  await expect(addItem).toBeVisible();
  await expect(addItem).toHaveAttribute("aria-haspopup", "menu");
  await addItem.click();
  // The submenu lists the same-type graph(s) only: Alpha's graph,
  // named by its type label in the tree.
  const pick = page.getByRole("menuitem", { name: /Individual/ });
  await expect(pick).toBeVisible({ timeout: 10000 });
  await pick.click();
  // The graph gained Beta as an extra source (header chip tooltip).
  await expect(page.getByRole("button", { name: /Source table Alpha Data/ })).toHaveAttribute(
    "title",
    /also: Beta Data/,
    { timeout: 10000 },
  );
  // Second time: Beta is already a source, so the submenu is gone.
  await rightClickRow(page, /Beta Data/);
  await expect(page.getByRole("menuitem", { name: /Add as Source to Graph/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("316 menu: no Add-as-Source submenu when no same-type graph qualifies", async ({ page }) => {
  // Gamma is an XY table with no graph of its own and no other XY
  // graph in the project: the submenu must not appear at all.
  await rightClickRow(page, /Gamma XY/);
  await expect(page.getByRole("menuitem", { name: /Add as Source to Graph/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden({ timeout: 10000 });
});
