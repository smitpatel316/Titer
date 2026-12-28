import { expect, test } from "./fixtures";
test("OcularIntravitrealPkDialog switches tabs, validates MW, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ocular-intravitreal-pk.html");
  await expect(page.getByTestId("eye-output")).toContainText("t½=", { timeout: 25_000 });
  await page.getByTestId("eye-mw").fill("0");
  await expect(page.getByTestId("eye-error")).toBeVisible();
  await page.getByTestId("eye-tab-trough-interval-ic90").click();
  await expect(page.getByTestId("eye-output")).toContainText("Interval=");
  await page.getByTestId("eye-tab-injection-vol-safety").click();
  await expect(page.getByTestId("eye-output")).toContainText("ACCEPTABLE");
  await page.getByTestId("ivt-eye-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("IOP Safety Check,Value");
});