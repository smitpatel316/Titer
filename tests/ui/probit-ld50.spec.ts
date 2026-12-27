import { expect, test } from "./fixtures";

test("ProbitLd50Panel computes exact LD50 = 100.0 and emits table", async ({ page }) => {
  await page.goto("/tests/ui/probit-ld50.html");
  await expect(page.getByTestId("pb-ld50")).toHaveText("100.0", { timeout: 25_000 });
  await expect(page.getByTestId("pb-h")).toHaveText("1.00");

  await page.getByTestId("pb-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Quantile,log10(Dose),Dose (LD/LC),95% CI Low,95% CI High,CI Method",
  );
});
