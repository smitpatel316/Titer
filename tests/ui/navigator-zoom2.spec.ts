// Lane B pins (Plane Round 2): search filter chips + announced counts
// (317), source-link tooltips (318), keyboard zoom and buttons (319),
// hover preview with a once-per-version thumbnail (327), and dragging a
// table onto the open graph as a source table (316). All through the
// real sidebar + graph/figure views (navigator-zoom2.html).
import { expect, test, type Page } from "./fixtures";

async function openFixture(page: Page) {
  await page.goto("/tests/ui/navigator-zoom2.html");
  // The seeded graph is active and plotted.
  await expect(page.getByRole("button", { name: /Source table Alpha Data/ })).toBeVisible({ timeout: 60000 });
}

test.beforeEach(async ({ page }) => {
  await openFixture(page);
});

test("317: filter chips toggle typed filters and the count is announced", async ({ page }) => {
  const field = page.getByLabel("Search project");
  await field.fill("a");
  // Chips appear, keyboard-reachable toggle buttons.
  const tables = page.getByRole("button", { name: "Tables", exact: true });
  await expect(tables).toBeVisible();
  await expect(tables).toHaveAttribute("aria-pressed", "false");
  const status = page.getByTestId("search-count");
  await expect(status).toHaveText(/results?$/);
  const before = (await status.textContent()) ?? "";
  await tables.click();
  await expect(tables).toHaveAttribute("aria-pressed", "true");
  await expect(status).not.toHaveText(before);
  // Typed token matches the chip state.
  await expect(field).toHaveValue(/#t/);
  // Untoggling restores.
  await tables.click();
  await expect(tables).toHaveAttribute("aria-pressed", "false");
  await expect(field).not.toHaveValue(/#t/);
});

test("318: sidebar child tooltip and graph header name the source table", async ({ page }) => {
  // Sidebar graph row: native tooltip carries the source (visible text
  // stays the bare name).
  const tip = page.locator('span[title^="Individual values — from Alpha Data"], span[title*="— from Alpha Data"]');
  await expect(tip).toHaveCount(1);
  // Graph header: a real button naming + tooltipping the source.
  const chip = page.getByRole("button", { name: "Source table Alpha Data. Open it." });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("title", /Source table: Alpha Data/);
  await chip.click();
  // Opens the source table (blank pane replaces the graph).
  await expect(page.getByTestId("blank-pane")).toBeVisible();
});

test("319: graph keyboard zoom (+/-/0) and visible zoom buttons", async ({ page }) => {
  const plot = page.getByLabel(/Press \+ to zoom in/);
  await expect(plot).toBeVisible();
  const zoomIn = page.getByRole("button", { name: /^Zoom in,/ });
  const zoomOut = page.getByRole("button", { name: /^Zoom out,/ });
  await expect(zoomIn).toBeVisible();
  await expect(zoomOut).toBeVisible();
  // At the fit there is no reset button yet.
  await expect(page.getByRole("button", { name: /Reset zoom to fit/ })).toHaveCount(0);
  await plot.click();
  await page.keyboard.press("+");
  const reset = page.getByRole("button", { name: /Reset zoom to fit/ });
  await expect(reset).toBeVisible();
  await expect(reset).toHaveText(/\d+%/);
  await page.keyboard.press("0");
  await expect(page.getByRole("button", { name: /Reset zoom to fit/ })).toHaveCount(0);
  // The buttons do the same job.
  await zoomIn.click();
  await expect(reset).toBeVisible();
  await reset.click();
  await expect(page.getByRole("button", { name: /Reset zoom to fit/ })).toHaveCount(0);
});

test("319: figure canvas keyboard zoom", async ({ page }) => {
  await page.getByRole("treeitem", { name: /Figure 1/ }).click();
  const canvas = page.getByRole("region", { name: /Figure canvas/ });
  await expect(canvas).toBeVisible();
  await canvas.focus();
  await page.keyboard.press("+");
  const reset = page.getByRole("button", { name: /Reset zoom to fit/ });
  await expect(reset).toBeVisible();
  await page.keyboard.press("0");
  await expect(page.getByRole("button", { name: /Reset zoom to fit/ })).toHaveCount(0);
});

test("327: row hover shows a preview card; the graph thumbnail renders once", async ({ page }) => {
  const graphRow = page.getByRole("treeitem", { name: /Individual values|Individual/ });
  await graphRow.first().hover();
  const card = page.getByRole("tooltip", { name: /Preview of/ });
  await expect(card).toBeVisible({ timeout: 10000 });
  await expect(card).toContainText("From Alpha Data");
  const img = card.locator("img");
  await expect(img).toBeVisible({ timeout: 30000 });
  const src1 = await img.getAttribute("src");
  expect(src1).toMatch(/^blob:/);
  // Leave and hover again: same cached URL, no re-render.
  await page.mouse.move(10, 10);
  await expect(card).toBeHidden();
  await graphRow.first().hover();
  await expect(card).toBeVisible({ timeout: 10000 });
  await expect(card.locator("img")).toHaveAttribute("src", src1 as string);
  // A table row's card states its facts and shows no raster.
  await page.getByRole("treeitem", { name: /Beta Data/ }).hover();
  const tableCard = page.getByRole("tooltip", { name: /Preview of Beta Data/ });
  await expect(tableCard).toBeVisible({ timeout: 10000 });
  await expect(tableCard).toContainText("column table · 4 rows × 2 data columns");
  await expect(tableCard.locator("img")).toHaveCount(0);
});

async function dragRowToGraph(page: Page, rowName: RegExp) {
  const row = page.getByRole("treeitem", { name: rowName }).first();
  await expect(row).toBeVisible();
  const box = await row.boundingBox();
  const zone = page.locator("[data-graph-source-drop]");
  await expect(zone).toBeVisible();
  const zbox = await zone.boundingBox();
  expect(box && zbox).toBeTruthy();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(zbox!.x + zbox!.width / 2, zbox!.y + zbox!.height / 2, { steps: 20 });
  await page.mouse.up();
}

test("316: dragging a table onto the graph adds it as a source; refusals are announced", async ({ page }) => {
  const status = page.getByTestId("sidebar-announcer");
  await dragRowToGraph(page, /Beta Data/);
  await expect(status).toHaveText(/Beta Data added as a source table of/, { timeout: 10000 });
  // The header chip's tooltip now lists it as an extra source.
  await expect(page.getByRole("button", { name: /Source table Alpha Data/ })).toHaveAttribute(
    "title",
    /also: Beta Data/,
  );
  // The primary table itself is refused by name.
  await dragRowToGraph(page, /Alpha Data/);
  await expect(status).toHaveText(/already this graph's source table/, { timeout: 10000 });
  // A different table type is refused by name.
  await dragRowToGraph(page, /Gamma XY/);
  await expect(status).toHaveText(/table type differs/, { timeout: 10000 });
  // Dragging Beta again: already a source.
  await dragRowToGraph(page, /Beta Data/);
  await expect(status).toHaveText(/already a source table of/, { timeout: 10000 });
});
