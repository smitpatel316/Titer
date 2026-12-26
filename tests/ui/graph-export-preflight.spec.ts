import { expect, test } from "./fixtures";

test("exportAndPreflightSvg passes outlined CMYK preflight for PDF and EPS in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/graph-export-preflight.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    pdfOk: boolean;
    pdfFonts: number;
    epsOk: boolean;
    epsFonts: number;
  };
  expect(data).toEqual({ pdfOk: true, pdfFonts: 0, epsOk: true, epsFonts: 0 });
});
