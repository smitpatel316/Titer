import { expect, test } from "./fixtures";
test("IsoniazidRifampinTdmDialog switches tabs, validates INH, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/isoniazid-rifampin-tdm.html");
  await expect(page.getByTestId("tb-output")).toContainText("Therapeutic", { timeout: 25_000 });
  await page.getByTestId("tb-inh").fill("-1");
  await expect(page.getByTestId("tb-error")).toBeVisible();
  await page.getByTestId("tb-inh").fill("4.5");
  await page.getByTestId("tb-tab-rif-c2hr-check").click();
  await expect(page.getByTestId("tb-output")).toContainText("Therapeutic");
  await page.getByTestId("tb-tab-tb-weight-band").click();
  await expect(page.getByTestId("tb-output")).toContainText("RIF=600 mg");
  await page.getByTestId("tb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Adult TB Weight Band,Daily Dose");
});
