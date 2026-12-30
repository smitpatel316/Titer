import { expect, test } from "./fixtures";
test("ClsiEp26LotReagentVerifPanel verifies lot bias, validates CD, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep26-lot-reagent-verif.html");
  await expect(page.getByTestId("ep26-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("ep26-cd").fill("0");
  await expect(page.getByTestId("ep26-error")).toBeVisible();
  await page.getByTestId("ep26-cd").fill("5");
  await expect(page.getByTestId("ep26-output")).toContainText("Bias=0.70");
  await page.getByTestId("ep26-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP26 Lot Verification,Value,Verdict");
});
