import { expect, test } from "./fixtures";
test("CarbamazepineAutoinductionPkDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/carbamazepine-autoinduction-pk.html");
  await expect(page.getByTestId("cbz-output")).toContainText("InducedCL=4.48 L/hr", { timeout: 25_000 });
  await page.getByTestId("cbz-wt").fill("0");
  await expect(page.getByTestId("cbz-error")).toBeVisible();
  await page.getByTestId("cbz-wt").fill("70");
  await page.getByTestId("cbz-tab-cbz-maintenance-dose").click();
  await expect(page.getByTestId("cbz-output")).toContainText("Dose=");
  await page.getByTestId("cbz-tab-cbz-steady-state-css").click();
  await expect(page.getByTestId("cbz-output")).toContainText("Css=7.44 mg/L");
  await page.getByTestId("cbz-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Carbamazepine Steady-State Css,Value");
});
