import { expect, test } from "./fixtures";

// Check-in-R slice 2 (seq951 fallthrough): the panel builds a Mann–Whitney
// bundle (wilcox.test twin), verdicts PASS through the real comparison with
// R values recorded from an actual webR run (see the fixture), and FAILs when
// the recorded P value is perturbed. Headless, mocked bridge: no native R
// engine in the browser harness.
test("CheckInRPanel slice 2 verdicts Mann-Whitney PASS, then FAILs a perturbed P value", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/tests/ui/checkin-r2.html");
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

  await expect(section.getByTestId("checkin-r-save")).toBeEnabled();
  await expect(section.getByTestId("checkin-r-open")).toBeDisabled();

  await page.getByRole("button", { name: /Perturbed/ }).click();
  await section.getByTestId("checkin-r-run").click();
  await expect(page.getByTestId("checkin-r-overall")).toHaveText("Overall: FAIL");
  const pRow = rows.filter({ hasText: "P value" });
  await expect(pRow).toHaveAttribute("data-verdict", "FAIL");

  expect(pageErrors).toEqual([]);
});
