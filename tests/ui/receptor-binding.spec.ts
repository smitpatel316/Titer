import { expect, test } from "./fixtures";

test("ReceptorBindingPanel computes Ki, switches to Schild pA2, and rejects IC50=0", async ({ page }) => {
  await page.goto("/tests/ui/receptor-binding.html");
  await expect(page.getByTestId("rb-ki")).toHaveText("50.00", { timeout: 25_000 });

  await page.getByTestId("rb-ic50").fill("0");
  await expect(page.getByTestId("rb-error")).toContainText("strictly positive");

  await page.getByTestId("rb-tab-schild").click();
  await expect(page.getByTestId("rb-pa2")).toHaveText("8.000");
  await expect(page.getByTestId("rb-competitive")).toContainText("Consistent with competitive");
});
