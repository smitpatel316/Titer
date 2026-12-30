import { expect, test } from "./fixtures";
test("ClsiEp07InterferenceBiasPanel computes bias & CI, validates d_max, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep07-interference-bias.html");
  await expect(page.getByTestId("ep07-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("ep07-dmax").fill("-1");
  await expect(page.getByTestId("ep07-error")).toBeVisible();
  await page.getByTestId("ep07-dmax").fill("0.5");
  await expect(page.getByTestId("ep07-output")).toContainText("Bias=0.100");
  await page.getByTestId("ep07-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP07 Metric,Value,Verdict");
});
