import { expect, test } from "./fixtures";
test("SnQnRousseeuwScalePanel computes Sn/Qn/SD, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sn-qn-rousseeuw-scale.html");
  await expect(page.getByTestId("sq-output")).toContainText("Sn=", { timeout: 25_000 });
  await page.getByTestId("sq-input").fill("1 2 3");
  await expect(page.getByTestId("sq-error")).toBeVisible();
  await page.getByTestId("sq-input").fill("10 11 10.5 9.8 10.2 10.1 10.4 9.9 100");
  await expect(page.getByTestId("sq-output")).toContainText("Qn=");
  await page.getByTestId("sq-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Scale Estimator,Value,Breakdown");
});
