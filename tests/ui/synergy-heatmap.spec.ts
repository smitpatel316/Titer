import { expect, test } from "./fixtures";

test("synergy heatmap builder produces symmetric bounds, peak cell, and annotations", async ({ page }) => {
  await page.goto("/tests/ui/synergy-heatmap.html");
  await expect(page.getByRole("heading", { name: "synergistic" })).toBeVisible();
  const bounds = (await page.locator("#bounds").textContent())!;
  const [lo, hi] = bounds.split("..").map(Number);
  expect(lo).toBe(-hi);
  expect(hi).toBeGreaterThanOrEqual(10);
  await expect(page.locator("#peak")).not.toHaveText("none");
  await expect(page.getByRole("cell")).toHaveCount(16);
});
