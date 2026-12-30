import { expect, test } from "./fixtures";
test("ClsiEp35SampleMatrixEqPanel computes % bias CI, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep35-sample-matrix-eq.html");
  await expect(page.getByTestId("ep35-output")).toContainText("EQUIVALENT", { timeout: 25_000 });
  await page.getByTestId("ep35-allow").fill("0");
  await expect(page.getByTestId("ep35-error")).toBeVisible();
  await page.getByTestId("ep35-allow").fill("5");
  await page.getByTestId("ep35-input").fill("101 100\n99 100\n100.5 100\n99.5 100\n100 100");
  await expect(page.getByTestId("ep35-output")).toContainText("Bias=");
  await page.getByTestId("ep35-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP35 Matrix Equivalence,Value,Verdict");
});
