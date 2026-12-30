import { expect, test } from "./fixtures";
test("ClsiEp14CommutabilityPanel evaluates commutability, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep14-commutability.html");
  await expect(page.getByTestId("ep14-output")).toContainText("COMMUTABLE", { timeout: 25_000 });
  await page.getByTestId("ep14-yrm").fill("70");
  await expect(page.getByTestId("ep14-output")).toContainText("NON-COMMUTABLE");
  await page.getByTestId("ep14-yrm").fill("abc");
  await expect(page.getByTestId("ep14-error")).toBeVisible();
  await page.getByTestId("ep14-yrm").fill("55.2");
  await page.getByTestId("ep14-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP14 Commutability,Value,Verdict");
});
