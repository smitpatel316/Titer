// Seq 950 — Groups on X, headless mocked-bridge E2E (SIMULATED: Chromium +
// real Plotly rendering of the real figure builders; no native Tauri app,
// no real dialogs, no hosted desktop leg claimed).
import { expect, test } from "./fixtures";

test("separated grouped bars label each group block on X and keep the legend", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/groups-on-x.html?view=bands");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();

  // One axis annotation per group block, named for its group.
  const annotations = page.locator(".js-plotly-plot .annotation");
  await expect(annotations.filter({ hasText: "Drug" })).toBeVisible();
  await expect(annotations.filter({ hasText: "Placebo" })).toBeVisible();
  await expect(annotations).toHaveCount(2);

  // Legend interplay: the colour legend still lists both groups.
  const legend = page.locator(".js-plotly-plot .legend");
  await expect(legend.filter({ hasText: "Drug" })).toBeVisible();
  await expect(legend.filter({ hasText: "Placebo" })).toBeVisible();
});

test("ungrouped graph draws no group bands", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/groups-on-x.html?view=plain");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();
  await expect(page.locator(".js-plotly-plot .annotation")).toHaveCount(0);
});
