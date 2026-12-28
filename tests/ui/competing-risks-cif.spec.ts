import { expect, test } from "./fixtures";

test("CompetingRisksCifPanel computes Aalen-Johansen CIF & Fine-Gray test, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/competing-risks-cif.html");
  await expect(page.getByTestId("cr-cif0")).toContainText("%", { timeout: 25_000 });

  await page.getByTestId("cr-horizon").fill("0");
  await expect(page.getByTestId("cr-error")).toBeVisible();
  await page.getByTestId("cr-horizon").fill("15");

  await page.getByTestId("cr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Group 0 (t=15),Group 1 (t=15)");
});
