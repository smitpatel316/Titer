// Seq 938 E2E (mocked bridge): the compare-two-groups wizard asks for the
// JZS Bayes factor + TOST extras and stores them as params; the results
// view renders the production rows() output — BF10/BF01, the 12-point
// robustness curve, the TOST verdict — and the methods text names the BF.
import { expect, test } from "./fixtures";

test("seq938: wizard stores Bayes/TOST params and results render BF + robustness + TOST", async ({ page }) => {
  await page.goto("/tests/ui/seq938-bayes.html");

  // ── Results rendered from the production rows()/notes() ──────────────────
  const results = page.getByTestId("results-section");
  await expect(results.getByText("Bayes factor BF10 (JZS, r = 0.7071)")).toBeVisible();
  await expect(results.getByText("Bayes factor BF01 (JZS, r = 0.7071)")).toBeVisible();
  await expect(results.getByText("log10 BF10 (JZS, r = 0.7071)")).toBeVisible();
  await expect(results.getByText("BF10 robustness (r = 0.1)")).toBeVisible();
  await expect(results.getByText("BF10 robustness (r = 0.7071)")).toBeVisible();
  await expect(results.getByText("BF10 robustness (r = 2)")).toBeVisible();
  await expect(results.getByText(/TOST equivalence P value/)).toBeVisible();
  await expect(results.getByText(/TOST verdict:/)).toBeVisible();
  await expect(results.getByText(/Bayes factor: the two-sided JZS BF10 uses a Cauchy prior-scale/)).toBeVisible();
  await expect(results.getByText(/Equivalence \(TOST\): two one-sided tests/)).toBeVisible();

  // ── Wizard: unpaired Gaussian pooled path, both extras on ────────────────
  await page.getByRole("button", { name: "Open Compare Two Groups" }).click();
  const dialog = page.getByRole("dialog", { name: "Compare Two Groups" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("radio", { name: "Unpaired (independent groups)" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText(/Assume the data are sampled from Gaussian/)).toBeVisible();
  await dialog.getByRole("radio", { name: "Yes — use a parametric test" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: /Compare means \(t test\)/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: /Yes — Student's t test/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: "Two-tailed (recommended)" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();

  // The seq-938 questions.
  await expect(dialog.getByText(/Also report a Bayes factor/)).toBeVisible();
  await dialog.getByRole("radio", { name: /Yes — JZS Bayes factor/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText(/Cauchy prior scale r/)).toBeVisible();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText(/Also test equivalence/)).toBeVisible();
  await dialog.getByRole("radio", { name: /Yes — two one-sided equivalence tests/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  // Sweep 139: the bound scale is asked (raw vs standardized).
  await expect(dialog.getByText(/In what units are the equivalence bounds/)).toBeVisible();
  await dialog.getByRole("radio", { name: /Raw units/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText(/Lower equivalence bound/)).toBeVisible();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText(/Upper equivalence bound/)).toBeVisible();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText(/Equivalence level alpha/)).toBeVisible();
  await dialog.getByRole("button", { name: "Run" }).click();
  await expect(dialog).toBeHidden();

  const created = JSON.parse((await page.getByTestId("analyses-json").textContent()) ?? "[]") as {
    analysisType: string;
    analysisParams: Record<string, unknown>;
  }[];
  expect(created).toHaveLength(1);
  expect(created[0]?.analysisType).toBe("compare-two-groups");
  const params = created[0]?.analysisParams ?? {};
  expect(params.bayesFactor).toBe(true);
  expect(params.bayesPriorScaleR).toBeCloseTo(Math.SQRT1_2, 10);
  expect(params.equivalenceLower).toBe(-0.5);
  expect(params.equivalenceUpper).toBe(0.5);
  expect(params.equivalenceAlpha).toBe(0.05);
  expect(params.paired).toBe(false);
  expect(params.gaussian).toBe(true);
  expect(params.equalVariance).toBe(true);
});
