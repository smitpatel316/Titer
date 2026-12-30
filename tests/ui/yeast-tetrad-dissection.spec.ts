import { expect, test } from "./fixtures";
test("YeastTetradDissectionDialog switches tabs, validates PD, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/yeast-tetrad-dissection.html");
  await expect(page.getByTestId("tet-output")).toContainText("Dist=30.0 cM", { timeout: 25_000 });
  await page.getByTestId("tet-pd").fill("-1");
  await expect(page.getByTestId("tet-error")).toBeVisible();
  await page.getByTestId("tet-pd").fill("60");
  await page.getByTestId("tet-tab-tetrad-spore-viability").click();
  await expect(page.getByTestId("tet-output")).toContainText("Viab=90.0%");
  await page.getByTestId("tet-tab-tetrad-chi2-segregation").click();
  await expect(page.getByTestId("tet-output")).toContainText("χ²=");
  await page.getByTestId("tet-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Independent Assortment χ² (1:1:4),Value");
});
