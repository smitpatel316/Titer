import { createHash } from "node:crypto";
import { open, readFile, unlink } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import app from "../../package.json";
import { formatWriteReport, writePrism } from "../../src/lib/prism-write";
import { parseProjectText, serializeProjectFile } from "../../src/lib/project-file";
import { convertPrism, formatReport } from "../../src/lib/prism";

const usageLine = "Usage: npm --prefix converter run convert -- <input.prism|input.hlx> [output.hlx|output.prism] [--json]";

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

async function convert(source: Buffer, input: string, inputType: ".prism" | ".hlx") {
  if (inputType === ".prism") {
    const { project, report } = await convertPrism(source, basename(input));
    return { data: serializeProjectFile(project), report, text: formatReport(report) };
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
  };
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 1 && argv[0] === "--help") {
    console.log(usageLine);
    return;
  }
  const asJson = argv.includes("--json");
  const args = argv.filter((argument) => argument !== "--json");
  const [inputArg, outputArg] = args;
  if (!inputArg || args.length > 2 || args.some((argument) => argument.startsWith("--"))) usage();

  // npm --prefix starts the script in converter/. Resolve user paths
  // from the directory where the command was invoked.
  const invocationDir = process.env.INIT_CWD ?? process.cwd();
  const input = resolve(invocationDir, inputArg);
  const extension = extname(input);
  const inputType = extension.toLowerCase();
  if (inputType !== ".prism" && inputType !== ".hlx") usage("Input must end in .prism or .hlx.");
  const outputType = inputType === ".prism" ? ".hlx" : ".prism";
  const output = outputArg ? resolve(invocationDir, outputArg) : `${input.slice(0, -extension.length)}${outputType}`;
  if (extname(output).toLowerCase() !== outputType) usage(`Output “${output}” must end in ${outputType}.`);

  const source = await readSource(input);
  const result = await convert(source, input, inputType);
  const after = await readSource(input).catch(() => {
    throw new Error(`“${basename(input)}” disappeared while converting — the output was not written. Try again.`);
  });
  if (checksum(source) !== checksum(after)) {
    throw new Error(`“${basename(input)}” changed while converting — the output was not written. Try again.`);
  }

  const handle = await open(output, "wx").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") {
      throw new Error(`Can't write “${output}” — the output already exists. Choose a different path.`);
    }
    throw new Error(`Can't write “${output}” — check the folder exists and is writable.`);
  });
  try {
    await handle.writeFile(result.data);
    await handle.close();
  } catch {
    await handle.close().catch(() => {});
    await unlink(output).catch(() => {});
    throw new Error(`Can't finish writing “${output}” — check the folder and available disk space.`);
  }
  console.log(asJson ? JSON.stringify(result.report, null, 2) : `${result.text}\nWrote “${output}”.`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
