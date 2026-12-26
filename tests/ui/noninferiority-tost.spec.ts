import { expect, test } from "./fixtures";

test("NonInferiorityPanel evaluates equivalence TOST and switches to non-inferiority", async ({ page }) => {
  await page.goto("/tests/ui/noninferiority-tost.html");
  await expect(page.getByTestId("ni-badge")).toHaveText("Equivalent (Pass)", { timeout: 25_000 });
  await expect(page.getByTestId("ni-summary")).toContainText("Equivalent within");

  await page.getByTestId("ni-margin-low").fill("-0.05");
  await page.getByTestId("ni-margin-high").fill("0.05");
  await expect(page.getByTestId("ni-badge")).toHaveText("Not Equivalent (Fail)");

  await page.getByTestId("ni-mode-noninferiority").click();
  await page.getByTestId("ni-margin-low").fill("-1.0");
  await expect(page.getByTestId("ni-badge")).toHaveText("Non-Inferior (Pass)");
});
