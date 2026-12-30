import { expect, test } from "./fixtures";
test("LillieforsKsNormalPanel computes D/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/lilliefors-ks-normal.html");
  await expect(page.getByTestId("lil-output")).toContainText("D=", { timeout: 25_000 });
  await page.getByTestId("lil-input").fill("1 2 3");
  await expect(page.getByTestId("lil-error")).toBeVisible();
  await page.getByTestId("lil-input").fill("1 1 1 2 2 2 3 10 40 100");
  await expect(page.getByTestId("lil-output")).toContainText("p=");
  await page.getByTestId("lil-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Lilliefors Normality Metric,Value,Note");
});
