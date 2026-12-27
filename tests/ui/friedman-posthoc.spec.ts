import { expect, test } from "./fixtures";

test("FriedmanPostHocPanel computes χ², Kendall's W, and emits post-hoc table", async ({ page }) => {
  await page.goto("/tests/ui/friedman-posthoc.html");
  await expect(page.getByTestId("fr-chi2")).toHaveText("12.00", { timeout: 25_000 });
  await expect(page.getByTestId("fr-w")).toHaveText("1.000");

  await page.getByTestId("fr-matrix").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("7");
  await expect(page.getByTestId("fr-create-table")).toBeEnabled();
  await page.getByTestId("fr-adj").selectOption("bonferroni");
  await page.getByTestId("fr-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Pair,Mean Rank Diff,z,Raw p,Adj p (bonferroni),Significant",
  );
});
