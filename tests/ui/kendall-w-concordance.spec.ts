import { expect, test } from "./fixtures";
test("KendallWConcordancePanel computes W & chi2, validates matrix, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/kendall-w-concordance.html");
  await expect(page.getByTestId("kw-output")).toContainText("W=", { timeout: 25_000 });
  await page.getByTestId("kw-input").fill("NaN,2\n2,1\n3,3");
  await expect(page.getByTestId("kw-error")).toBeVisible();
  await page.getByTestId("kw-input").fill("r1,r2,r3\n1,2,1\n2,1,2\n3,3,4\n4,5,3");
  await page.getByTestId("kw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});
