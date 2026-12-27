import { expect, test } from "./fixtures";

test("FriedmanPostHocPanel computes χ², Kendall's W, and emits post-hoc table", async ({ page }) => {
  await page.goto("/tests/ui/friedman-posthoc.html");
  await expect(page.getByTestId("fr-chi2")).toHaveText("12.00", { timeout: 25_000 });
  await expect(page.getByTestId("fr-w")).toHaveText("1.000");

  await page.getByTestId("fr-matrix").fill("1, 3, 5\n2, 4, 6\n1, 2, 5\n2, 5, 7\n3, 4, 8\n1, 3, 7");
  await page.getByTestId("fr-adj").selectOption("bonferroni");
  await page.getByTestId("fr-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Pair,Mean Rank Diff,z,Raw p,Adj p (bonferroni),Significant",
  );
});
