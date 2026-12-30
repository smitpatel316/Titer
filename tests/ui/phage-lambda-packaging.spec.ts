import { expect, test } from "./fixtures";
test("PhageLambdaPackagingDialog switches tabs, validates plaques, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/phage-lambda-packaging.html");
  await expect(page.getByTestId("lam-output")).toContainText("Titer=1.2e+9", { timeout: 25_000 });
  await page.getByTestId("lam-plaques").fill("-1");
  await expect(page.getByTestId("lam-error")).toBeVisible();
  await page.getByTestId("lam-plaques").fill("120");
  await page.getByTestId("lam-tab-lambda-packaging-efficiency").click();
  await expect(page.getByTestId("lam-output")).toContainText("Eff=2.4e+9");
  await page.getByTestId("lam-tab-lambda-moi-lysate-prep").click();
  await expect(page.getByTestId("lam-output")).toContainText("Vol=10.0 µL");
  await page.getByTestId("lam-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Lambda Lysate MOI Setup,Value");
});
