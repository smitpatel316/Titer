import { expect, test } from "./fixtures";

test("ProteinPurificationTableDialog computes purification fold/yield, lysis, A280, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/protein-purification-table.html");
  await expect(page.getByTestId("purif-fold")).toHaveText("50.0×", { timeout: 25_000 });
  await expect(page.getByTestId("purif-yield")).toHaveText("50.0%");

  await page.getByTestId("purif-steps").fill("Single step, 10, 1, 2");
  await expect(page.getByTestId("purif-error")).toBeVisible();

  await page.getByTestId("purif-tab-lysis").click();
  await expect(page.getByTestId("purif-bvol")).toHaveText("50.0 mL");

  await page.getByTestId("purif-tab-ext").click();
  await expect(page.getByTestId("purif-conc")).toHaveText("2.00 mg/mL");
  await expect(page.getByTestId("purif-purity")).toHaveText("Pure protein");
  await page.getByTestId("purif-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Status");
});
