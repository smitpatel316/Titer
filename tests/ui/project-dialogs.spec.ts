import { expect, test } from "./fixtures";

test("AI Connections waits for sharing settings and reports partial delivery", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  await page.addInitScript(() => {
    let resolveConsent: (sharing: boolean) => void;
    const consent = new Promise<boolean>((resolve) => { resolveConsent = resolve; });
    window.addEventListener("audit-sharing-loaded", () => resolveConsent(true));
    let nextCallbackId = 1;
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (command: string) => {
          switch (command) {
            case "mcp_status": return { enabled: false, running: false, port: null, endpoint: null, has_token: false };
            case "mcp_allowlist":
            case "mcp_feedback":
            case "mcp_activity": return [];
            case "mcp_feedback_consent":
            case "mcp_error_log_consent": return consent;
            case "mcp_error_log": return [{
              error_id: "audit-error", ts: 1, kind: "test", error_type: "Error", message: "Example", sent: false,
            }];
            case "mcp_flush_error_log": return { sharing: "enabled", flushed: 3, sent: 1, duplicates: 0, failed: 2 };
            default: return null;
          }
        },
        transformCallback: () => nextCallbackId++,
        metadata: {
          currentWindow: { label: "main" },
          currentWebview: { label: "main", windowLabel: "main" },
        },
      },
    });
  });
  await page.goto("/tests/ui/project-dialogs.html");
  await page.getByRole("button", { name: "Open AI Connections" }).click();
  const dialog = page.getByRole("dialog", { name: "AI Connections" });
  const permissionDetails = dialog.getByText(/Most groups are on by default \(88 tools\)/);
  await expect(permissionDetails).toBeHidden();
  await dialog.getByText("Permissions", { exact: true }).click();
  await expect(permissionDetails).toBeVisible();
  await dialog.getByText("Activity and reports", { exact: true }).click();
  const feedback = dialog.getByRole("switch", { name: "Share feedback with the Titer team" });
  const reports = dialog.getByRole("switch", { name: "Share error reports with the Titer team" });
  await expect(feedback).toBeDisabled();
  await expect(reports).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("audit-sharing-loaded")));
  await expect(feedback).toBeChecked();
  await expect(reports).toBeChecked();
  await dialog.getByRole("button", { name: "Send unsent reports" }).click();
  await expect(dialog.getByText("Sent 1 report. 2 couldn’t be sent. Try again.")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/ui/project-dialogs.html");
});

test("Enter in the Prism script editor inserts a newline", async ({ page }) => {
  await page.getByRole("button", { name: "Open script editor" }).click();
  const editor = page.getByRole("textbox", { name: "Prism script" });
  await editor.fill("SetProjectName \"Example\"");
  await editor.press("End");
  await editor.press("Enter");
  await expect(editor).toHaveValue("SetProjectName \"Example\"\n");
});

test("backup recovery wraps keyboard focus and returns it on Escape", async ({ page }) => {
  const trigger = page.getByRole("button", { name: "Review backup" });
  await trigger.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button")).toHaveCount(3);
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Restore backup" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Keep current file" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("batch export shows a compact preview and requires a destination", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 580 });
  await page.getByRole("button", { name: "Open batch export" }).click();
  const dialog = page.getByRole("dialog", { name: "Export All Graphs" });
  const exportButton = dialog.getByRole("button", { name: "Export", exact: true });
  await expect(exportButton).toBeDisabled();
  await expect(dialog.getByText("Response.png")).toBeHidden();
  await dialog.getByText("Show files").click();
  await expect(dialog.getByText("Response.png")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Export folder" }).fill("/example/exports");
  await expect(exportButton).toBeEnabled();
  const format = dialog.getByRole("combobox", { name: "Format", exact: true });
  await format.selectOption("pdf");
  await dialog.getByRole("checkbox", { name: "All to one file" }).check();
  await expect(dialog.getByText("Show pages")).toBeVisible();
  await format.selectOption("png");
  await expect(dialog.getByText("Show files")).toBeVisible();
  await expect(exportButton).toBeEnabled();
  const bounds = await dialog.boundingBox();
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(360);
});
