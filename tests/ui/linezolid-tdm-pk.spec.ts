import { expect, test } from "./fixtures";
test("LinezolidTdmPkDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/linezolid-tdm-pk.html");
  await expect(page.getByTestId("lzd-output")).toContainText("Dose=600 mg", { timeout: 25_000 });
  await page.getByTestId("lzd-wt").fill("0");
  await expect(page.getByTestId("lzd-error")).toBeVisible();
  await page.getByTestId("lzd-wt").fill("70");
  await page.getByTestId("lzd-tab-lzd-trough-adjust").click();
  await expect(page.getByTestId("lzd-output")).toContainText("New=480 mg/d");
  await page.getByTestId("lzd-tab-lzd-auc-mic").click();
  await expect(page.getByTestId("lzd-output")).toContainText("Ratio=120.0");
  await page.getByTestId("lzd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Linezolid AUC24/MIC Target,Value");
});
