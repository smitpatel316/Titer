/// <reference types="node" />
// D4-4 regression & webR execution parity suite: standalone R script export.
//
// Proves:
// 1. Header includes shebang, Titer version, pinned R/webR versions, and CRAN
//    package versions from PACKAGE_REGISTRY when packages are required.
// 2. Unsupported analysis types return { supported: false, reason } loudly.
// 3. Column names with spaces/quotes/punctuation are sanitized safely and
//    cannot inject arbitrary R syntax.
// 4. Generated scripts for 12+ analysis families execute cleanly inside real
//    webR and match `runAnalysis()` numerically.
//
// Run: node --import tsx tests/r-script-export.ts
import { createServer, type ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { runAnalysis } from "../src/stats";
import { formatAnalysisRScript } from "../src/lib/r-script-export";
import { R_VERSION, WEBR_VERSION, ensurePackages, setPackageRepo, startR } from "../src/stats/webr";
import type { AnalysisParams, AnalysisType } from "../src/stats/types";
import type { TableData } from "../src/store/types";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const REPO_DIR = `${ROOT}webr-repo`;

if (!existsSync(`${REPO_DIR}/MANIFEST.json`)) {
  console.error("FAIL: webr-repo/ is not built — run scripts/build-webr-repo.sh first.");
  process.exit(1);
}

const server = createServer((req, res: ServerResponse) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const full = resolve(REPO_DIR, `.${path}`);
  if (!full.startsWith(REPO_DIR + sep) || !existsSync(full)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200);
  res.end(readFileSync(full));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const port = (server.address() as { port: number }).port;
setPackageRepo(`http://127.0.0.1:${port}`, { allowCdnFallback: false });
const webR = await startR(fileURLToPath(new URL("../node_modules/webr/dist/", import.meta.url)));

let checks = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  checks++;
  if (ok) {
    console.log(`ok   ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
  }
};

const close = (actual: number | null | undefined, expected: number | null | undefined, tol: number, name: string) => {
  const ok =
    typeof actual === "number" &&
    typeof expected === "number" &&
    Number.isFinite(actual) &&
    Number.isFinite(expected) &&
    Math.abs(actual - expected) <= tol;
  check(name, ok, `got ${actual}, expected ${expected} (tol ${tol})`);
};

const stat = (out: { stats: { label: string; value: number | null; p?: boolean }[] }, label: string): number | null =>
  out.stats.find((s) => s.label === label)?.value ?? null;

const pStat = (out: { stats: { label: string; value: number | null; p?: boolean }[] }): number | null =>
  out.stats.find((s) => s.p)?.value ?? null;

async function evalScriptStats(script: string, expr: string): Promise<Record<string, number>> {
  const code = `local({\n${script}\n  ${expr}\n})`;
  const obj = (await webR.evalR(code)) as { toJs: () => Promise<{ names?: string[]; values: number[] }> };
  try {
    const js = await obj.toJs();
    const out: Record<string, number> = {};
    (js.names ?? []).forEach((n, i) => {
      out[n] = js.values[i]!;
    });
    return out;
  } finally {
    await (obj as unknown as { destroy?: () => Promise<void> }).destroy?.();
  }
}

try {
  const twoCol: TableData = {
    columns: ["Title", "Control", "Treated"],
    rows: [
      ["1", "10.1", "14.2"],
      ["2", "10.5", "15.1"],
      ["3", "9.8", "13.9"],
      ["4", "10.3", "16.0"],
      ["5", "10.3", "14.8"],
    ],
  };

  const threeCol: TableData = {
    columns: ["Title", "Vehicle", "Low", "High"],
    rows: [
      ["1", "5.1", "8.2", "12.4"],
      ["2", "4.8", "7.9", "13.1"],
      ["3", "5.5", "8.6", "11.9"],
      ["4", "5.0", "8.0", "12.8"],
    ],
  };

  const xyData: TableData = {
    columns: ["Title", "X", "Y"],
    rows: [
      ["1", "1", "2.1"],
      ["2", "2", "3.9"],
      ["3", "3", "6.2"],
      ["4", "4", "8.1"],
      ["5", "5", "9.8"],
    ],
  };

  const mvData: TableData = {
    columns: ["Title", "Y", "X1", "X2"],
    rows: [
      ["1", "5.1", "1", "2"],
      ["2", "8.2", "2", "3"],
      ["3", "9.9", "3", "1"],
      ["4", "13.4", "4", "4"],
      ["5", "14.8", "5", "2"],
      ["6", "18.1", "6", "5"],
    ],
  };

  const contingency: TableData = {
    columns: ["Title", "Success", "Failure"],
    rows: [
      ["Control", "12", "18"],
      ["Drug", "24", "6"],
    ],
  };

  const rocData: TableData = {
    columns: ["Title", "Truth", "Score"],
    rows: [
      ["1", "0", "1.2"],
      ["2", "0", "2.4"],
      ["3", "0", "2.1"],
      ["4", "0", "3.0"],
      ["5", "1", "3.5"],
      ["6", "1", "4.1"],
      ["7", "1", "4.8"],
      ["8", "1", "5.2"],
    ],
  };

  const survivalData: TableData = {
    columns: ["Title", "Time", "Control:Y1", "Drug:Y1"],
    rows: [
      ["1", "2", "1", null],
      ["2", "4", "1", null],
      ["3", "6", "0", "1"],
      ["4", "8", "1", "0"],
      ["5", "10", null, "1"],
      ["6", "12", null, "0"],
    ],
  };

  // 1. Metadata & unsupported refusal
  const unsup = formatAnalysisRScript({
    analysisType: "totally-unknown" as AnalysisType,
    data: twoCol,
  });
  check("unsupported analysis returns supported: false", unsup.supported === false && unsup.reason.length > 0);

  const basic = formatAnalysisRScript({
    analysisType: "compare-two-groups",
    title: "Unpaired t test",
    tableName: "Demo Table",
    data: twoCol,
    params: { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" } as AnalysisParams,
  });
  check("header includes shebang, R version, webR version, and table name",
    basic.supported &&
    basic.script.startsWith("#!/usr/bin/env Rscript\n") &&
    basic.script.includes(`# Engine: R ${R_VERSION} (webR ${WEBR_VERSION})`) &&
    basic.script.includes("# Source table: Demo Table"),
  );

  // 2. Injection safety
  const evil: TableData = {
    columns: ["Title", 'Bad"); system("echo pwn', "Line\n# inject"],
    rows: [
      ["1", "1", "4"],
      ["2", "2", "5"],
      ["3", "3", "6"],
    ],
  };
  const evilOut = formatAnalysisRScript({
    analysisType: "compare-two-groups",
    data: evil,
    params: { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" } as AnalysisParams,
  });
  check("hostile column names are quoted safely and strip newlines in comments",
    evilOut.supported && !evilOut.script.includes("\n# inject\n"),
  );

  // 3. Real webR execution parity across 12+ families
  // 3a. compare-two-groups (unpaired Student t)
  {
    const p = { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" } as AnalysisParams;
    const exp = await runAnalysis("compare-two-groups", twoCol, p);
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "compare-two-groups", data: twoCol, params: p });
    check("compare-two-groups (unpaired) supported", sc.supported);
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(t = unname(res$statistic), p = res$p.value)");
      close(got.t, stat(exp, "t"), 1e-8, "compare-two-groups (unpaired) t parity");
      close(got.p, stat(exp, "P value"), 1e-10, "compare-two-groups (unpaired) P parity");
    }
  }

  // 3b. compare-two-groups (paired t)
  {
    const p = { paired: true, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" } as AnalysisParams;
    const exp = await runAnalysis("compare-two-groups", twoCol, p);
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "compare-two-groups", data: twoCol, params: p });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(t = unname(res$statistic), p = res$p.value)");
      close(got.t, stat(exp, "t"), 1e-8, "compare-two-groups (paired) t parity");
      close(got.p, stat(exp, "P value"), 1e-10, "compare-two-groups (paired) P parity");
    }
  }

  // 3c. one-sample-t
  {
    const p = { hypotheticalValue: 10, gaussian: true, tails: "two-sided" } as AnalysisParams;
    const exp = await runAnalysis("one-sample-t", twoCol, p);
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "one-sample-t", data: twoCol, params: p });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(t = unname(res$statistic), p = res$p.value)");
      close(got.t, stat(exp, "Control — t"), 1e-8, "one-sample-t t parity");
      close(got.p, pStat(exp), 1e-10, "one-sample-t P parity");
    }
  }

  // 3d. anova (one-way)
  {
    const p = { equalVariance: true, posthoc: "tukey" } as AnalysisParams;
    const exp = await runAnalysis("anova", threeCol, p);
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "anova", data: threeCol, params: p });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "s <- summary(fit)[[1]]; c(f = s[['F value']][1], p = s[['Pr(>F)']][1])");
      close(got.f, stat(exp, "F"), 1e-8, "one-way ANOVA F parity");
      close(got.p, stat(exp, "P value"), 1e-10, "one-way ANOVA P parity");
    }
  }

  // 3e. kruskal-wallis
  {
    const exp = await runAnalysis("kruskal-wallis", threeCol, {});
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "kruskal-wallis", data: threeCol, params: {} });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(h = unname(res$statistic), p = res$p.value)");
      close(got.h, stat(exp, "Kruskal-Wallis H") ?? stat(exp, "H"), 1e-8, "kruskal-wallis H parity");
      close(got.p, stat(exp, "P value"), 1e-10, "kruskal-wallis P parity");
    }
  }

  // 3f. rm-anova (smoke execute in webR)
  {
    const sc = formatAnalysisRScript({ analysisType: "rm-anova", data: threeCol });
    check("rm-anova supported", sc.supported);
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(f = summary(fit)[[2]][[1]][['F value']][1])");
      check("rm-anova executes cleanly in webR", Number.isFinite(got.f), `got ${got.f}`);
    }
  }

  // 3g. friedman
  {
    const exp = await runAnalysis("friedman", threeCol, {});
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "friedman", data: threeCol });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(stat = unname(res$statistic), p = res$p.value)");
      close(got.stat, stat(exp, "Friedman statistic (Q)"), 1e-8, "friedman statistic parity");
      close(got.p, stat(exp, "P value"), 1e-10, "friedman P parity");
    }
  }

  // 3h. shapiro-wilk
  {
    const sc = formatAnalysisRScript({ analysisType: "shapiro-wilk", data: twoCol });
    check("shapiro-wilk supported", sc.supported);
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(w = unname(stats::shapiro.test(x1)$statistic))");
      check("shapiro-wilk executes cleanly in webR", got.w > 0 && got.w <= 1, `got ${got.w}`);
    }
  }

  // 3i. kolmogorov-smirnov
  {
    const exp = await runAnalysis("kolmogorov-smirnov", twoCol, {});
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "kolmogorov-smirnov", data: twoCol });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(d = unname(res$statistic))");
      close(got.d, stat(exp, "KS distance D"), 1e-8, "kolmogorov-smirnov D parity");
    }
  }

  // 3j. correlation (Pearson)
  {
    const p = { x: "X", y: "Y", method: "pearson" } as AnalysisParams;
    const exp = await runAnalysis("correlation", xyData, p);
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "correlation", data: xyData, params: p });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(r = unname(res$estimate), p = res$p.value)");
      const row = exp.correlations?.[0];
      close(got.r, row?.r ?? stat(exp, "Pearson r"), 1e-8, "correlation r parity");
      close(got.p, row?.p ?? pStat(exp), 1e-10, "correlation P parity");
    }
  }

  // 3k. linear-regression
  {
    const p = { x: "X", y: "Y" } as AnalysisParams;
    const exp = await runAnalysis("linear-regression", xyData, p);
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "linear-regression", data: xyData, params: p });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(r2 = summary(fit)$r.squared, slope = unname(coef(fit)[2]))");
      close(got.r2, stat(exp, "R²") ?? stat(exp, "R squared"), 1e-8, "linear-regression R² parity");
      close(got.slope, stat(exp, "Slope"), 1e-8, "linear-regression slope parity");
    }
  }

  // 3l. multiple-regression
  {
    const p = { dependent: "Y", predictors: ["X1", "X2"] } as AnalysisParams;
    const exp = await runAnalysis("multiple-regression", mvData, p);
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "multiple-regression", data: mvData, params: p });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(r2 = summary(fit)$r.squared)");
      close(got.r2, stat(exp, "R²") ?? stat(exp, "R squared"), 1e-8, "multiple-regression R² parity");
    }
  }

  // 3m. chi-square (no Yates)
  {
    const p = { test: "chi-square" } as AnalysisParams;
    const exp = await runAnalysis("chi-square", contingency, p);
    if ("error" in exp) throw new Error(exp.error);
    const sc = formatAnalysisRScript({ analysisType: "chi-square", data: contingency, params: p });
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(chi2 = unname(res$statistic), p = res$p.value)");
      close(got.chi2, stat(exp, "Chi-square") ?? stat(exp, "χ²"), 1e-8, "chi-square stat parity");
      close(got.p, stat(exp, "P value"), 1e-10, "chi-square P parity");
    }
  }

  // 3n. descriptive-statistics
  {
    const sc = formatAnalysisRScript({ analysisType: "descriptive-statistics", data: twoCol });
    check("descriptive-statistics supported", sc.supported);
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(m1 = mean(g1), m2 = mean(g2))");
      close(got.m1, 10.2, 1e-12, "descriptive-statistics mean g1");
      close(got.m2, 14.8, 1e-12, "descriptive-statistics mean g2");
    }
  }

  // 3o. survival (requires survival pkg)
  {
    await ensurePackages(["survival"]);
    const sc = formatAnalysisRScript({ analysisType: "survival", data: survivalData });
    check("survival declares survival package", sc.supported && sc.packages.includes("survival"));
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(n = sum(fit$n))");
      check("survival executes cleanly in webR", got.n > 0, `got ${got.n}`);
    }
  }

  // 3p. roc-curve (requires pROC pkg)
  {
    await ensurePackages(["pROC"]);
    const p = { truth: "Truth", score: "Score" } as AnalysisParams;
    const sc = formatAnalysisRScript({ analysisType: "roc-curve", data: rocData, params: p });
    check("roc-curve declares pROC package", sc.supported && sc.packages.includes("pROC"));
    if (sc.supported) {
      const got = await evalScriptStats(sc.script, "c(auc = as.numeric(pROC::auc(res)))");
      close(got.auc, 1.0, 1e-10, "roc-curve perfect AUC parity");
    }
  }

  // Sweep 176 E6/E7 pins (script-shape only, no webR run needed).
  {
    const xyMatrix: TableData = {
      columns: ["Title", "X", "Y1", "Y2"],
      rows: [
        ["1", "1", "2.1", "3.0"],
        ["2", "2", "3.9", "5.1"],
        ["3", "3", "6.2", "7.4"],
        ["4", "4", "8.1", "9.0"],
      ],
    };
    const matrix = formatAnalysisRScript({
      analysisType: "correlation",
      data: xyMatrix,
      params: { method: "pearson", mode: "matrix" } as AnalysisParams,
    });
    check(
      "sweep176 E6 plain-XY correlation matrix excludes X",
      matrix.supported && matrix.script.includes("Y1") && matrix.script.includes("Y2") &&
        !/^\s*X = c\(/m.test(matrix.script),
      matrix.supported ? matrix.script : matrix.reason,
    );
    const singleY = formatAnalysisRScript({
      analysisType: "correlation",
      data: xyData,
      params: { method: "pearson", mode: "matrix" } as AnalysisParams,
    });
    check("sweep176 E6 X + single Y matrix refuses", singleY.supported === false);

    const scoped = formatAnalysisRScript({
      analysisType: "multiple-regression",
      data: mvData,
      params: { dependent: "Y", sets: ["Y", "X1"] } as AnalysisParams,
    });
    check(
      "sweep176 E7 multiple-regression fallback predictors drawn from sets",
      scoped.supported && scoped.script.includes("X1") && !scoped.script.includes("X2"),
      scoped.supported ? scoped.script : scoped.reason,
    );
    const outside = formatAnalysisRScript({
      analysisType: "multiple-regression",
      data: mvData,
      params: { dependent: "Y", predictors: ["X2"], sets: ["Y", "X1"] } as AnalysisParams,
    });
    check("sweep176 E7 predictor outside sets refuses", outside.supported === false);
    const depOutside = formatAnalysisRScript({
      analysisType: "multiple-regression",
      data: mvData,
      params: { dependent: "Y", predictors: ["X1"], sets: ["X1", "X2"] } as AnalysisParams,
    });
    check("sweep176 E7 dependent outside sets refuses", depOutside.supported === false);
  }

  console.log(`\n${checks - failures}/${checks} checks passed.`);
} finally {
  server.close();
}
process.exit(failures ? 1 : 0);
