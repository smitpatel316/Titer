import { expect, test } from "./fixtures";

test("SirnaTransfectionDialog computes siRNA/plasmid mixes and ΔΔCt knockdown, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/sirna-transfection-calc.html");
  await expect(page.getByTestId("tx-total-s")).toHaveText("11.00 µL", { timeout: 25_000 });

  await page.getByTestId("tx-nm").fill("0");
  await expect(page.getByTestId("tx-error")).toBeVisible();
  await page.getByTestId("tx-nm").fill("20");

  await page.getByTestId("tx-tab-plasmid").click();
  await expect(page.getByTestId("tx-p-dna")).toHaveText("22.00 µL");

  await page.getByTestId("tx-tab-knockdown").click();
  await expect(page.getByTestId("tx-kd")).toHaveText("75.0%");
  await page.getByTestId("tx-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});
