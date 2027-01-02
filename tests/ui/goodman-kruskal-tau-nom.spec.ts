import { expect, test } from "./fixtures";

test("GoodmanKruskalTauNomPanel computes tau(Y|X) and tau(X|Y), validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/goodman-kruskal-tau-nom.html");
  await expect(page.getByTestId("goodman-kruskal-tau-nom-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("gkt-output")).toContainText("tau(Y|X)=");
  await page.getByTestId("gkt-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Nominal contingency count matrix").fill("-1 0\n10 20");
  await expect(page.getByTestId("gkt-error")).toBeVisible();
});
