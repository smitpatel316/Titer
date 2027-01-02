import { expect, test } from "./fixtures";

test("Gam3dCryosectionQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/gam-3d-cryosection-qc.html");
  await expect(page.getByTestId("gam-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("gam-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("gam-tab-gam-window-qc").click();
  await expect(page.getByTestId("gam-output")).toContainText("PASS");
  await page.getByTestId("gam-tab-gam-ld-qc").click();
  await expect(page.getByTestId("gam-output")).toContainText("ENRICHED");
  await page.getByLabel("Co-segregation freq (f_AB)").fill("0.5");
  await expect(page.getByTestId("gam-error")).toBeVisible();
});
