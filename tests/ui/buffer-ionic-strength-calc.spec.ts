import { expect, test } from "./fixtures";

test("BufferIonicStrengthDialog computes ionic strength, Tris shift, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/buffer-ionic-strength-calc.html");
  await expect(page.getByTestId("buf-ionic-mm")).toHaveText("158.0 mM", { timeout: 25_000 });
  await page.getByTestId("buf-ions-input").fill("Na+ 150");
  await expect(page.getByTestId("buf-error")).toBeVisible();
  await page.getByTestId("buf-ions-input").fill("Na+, 150, 1\nCl-, 150, -1");
  await page.getByTestId("buf-tab-tris").click();
  await expect(page.getByTestId("buf-tris-actual-ph")).toHaveText("8.588");
  await page.getByTestId("buf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
