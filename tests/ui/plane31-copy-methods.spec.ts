import { expect, test } from "./fixtures";

// Plane31 lane C: the newly covered repeated-measures ANOVA copies its
// exact methods sentence to the mocked clipboard through the real
// results view (no button existed for this type on base e1e0b77a), and
// a journal preset in the size picker still resolves to its mm width
// (PNAS full page: 178 mm). SVG/PDF byte dimensions and the PDF
// Producer entry at journal sizes are pinned in
// tests/plane31/copy-methods.ts. Simulated/local headless run only —
// no native clipboard or dialog is claimed.
const EXPECTED =
  "A repeated-measures one-way ANOVA compared the means of A, B and C: F(2, 18) = 4.21, p = .023. Eta squared was .24.";

test("Copy methods puts the rm-anova sentence on the mocked clipboard", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __copiedText?: string };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          w.__copiedText = text;
        },
      },
    });
  });
  await page.goto("/tests/ui/plane31-copy-methods.html");

  await expect(page.getByTestId("methods-text")).toHaveText(EXPECTED);
  await page.getByTestId("copy-methods").click();
  await expect(page.getByTestId("copy-methods")).toHaveText("Copied");
  const copied = await page.evaluate(() => (window as unknown as { __copiedText?: string }).__copiedText);
  expect(copied).toBe(EXPECTED);
});

test("journal PNAS full-page preset resolves to 178 mm in inches", async ({ page }) => {
  await page.goto("/tests/ui/plane31-copy-methods.html");

  // PNAS full page: 178 mm = 7.008 in (the fixture's initial choice).
  await expect(page.getByTestId("journal-resolved-width")).toHaveText("7.008 in");
  await page.getByTestId("journal-size-select").selectOption("journal-science-single");
  // Science single column: 57 mm = 2.244 in.
  await expect(page.getByTestId("journal-resolved-width")).toHaveText("2.244 in");
});
