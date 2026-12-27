import { expect, test } from "./fixtures";

test("ViabilityAssayDialog computes viability %, Z'-factor, SSMD, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/viability-assay.html");
  await expect(page.getByTestId("va-sb")).toHaveText("10.0×", { timeout: 25_000 });
  await expect(page.getByTestId("va-ssmd")).toContainText("Excellent");
  await expect(page.getByTestId("va-row-Drug-1-µM")).toContainText("50.0%");

  await page.getByTestId("va-blank").fill("100, 104, 96, 101");
  await page.getByTestId("va-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Sample,n,Mean Signal,Viability (%),SD (%),Cytotoxicity (%),%CV",
  );
});
