import { expect, test } from "./fixtures";

test("PcrTouchdownAnnealingDialog switches tabs, validates Tm, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/pcr-touchdown-annealing.html");
  await expect(page.getByTestId("pcr-td-output")).toContainText("61.0 °C", { timeout: 25_000 });

  await page.getByTestId("pcr-td-tab-touchdown").click();
  await expect(page.getByTestId("pcr-td-output")).toContainText("31 cycles");

  await page.getByTestId("pcr-td-tab-master-mix").click();
  await expect(page.getByTestId("pcr-td-output")).toContainText("11.0×");

  await page.getByTestId("pcr-td-tab-annealing").click();
  await page.getByTestId("pcr-td-tm1").fill("10");
  await expect(page.getByTestId("pcr-td-error")).toBeVisible();
  await page.getByTestId("pcr-td-tm1").fill("62");

  await page.getByTestId("pcr-td-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
