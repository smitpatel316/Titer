import { expect, test } from "./fixtures";

// Seq 942: Copy Methods copies the exact APA methods sentence (mocked
// clipboard, stored on window for the assertion), and a journal size
// preset in the export size picker resolves to its mm width in inches
// through the same EXPORT_SIZE_PRESETS + exportFinalWidthIn path the
// graph Format panel uses. The SVG/PDF byte-level dimensions for the
// same widths are pinned in tests/plane26/seq942-copy-methods.ts.
const EXPECTED =
  "A Welch's t test compared Ctrl and Treated (Ctrl: M = 10.25; Treated: M = 12.75): t(17.54) = 2.14, p = .046. " +
  "The mean difference was 2.50 (95% CI [0.04, 4.96]). Cohen's d was 0.78 (95% CI [0.03, 1.52]). " +
  "Assumption checks: Normality of residuals (Shapiro-Wilk): consistent with a normal distribution (P = 0.31).";

test("Copy methods puts the exact methods sentence on the mocked clipboard", async ({ page }) => {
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
  await page.goto("/tests/ui/seq942-copy-methods.html");

  await expect(page.getByTestId("methods-text")).toHaveText(EXPECTED);
  await page.getByTestId("copy-methods").click();
  await expect(page.getByTestId("copy-methods")).toHaveText("Copied");
  const copied = await page.evaluate(() => (window as unknown as { __copiedText?: string }).__copiedText);
  expect(copied).toBe(EXPECTED);
});

test("journal size preset resolves to its column width in inches", async ({ page }) => {
  await page.goto("/tests/ui/seq942-copy-methods.html");

  // Nature single column: 89 mm = 3.504 in (the fixture's initial choice).
  await expect(page.getByTestId("journal-resolved-width")).toHaveText("3.504 in");
  await page.getByTestId("journal-size-select").selectOption("journal-cell-full");
  // Cell full page: 174 mm = 6.850 in.
  await expect(page.getByTestId("journal-resolved-width")).toHaveText("6.850 in");
  await page.getByTestId("journal-size-select").selectOption("graph");
  await expect(page.getByTestId("journal-resolved-width")).toHaveText("graph own size");
});
