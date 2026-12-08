import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/ui/linked-refresh.html");
  await page.getByRole("button", { name: "Set up projects" }).click();
  await expect(page.getByText("Alpha value: 1")).toBeVisible();
});

test("Update Now refreshes only its originating tab", async ({ page }) => {
  await page.getByRole("button", { name: "Update Now" }).click();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await expect(page.getByText("Beta value: 9")).toBeVisible();
  await page.getByRole("button", { name: "Reading linked source" }).click();
  await page.getByRole("button", { name: "Open Alpha" }).click();
  await expect(page.getByText("Alpha value: 2")).toBeVisible();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await expect(page.getByText("Beta value: 9")).toBeVisible();
});

test("grid refresh-link refreshes only its originating tab", async ({ page }) => {
  await page.getByRole("button", { name: "Refresh via grid" }).click();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await expect(page.getByText("Beta value: 9")).toBeVisible();
  await page.getByRole("button", { name: "Reading linked source" }).click();
  await page.getByRole("button", { name: "Open Alpha" }).click();
  await expect(page.getByText("Alpha value: 2")).toBeVisible();
  await page.getByRole("button", { name: "Open Beta" }).click();
  await expect(page.getByText("Beta value: 9")).toBeVisible();
});
