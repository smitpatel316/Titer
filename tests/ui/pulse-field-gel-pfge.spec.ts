import { expect, test } from "./fixtures";
test("PulseFieldGelPfgeDialog switches tabs, validates min size, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pulse-field-gel-pfge.html");
  await expect(page.getByTestId("pfge-output")).toContainText("Ramp=2.2–33.0 s", { timeout: 25_000 });
  await page.getByTestId("pfge-min").fill("900");
  await expect(page.getByTestId("pfge-error")).toBeVisible();
  await page.getByTestId("pfge-min").fill("40");
  await page.getByTestId("pfge-tab-pfge-agarose-plug-cells").click();
  await expect(page.getByTestId("pfge-output")).toContainText("Plug=50+50 µL");
  await page.getByTestId("pfge-tab-pfge-field-gradient").click();
  await expect(page.getByTestId("pfge-output")).toContainText("V=180 V");
  await page.getByTestId("pfge-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("PFGE Electric Field Gradient,Value");
});
