import { expect, test } from "./fixtures";
test("CrystallographyMatthewsDialog switches tabs, validates vol, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/crystallography-matthews.html");
  await expect(page.getByTestId("xtal-output")).toContainText("V_M: 2.50", { timeout: 25_000 });
  await page.getByTestId("xtal-tab-bragg-resolution").click();
  await expect(page.getByTestId("xtal-output")).toContainText("Å");
  await page.getByTestId("xtal-tab-cryoem-grid").click();
  await expect(page.getByTestId("xtal-output")).toContainText("Particles/FOV:");
  await page.getByTestId("xtal-tab-matthews-vm").click();
  await page.getByTestId("xtal-vol").fill("0");
  await expect(page.getByTestId("xtal-error")).toBeVisible();
  await page.getByTestId("xtal-vol").fill("500000");
  await page.getByTestId("xtal-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
