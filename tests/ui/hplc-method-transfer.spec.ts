import { expect, test } from "./fixtures";

test("HplcMethodTransferDialog computes USP <621> scaling, suitability, dwell delay, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/hplc-method-transfer.html");
  await expect(page.getByTestId("hplc-f2")).toHaveText("0.613 mL/min", { timeout: 25_000 });
  await expect(page.getByTestId("hplc-ldp")).toContainText("Pass");

  await page.getByTestId("hplc-l1").fill("0");
  await expect(page.getByTestId("hplc-error")).toBeVisible();
  await page.getByTestId("hplc-l1").fill("150");

  await page.getByTestId("hplc-tab-usp").click();
  await expect(page.getByTestId("hplc-rs")).toHaveText("3.48");
  await expect(page.getByTestId("hplc-alpha")).toHaveText("1.250");

  await page.getByTestId("hplc-tab-dwell").click();
  await expect(page.getByTestId("hplc-td")).toHaveText("1.200 min");
  await page.getByTestId("hplc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
