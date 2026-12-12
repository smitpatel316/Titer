import { expect, test } from "@playwright/test";

test("GraphView renders a live Plotly chart and inspector controls without runtime errors", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/graph-and-figure.html?view=graph");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();
  await expect(page.getByText("Group Comparison").first()).toBeVisible();

  await page.getByRole("button", { name: "Show Figure" }).click();
  await expect(page.getByText("Summary Figure").first()).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("FigureView renders a live panel alongside a missing-graph placeholder and removes it cleanly", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/graph-and-figure.html?view=figure");

  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();
  await expect(page.getByText("1 panel couldn't be drawn — its graph is missing.")).toBeVisible();
  await expect(page.getByText("“Deleted Curve” is missing.")).toBeVisible();

  await page.getByRole("button", { name: "Remove Panel" }).click();
  await expect(page.getByText("“Deleted Curve” is missing.")).toBeHidden();
  await expect(page.getByText("1 panel couldn't be drawn — its graph is missing.")).toBeHidden();
  expect(pageErrors).toEqual([]);
});
