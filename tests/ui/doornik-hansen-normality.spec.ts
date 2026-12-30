import { expect, test } from "./fixtures";
test("DoornikHansenNormalityPanel computes E/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/doornik-hansen-normality.html");
  await expect(page.getByTestId("dh-output")).toContainText("E=", { timeout: 25_000 });
  await page.getByTestId("dh-input").fill("1 2 3");
  await expect(page.getByTestId("dh-error")).toBeVisible();
  await page.getByTestId("dh-input").fill("1 1 1 1 2 2 3 10 25 50");
  await expect(page.getByTestId("dh-output")).toContainText("p=");
  await page.getByTestId("dh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Doornik-Hansen Metric,Value,Note");
});
