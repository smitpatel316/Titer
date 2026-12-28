import { expect, test } from "./fixtures";
test("MembraneLipidCmcDialog switches tabs, validates mol%, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/membrane-lipid-cmc.html");
  await expect(page.getByTestId("lipid-output")).toContainText("Fold CMC:", { timeout: 25_000 });
  await page.getByTestId("lipid-tab-liposome-lamellarity").click();
  await expect(page.getByTestId("lipid-output")).toContainText("Lipids/vesicle:");
  await page.getByTestId("lipid-tab-lipid-stock-film").click();
  await expect(page.getByTestId("lipid-output")).toContainText("Total mass:");
  await page.getByTestId("lipid-film").fill("POPC,50,760,25");
  await expect(page.getByTestId("lipid-error")).toBeVisible();
  await page.getByTestId("lipid-film").fill("POPC,70,760.1,25\nChol,30,386.7,10");
  await page.getByTestId("lipid-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Lipid,µmol,Mass (mg),Stock Vol (µL)");
});