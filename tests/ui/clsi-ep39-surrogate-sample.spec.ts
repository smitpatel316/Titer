import { expect, test } from "./fixtures";
test("ClsiEp39SurrogateSamplePanel computes bias verdict, validates allowable %, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep39-surrogate-sample.html");
  await expect(page.getByTestId("ep39-output")).toContainText("EQUIVALENT MATRIX", { timeout: 25_000 });
  await page.getByTestId("ep39-allow").fill("0");
  await expect(page.getByTestId("ep39-error")).toBeVisible();
  await page.getByTestId("ep39-allow").fill("5.0");
  await expect(page.getByTestId("ep39-output")).toContainText("Bias=2.5%");
  await page.getByTestId("ep39-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP39 Surrogate Metric,Value,Criterion");
});
