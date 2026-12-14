import { expect, test } from "./fixtures";
import { createHash } from "node:crypto";

for (const choice of ["Import", "Cancel", "Switch"] as const) {
  test(`direct CSV import into an unsaved project: ${choice}`, async ({ page }) => {
    await page.goto("/tests/ui/plugin-import.html");
    const frame = page.frameLocator("iframe");
    await expect(frame.getByText("Ready")).toBeVisible();
    const csv = Buffer.from("Sample,A,B\nS1,1,2\n");
    const done = frame.locator("body").evaluate(async (_, fixture) => {
      const { importCsv } = (window as unknown as { titer: {
        importCsv: (args: object) => Promise<{ operationId: string; confirmed: boolean; status: string }>;
      } }).titer;
      const { operationId } = await importCsv({ action: "target" });
      try {
        const { confirmed } = await importCsv({ action: "confirm", operationId, name: "Results",
          releaseSource: { origin: "https://test.invalid", labId: "lab", runId: "run", packageId: "pkg", version: 1,
            csvSha256: fixture.digest } });
        if (!confirmed) return "cancelled";
        return (await importCsv({ action: "commit", operationId, dataBase64: fixture.bytes })).status;
      } catch (error) { return String(error); }
    }, { digest: createHash("sha256").update(csv).digest("hex"), bytes: csv.toString("base64") });
    await expect(page.getByRole("dialog")).toContainText("“Results” as a new table in “Untitled”");
    if (choice === "Switch") await page.getByRole("button", { name: "New tab" }).click();
    await page.getByRole("button", { name: choice === "Cancel" ? "Cancel" : "Import" }).click();
    if (choice === "Switch") expect(await done).toMatch(/destination changed/);
    else expect(await done).toBe(choice === "Import" ? "imported" : "cancelled");
    await expect(page.getByRole("status")).toHaveText(choice === "Import" ? "1 linked tables" : "0 linked tables");
  });
}
