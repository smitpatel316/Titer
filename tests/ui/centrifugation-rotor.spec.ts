import { expect, test } from "./fixtures";

test("CentrifugationRotorDialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/centrifugation-rotor.html");
  await expect(page.getByTestId("cr-rcf-max")).toHaveText("11180 ×g", { timeout: 25_000 });

  await page.getByTestId("cr-mode-select").selectOption("rcf-to-rpm");
  await page.getByTestId("cr-speed-input").fill("11180");
  await expect(page.getByTestId("cr-rpm-out")).toHaveText("10000 RPM");

  await page.getByTestId("cr-tab-kfactor").click();
  await expect(page.getByTestId("cr-kfactor")).toHaveText("123.6");
  const t80 = await page.getByTestId("cr-pellet-time").textContent();
  await page.getByTestId("cr-svedbergs").fill("40");
  const t40 = await page.getByTestId("cr-pellet-time").textContent();
  expect(Number(t40?.split(" ")[0])).toBeGreaterThan(Number(t80?.split(" ")[0]) * 1.9);

  await page.getByTestId("cr-tab-sucrose").click();
  await expect(page.getByTestId("cr-density")).toHaveText("1.081 g/mL");
  await page.getByTestId("cr-sucrose-pct").fill("50");
  await expect(page.getByTestId("cr-density")).toHaveText("1.230 g/mL");

  await page.getByTestId("cr-sucrose-pct").fill("");
  await expect(page.getByTestId("cr-error")).toBeVisible();

  await page.getByTestId("cr-sucrose-pct").fill("50");
  await page.getByTestId("cr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value,Units");
});
