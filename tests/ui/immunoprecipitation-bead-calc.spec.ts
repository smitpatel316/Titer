import { expect, test } from "./fixtures";
test("ImmunoprecipitationBeadDialog switches tabs, validates mass, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/immunoprecipitation-bead-calc.html");
  await expect(page.getByTestId("ip-output")).toContainText("Slurry=", { timeout: 25_000 });
  await page.getByTestId("ip-ab").fill("0");
  await expect(page.getByTestId("ip-error")).toBeVisible();
  await page.getByTestId("ip-tab-lysate-input-scale").click();
  await expect(page.getByTestId("ip-output")).toContainText("Lysate=");
  await page.getByTestId("ip-tab-elution-laemmli-prep").click();
  await expect(page.getByTestId("ip-output")).toContainText("Stock=");
  await page.getByTestId("ip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Laemmli Elution Buffer,Volume (µL)");
});
