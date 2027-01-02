import { expect, test } from "./fixtures";
test("TedizolidPkDosingDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tedizolid-pk-dosing.html");
  await expect(page.getByTestId("tedi-output")).toContainText("Total=1200 mg", { timeout: 25_000 });
  await page.getByTestId("tedi-tab-tedi-infusion-rate").click();
  await expect(page.getByTestId("tedi-output")).toContainText("Rate=250 mL/hr");
  await page.getByTestId("tedi-min").fill("-5");
  await expect(page.getByTestId("tedi-error")).toBeVisible();
  await page.getByTestId("tedi-min").fill("60");
  await page.getByTestId("tedi-tab-tedi-fauc-mic").click();
  await expect(page.getByTestId("tedi-output")).toContainText("fAUC/MIC=");
  await page.getByTestId("tedi-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Tedizolid PK/PD,Value");
});
