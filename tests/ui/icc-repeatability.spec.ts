import { expect, test } from "./fixtures";

test("IccRepeatabilityPanel matches Shrout-Fleiss benchmark and emits table", async ({ page }) => {
  await page.goto("/tests/ui/icc-repeatability.html");
  await expect(page.getByTestId("icc-c1")).toHaveText("0.715", { timeout: 25_000 });
  await expect(page.getByTestId("icc-a1")).toHaveText("0.290");
  await expect(page.getByTestId("icc-ck")).toHaveText("0.909");

  await page.getByTestId("icc-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Model,ICC,95% CI Low,95% CI High,F,p-value,Grade",
  );
});
