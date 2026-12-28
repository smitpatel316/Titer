import { expect, test } from "./fixtures";

test("IsoelectricChargePeptideDialog computes pI/ε280/GRAVY, rejects bad AA, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/isoelectric-charge-peptide.html");
  await expect(page.getByTestId("peptide-output")).toContainText("pI:", { timeout: 25_000 });

  await page.getByTestId("peptide-tab-extinction").click();
  await expect(page.getByTestId("peptide-output")).toContainText("6990");

  await page.getByTestId("peptide-tab-hydropathy").click();
  await expect(page.getByTestId("peptide-output")).toContainText("GRAVY:");

  await page.getByTestId("peptide-seq").fill("ACDEFX");
  await expect(page.getByTestId("peptide-error")).toBeVisible();
  await page.getByTestId("peptide-seq").fill("ACDEFGHIKLMNPQRSTVWY");

  await page.getByTestId("peptide-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Property,Value,Units / Note");
});
