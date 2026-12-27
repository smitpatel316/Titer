import { expect, test } from "./fixtures";

test("LipidNanoparticleDialog computes N/P, 4-lipid mix, FRR/TFR, validates sum=100%, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/lipid-nanoparticle-formulation.html");
  await expect(page.getByTestId("lnp-ion-nmol")).toContainText("1818.2 nmol", { timeout: 25_000 });

  await page.getByTestId("lnp-tab-mix").click();
  await expect(page.getByTestId("lnp-total-nmol")).toContainText("3636.4 nmol");
  await page.getByTestId("lnp-pct-peg").fill("5");
  await expect(page.getByTestId("lnp-error")).toBeVisible();
  await page.getByTestId("lnp-pct-peg").fill("1.5");

  await page.getByTestId("lnp-tab-microfluidic").click();
  await expect(page.getByTestId("lnp-aq-org")).toHaveText("3.00 / 1.00 mL");
  await expect(page.getByTestId("lnp-runtime")).toHaveText("20.0 s");

  await page.getByTestId("lnp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Stream,Volume (mL),Flow Rate (mL/min)");
});
