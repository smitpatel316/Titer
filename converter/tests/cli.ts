import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseProjectText } from "../../src/lib/project-file";
import { convertPrism } from "../../src/lib/prism";
import { buildPrism } from "./build-prism";

const cliPath = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "titer-converter-cli-"));
const run = (...args: string[]) =>
  spawnSync(process.execPath, ["--import", "tsx", cliPath, ...args], {
    encoding: "utf8",
    env: { ...process.env, INIT_CWD: dir },
  });

try {
  const prism = join(dir, "input.prism");
  const hlx = join(dir, "input.hlx");
  const roundTrip = join(dir, "output.prism");
  const bytes = await buildPrism({
    tables: [{
      sheetTitle: "Measured values",
      format: "column",
      dataFormat: "y_replicates",
      sets: [{ title: "Control", replicates: [1] }],
      csv: [["1.5"], ["2"]],
    }],
    analyses: [{ title: "One-way ANOVA", analysisClass: "ONE_WAY_ANOVA" }],
  });
  await writeFile(prism, bytes);

  const imported = run("input.prism", "--json");
  assert.equal(imported.status, 0, imported.stderr);
  assert.deepEqual(JSON.parse(imported.stdout).tables, ["Measured values"]);
  assert.match(JSON.parse(imported.stdout).analysesUnsupported[0], /ONE_WAY_ANOVA — Prism import mapping unavailable/);
  assert.deepEqual(await readFile(prism), bytes);
  const hlxBytes = await readFile(hlx);
  const project = parseProjectText(hlxBytes.toString("utf8"));
  assert.ok(!("error" in project));
  const inputTable = Object.values(project.project.nodes).find((node) => node.type === "table");
  assert.deepEqual(inputTable?.data?.rows, [[null, "1.5"], [null, "2"]]);

  const exported = run("input.hlx", "output.prism", "--json");
  assert.equal(exported.status, 0, exported.stderr);
  assert.deepEqual(JSON.parse(exported.stdout).tables, ["Measured values"]);
  assert.deepEqual(await readFile(hlx), hlxBytes);
  const exportedBytes = await readFile(roundTrip);
  const written = await convertPrism(exportedBytes, "output.prism");
  const outputTable = Object.values(written.project.nodes).find((node) => node.type === "table");
  assert.deepEqual(outputTable?.data?.columns, inputTable?.data?.columns);
  assert.deepEqual(outputTable?.data?.rows, inputTable?.data?.rows);

  const collision = run(hlx, roundTrip);
  assert.equal(collision.status, 1);
  assert.match(collision.stderr, /output already exists/);
  assert.deepEqual(await readFile(roundTrip), exportedBytes);
  const mismatch = run(hlx, join(dir, "wrong.hlx"));
  assert.equal(mismatch.status, 2);
  assert.match(mismatch.stderr, /must end in \.prism/);
  console.log("CLI round trip, transfer report, source preservation and output refusal passed.");
} finally {
  await rm(dir, { recursive: true, force: true });
}
