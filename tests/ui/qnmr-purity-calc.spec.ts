import { expect, test } from "./fixtures";

test("QnmrPurityDialog computes purity, anhydrous potency, Ernst/T1 delays, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/qnmr-purity-calc.html");
  await expect(page.getByTestId("qnmr-purity")).toContainText("98.", { timeout: 25_000 });

  await page.getByTestId("qnmr-ix").fill("0");
  await expect(page.getByTestId("qnmr-error")).toBeVisible();
  await page.getByTestId("qnmr-ix").fill("1.92");

  await page.getByTestId("qnmr-tab-potency").click();
  await expect(page.getByTestId("qnmr-anhydrous")).toHaveText("100.00%");

  await page.getByTestId("qnmr-tab-relaxation").click();
  await expect(page.getByTestId("qnmr-delays")).toHaveText("15.0 / 21.0 s");
  await page.getByTestId("qnmr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
