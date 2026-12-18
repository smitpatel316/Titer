import { expect, test } from "./fixtures";

// Seq 953: one selection model across table and graph (headless,
// mocked Tauri bridge — simulated leg, not a hosted-desktop leg).
// Selecting rows in the grid rings those rows' points on the table's
// graph (the inspector's Selected points section counts them);
// picking a point on the graph lights its row header in the grid;
// Escape on the graph clears the shared selection for both surfaces;
// a selection scoped to the first table applies nowhere on the
// second table's graph. All waits are observable-state waits.

const loadFixture = async (page: import("@playwright/test").Page) => {
  test.setTimeout(300000);
  await page.goto("/tests/ui/seq953-selection.html", { waitUntil: "commit" });
  const grid = page.getByRole("grid", { name: "Data table: Dose" });
  await expect(grid).toBeVisible({ timeout: 180000 });
  return grid;
};

const selectedPoints = (page: import("@playwright/test").Page) =>
  page.getByText(/Selected points \(\d+\)/);

test("rows selected in the table ring on its graph; Escape clears both", async ({ page }) => {
  await loadFixture(page);
  const input = page.locator("input[aria-activedescendant]").first();
  await input.focus();
  // Rows 1-2 (data rows 0-1) in the active column.
  await page.keyboard.press("Shift+ArrowDown");
  await expect(input).toHaveAttribute("aria-label", /2 cells selected/);

  await page.getByRole("button", { name: "Show Graph" }).click();
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });
  // Ctrl + Treated points on rows 0-1: 4 points ring.
  await expect(selectedPoints(page)).toContainText("Selected points (4)", { timeout: 60000 });

  // Escape on the graph clears the shared selection.
  await page.keyboard.press("Escape");
  await expect(selectedPoints(page)).toHaveCount(0);
});

test("a point picked on the graph lights its row in the table", async ({ page }) => {
  await loadFixture(page);
  await page.getByRole("button", { name: "Show Graph" }).click();
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });

  // Find the Ctrl point whose value is 13 (data row 3 — not the
  // table's resting row) by hovering each drawn marker and reading
  // Plotly's hover label; press-release there picks that one point.
  const centres = await page.evaluate(() =>
    [...document.querySelectorAll(".js-plotly-plot .scatterlayer path")]
      .filter((p) => (p.getAttribute("d") ?? "").length > 10)
      .map((p) => {
        const box = p.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }),
  );
  expect(centres.length).toBeGreaterThan(1);
  const hover13 = async () =>
    page.evaluate(() => document.querySelector(".hovertext")?.textContent ?? "");
  let pressed = false;
  for (const c of centres) {
    await page.mouse.move(c.x, c.y);
    try {
      await expect.poll(hover13, { timeout: 3000 }).toContain("13");
      pressed = true;
      break;
    } catch {
      // another marker: hover the next
    }
  }
  if (!pressed) throw new Error("Ctrl 13 point not found by hover");
  await page.mouse.down();
  await page.mouse.up();
  await expect(selectedPoints(page)).toContainText("Selected points (1)", { timeout: 60000 });

  await page.getByRole("button", { name: "Show Table" }).click();
  const grid = page.getByRole("grid", { name: "Data table: Dose" });
  await expect(grid).toBeVisible();
  // The picked point's row header (Row 4, value 13) carries the
  // selection tint; Row 1's header is lit by the grid's resting
  // cursor. Exactly those two headers are lit.
  const lit: string[] = [];
  for (const r of [1, 2, 3, 4]) {
    const cls = await page.getByRole("rowheader", { name: `Row ${r}`, exact: true }).getAttribute("class");
    if (cls?.includes("bg-control")) lit.push(`Row ${r}`);
  }
  // Sweep 140: the exact rows, not just a count of two — any wrong
  // reflected row plus the resting row also counts to two.
  expect(lit, `resting Row 1 + reflected Row 4 lit, got ${lit.join(",")}`).toEqual(["Row 1", "Row 4"]);
});

test("a selection from the first table applies nowhere on the second table's graph", async ({ page }) => {
  await loadFixture(page);
  const input = page.locator("input[aria-activedescendant]").first();
  await input.focus();
  await page.keyboard.press("Shift+ArrowDown");
  await expect(input).toHaveAttribute("aria-label", /2 cells selected/);

  await page.getByRole("button", { name: "Show Other Graph" }).click();
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });
  // The graph has drawn; no Selected points section may appear for a
  // selection scoped to the other table.
  await expect(page.getByRole("img", { name: /Other Graph/ })).toBeVisible();
  await expect(selectedPoints(page)).toHaveCount(0);
});
