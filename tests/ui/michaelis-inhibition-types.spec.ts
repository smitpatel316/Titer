import { expect, test } from "./fixtures";
test("MichaelisInhibitionTypesDialog switches tabs, validates [I], emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/michaelis-inhibition-types.html");
  await expect(page.getByTestId("inh-output")).toContainText("Km_app: 60.0", { timeout: 25_000 });
  await page.getByTestId("inh-tab-dixon-ki").click();
  await expect(page.getByTestId("inh-output")).toContainText("Ki:");
  await page.getByTestId("inh-tab-mixed-inhibition").click();
  await expect(page.getByTestId("inh-output")).toContainText("Inhibition:");
  await page.getByTestId("inh-tab-apparent-km-vmax").click();
  await page.getByTestId("inh-conc").fill("-1");
  await expect(page.getByTestId("inh-error")).toBeVisible();
  await page.getByTestId("inh-conc").fill("10");
  await page.getByTestId("inh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Note");
});
