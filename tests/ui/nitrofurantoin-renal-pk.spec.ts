import { expect, test } from "./fixtures";
test("NitrofurantoinRenalPkDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/nitrofurantoin-renal-pk.html");
  await expect(page.getByTestId("nit-output")).toContainText("Daily=200 mg", { timeout: 25_000 });
  await page.getByTestId("nit-tab-nitro-crcl-gate").click();
  await expect(page.getByTestId("nit-output")).toContainText("OK (>=30 mL/min)");
  await page.getByTestId("nit-crcl").fill("-1");
  await expect(page.getByTestId("nit-error")).toBeVisible();
  await page.getByTestId("nit-crcl").fill("45");
  await page.getByTestId("nit-tab-nitro-urine-mic").click();
  await expect(page.getByTestId("nit-output")).toContainText("Ratio=");
  await page.getByTestId("nit-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Nitrofurantoin Urine/MIC,Value");
});
