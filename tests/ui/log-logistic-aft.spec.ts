import { expect, test } from "./fixtures";

test("LogLogisticAftPanel fits AFT MLE, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/log-logistic-aft.html");
  const af = Number((await page.getByTestId("llaft-af").textContent({ timeout: 25_000 })) ?? "0");
  expect(af).toBeGreaterThan(1.6);

  await page.getByTestId("llaft-data-input").fill("5,1,0\n6,1,1\n7,1,0");
  await expect(page.getByTestId("llaft-error")).toBeVisible();

  await page.getByTestId("llaft-data-input").fill(
    "4,1,0\n5,1,0\n6,1,0\n7,1,0\n9,1,1\n11,1,1\n14,1,1\n16,0,1",
  );
  await page.getByTestId("llaft-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Estimate,95% CI / Detail");
});
