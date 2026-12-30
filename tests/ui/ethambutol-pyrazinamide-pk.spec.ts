import { expect, test } from "./fixtures";
test("EthambutolPyrazinamidePkDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ethambutol-pyrazinamide-pk.html");
  await expect(page.getByTestId("ep-output")).toContainText("Therapeutic", { timeout: 25_000 });
  await page.getByTestId("ep-emb").fill("-1");
  await expect(page.getByTestId("ep-error")).toBeVisible();
  await page.getByTestId("ep-emb").fill("4");
  await page.getByTestId("ep-tab-pza-c2hr-check").click();
  await expect(page.getByTestId("ep-output")).toContainText("Therapeutic");
  await page.getByTestId("ep-tab-emb-pza-weight-dose").click();
  await expect(page.getByTestId("ep-output")).toContainText("EMB=1200 mg");
  await page.getByTestId("ep-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("TB EMB/PZA Weight Band,Daily Dose");
});
