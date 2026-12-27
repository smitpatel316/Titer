import { expect, test } from "./fixtures";

test("DdpcrPoissonDialog computes Poisson quant, CNV, FA%, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/ddpcr-poisson-calc.html");
  const cpul = Number((await page.getByTestId("ddpcr-cpul").textContent({ timeout: 25_000 })) ?? "0");
  expect(cpul).toBeGreaterThan(260);

  await page.getByTestId("ddpcr-pos").fill("20000");
  await expect(page.getByTestId("ddpcr-error")).toBeVisible();
  await page.getByTestId("ddpcr-pos").fill("4000");

  await page.getByTestId("ddpcr-tab-cnv").click();
  await expect(page.getByTestId("ddpcr-cnv")).toHaveText("3.00");

  await page.getByTestId("ddpcr-tab-fa").click();
  await expect(page.getByTestId("ddpcr-fa")).toHaveText("1.50%");
  await page.getByTestId("ddpcr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
