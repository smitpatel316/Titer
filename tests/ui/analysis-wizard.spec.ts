import { expect, test } from "./fixtures";

test("AnalysisWizard steps through Back/Next/Run, edits params in place, and dismisses cleanly on Escape", async ({
  page,
}) => {
  await page.goto("/tests/ui/analysis-wizard.html");

  // 1. Step through compare-two-groups wizard (testing Back state preservation + Run).
  await page.getByRole("button", { name: "Open Compare Two Groups" }).click();
  const dialog = page.getByRole("dialog", { name: "Compare Two Groups" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("radio", { name: "Paired (matched samples)" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText(/Assume the data are sampled from Gaussian/)).toBeVisible();

  // Back returns to step 1 and keeps the chosen "Paired" radio checked.
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(dialog.getByRole("radio", { name: "Paired (matched samples)" })).toBeChecked();
  await dialog.getByRole("button", { name: "Next" }).click();

  // Gaussian -> Yes -> Differences -> Two-tailed -> Run
  await dialog.getByRole("radio", { name: "Yes — use a parametric test" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: /Compute differences \(paired t test\)/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: "Two-tailed (recommended)" }).check();
  // Seq 938: Bayes-factor and TOST opt-in steps follow the tails step.
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: "No — P value only (recommended)" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: "No", exact: true }).check();
  await dialog.getByRole("button", { name: "Run" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("active-selector")).toHaveText("none");

  const created = JSON.parse((await page.getByTestId("analyses-json").textContent()) ?? "[]") as {
    id: string;
    analysisType: string;
    analysisParams: { paired?: boolean; gaussian?: boolean; tails?: string };
  }[];
  expect(created).toHaveLength(1);
  expect(created[0]?.analysisType).toBe("compare-two-groups");
  expect(created[0]?.analysisParams.paired).toBe(true);
  expect(created[0]?.analysisParams.gaussian).toBe(true);
  expect(created[0]?.analysisParams.tails).toBe("two-sided");

  // 2. Edit existing analysis in place via edit-analysis-params.
  await page.getByRole("button", { name: "Edit First Analysis" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Paired (matched samples)" })).toBeChecked();

  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("radio", { name: "Yes — use a parametric test" })).toBeChecked();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("radio", { name: /Compute differences/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: /One-tailed: expect Ctrl < Treated/ }).check();
  // One-tailed skips the Bayes step (two-sided only); TOST still follows.
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: "No", exact: true }).check();
  await dialog.getByRole("button", { name: "Apply" }).click();

  await expect(dialog).toBeHidden();
  const updated = JSON.parse((await page.getByTestId("analyses-json").textContent()) ?? "[]") as {
    id: string;
    analysisType: string;
    analysisParams: { paired?: boolean; tails?: string };
  }[];
  expect(updated).toHaveLength(1);
  expect(updated[0]?.id).toBe(created[0]?.id);
  expect(updated[0]?.analysisParams.paired).toBe(true);
  expect(updated[0]?.analysisParams.tails).toBe("less");

  // 3. Escape cancels without creating an extra node.
  await page.getByRole("button", { name: "Open Compare Two Groups" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("active-selector")).toHaveText("none");
  const afterCancel = JSON.parse((await page.getByTestId("analyses-json").textContent()) ?? "[]") as unknown[];
  expect(afterCancel).toHaveLength(1);
});
