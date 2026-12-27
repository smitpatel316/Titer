import { expect, test } from "./fixtures";

test("KruskalDunnPanel computes H statistic, Dunn post-hoc, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/kruskal-dunn-suite.html");
  await expect(page.getByTestId("kd-h")).toContainText("12.", { timeout: 25_000 });
  await expect(page.getByTestId("kd-summary")).toContainText("Significant");

  await page.locator("textarea").first().fill("1, 2, 3, 2, 4, 5");
  await page.getByTestId("kd-adj").selectOption("bonferroni");
  await page.getByTestId("kd-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Pair,Mean Rank Diff,z,Raw p,Adj p (bonferroni),Significant",
  );
});
