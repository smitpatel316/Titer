import { expect, test } from "./fixtures";
test("ParClipT2cDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/par-clip-t2c.html");
  await expect(page.getByTestId("pc-output")).toContainText("4sU=10.0 µL", { timeout: 25_000 });
  await page.getByTestId("pc-ml").fill("0");
  await expect(page.getByTestId("pc-error")).toBeVisible();
  await page.getByTestId("pc-ml").fill("10");
  await page.getByTestId("pc-tab-parclip-uv-365").click();
  await expect(page.getByTestId("pc-output")).toContainText("Time=300 s");
  await page.getByTestId("pc-tab-parclip-t2c-qc").click();
  await expect(page.getByTestId("pc-output")).toContainText("QC=PASS");
  await page.getByTestId("pc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("PAR-CLIP T>C QC,Value");
});
