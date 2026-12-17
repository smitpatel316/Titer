// Headless migration batch 1: MCP core cases roundtrip_hlx_demo /
// negative_control_truncated / invalid_file_rejects (e2e/mcp/suite.py),
// driven through the real project-file serializer + native write/read
// on the mocked bridge FS. The Mac originals additionally prove the
// Rust shell's file IO and window open/close — that half stays on the
// reduced Mac checklist; the format invariants live here now.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

test.beforeEach(async ({ page }) => {
  await openHeadlessApp(page);
});

const PROJECT = {
  nodes: {
    t1: {
      id: "t1", type: "table", parentId: null, name: "Data 6", tableType: "xy",
      data: { columns: ["X", "Y"], rows: [["1", "2.5"], ["2", "3.5"]] },
    },
    t2: {
      id: "t2", type: "table", parentId: null, name: "Data 6", tableType: "xy",
      data: { columns: ["X", "Y"], rows: [["1", "9"]] },
    },
  },
  rootOrder: ["t1", "t2"],
  childOrder: { t1: [], t2: [] },
  activeNodeId: "t1",
  projectName: "Headless roundtrip",
};

test("roundtrip_hlx: save through the bridge, reopen cell-identical, duplicate names kept", async ({ page }) => {
  const result = await e2e(page, async (app, project) => {
    const text = app.projectFile.serializeProjectFile(project);
    await app.native.writeFile("/mock/home/roundtrip.hlx", text);
    const back = await app.native.readText("/mock/home/roundtrip.hlx");
    const parsed = app.projectFile.parseProjectText(back);
    if ("error" in parsed) return { error: parsed.error };
    const tables = (Object.values(parsed.project.nodes) as Array<{ type: string; name: string; data: { columns: string[]; rows: string[][] } }>)
      .filter((n: { type: string }) => n.type === "table")
      .map((n: { name: string; data: { columns: string[]; rows: string[][] } }) => ({
        name: n.name, columns: n.data.columns, rows: n.data.rows,
      }))
      .sort((x: { rows: string[][] }, y: { rows: string[][] }) => y.rows.length - x.rows.length);
    return { tables, projectName: parsed.project.projectName, files: app.mock.listFiles() };
  }, PROJECT);
  expect(result.error).toBeUndefined();
  expect(result.tables).toEqual([
    { name: "Data 6", columns: ["X", "Y"], rows: [["1", "2.5"], ["2", "3.5"]] },
    { name: "Data 6", columns: ["X", "Y"], rows: [["1", "9"]] },
  ]);
  expect(result.files).toContain("/mock/home/roundtrip.hlx");
});

test("negative_control_truncated: a truncated project rejects, never opens partial", async ({ page }) => {
  const result = await e2e(page, async (app, project) => {
    const text = app.projectFile.serializeProjectFile(project);
    const truncated = text.slice(0, Math.floor(text.length / 2));
    await app.native.writeFile("/mock/home/truncated.hlx", truncated);
    const back = await app.native.readText("/mock/home/truncated.hlx");
    const parsed = app.projectFile.parseProjectText(back);
    return { rejected: "error" in parsed, error: "error" in parsed ? parsed.error : null };
  }, PROJECT);
  expect(result.rejected).toBe(true);
  expect(result.error).toBeTruthy();
});

test("invalid_file_rejects: plain text and foreign JSON reject plainly", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    const text = app.projectFile.parseProjectText("not a project at all");
    const foreign = app.projectFile.parseProjectText(JSON.stringify({ app: "other", project: { nodes: {} } }));
    return {
      textRejected: "error" in text,
      foreignRejected: "error" in foreign,
      foreignError: "error" in foreign ? foreign.error : null,
    };
  });
  expect(result.textRejected).toBe(true);
  expect(result.foreignRejected).toBe(true);
  expect(result.foreignError).toContain("not created by Titer");
});

test("move_file through the bridge renames in the mock FS and refuses collisions", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    app.mock.setFile("/mock/home/a.hlx", "A");
    app.mock.setFile("/mock/home/b.hlx", "B");
    let collision = "";
    try {
      await app.native.moveFile("/mock/home/a.hlx", "/mock/home/b.hlx");
    } catch (err) {
      collision = err instanceof Error ? err.message : String(err);
    }
    await app.native.moveFile("/mock/home/a.hlx", "/mock/home/c.hlx");
    return { collision, files: app.mock.listFiles().sort(), c: app.mock.getFile("/mock/home/c.hlx") };
  });
  expect(result.collision).toContain("exists");
  expect(result.c).toBe("A");
  expect(result.files).toEqual(["/mock/home/b.hlx", "/mock/home/c.hlx"]);
});
