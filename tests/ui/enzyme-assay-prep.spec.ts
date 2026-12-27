import { expect, test } from "./fixtures";

test("EnzymeAssayPrepDialog supports live edits across all 3 tabs and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/enzyme-assay-prep.html");
  await expect(page.getByTestId("eap-u-mg")).toHaveText("0.400 U/mg", { timeout: 25_000 });
  await expect(page.getByTestId("eap-kcat")).toHaveText("0.400 s⁻¹");

  await page.getByTestId("eap-delta-abs").fill("0.1244");
  await expect(page.getByTestId("eap-u-mg")).toHaveText("0.800 U/mg");
  await expect(page.getByTestId("eap-kcat")).toHaveText("0.800 s⁻¹");

  await page.getByTestId("eap-delta-abs").fill("");
  await expect(page.getByTestId("eap-error")).toBeVisible();
  await page.getByTestId("eap-delta-abs").fill("0.0622");

  await page.getByTestId("eap-tab-saturation").click();
  await expect(page.getByTestId("eap-req-s")).toHaveText("450.0 µM");
  await page.getByTestId("eap-target-frac").fill("0.95");
  await expect(page.getByTestId("eap-req-s")).toHaveText("950.0 µM");

  await page.getByTestId("eap-tab-dilution").click();
  await expect(page.getByTestId("eap-stock-vol")).toHaveText("10.0 µL");
  await page.getByTestId("eap-stock-conc").fill("20000");
  await expect(page.getByTestId("eap-low-vol-warning")).toBeVisible();

  await page.getByTestId("eap-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Component,Amount,Notes");
});
