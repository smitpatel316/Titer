import { expect, test } from "./fixtures";

// Visual proof for the new main-branch types (plane5 lane B items 1–2):
// the raincloud composes half-violin + box + points; the slopegraph joins
// each item across the two conditions with its name at both ends.
for (const view of ["raincloud", "slopegraph"] as const) {
  test(`${view} renders`, async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(`/tests/ui/graph-types5.html?view=${view}`);
    await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();
    await expect(page.getByText(view === "raincloud" ? "Raincloud" : "Slopegraph").first()).toBeVisible();
    if (view === "slopegraph") {
      await expect(page.getByText("alpha", { exact: true }).first()).toBeVisible();
      await expect(page.getByText("theta", { exact: true }).first()).toBeVisible();
    }
    await page.screenshot({ path: `/tmp/plane5-${view}.png` });
  });
}
