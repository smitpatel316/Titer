import { expect, test } from "./fixtures";

test("EffectSizePanel shows Large d=1.000, updates to Negligible at zero diff, and rejects n=1", async ({ page }) => {
  await page.goto("/tests/ui/effect-sizes.html");
  await expect(page.getByTestId("es-magnitude")).toHaveText("Large", { timeout: 25_000 });
  await expect(page.getByTestId("es-d")).toHaveText("1.000");
  await expect(page.getByTestId("es-cles")).toHaveText("76.0%");

  await page.getByTestId("es-m2").fill("12");
  await expect(page.getByTestId("es-magnitude")).toHaveText("Negligible");
  await expect(page.getByTestId("es-d")).toHaveText("0.000");
  await expect(page.getByTestId("es-cles")).toHaveText("50.0%");

  await page.getByTestId("es-n1").fill("1");
  await expect(page.getByTestId("es-error")).toContainText("integers >= 2");
});
