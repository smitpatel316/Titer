import { expect, test } from "./fixtures";

test("PlateQcPanel shows excellent Z', degrades to unusable, and rejects <2 controls", async ({ page }) => {
  await page.goto("/tests/ui/plate-qc.html");
  await expect(page.getByTestId("plate-qc-grade")).toContainText("Excellent assay", { timeout: 25_000 });
  await expect(page.getByTestId("plate-qc-zprime")).toHaveText("0.8667");
  await expect(page.getByTestId("plate-qc-warnings")).toContainText("Edge-effect drift");

  await page.getByTestId("plate-qc-neg").fill("60, 80, 100");
  await expect(page.getByTestId("plate-qc-grade")).toContainText("Unusable assay");

  await page.getByTestId("plate-qc-neg").fill("50");
  await expect(page.getByTestId("plate-qc-error")).toContainText("At least 2 finite negative");
});
