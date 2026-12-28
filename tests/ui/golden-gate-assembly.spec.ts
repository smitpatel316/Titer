import { expect, test } from "./fixtures";
test("GoldenGateAssemblyDialog switches tabs, validates parts, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/golden-gate-assembly.html");
  await expect(page.getByTestId("gga-output")).toContainText("4 parts", { timeout: 25_000 });
  await page.getByTestId("gga-tab-reaction-master-mix").click();
  await expect(page.getByTestId("gga-output")).toContainText("H2O=");
  await page.getByTestId("gga-tab-cycle-efficiency-plan").click();
  await page.getByTestId("gga-parts").fill("1");
  await expect(page.getByTestId("gga-error")).toBeVisible();
  await page.getByTestId("gga-parts").fill("5");
  await page.getByTestId("gga-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Protocol Parameter,Value");
});