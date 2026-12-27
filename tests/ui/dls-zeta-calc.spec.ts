import { expect, test } from "./fixtures";

test("DlsZetaDialog computes Stokes-Einstein, PDI, Zeta potential, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/dls-zeta-calc.html");
  const dh = Number(((await page.getByTestId("dls-dh").textContent({ timeout: 25_000 })) ?? "").replace(" nm", ""));
  expect(dh).toBeGreaterThan(95);

  await page.getByTestId("dls-diff").fill("0");
  await expect(page.getByTestId("dls-error")).toBeVisible();
  await page.getByTestId("dls-diff").fill("4.9");

  await page.getByTestId("dls-tab-pdi").click();
  await expect(page.getByTestId("dls-pdi")).toHaveText("0.0625");
  await expect(page.getByTestId("dls-grade")).toHaveText("Monodisperse");

  await page.getByTestId("dls-tab-zeta").click();
  await expect(page.getByTestId("dls-zeta")).toContainText("-30.");
  await page.getByTestId("dls-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
