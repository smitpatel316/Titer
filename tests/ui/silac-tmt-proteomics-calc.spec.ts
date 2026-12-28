import { expect, test } from "./fixtures";

test("SilacTmtProteomicsDialog computes SILAC, TMT & trypsin digest, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/silac-tmt-proteomics-calc.html");
  await expect(page.getByTestId("prot-inc")).toHaveText("96.0%", { timeout: 25_000 });

  await page.getByTestId("prot-heavy").fill("0");
  await expect(page.getByTestId("prot-error")).toBeVisible();
  await page.getByTestId("prot-heavy").fill("960");

  await page.getByTestId("prot-tab-tmt").click();
  await expect(page.getByTestId("prot-tmt-ch")).toHaveText("200 µg");

  await page.getByTestId("prot-tab-digest").click();
  await expect(page.getByTestId("prot-tryp")).toHaveText("4.0 µL");
  await page.getByTestId("prot-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Reagent / Metric,Amount,Units");
});
