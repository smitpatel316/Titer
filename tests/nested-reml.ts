/// <reference types="node" />
// S2-1 regression & Prism 11.2 parity suite: nested t-test and nested ANOVA
// fitted by REML mixed-effects (`y ~ group + (1 | subcolumn)` via lme4::lmer).
//
// Proves:
// 1. Real Prism 11.2 specimen `seq963b-nested-t.prism` matches displayed
//    values (t=3.011, df=4, F=9.065, diff=5.500, 95% CI 0.4280–10.57, P=0.0395).
// 2. Real Prism 11.2 specimen `seq963b-nested-anova.prism` matches displayed
//    values (F=56.40, df=2,6, P=0.0001; Sidak adj P 0.0431, 0.0001, 0.0013).
// 3. Balanced table with positive between-subcolumn variance matches the
//    exact subcolumn-means formula.
// 4. Unbalanced subcolumn replicate counts match direct `lme4::lmer` REML
//    estimates and SEs (not unweighted subcolumn means).
// 5. Single observation per subcolumn falls back cleanly to Student t / ANOVA.
// 6. Extreme offset scale (1e13) matches mpmath / direct centered lmer.
//
// Run: node --import tsx tests/nested-reml.ts
import { createServer, type ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { runAnalysis } from "../src/stats";
import { convertPrism } from "../src/lib/prism";
import { convertNestedImportToNested } from "../src/views/tables/table-data";
import { evalNamedVector, setPackageRepo, startR } from "../src/stats/webr";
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
await startR(fileURLToPath(new URL("../node_modules/webr/dist/", import.meta.url)));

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
const close = (got: number | null | undefined, want: number, tol: number, name: string) =>
  check(name, got != null && Math.abs(got - want) <= tol, `got=${got} want=${want} ±${tol}`);
const stat = (out: { stats: { label: string; value: number | null }[] }, label: string) =>
  out.stats.find((s) => s.label === label)?.value ?? null;

try {
  // 1. Real Prism 11.2 specimen: seq963b-nested-t.prism
  {
    const bytes = new Uint8Array(readFileSync(`${ROOT}qa/prism-11/seq963/seq963b-nested-t.prism`));
    const conv = await convertPrism(bytes, "seq963b-nested-t.prism");
    const tableNode = Object.values(conv.project.nodes).find((n) => n.type === "table") as
      | { data: TableData }
      | undefined;
    check("seq963b-nested-t imports a table", !!tableNode);
    const nested = convertNestedImportToNested(tableNode!.data);
    const out = await runAnalysis("nested-t-test", nested, {});
    if ("error" in out) throw new Error(`seq963b-nested-t error: ${out.error}`);
    close(stat(out, "t"), 3.011, 1e-3, "seq963b nested-t t ≈ 3.011");
    close(stat(out, "df"), 4.0, 0, "seq963b nested-t df === 4");
    close(stat(out, "Difference of means"), 5.5, 1e-3, "seq963b nested-t diff ≈ 5.500");
    close(stat(out, "95% CI lower"), 0.428, 1e-3, "seq963b nested-t CI lower ≈ 0.4280");
    close(stat(out, "95% CI upper"), 10.572, 2e-3, "seq963b nested-t CI upper ≈ 10.57");
    close(stat(out, "P value"), 0.0395, 2e-4, "seq963b nested-t P ≈ 0.0395");
    close(stat(out, "SD (subcolumns)"), 0, 1e-6, "seq963b nested-t SD(subcolumns) clamped to 0");
    check(
      "seq963b nested-t notes mention REML and singular pooling",
      out.notes.includes("REML") && out.notes.includes("zero"),
      out.notes,
    );
  }

  // 2. Real Prism 11.2 specimen: seq963b-nested-anova.prism (Sidak)
  {
    const bytes = new Uint8Array(readFileSync(`${ROOT}qa/prism-11/seq963/seq963b-nested-anova.prism`));
    const conv = await convertPrism(bytes, "seq963b-nested-anova.prism");
    const tableNode = Object.values(conv.project.nodes).find((n) => n.type === "table") as
      | { data: TableData }
      | undefined;
    check("seq963b-nested-anova imports a table", !!tableNode);
    const nested = convertNestedImportToNested(tableNode!.data);
    const out = await runAnalysis("nested-anova", nested, { posthoc: "sidak" });
    if ("error" in out) throw new Error(`seq963b-nested-anova error: ${out.error}`);
    close(stat(out, "F"), 56.4, 0.01, "seq963b nested-anova F ≈ 56.40");
    close(stat(out, "DFn"), 2, 0, "seq963b nested-anova DFn === 2");
    close(stat(out, "DFd"), 6, 0, "seq963b nested-anova DFd === 6");
    close(stat(out, "P value"), 0.000127, 2e-5, "seq963b nested-anova P ≈ 0.0001");
    const compP = (g1: string, g2: string) =>
      out.comparisons?.find((c) => (c.group1 === g1 && c.group2 === g2) || (c.group1 === g2 && c.group2 === g1))?.p ??
      null;
    close(compP("Control", "Low"), 0.0431, 2e-4, "seq963b nested-anova Sidak Control-Low ≈ 0.0431");
    close(compP("Control", "High"), 0.000137, 5e-5, "seq963b nested-anova Sidak Control-High ≈ 0.0001");
    close(compP("Low", "High"), 0.00126, 1e-4, "seq963b nested-anova Sidak Low-High ≈ 0.0013");
    close(stat(out, "SD (subcolumns)"), 0, 1e-6, "seq963b nested-anova SD(subcolumns) clamped to 0");
    // Sweep 173 A12: effect sizes derive from the REML F (singular
    // fit), not the subcolumn-means SS; SS scale is disclosed.
    const f = stat(out, "F")!;
    const eta2 = (out as { effectSizes?: { eta2: number | null }[] }).effectSizes?.[0]?.eta2 ?? null;
    close(eta2, (f * 2) / (f * 2 + 6), 1e-9, "sweep173 nested-anova eta2 consistent with REML F");
    check(
      "sweep173 nested-anova notes disclose subcolumn-means SS scale",
      out.notes.includes("subcolumn-means scale"),
      out.notes,
    );
  }

  // 3. Balanced table with positive between-subcolumn variance (matches subcolumn means)
  {
    const balanced: TableData = {
      columns: [
        "Title",
        "Control:S1:R1", "Control:S1:R2", "Control:S1:R3",
        "Control:S2:R1", "Control:S2:R2", "Control:S2:R3",
        "Control:S3:R1", "Control:S3:R2", "Control:S3:R3",
        "Treated:S1:R1", "Treated:S1:R2", "Treated:S1:R3",
        "Treated:S2:R1", "Treated:S2:R2", "Treated:S2:R3",
        "Treated:S3:R1", "Treated:S3:R2", "Treated:S3:R3",
      ],
      rows: [["", "10", "11", "12", "13", "12", "14", "11", "10", "12", "16", "15", "17", "18", "17", "16", "15", "16", "17"]],
      groups: 2,
      subgroups: 3,
      replicates: 3,
    };
    const out = await runAnalysis("nested-t-test", balanced, {});
    if ("error" in out) throw new Error(out.error);
    close(stat(out, "t"), 6.260990337, 1e-6, "balanced positive-var nested-t matches subcolumn means t");
    close(stat(out, "df"), 4, 0, "balanced positive-var nested-t df === 4");
    close(stat(out, "P value"), 0.00331976, 1e-7, "balanced positive-var nested-t P");
    check("balanced positive-var SD(subcolumns) > 0", (stat(out, "SD (subcolumns)") ?? 0) > 0.5);
  }

  // 4. Unbalanced replicate counts per subcolumn match direct lme4::lmer REML
  {
    const unbalanced: TableData = {
      columns: [
        "Title",
        "Ctrl:S1:R1", "Ctrl:S1:R2", "Ctrl:S1:R3", "Ctrl:S1:R4", "Ctrl:S1:R5",
        "Ctrl:S2:R1", "Ctrl:S2:R2",
        "Ctrl:S3:R1", "Ctrl:S3:R2", "Ctrl:S3:R3",
        "Trt:S1:R1", "Trt:S1:R2",
        "Trt:S2:R1", "Trt:S2:R2", "Trt:S2:R3", "Trt:S2:R4",
        "Trt:S3:R1", "Trt:S3:R2", "Trt:S3:R3",
      ],
      rows: [["", "10", "11", "10.5", "10.2", "10.8", "15", "15.4", "12", "12.5", "11.8", "17", "17.4", "22", "21.5", "22.3", "21.8", "19", "19.2", "18.8"]],
      groups: 2,
      subgroups: 3,
      replicates: 5,
    };
    const out = await runAnalysis("nested-t-test", unbalanced, {});
    if ("error" in out) throw new Error(out.error);
    const ref = await evalNamedVector(
      `y<-c(10,11,10.5,10.2,10.8,15,15.4,12,12.5,11.8,17,17.4,22,21.5,22.3,21.8,19,19.2,18.8);` +
        `yc<-y-mean(y);gr<-factor(c(rep(1,10),rep(2,9)));` +
        `sub<-factor(c(rep(1,5),rep(2,2),rep(3,3),rep(4,2),rep(5,4),rep(6,3)));` +
        `m<-lme4::lmer(yc~gr+(1|sub),REML=TRUE,control=lme4::lmerControl(optCtrl=list(xtol_abs=1e-12,ftol_abs=1e-12)));` +
        `fe<-lme4::fixef(m);V<-as.matrix(stats::vcov(m));d<-unname(fe[2]);se<-sqrt(V[2,2]);` +
        `c(diff=d,t=d/se,p=2*stats::pt(-abs(d/se),4))`,
    );
    close(stat(out, "Difference of means"), ref.diff!, 1e-10, "unbalanced nested-t diff matches lme4::lmer");
    close(stat(out, "t"), ref.t!, 1e-9, "unbalanced nested-t t matches lme4::lmer");
    close(stat(out, "P value"), ref.p!, 1e-10, "unbalanced nested-t P matches lme4::lmer");
  }

  // 5. Single observation per subcolumn fallback
  {
    const single: TableData = {
      columns: ["Title", "A:S1:R1", "A:S2:R1", "A:S3:R1", "B:S1:R1", "B:S2:R1", "B:S3:R1"],
      rows: [["", "10", "12", "11", "15", "17", "16"]],
      groups: 2,
      subgroups: 3,
      replicates: 1,
    };
    const out = await runAnalysis("nested-t-test", single, {});
    if ("error" in out) throw new Error(out.error);
    close(stat(out, "t"), 5 / Math.sqrt(2 / 3), 1e-8, "single-obs fallback t matches Student t");
    close(stat(out, "df"), 4, 0, "single-obs fallback df === 4");
    check("single-obs fallback omits SD (subcolumns)", stat(out, "SD (subcolumns)") === null);
  }

  // 6. Extreme 1e13 offset scale (nestedBig)
  {
    const precision = JSON.parse(readFileSync(`${ROOT}tests/testdata/precision-1e13.json`, "utf8")) as Record<
      string,
      TableData
    >;
    const expected = JSON.parse(readFileSync(`${ROOT}probe/expected-precision.json`, "utf8")).nestedBig as {
      F: number;
      p: number;
      ssB: number;
      ssE: number;
    };
    const out = await runAnalysis("nested-anova", precision.nestedBig, { posthoc: "tukey" });
    if ("error" in out) throw new Error(out.error);
    close(stat(out, "F"), expected.F, 1e-11, "nestedBig REML F matches mpmath exact pin");
    close(stat(out, "P value"), expected.p, 1e-12, "nestedBig REML P matches mpmath exact pin");
    close(stat(out, "SS between groups"), expected.ssB, 1e-11, "nestedBig ssB preserved");
    close(stat(out, "SS within groups"), expected.ssE, 1e-11, "nestedBig ssE preserved");
  }

  // Sweep 173 A13: all-single zero variance returns NA (not a throw),
  // and extreme magnitudes are scaled before R.
  {
    const constant: TableData = {
      columns: ["Title", "A:S1:R1", "A:S2:R1", "B:S1:R1", "B:S2:R1", "C:S1:R1", "C:S2:R1"],
      rows: [["", "5", "5", "5", "5", "5", "5"]],
      groups: 3,
      subgroups: 2,
      replicates: 1,
    };
    const out = await runAnalysis("nested-anova", constant, {});
    if ("error" in out) throw new Error(out.error);
    check("sweep173 all-single constant F is NA", stat(out, "F") === null, `${stat(out, "F")}`);
    check("sweep173 all-single constant P is NA", stat(out, "P value") === null);
    close(stat(out, "Grand mean"), 5, 0, "sweep173 all-single constant grand mean");
  }
  {
    const huge: TableData = {
      columns: ["Title", "A:S1:R1", "A:S2:R1", "B:S1:R1", "B:S2:R1", "C:S1:R1", "C:S2:R1"],
      rows: [["", "1e308", "1.1e308", "-1e308", "-1.1e308", "0", "1e300"]],
      groups: 3,
      subgroups: 2,
      replicates: 1,
    };
    const out = await runAnalysis("nested-anova", huge, {});
    if ("error" in out) throw new Error(out.error);
    const f = stat(out, "F");
    check("sweep173 all-single huge F finite", f !== null && Number.isFinite(f), `F=${f}`);
  }

  console.log(`\n${checks - failures}/${checks} checks passed.`);
} finally {
  server.close();
}
process.exit(failures ? 1 : 0);
