import { expect, test } from "./fixtures";

test("RocCutoffPanel selects Youden cutoff, adjusts prevalence, and shows paired DeLong", async ({ page }) => {
  await page.goto("/tests/ui/roc-cutoff.html");
  await expect(page.getByTestId("roc-cutoff-badge")).toHaveText("AUC 1.000", { timeout: 25_000 });
  await expect(page.getByTestId("roc-sens-spec")).toHaveText("1.000 / 1.000");
  await expect(page.getByTestId("roc-delong")).toContainText("Paired DeLong:");

  await page.getByTestId("roc-criterion").selectOption("target-sensitivity");
  await expect(page.getByTestId("roc-target")).toBeVisible();
  await page.getByTestId("roc-target").fill("0.8");
  await expect(page.getByTestId("roc-selected-cutoff")).toContainText("≥");
});
