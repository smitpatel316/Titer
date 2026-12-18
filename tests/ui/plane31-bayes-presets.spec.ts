// Lane F (plane 31) E2E (mocked bridge, simulated/local): the JZS prior
// preset step — a named preset stores its scale with no free-number
// question; "custom" alone asks for the number. Reuses the seq-938
// fixture page (compare-two-groups wizard + production results).
import { expect, test } from "./fixtures";

async function openBayesYes(page: import("@playwright/test").Page) {
  await page.goto("/tests/ui/seq938-bayes.html");
  await page.getByRole("button", { name: "Open Compare Two Groups" }).click();
  const dialog = page.getByRole("dialog", { name: "Compare Two Groups" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("radio", { name: "Unpaired (independent groups)" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: "Yes — use a parametric test" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: /Compare means \(t test\)/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: /Yes — Student's t test/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: "Two-tailed (recommended)" }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("radio", { name: /Yes — JZS Bayes factor/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  return dialog;
}

async function finishNoTost(dialog: import("@playwright/test").Locator) {
  await expect(dialog.getByText(/Also test equivalence/)).toBeVisible();
  await dialog.getByRole("radio", { name: "No", exact: true }).check();
  await dialog.getByRole("button", { name: "Run" }).click();
  await expect(dialog).toBeHidden();
}

async function createdParams(page: import("@playwright/test").Page) {
  const created = JSON.parse((await page.getByTestId("analyses-json").textContent()) ?? "[]") as {
    analysisParams: Record<string, unknown>;
  }[];
  expect(created).toHaveLength(1);
  return created[0]?.analysisParams ?? {};
}

test("plane31: wide preset stores r = 1 and asks no free-number question", async ({ page }) => {
  const dialog = await openBayesYes(page);
  await expect(dialog.getByText(/Cauchy prior scale r preset/)).toBeVisible();
  await dialog.getByRole("radio", { name: /Wide — r = 1/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("spinbutton", { name: "Prior scale r" })).toBeHidden();
  await finishNoTost(dialog);
  const params = await createdParams(page);
  expect(params.bayesFactor).toBe(true);
  expect(params.bayesPriorScaleR).toBe(1);
});

test("plane31: custom preset asks for r and stores the entered 0.5", async ({ page }) => {
  const dialog = await openBayesYes(page);
  await dialog.getByRole("radio", { name: /Custom — enter a prior scale/ }).check();
  await dialog.getByRole("button", { name: "Next" }).click();
  const rInput = dialog.getByRole("spinbutton", { name: "Prior scale r" });
  await expect(rInput).toBeVisible();
  await rInput.fill("0.5");
  await dialog.getByRole("button", { name: "Next" }).click();
  await finishNoTost(dialog);
  const params = await createdParams(page);
  expect(params.bayesFactor).toBe(true);
  expect(params.bayesPriorScaleR).toBeCloseTo(0.5, 10);
});
