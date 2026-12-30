import { expect, test } from "./fixtures";
test("CeftazidimeAvibactamPkDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ceftazidime-avibactam-pk.html");
  await expect(page.getByTestId("caz-output")).toContainText("fT>MIC=", { timeout: 25_000 });
  await page.getByTestId("caz-crcl").fill("0");
  await expect(page.getByTestId("caz-error")).toBeVisible();
  await page.getByTestId("caz-crcl").fill("70");
  await page.getByTestId("caz-tab-cazavi-renal-dose").click();
  await expect(page.getByTestId("caz-output")).toContainText("2.5 g q8h");
  await page.getByTestId("caz-tab-cazavi-avibactam-ct").click();
  await expect(page.getByTestId("caz-output")).toContainText("CT Met");
  await page.getByTestId("caz-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Avibactam Free Trough,Value");
});
