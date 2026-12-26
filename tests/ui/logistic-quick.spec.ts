import { expect, test } from "./fixtures";

test("LogisticQuickPanel computes LD50, odds ratio, and emits results table", async ({ page }) => {
  await page.goto("/tests/ui/logistic-quick.html");
  await expect(page.getByTestId("lr-ld50")).toHaveText("2.000", { timeout: 25_000 });
  const orText = await page.getByTestId("lr-or").textContent();
  expect(Number(orText)).toBeGreaterThan(2.5);

  await page.getByTestId("lr-alpha").selectOption("0.01");
  await page.getByTestId("lr-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Parameter,Estimate,SE,Wald z,p-value,CI Low,CI High",
  );
});
