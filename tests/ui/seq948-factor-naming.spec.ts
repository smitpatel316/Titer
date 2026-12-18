import { expect, test } from "./fixtures";

// Seq 948: the results view's plain-words summary names the grouped ANOVA
// factors from the table (column groups, row titles, row-group bands), and
// Copy methods puts the named APA sentence on the mocked clipboard. The
// fixture computes the summary with the real conclusionOf over hand-built
// runner-shaped stats (simulated runner, real narration + view).

const TWO_WAY_SUMMARY =
  "The difference between the column groups (\u201CControl\u201D and \u201CDrug\u201D) depends on the rows (\u201CWeek 1\u201D and \u201CWeek 2\u201D) " +
  "(a significant interaction, P = 0.011): look at the comparisons within each row or group, not only at the overall effects. " +
  "Overall, the column groups (\u201CControl\u201D and \u201CDrug\u201D) differ (P = 0.032). " +
  "The data don't show an overall difference between the rows (\u201CWeek 1\u201D and \u201CWeek 2\u201D) (P = 0.4).";

const TWO_WAY_METHODS =
  "A two-way ANOVA examined the column groups (\u201CControl\u201D and \u201CDrug\u201D) and the rows: " +
  "the effect of the column groups was F(1, 12) = 4.20, p = .032; the effect of the rows was F(1, 12) = 9.10, p = .400; " +
  "the interaction was F(1, 12) = 0.85, p = .011.";

const THREE_WAY_METHODS =
  "A three-way ANOVA tested every main effect and interaction: " +
  "the column groups (\u201CControl\u201D and \u201CDrug\u201D): F(1, 24) = 4.20, p = .032; the rows: F(1, 24) = 0.50, p = .400; " +
  "the row groups: F(1, 24) = 9.10, p = .011; " +
  "the interaction between the column groups (\u201CControl\u201D and \u201CDrug\u201D) and the rows: F(1, 24) = 0.85, p = .900; " +
  "the interaction between the column groups (\u201CControl\u201D and \u201CDrug\u201D) and the row groups: F(1, 24) = 2.00, p = .500; " +
  "the interaction between the rows and the row groups: F(1, 24) = 0.10, p = .900; " +
  "the interaction among the column groups (\u201CControl\u201D and \u201CDrug\u201D), the rows and the row groups: F(1, 24) = 0.30, p = .900.";

async function mockClipboard(page: { addInitScript: (fn: () => void) => Promise<unknown> }): Promise<void> {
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
}

test("two-way summary names the groups and rows; copy methods names them too", async ({ page }) => {
  await mockClipboard(page);
  await page.goto("/tests/ui/seq948-factor-naming.html");

  const view = page.getByTestId("twoway");
  await expect(view.getByText(TWO_WAY_SUMMARY, { exact: true })).toBeVisible();
  await view.getByTestId("copy-methods").click();
  await expect(view.getByTestId("copy-methods")).toHaveText("Copied");
  const copied = await page.evaluate(() => (window as unknown as { __copiedText?: string }).__copiedText);
  expect(copied).toBe(TWO_WAY_METHODS);
});

test("three-way summary names the row groups instead of factor letters", async ({ page }) => {
  await mockClipboard(page);
  await page.goto("/tests/ui/seq948-factor-naming.html");

  const view = page.getByTestId("threeway");
  await expect(view.getByText(/the row groups \(\u201CIn vitro\u201D and \u201CIn vivo\u201D\) affect the response/)).toBeVisible();
  await expect(page.getByText(/factor A/)).toHaveCount(0);
  await view.getByTestId("copy-methods").click();
  await expect(view.getByTestId("copy-methods")).toHaveText("Copied");
  const copied = await page.evaluate(() => (window as unknown as { __copiedText?: string }).__copiedText);
  expect(copied).toBe(THREE_WAY_METHODS);
});
