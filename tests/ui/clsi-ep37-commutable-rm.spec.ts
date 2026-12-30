import { expect, test } from "./fixtures";
test("ClsiEp37CommutableRmPanel evaluates 3-tier verdict, validates C, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep37-commutable-rm.html");
  await expect(page.getByTestId("ep37-output")).toContainText("COMMUTABLE", { timeout: 25_000 });
  await page.getByTestId("ep37-yrm").fill("55");
  await expect(page.getByTestId("ep37-output")).toContainText("NON-COMMUTABLE");
  await page.getByTestId("ep37-c").fill("0");
  await expect(page.getByTestId("ep37-error")).toBeVisible();
  await page.getByTestId("ep37-c").fill("2");
  await page.getByTestId("ep37-yrm").fill("50.3");
  await page.getByTestId("ep37-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP37 Diff-in-Bias,Value,Verdict");
});
