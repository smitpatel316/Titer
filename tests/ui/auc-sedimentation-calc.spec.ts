import { expect, test } from "./fixtures";

test("AucSedimentationDialog computes s20,w, Svedberg MW & frictional ratio, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/auc-sedimentation-calc.html");
  await expect(page.getByTestId("auc-s20w")).toContainText("S", { timeout: 25_000 });

  await page.getByTestId("auc-rho").fill("1.5");
  await expect(page.getByTestId("auc-error")).toBeVisible();
  await page.getByTestId("auc-rho").fill("1.005");

  await page.getByTestId("auc-tab-svedberg-mw").click();
  await expect(page.getByTestId("auc-mw")).toContainText("kDa");

  await page.getByTestId("auc-tab-frictional").click();
  await expect(page.getByTestId("auc-ff0")).toContainText("1.");
  await page.getByTestId("auc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Class");
});
