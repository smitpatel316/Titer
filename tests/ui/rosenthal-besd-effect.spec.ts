import { expect, test } from "./fixtures";

test("RosenthalBesdEffectPanel computes BESD, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rosenthal-besd-effect.html");
  await expect(page.getByTestId("rosenthal-besd-effect-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("besd-output")).toContainText("Trt=66.0%");
  await page.getByTestId("besd-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Effect-size value").fill("1.2");
  await expect(page.getByTestId("besd-error")).toBeVisible();
});
