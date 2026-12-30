import { expect, test } from "./fixtures";
test("CryostatSectionSlidePlanDialog switches tabs, validates depth, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cryostat-section-slide-plan.html");
  await expect(page.getByTestId("cryo-output")).toContainText("Sections=30", { timeout: 25_000 });
  await page.getByTestId("cryo-depth").fill("2");
  await expect(page.getByTestId("cryo-error")).toBeVisible();
  await page.getByTestId("cryo-tab-slide-antibody-volume").click();
  await expect(page.getByTestId("cryo-output")).toContainText("Ab=11.0 µL");
  await page.getByTestId("cryo-tab-buffer-wash-batch").click();
  await expect(page.getByTestId("cryo-output")).toContainText("Wash=600 mL");
  await page.getByTestId("cryo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Wash Buffer Batch Prep,Value");
});
