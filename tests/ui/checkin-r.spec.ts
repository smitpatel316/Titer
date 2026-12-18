import { expect, test } from "./fixtures";

// Check-in-R (seq 941): the panel generates its bundle from the result+table,
// runs the (mocked-executor) webR check through the real comparison, and
// verdicts per quantity. The executor replays R values recorded from an
// actual webR run (see the fixture); perturbing the recorded P value must
// flip that row and the overall verdict to FAIL. Headless, mocked bridge:
// no native R engine in the browser harness.
test("CheckInRPanel verdicts PASS, then FAILs a perturbed P value", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/tests/ui/checkin-r.html");
  const section = page.getByTestId("checkin-r-section");
  await expect(section).toBeVisible();
  await expect(section.getByRole("heading", { name: "Check in R" })).toBeVisible();

  await section.getByTestId("checkin-r-run").click();
  await expect(page.getByTestId("checkin-r-overall")).toHaveText("Overall: PASS");
  const rows = page.getByTestId("checkin-r-row");
  await expect(rows).toHaveCount(4);
  for (const row of await rows.all()) {
    await expect(row).toHaveAttribute("data-verdict", "PASS");
  }

  // Save is offered (web download fallback); Open-in-RStudio is native-only.
  await expect(section.getByTestId("checkin-r-save")).toBeEnabled();
  await expect(section.getByTestId("checkin-r-open")).toBeDisabled();

  await page.getByRole("button", { name: /Perturbed/ }).click();
  await section.getByTestId("checkin-r-run").click();
  await expect(page.getByTestId("checkin-r-overall")).toHaveText("Overall: FAIL");
  const pRow = rows.filter({ hasText: "P value" });
  await expect(pRow).toHaveAttribute("data-verdict", "FAIL");

  expect(pageErrors).toEqual([]);
});
