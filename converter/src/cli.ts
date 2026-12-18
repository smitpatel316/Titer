import { createHash } from "node:crypto";
import { lstat, mkdir, open, readFile, readdir, realpath, stat, unlink } from "node:fs/promises";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import app from "../../package.json";
import { formatWriteReport, writePrism } from "../../src/lib/prism-write";
import { parseProjectText, serializeProjectFile } from "../../src/lib/project-file";
import { convertPrism, formatReport } from "../../src/lib/prism";
import { parsePzfx } from "../../src/lib/pzfx";
import {
  failedLossReport,
  formatBatchReportText,
  formatFileLossReport,
  prismLossReport,
  pzfxLossReport,
  skippedLossReport,
  summarizeBatch,
  writeLossReport,
  type FileLossReport,
  type LossFormat,
} from "./loss-report";

const usageLine = [
  "Usage: npm --prefix converter run convert -- <input.prism|input.pzfx|input.hlx> [output.hlx|output.prism] [--json]",
  "   or: npm --prefix converter run convert -- --batch <input-folder> <output-folder> [--json]",
].join("\n");

function usage(message?: string): never {
  if (message) console.error(message);
  console.error(usageLine);
  process.exit(2);
}

async function readSource(input: string) {
  try {
    return await readFile(input);
  } catch {
    throw new Error(`Can't read “${input}” — check the file exists and is readable.`);
  }
}

function checksum(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

type InputType = ".prism" | ".pzfx" | ".hlx";

interface Conversion {
  data: string | Uint8Array;
  /** The machine-readable report object (`--json` prints it plus `lossReport`). */
  report: object;
  /** The pre-existing human-readable transfer text, unchanged. */
  text: string;
  /** seq 945: what transferred / regenerated / dropped, per file. */
  loss: FileLossReport;
}

async function convert(source: Buffer, input: string, inputType: InputType, output: string): Promise<Conversion> {
  const sourceName = basename(input);
  const outputName = basename(output);
  if (inputType === ".prism") {
    const { project, report } = await convertPrism(source, sourceName);
    return {
      data: serializeProjectFile(project),
      report: { ...report },
      text: formatReport(report),
      loss: prismLossReport(report, sourceName, outputName),
    };
  }
  if (inputType === ".pzfx") {
    const imported = parsePzfx(source.toString("utf8").replace(/^\uFEFF/, ""));
    const firstError = imported.issues.find((issue) => issue.severity === "error");
    if (firstError || imported.tables.length === 0) {
      throw new Error(firstError?.message ?? "No tables in this file could be imported.");
    }
    const text = [
      `Converted “${sourceName}” (.pzfx).`,
      `Tables transferred: ${imported.tables.length}${imported.tables.length ? " — " + imported.tables.join(", ") : ""}`,
      ...(imported.infoSheets.length
        ? [`Info sheets transferred: ${imported.infoSheets.length} — ${imported.infoSheets.join(", ")}.`]
        : []),
      ...imported.issues.map((issue) => `${issue.severity === "error" ? "Error" : "Warning"}: ${issue.message}`),
    ].join("\n");
    return {
      data: serializeProjectFile(imported.project),
      report: {
        source: sourceName,
        format: ".pzfx",
        tables: imported.tables,
        infoSheets: imported.infoSheets,
        issues: imported.issues,
      },
      text,
      loss: pzfxLossReport(imported, sourceName, outputName),
    };
  }

  let parsed: ReturnType<typeof parseProjectText>;
  try {
    parsed = parseProjectText(source.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error(`“${basename(input)}” does not contain valid Titer project JSON.`);
  }
  if ("error" in parsed) throw new Error(parsed.error);
  const { bytes, report } = await writePrism(parsed.project, app.version);
  const readWarnings = parsed.issues.map((issue) => `Read ${issue.severity}: ${issue.message}`);
  return {
    data: bytes,
    report: { ...report, readIssues: parsed.issues },
    text: [...readWarnings, formatWriteReport(report)].join("\n"),
    loss: writeLossReport(report, sourceName, outputName, parsed.issues),
  };
}

/** Writes `data` to a new file, refusing to overwrite (as the single-file CLI always has). */
async function writeNewFile(output: string, data: string | Uint8Array) {
  const handle = await open(output, "wx").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") {
      throw new Error(`Can't write “${output}” — the output already exists. Choose a different path.`);
    }
    throw new Error(`Can't write “${output}” — check the folder exists and is writable.`);
  });
  try {
    await handle.writeFile(data);
    await handle.close();
  } catch {
    await handle.close().catch(() => {});
    await unlink(output).catch(() => {});
    throw new Error(`Can't finish writing “${output}” — check the folder and available disk space.`);
  }
}

/** Canonical location: symlinks resolved for the nearest existing ancestor. */
async function canonicalLocation(path: string): Promise<string> {
  const missing: string[] = [];
  let current = path;
  for (;;) {
    try {
      const real = await realpath(current);
      return missing.length ? join(real, ...missing.reverse()) : real;
    } catch {
      const parent = dirname(current);
      if (parent === current) return resolve(path);
      missing.push(basename(current));
      current = parent;
    }
  }
}

/** Converts one file to a new output, with the source-preservation guard. */
async function convertToFile(input: string, output: string, inputType: InputType): Promise<Conversion> {
  const source = await readSource(input);
  const result = await convert(source, input, inputType, output);
  const after = await readSource(input).catch(() => {
    throw new Error(`“${basename(input)}” disappeared while converting — the output was not written. Try again.`);
  });
  if (checksum(source) !== checksum(after)) {
    throw new Error(`“${basename(input)}” changed while converting — the output was not written. Try again.`);
  }
  await writeNewFile(output, result.data);
  return result;
}

async function convertSingle(argv: string[]) {
  const asJson = argv.includes("--json");
  const args = argv.filter((argument) => argument !== "--json");
  const [inputArg, outputArg] = args;
  if (!inputArg || args.length > 2 || args.some((argument) => argument.startsWith("--"))) usage();

  // npm --prefix starts the script in converter/. Resolve user paths
  // from the directory where the command was invoked.
  const invocationDir = process.env.INIT_CWD ?? process.cwd();
  const input = resolve(invocationDir, inputArg);
  const extension = extname(input);
  const inputType = extension.toLowerCase() as InputType;
  if (inputType !== ".prism" && inputType !== ".pzfx" && inputType !== ".hlx") {
    usage("Input must end in .prism, .pzfx or .hlx.");
  }
  const outputType = inputType === ".hlx" ? ".prism" : ".hlx";
  const output = outputArg ? resolve(invocationDir, outputArg) : `${input.slice(0, -extension.length)}${outputType}`;
  if (extname(output).toLowerCase() !== outputType) usage(`Output “${output}” must end in ${outputType}.`);

  const result = await convertToFile(input, output, inputType);
  const lossText = formatFileLossReport(result.loss);
  console.log(
    asJson
      ? JSON.stringify({ ...result.report, lossReport: result.loss }, null, 2)
      : `${result.text}\n${lossText}\nWrote “${output}”.`,
  );
}

async function convertBatch(argv: string[]) {
  const asJson = argv.includes("--json");
  const args = argv.filter((argument) => argument !== "--json" && argument !== "--batch");
  const [inputArg, outputArg] = args;
  if (args.length !== 2 || args.some((argument) => argument.startsWith("--"))) usage();

  const invocationDir = process.env.INIT_CWD ?? process.cwd();
  const inputDir = resolve(invocationDir, inputArg);
  const outputDir = resolve(invocationDir, outputArg);
  const inputStat = await stat(inputDir).catch(() => null);
  if (!inputStat?.isDirectory()) usage(`Input folder “${inputDir}” isn't a folder — check the path.`);
  const canonicalInput = await canonicalLocation(inputDir);
  const canonicalOutput = await canonicalLocation(outputDir);
  if (canonicalOutput === canonicalInput || canonicalOutput.startsWith(canonicalInput + sep)) {
    usage("Output folder must be outside the input folder, so converted projects never land among the sources.");
  }
  await mkdir(outputDir, { recursive: true }).catch(() => {
    throw new Error(`Can't create output folder “${outputDir}” — check the path and permissions.`);
  });

  const jsonPath = join(outputDir, "import-loss-report.json");
  const textPath = join(outputDir, "import-loss-report.txt");
  for (const reportPath of [jsonPath, textPath]) {
    if (await lstat(reportPath).then(() => true, () => false)) {
      throw new Error(
        `Can't write the loss report “${reportPath}” — it already exists. Choose a different output folder so the earlier record is preserved.`,
      );
    }
  }

  const entries = await readdir(inputDir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const files: FileLossReport[] = [];
  for (const entry of entries) {
    const name = entry.name;
    const extension = extname(name).toLowerCase();
    const input = join(inputDir, name);
    const isPrismKind = extension === ".prism" || extension === ".pzfx";
    const entryStat = await stat(input).catch(() => null);
    if (entry.isDirectory() || entryStat?.isDirectory()) {
      files.push(
        skippedLossReport(
          name,
          (isPrismKind ? extension : extension || "directory") as LossFormat,
          "directory — batch import does not recurse; convert the files inside it directly",
        ),
      );
      continue;
    }
    if (!isPrismKind) {
      files.push(skippedLossReport(name, extension || "file", "not a .prism or .pzfx file"));
      continue;
    }
    const format = extension as ".prism" | ".pzfx";
    const output = join(outputDir, `${name.slice(0, -extname(name).length)}.hlx`);
    try {
      const result = await convertToFile(input, output, format);
      files.push(result.loss);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`error: “${name}” — ${message}`);
      files.push(failedLossReport(name, format, message));
    }
  }

  const report = summarizeBatch(files);
  await writeNewFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
  await writeNewFile(textPath, `${formatBatchReportText(report)}\n`);

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`${formatBatchReportText(report)}\nWrote “${jsonPath}” and “${textPath}”.`);
  }
  if (report.totals.discovered === 0) {
    console.error(`No .prism or .pzfx files found in “${inputDir}”.`);
  }
  if (report.totals.failed > 0 || report.totals.converted === 0) {
    process.exitCode = 1;
  }
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 1 && argv[0] === "--help") {
    console.log(usageLine);
    return;
  }
  if (argv.includes("--batch")) {
    await convertBatch(argv);
    return;
  }
  await convertSingle(argv);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
