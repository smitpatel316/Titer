import { expect, test } from "./fixtures";

test("KaplanMeierSampleAccrualPanel computes D and N, rejects HR=1, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/kaplan-meier-sample-accrual.html");
  await expect(page.getByTestId("accrual-output")).toContainText("247", { timeout: 25_000 });

  await page.getByTestId("accrual-hr").fill("1");
  await expect(page.getByTestId("accrual-error")).toBeVisible();
  await page.getByTestId("accrual-hr").fill("0.7");

  await page.getByTestId("accrual-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
