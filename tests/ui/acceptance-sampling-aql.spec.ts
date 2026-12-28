import { expect, test } from "./fixtures";
test("AcceptanceSamplingAqlPanel computes risks & AOQL, validates n/c, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/acceptance-sampling-aql.html");
  await expect(page.getByTestId("aql-output")).toContainText("AOQL=", { timeout: 25_000 });
  await page.getByTestId("aql-n").fill("0");
  await expect(page.getByTestId("aql-error")).toBeVisible();
  await page.getByTestId("aql-n").fill("80");
  await page.getByTestId("aql-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});