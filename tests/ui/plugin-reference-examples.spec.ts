import { expect, test } from "./fixtures";

test("qPCR and ELISA reference plugins register and compute in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/plugin-reference-examples.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    qEnabled: boolean;
    eEnabled: boolean;
    foldChange: number;
    zPrime: number;
    verdict: string;
  };
  expect(data.qEnabled).toBe(true);
  expect(data.eEnabled).toBe(true);
  expect(data.foldChange).toBeCloseTo(4.0, 10);
  expect(data.zPrime).toBeCloseTo(0.9, 10);
  expect(data.verdict).toBe("excellent");
});
