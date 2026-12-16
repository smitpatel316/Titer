// Lane E pins through the real graph fixture (graph-and-figure.html):
// the corner resize slider (356), the graph Font choice (352), and legend
// direct edit (355) — second press on a legend entry renames its data set.
import { expect, test } from "./fixtures";

test("corner resize slider resizes both sides from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/graph-and-figure.html?view=graph");
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();

  const corner = page.getByRole("slider", { name: "Resize width and height" });
  await expect(corner).toBeVisible();
  await expect(corner).toHaveAttribute("aria-valuetext", "640 × 460 pixels");
  await corner.focus();
  await page.keyboard.press("ArrowRight");
  await expect(corner).toHaveAttribute("aria-valuetext", "650 × 460 pixels");
  await page.keyboard.press("ArrowUp");
  await expect(corner).toHaveAttribute("aria-valuetext", "650 × 470 pixels");
});

test("the Text section offers the graph Font choice", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/graph-and-figure.html?view=graph");
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();

  // The Draw toolbar also has a "Text" tool; the Format panel section is the later one.
  await page.getByRole("button", { name: "Text", exact: true }).last().click();
  await expect(page.getByText("Font size (px)")).toBeVisible();
  await expect(page.getByText("The graph’s font for every text")).toBeVisible();
});

test("second press on a legend entry renames its data set in place", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/graph-text2.html");
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();

  const entry = page.locator(".legendtext").filter({ hasText: "Ctrl" }).first();
  await expect(entry).toBeVisible();
  await entry.click();
  await entry.click();
  const field = page.getByLabel("Legend entry");
  await expect(field).toBeVisible();
  await field.fill("Vehicle");
  await field.press("Enter");
  await expect(page.locator(".legendtext").filter({ hasText: "Vehicle" }).first()).toBeVisible();
  await expect(page.locator(".legendtext").filter({ hasText: "Ctrl" })).toHaveCount(0);
});
