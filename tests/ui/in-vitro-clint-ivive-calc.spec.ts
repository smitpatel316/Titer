import { expect, test } from "./fixtures";

test("InVitroClintIviveDialog computes CLint, well-stirred CLH & fu,mic, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/in-vitro-clint-ivive-calc.html");
  await expect(page.getByTestId("ivive-clintu")).toContainText("µL/min/mg", { timeout: 25_000 });

  await page.getByTestId("ivive-fuinc").fill("1.5");
  await expect(page.getByTestId("ivive-error")).toBeVisible();
  await page.getByTestId("ivive-fuinc").fill("0.8");

  await page.getByTestId("ivive-tab-well-stirred").click();
  await expect(page.getByTestId("ivive-clh")).toContainText("mL/min/kg");

  await page.getByTestId("ivive-tab-fu-inc").click();
  await expect(page.getByTestId("ivive-fumic")).toContainText("0.");
  await page.getByTestId("ivive-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
