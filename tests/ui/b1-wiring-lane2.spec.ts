import { expect, test } from "./fixtures";

// Sweep 173 B1 lane 2: Compare dialog selective merge, Run Script
// dry-run preview, RO-Crate/provenance export actions.
test("Compare dialog diffs, removed starts unchecked, apply takes accepted only", async ({ page }) => {
  await page.goto("/tests/ui/b1-wiring-lane2.html");
  await expect(page.getByTestId("sheet-names")).toHaveText("ELISA, Old Sheet");

  await page.getByRole("button", { name: "Open Compare" }).click();
  await expect(page.getByRole("dialog")).toContainText("Compare with Project File");
  await page.getByLabel("Other project file (.hlx)").fill("/mock/other.hlx");
  await page.getByRole("button", { name: "Compare", exact: true }).click();

  await expect(page.getByRole("dialog")).toContainText("1 added, 1 removed, 1 modified, 0 unchanged");
  await expect(page.getByRole("dialog")).toContainText("New Plate");
  await expect(page.getByRole("dialog")).toContainText("Removed sheets start unchecked");
  // Added + modified start accepted; the removal (deleting local
  // work) starts rejected.
  await expect(page.getByLabel(/Take the added sheet New Plate/)).toBeChecked();
  await expect(page.getByLabel(/Take the modified sheet ELISA/)).toBeChecked();
  await expect(page.getByLabel(/Take the removed sheet Old Sheet/)).not.toBeChecked();

  await page.getByRole("button", { name: "Apply 2 Selected Changes" }).click();
  await expect(page.getByRole("dialog")).toContainText("Applied 2 change(s)");
  await expect(page.getByTestId("sheet-names")).toHaveText("ELISA, New Plate, Old Sheet");
});

test("Run Script preview shows the dry run and applies nothing", async ({ page }) => {
  await page.goto("/tests/ui/b1-wiring-lane2.html");
  await expect(page.getByTestId("sheet-names")).toHaveText("ELISA, Old Sheet");

  await page.getByRole("button", { name: "Open Run Script" }).click();
  await page.getByLabel("Prism script").fill("GoTo D 1\nDuplicateDataTable");
  await page.getByRole("button", { name: "Preview (Dry Run)" }).click();
  await expect(page.getByRole("dialog")).toContainText("Dry-run preview:");
  await expect(page.getByRole("dialog")).toContainText("Nothing has been applied");
  await expect(page.getByTestId("sheet-names")).toHaveText("ELISA, Old Sheet");

  // Editing the script clears the stale preview.
  await page.getByLabel("Prism script").fill("GoTo D 1");
  await expect(page.getByRole("dialog")).not.toContainText("Dry-run preview:");
});

test("RO-Crate and provenance exports write through the save panel", async ({ page }) => {
  await page.goto("/tests/ui/b1-wiring-lane2.html");
  await expect(page.getByTestId("sheet-names")).toHaveText("ELISA, Old Sheet");

  await page.evaluate(() => {
    (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__.queuePickAnswer(
      "/mock/Lane Two RO-Crate.zip",
    );
  });
  await page.getByRole("button", { name: "Export RO-Crate" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__.listFiles() as string[],
      ),
    )
    .toContain("/mock/Lane Two RO-Crate.zip");

  await page.evaluate(() => {
    (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__.queuePickAnswer(
      "/mock/Lane Two Provenance.json",
    );
  });
  await page.getByRole("button", { name: "Export Provenance" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __TITER_E2E__: any }).__TITER_E2E__.getFile(
            "/mock/Lane Two Provenance.json",
          ) as string | null,
      ),
    )
    .toContain("sha256");
});
