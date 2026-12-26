import { expect, test } from "./fixtures";

test("vector PDF/EPS text-as-paths and CMYK preflight pass in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/vector-preflight.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    pdfReport: { ok: boolean; fontCount: number; textAsPaths: boolean; colorSpace: string };
    epsReport: { ok: boolean; fontCount: number; textAsPaths: boolean; colorSpace: string };
  };
  expect(data.pdfReport.ok).toBe(true);
  expect(data.pdfReport.fontCount).toBe(0);
  expect(data.pdfReport.textAsPaths).toBe(true);
  expect(data.pdfReport.colorSpace).toBe("CMYK");
  expect(data.epsReport.ok).toBe(true);
  expect(data.epsReport.fontCount).toBe(0);
  expect(data.epsReport.textAsPaths).toBe(true);
  expect(data.epsReport.colorSpace).toBe("CMYK");
});
