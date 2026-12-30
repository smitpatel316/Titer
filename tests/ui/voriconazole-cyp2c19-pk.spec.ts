import { expect, test } from "./fixtures";
test("VoriconazoleCyp2c19PkDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/voriconazole-cyp2c19-pk.html");
  await expect(page.getByTestId("vor-output")).toContainText("Load=420 mg", { timeout: 25_000 });
  await page.getByTestId("vor-wt").fill("0");
  await expect(page.getByTestId("vor-error")).toBeVisible();
  await page.getByTestId("vor-wt").fill("70");
  await page.getByTestId("vor-tab-vori-trough-adjust").click();
  await expect(page.getByTestId("vor-output")).toContainText("New=625 mg");
  await page.getByTestId("vor-tab-vori-hepatic-child-pugh").click();
  await expect(page.getByTestId("vor-output")).toContainText("Hep=100 mg");
  await page.getByTestId("vor-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Voriconazole Hepatic Adjustment,Value");
});
