import { expect, test } from "./fixtures";

test("4-panel Nature full-width figure (183 mm) harmonizes fonts and passes compliance", async ({ page }) => {
  await page.goto("/tests/ui/figure-journal.html");
  const text = await page.locator("#result").textContent();
  expect(text).not.toBe("pending");
  const data = JSON.parse(text!) as {
    patchedIds: string[];
    audit: { ok: boolean; widthPt: number; targetWidthPt: number; warnings: string[] };
  };
  expect(data.patchedIds).toEqual(["g1", "g2", "g3", "g4"]);
  expect(data.audit.ok).toBe(true);
  expect(Math.abs(data.audit.widthPt - 518.74)).toBeLessThan(0.05);
  expect(data.audit.warnings).toEqual([]);
});
