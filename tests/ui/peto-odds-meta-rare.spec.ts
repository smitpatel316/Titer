import { expect, test } from "./fixtures";
test("PetoOddsMetaRarePanel computes pooled OR, validates studies, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/peto-odds-meta-rare.html");
  await expect(page.getByTestId("peto-output")).toContainText("OR=", { timeout: 25_000 });
  await page.getByTestId("peto-input").fill("study,e1,n1,e0,n0\nNaN,1,10,2,10\nB,2,10,3,10");
  await expect(page.getByTestId("peto-error")).toBeVisible();
  await page.getByTestId("peto-input").fill("study,e1,n1,e0,n0\nTrialA,2,100,6,100\nTrialB,0,80,3,80\nTrialC,1,120,5,120");
  await page.getByTestId("peto-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Study / Pooled,Peto OR,95% CI / (O−E, V)");
});