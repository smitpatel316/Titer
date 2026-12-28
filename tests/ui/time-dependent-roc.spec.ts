import { expect, test } from "./fixtures";
test("TimeDependentRocPanel computes AUC(t0), validates horizon, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/time-dependent-roc.html");
  await expect(page.getByTestId("tdr-output")).toContainText("AUC(t_0)=", { timeout: 25_000 });
  await page.getByTestId("tdr-horizon").fill("-5");
  await expect(page.getByTestId("tdr-error")).toBeVisible();
  await page.getByTestId("tdr-horizon").fill("10");
  await page.getByTestId("tdr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});