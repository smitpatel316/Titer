import { expect, test } from "./fixtures";
test("ClsiEp32MetrologicalTracePanel propagates U%, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep32-metrological-trace.html");
  await expect(page.getByTestId("ep32-output")).toContainText("U=3.28%", { timeout: 25_000 });
  await page.getByTestId("ep32-cal").fill("-1");
  await expect(page.getByTestId("ep32-error")).toBeVisible();
  await page.getByTestId("ep32-cal").fill("1.0");
  await expect(page.getByTestId("ep32-output")).toContainText("PASS");
  await page.getByTestId("ep32-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP32 Uncertainty Chain,Value,Share / Verdict");
});
