import { expect, test } from "./fixtures";

// Lane H (plane3/remainders-round12): DOM proof for the two new
// surfaces — the competing-risks stacked-step graph draws its cause
// bands, and a figure's live-results panel shows the bound analysis's
// table. Zero page/console errors are enforced by ./fixtures.
test("cumulative-incidence graph draws stacked cause curves", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/remainders3.html?view=graph");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();
  await expect(page.getByText("Cause 1").first()).toBeVisible();
  await expect(page.getByText("Cause 2").first()).toBeVisible();
});

test("figure live-results panel shows the bound analysis table", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/remainders3.html?view=figure");

  await expect(page.getByText("Mean difference")).toBeVisible();
  await expect(page.getByText("1.5").first()).toBeVisible();
  await expect(page.getByText("Statistic")).toBeVisible();
  // The add-results affordance is in the Panels inspector.
  await expect(page.getByRole("button", { name: "Add Results Panel" })).toBeVisible();
});
