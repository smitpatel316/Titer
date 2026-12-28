import { expect, test } from "./fixtures";

test("LipophilicityLogdPkaDialog switches tabs, validates pH, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/lipophilicity-logd-pka.html");
  await expect(page.getByTestId("logd-output")).toContainText("logD:", { timeout: 25_000 });

  await page.getByTestId("logd-tab-solubility-ph").click();
  await expect(page.getByTestId("logd-output")).toContainText("1010.0 µg/mL");

  await page.getByTestId("logd-tab-ligand-efficiency").click();
  await expect(page.getByTestId("logd-output")).toContainText("pIC₅₀:");

  await page.getByTestId("logd-tab-logd").click();
  await page.getByTestId("logd-ph").fill("20");
  await expect(page.getByTestId("logd-error")).toBeVisible();
  await page.getByTestId("logd-ph").fill("7.4");

  await page.getByTestId("logd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
