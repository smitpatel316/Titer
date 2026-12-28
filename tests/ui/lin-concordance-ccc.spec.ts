import { expect, test } from "./fixtures";
test("LinConcordanceCccPanel computes CCC & CI, validates pairs, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/lin-concordance-ccc.html");
  await expect(page.getByTestId("ccc-output")).toContainText("CCC=", { timeout: 25_000 });
  await page.getByTestId("ccc-input").fill("NaN,1\n2,3\n4,5");
  await expect(page.getByTestId("ccc-error")).toBeVisible();
  await page.getByTestId("ccc-input").fill("ref,test\n10,10.2\n15,14.8\n20,20.5\n25,24.9\n30,30.4");
  await page.getByTestId("ccc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});