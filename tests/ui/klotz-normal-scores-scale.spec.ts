import { expect, test } from "./fixtures";
test("KlotzNormalScoresScalePanel computes K/z/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/klotz-normal-scores-scale.html");
  await expect(page.getByTestId("klz-output")).toContainText("K=", { timeout: 25_000 });
  await page.getByTestId("klz-input").fill("1 2 3");
  await expect(page.getByTestId("klz-error")).toBeVisible();
  await page.getByTestId("klz-input").fill("9.8 10.0 10.1 9.9 10.2 10.0\n2.0 18.0 4.0 16.0 1.0 19.0");
  await expect(page.getByTestId("klz-output")).toContainText("p=");
  await page.getByTestId("klz-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Klotz Scale Metric,Value,Note");
});
