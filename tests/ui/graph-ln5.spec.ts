import { expect, test } from "./fixtures";

// Visual proof for the plane5 ln-ticks fixes (stacked on #149): tick labels
// at 3 significant figures (no "2.71828" noise on screen) and the two graph
// alerts stacked on separate lines instead of printing over each other.
test("ln axis labels are short and both alerts read on their own line", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/tests/ui/graph-ln5.html");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();

  // Tick labels: the rounded figures render, the full-precision decimals do not.
  await expect(page.getByText("2.72", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("2980", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("2.71828", { exact: true })).toHaveCount(0);
  await expect(page.getByText("2980.96", { exact: true })).toHaveCount(0);

  // Both alerts are on the canvas, at different heights (stacked, not overprinted).
  const alertA = page.getByText("Error bars are on, but this graph has no error values to show.").first();
  const alertB = page.getByText(/points fall outside the axes/).first();
  await expect(alertA).toBeVisible();
  await expect(alertB).toBeVisible();
  const boxA = await alertA.boundingBox();
  const boxB = await alertB.boundingBox();
  expect(boxA).not.toBeNull();
  expect(boxB).not.toBeNull();
  expect(Math.abs(boxA!.y - boxB!.y)).toBeGreaterThan(10);

  await page.screenshot({ path: "/tmp/plane5-ln-ticks.png" });
});
