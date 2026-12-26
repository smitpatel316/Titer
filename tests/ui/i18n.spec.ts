import { expect, test } from "./fixtures";

test("i18n foundation translates, falls back to English, and interpolates in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/i18n.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    enFile: string;
    deFile: string;
    fallbackErr: string;
  };
  expect(data.enFile).toBe("File");
  expect(data.deFile).toBe("Datei");
  expect(data.fallbackErr).toBe("Error: bad input");
});
