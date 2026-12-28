import { expect, test } from "./fixtures";

test("FluorescenceAnisotropyDialog computes r/mP, tight-binding Kd & Perrin, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/fluorescence-anisotropy-calc.html");
  await expect(page.getByTestId("fa-mp")).toHaveText("200.0 mP", { timeout: 25_000 });

  await page.getByTestId("fa-tab-perrin").click();
  await expect(page.getByTestId("fa-theta")).toHaveText("4.00 ns");
  await page.getByTestId("fa-rmeas").fill("0.40");
  await expect(page.getByTestId("fa-error")).toBeVisible();
  await page.getByTestId("fa-rmeas").fill("0.175");

  await page.getByTestId("fa-tab-kd-fit").click();
  await expect(page.getByTestId("fa-kd")).toContainText("nM");
  await page.getByTestId("fa-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
