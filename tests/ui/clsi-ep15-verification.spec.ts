import { expect, test } from "./fixtures";
test("ClsiEp15VerificationPanel computes UVL_R & UVL_WL, validates SD, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep15-verification.html");
  await expect(page.getByTestId("ep15-output")).toContainText("UVL_R=", { timeout: 25_000 });
  await page.getByTestId("ep15-sr").fill("-1");
  await expect(page.getByTestId("ep15-error")).toBeVisible();
  await page.getByTestId("ep15-sr").fill("1.8");
  await page.getByTestId("ep15-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Component,Obs / Claim,UVL / Verdict");
});
