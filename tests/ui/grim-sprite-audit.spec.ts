import { expect, test } from "./fixtures";

test("GrimSpriteAuditPanel audits GRIM/GRIMMER consistency, validates n, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/grim-sprite-audit.html");
  await expect(page.getByTestId("grim-verdict")).toHaveText("PASS", { timeout: 25_000 });

  await page.getByTestId("grim-mean").fill("3.42");
  await expect(page.getByTestId("grim-verdict")).toHaveText("FAIL");

  await page.getByTestId("grim-n").fill("1");
  await expect(page.getByTestId("grim-error")).toBeVisible();
  await page.getByTestId("grim-n").fill("20");

  await page.getByTestId("grim-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Check,Verdict,Detail");
});
