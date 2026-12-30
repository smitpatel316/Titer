import { expect, test } from "./fixtures";
test("ClsiEp19MethodEvalPanel computes TE/pass, validates TEa, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep19-method-eval.html");
  await expect(page.getByTestId("ep19-output")).toContainText("TE=5.24%", { timeout: 25_000 });
  await page.getByTestId("ep19-tea").fill("0");
  await expect(page.getByTestId("ep19-error")).toBeVisible();
  await page.getByTestId("ep19-tea").fill("10.0");
  await expect(page.getByTestId("ep19-output")).toContainText("PASS");
  await page.getByTestId("ep19-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP19 Performance Metric,Value,Criterion");
});
