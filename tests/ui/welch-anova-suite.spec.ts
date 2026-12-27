import { expect, test } from "./fixtures";

test("WelchAnovaPanel computes Welch/Ordinary ANOVA, effect sizes, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/welch-anova-suite.html");
  await expect(page.getByTestId("wa-welch")).toContainText("/", { timeout: 25_000 });
  await expect(page.getByTestId("wa-eta")).toContainText("0.");

  await page.getByTestId("wa-g1").fill((await page.getByTestId("wa-g1").inputValue()) + ", 5");
  await page.getByTestId("wa-adj").selectOption("bonferroni");
  await page.getByTestId("wa-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Pair,Mean Diff,SE,df,t,Raw p,Adj p (bonferroni),Unadjusted 95% CI,Significant",
  );
});
