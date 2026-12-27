import { expect, test } from "./fixtures";

test("GibsonAssemblyDialog computes Gibson, Golden Gate, T4 ligation, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/gibson-assembly-calc.html");
  await expect(page.getByTestId("gib-total-ng")).toHaveText("180.0 ng", { timeout: 25_000 });
  await expect(page.getByTestId("gib-status")).toHaveText("Optimal (0.05–0.20 pmol)");

  await page.getByTestId("gib-vec-bp").fill("0");
  await expect(page.getByTestId("gib-error")).toBeVisible();
  await page.getByTestId("gib-vec-bp").fill("5000");

  await page.getByTestId("gib-tab-ligation").click();
  await expect(page.getByTestId("gib-lig-ng")).toHaveText("60.0 ng");
  await page.getByTestId("gib-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Component,pmol,Mass (ng)");
});
