import { expect, test } from "./fixtures";

// Seq 289: cubic / Michaelis-Menten nonlinear analyses write to .prism
// (headless, mocked bridge) instead of being dropped with a warning.
test("prism-equations: cubic and Michaelis-Menten write, none dropped", async ({ page }) => {
  await page.goto("/tests/ui/prism-equations.html");
  await expect(page.locator("#root")).toContainText("prism-equations-ok", { timeout: 60000 });
});
