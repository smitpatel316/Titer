import { expect, test } from "./fixtures";

test("BootstrapCiPanel computes deterministic CI, permutation P, and rejects 0 in geometric mean", async ({ page }) => {
  await page.goto("/tests/ui/bootstrap-ci.html");
  await expect(page.getByTestId("bc-obs")).toHaveText("12.000", { timeout: 25_000 });
  const permText = await page.getByTestId("bc-perm-p").textContent();
  expect(Number(permText)).toBeLessThan(0.05);

  await page.getByTestId("bc-a").fill("0, 5, 10, 15");
  await page.getByTestId("bc-stat-geometric-mean").click();
  await expect(page.getByTestId("bc-error")).toContainText("strictly positive");
});
