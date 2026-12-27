import { expect, test } from "./fixtures";

test("RadioligandBindingDialog computes Ki, DPM->fmol, Scatchard, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/radioligand-binding-calc.html");
  await expect(page.getByTestId("rl-ki")).toHaveText("10.00 nM", { timeout: 25_000 });
  await expect(page.getByTestId("rl-pki")).toHaveText("8.00");

  await page.getByTestId("rl-ic50").fill("0");
  await expect(page.getByTestId("rl-error")).toBeVisible();
  await page.getByTestId("rl-ic50").fill("30");

  await page.getByTestId("rl-tab-dpm").click();
  await expect(page.getByTestId("rl-fmol")).toHaveText("20.0 fmol");

  await page.getByTestId("rl-tab-scatchard").click();
  await expect(page.getByTestId("rl-kd")).toHaveText("2.00 nM");
  await expect(page.getByTestId("rl-bmax")).toHaveText("100.0 fmol");
  await page.getByTestId("rl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Units / Notes");
});
