import { expect, test } from "./fixtures";
test("ClsiEp21TotalAnalyticalErrPanel computes TAE bounds, validates TE_a, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep21-total-analytical-err.html");
  await expect(page.getByTestId("ep21-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("ep21-tea").fill("-1");
  await expect(page.getByTestId("ep21-error")).toBeVisible();
  await page.getByTestId("ep21-tea").fill("2");
  await expect(page.getByTestId("ep21-output")).toContainText("TAE=");
  await page.getByTestId("ep21-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP21 TAE Metric,Value,Verdict / Note");
});
