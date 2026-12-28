import { expect, test } from "./fixtures";
test("CochranQRepeatedPanel computes Q & eta_Q2, validates binary input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cochran-q-repeated.html");
  await expect(page.getByTestId("cq-output")).toContainText("Q=", { timeout: 25_000 });
  await page.getByTestId("cq-input").fill("0,2,1\n0,0,1\n1,1,1\n0,1,0");
  await expect(page.getByTestId("cq-error")).toBeVisible();
  await page.getByTestId("cq-input").fill("0,1,1\n0,0,1\n1,1,1\n0,1,0");
  await page.getByTestId("cq-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric / Pair,Value,Detail");
});