import { expect, test } from "./fixtures";
test("PowerKappaDonnerPanel computes N & Q, validates kappa, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/power-kappa-donner.html");
  await expect(page.getByTestId("kd-output")).toContainText("N=64", { timeout: 25_000 });
  await page.getByTestId("kd-k0").fill("0.8");
  await expect(page.getByTestId("kd-error")).toBeVisible();
  await page.getByTestId("kd-k0").fill("0.4");
  await expect(page.getByTestId("kd-output")).toContainText("Q0=0.840");
  await page.getByTestId("kd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Kappa Power (Cantor/Donner),Value,Note");
});
