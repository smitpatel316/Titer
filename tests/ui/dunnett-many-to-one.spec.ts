import { expect, test } from "./fixtures";

test("DunnettManyToOnePanel computes exact critical d, switches alternative, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/dunnett-many-to-one.html");
  await expect(page.getByTestId("dunnett-output")).toContainText("3 / 3", { timeout: 25_000 });

  await page.getByTestId("dunnett-alt-greater").click();
  await expect(page.getByTestId("dunnett-output")).toContainText("Critical d");

  await page.getByTestId("dunnett-input").fill("Ctrl: 1, 2\n");
  await expect(page.getByTestId("dunnett-error")).toBeVisible();

  await page.getByTestId("dunnett-input").fill("Ctrl: 10, 10.2, 9.8\nT1: 12, 12.2, 11.8");
  await page.getByTestId("dunnett-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Comparison,Diff,SE,t,CI Low,CI High,Adj p,Sig");
});
