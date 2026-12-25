import { expect, test } from "./fixtures";

test("hybrid SVG mounts clipped raster image behind selectable vector axis text", async ({ page }) => {
  await page.goto("/tests/ui/hybrid-svg-export.html");
  const img = page.locator('g[data-titer-hybrid-layer="points"] image');
  await expect(img).toHaveCount(1);
  await expect(img).toHaveAttribute("width", "320");
  await expect(img).toHaveAttribute("height", "220");
  await expect(page.locator("#axis-label")).toHaveText("log2 Fold Change");
});
