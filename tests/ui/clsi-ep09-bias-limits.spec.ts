import { expect, test } from "./fixtures";
test("ClsiEp09BiasLimitsPanel computes bias/TE/sigma, validates pairs, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep09-bias-limits.html");
  await expect(page.getByTestId("ep09-output")).toContainText("Bias=", { timeout: 25_000 });
  await page.getByTestId("ep09-input").fill("NaN,1\n2,3\n4,5\n6,7");
  await expect(page.getByTestId("ep09-error")).toBeVisible();
  await page.getByTestId("ep09-input").fill("ref,test\n50,51\n80,82\n100,103\n125,127\n160,165");
  await page.getByTestId("ep09-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});
