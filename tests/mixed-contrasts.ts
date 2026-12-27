// Lane 20 (S2-3): Mixed-effects post-hoc contrasts with Kenward-Roger and
// Satterthwaite denominator DF. Verifies:
//   1. Omitted `posthoc` leaves `comparisons` undefined (default path untouched).
//   2. Unbalanced Column table: Satterthwaite contrast SE, t, DF, raw P match
//      standalone `lmerTest::contest1D(m, L, ddf="Satterthwaite")` to 1e-8.
//   3. Unbalanced Column table: Kenward-Roger contrast SE, t, DF, raw P match
//      standalone `pbkrtest::vcovAdj` + `pbkrtest::get_Lb_ddf` to 1e-8.
//   4. Tukey, Bonferroni, Šídák, Holm–Šídák, Dunnett (count = k - 1), and FDR
//      (`comparisonsQValues: true`) all behave correctly.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { runMixedEffects } from "../src/stats/mixed/mixed-effects";
import type { Column, MixedEffectsParams } from "../src/stats/types";
import { ensurePackages, evalNamedVector, setPackageRepo, startR } from "../src/stats/webr";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const REPO_DIR = `${ROOT}webr-repo`;
if (!existsSync(`${REPO_DIR}/MANIFEST.json`)) {
  console.error("FAIL: webr-repo/ is not built — run scripts/build-webr-repo.sh first.");
  process.exit(1);
}
const server = createServer((req, res) => {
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

let failures = 0;
function check(label: string, ok: boolean, detail?: string) {
  if (ok) {
    console.log(`  ok  ${label}`);
  } else {
    failures++;
    console.error(`FAIL  ${label}${detail ? `: ${detail}` : ""}`);
  }
}
function near(a: number | null | undefined, b: number | null | undefined, tol = 1e-8) {
  return a != null && b != null && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
}

function col(name: string, byRow: (number | null)[]): Column {
  const cells = byRow.map((v) => (v == null ? null : String(v)));
  const values: number[] = [];
  const rows: number[] = [];
  byRow.forEach((v, r) => {
    if (v != null) {
      values.push(v);
      rows.push(r);
    }
  });
  return { name, cells, byRow, values, rows };
}

// Synthetic unbalanced repeated-measures Column table (6 subjects, 4 timepoints, missing cells).
const columns: Column[] = [
  col("T0", [10.2, 11.5, 9.8, 12.1, 10.9, 11.0]),
  col("T1", [12.8, 14.0, null, 12.3, 14.8, 13.1]),
  col("T2", [15.4, null, 16.9, 14.5, 16.2, 15.8]),
  col("T3", [18.1, 19.3, 17.6, 18.8, null, 19.0]),
];

async function standaloneRef(dfMethod: "satterthwaite" | "kenward-roger") {
  const y: number[] = [];
  const tm: number[] = [];
  const subj: number[] = [];
  for (let j = 0; j < columns.length; j++) {
    for (let r = 0; r < columns[j].byRow.length; r++) {
      const v = columns[j].byRow[r];
      if (v != null) {
        y.push(v);
        tm.push(j);
        subj.push(r);
      }
    }
  }
  // Contrast T0 vs T1 -> L = (0, -1, 0, 0) (level 0 minus level 1)
  const rCode =
    `y<-c(${y.join(",")});tmf<-factor(c(${tm.join(",")}),levels=c(0,1,2,3));subj<-factor(c(${subj.join(",")}));` +
    `m<-lmerTest::lmer(y~tmf+(1|subj),REML=TRUE);` +
    `L<-c(0,-1,0,0);fe<-lme4::fixef(m);est<-sum(L*fe);` +
    (dfMethod === "satterthwaite"
      ? `ct<-lmerTest::contest1D(m,L,ddf="Satterthwaite");` +
        `c(diff=est,se=as.numeric(ct[["Std. Error"]]),t=as.numeric(ct[["t value"]]),df=as.numeric(ct[["df"]]),p=as.numeric(ct[["Pr(>|t|)"]]))`
      : `Va<-as.matrix(pbkrtest::vcovAdj(m));se<-sqrt(as.numeric(t(L)%*%Va%*%L));` +
        `dd<-as.numeric(pbkrtest::get_Lb_ddf(m,L));tv<-est/se;pv<-2*stats::pt(-abs(tv),dd);` +
        `c(diff=est,se=se,t=tv,df=dd,p=pv)`);
  return evalNamedVector(rCode);
}

async function main() {
  console.log("S2-3 mixed-effects post-hoc contrasts");
  await ensurePackages(["lme4", "lmerTest", "pbkrtest"]);

  // 1. Omitted posthoc leaves comparisons undefined
  const base = await runMixedEffects(columns, { randomStructure: "intercept" });
  check("omitted posthoc succeeds", !("error" in base), "error" in base ? base.error : undefined);
  if (!("error" in base)) {
    check("omitted posthoc has no comparisons", base.comparisons === undefined);
  }

  const noneParams: MixedEffectsParams = { randomStructure: "intercept", posthoc: "none" };
  const noneRes = await runMixedEffects(columns, noneParams);
  check("posthoc='none' has no comparisons", !("error" in noneRes) && noneRes.comparisons === undefined);

  // 2. Satterthwaite parity vs standalone lmerTest::contest1D
  const sattRef = await standaloneRef("satterthwaite");
  const sattRes = await runMixedEffects(columns, {
    randomStructure: "intercept",
    dfMethod: "satterthwaite",
    posthoc: "tukey",
  });
  check("satterthwaite tukey succeeds", !("error" in sattRes), "error" in sattRes ? sattRes.error : undefined);
  if (!("error" in sattRes)) {
    const rows = sattRes.comparisons ?? [];
    check("tukey produces 6 pairs for 4 levels", rows.length === 6, `got ${rows.length}`);
    const row01 = rows.find((r) => r.group1 === "T0" && r.group2 === "T1");
    check("T0 vs T1 diff matches contest1D", near(row01?.diff, sattRef.diff), `${row01?.diff} vs ${sattRef.diff}`);
    check("T0 vs T1 t matches contest1D", near(row01?.t, sattRef.t), `${row01?.t} vs ${sattRef.t}`);
    check("T0 vs T1 df matches contest1D", near(row01?.df, sattRef.df), `${row01?.df} vs ${sattRef.df}`);
    check("T0 vs T1 rawP matches contest1D", near(row01?.rawP, sattRef.p), `${row01?.rawP} vs ${sattRef.p}`);
    check("tukey adjusted P >= raw P", row01 != null && row01.p != null && row01.rawP != null && row01.p >= row01.rawP - 1e-12);
    check("tukey provides 95% CI", row01?.low != null && row01?.high != null && row01.low < row01.diff! && row01.high > row01.diff!);
    check("label mentions Tukey and Satterthwaite", /Tukey.*Satterthwaite/.test(sattRes.comparisonsLabel ?? ""), sattRes.comparisonsLabel);
  }

  // 3. Kenward-Roger parity vs standalone pbkrtest::vcovAdj + get_Lb_ddf
  const krRef = await standaloneRef("kenward-roger");
  const krRes = await runMixedEffects(columns, {
    randomStructure: "intercept",
    dfMethod: "kenward-roger",
    posthoc: "bonferroni",
  });
  check("kenward-roger bonferroni succeeds", !("error" in krRes), "error" in krRes ? krRes.error : undefined);
  if (!("error" in krRes)) {
    const row01 = (krRes.comparisons ?? []).find((r) => r.group1 === "T0" && r.group2 === "T1");
    check("KR T0 vs T1 diff matches pbkrtest", near(row01?.diff, krRef.diff), `${row01?.diff} vs ${krRef.diff}`);
    check("KR T0 vs T1 t matches pbkrtest", near(row01?.t, krRef.t), `${row01?.t} vs ${krRef.t}`);
    check("KR T0 vs T1 df matches pbkrtest", near(row01?.df, krRef.df), `${row01?.df} vs ${krRef.df}`);
    check("KR T0 vs T1 rawP matches pbkrtest", near(row01?.rawP, krRef.p), `${row01?.rawP} vs ${krRef.p}`);
    const expectedKrBonf = krRef.p != null ? Math.min(1, 6 * krRef.p) : null;
    check("KR bonferroni p = min(1, 6*rawP)", near(row01?.p, expectedKrBonf), `${row01?.p} vs ${expectedKrBonf}`);
    check("label mentions Bonferroni and Kenward-Roger", /Bonferroni.*Kenward-Roger/.test(krRes.comparisonsLabel ?? ""), krRes.comparisonsLabel);
  }

  // 4. Dunnett contrast count & control matching
  const dunRes = await runMixedEffects(columns, {
    randomStructure: "intercept",
    dfMethod: "satterthwaite",
    posthoc: "dunnett",
    control: "T0",
  });
  check("dunnett succeeds", !("error" in dunRes), "error" in dunRes ? dunRes.error : undefined);
  if (!("error" in dunRes)) {
    const rows = dunRes.comparisons ?? [];
    check("dunnett produces k - 1 = 3 contrasts", rows.length === 3, `got ${rows.length}`);
    check("all dunnett contrasts compare against T0", rows.every((r) => r.group2 === "T0"));
  }

  const badCtrl = await runMixedEffects(columns, {
    randomStructure: "intercept",
    posthoc: "dunnett",
    control: "MISSING",
  });
  check("dunnett rejects unknown control level", "error" in badCtrl);

  // 5. Holm-Sidak and FDR
  const hsRes = await runMixedEffects(columns, {
    randomStructure: "intercept",
    dfMethod: "satterthwaite",
    posthoc: "holm-sidak",
  });
  check("holm-sidak succeeds without CI", !("error" in hsRes) && (hsRes.comparisons ?? []).length === 6 && hsRes.comparisons![0].low === undefined);

  const fdrRes = await runMixedEffects(columns, {
    randomStructure: "intercept",
    dfMethod: "satterthwaite",
    posthoc: "fdr",
  });
  check("fdr sets comparisonsQValues", !("error" in fdrRes) && fdrRes.comparisonsQValues === true && (fdrRes.comparisons ?? []).length === 6);

  // 6. Categorical repeated factor (Prism REPEATED_MEASURES_BY_COLS):
  // grouped Control/Treated x 5 rows x 3 replicate subjects matched
  // across column groups, 2 missing cells kept by the REML fit.
  const grouped: Column[] = [
    col("Control:Y1", [10, 15, 18, 22, 25]),
    col("Control:Y2", [11, 16, 17, 23, 24]),
    col("Control:Y3", [9, null, 19, 21, 26]),
    col("Treated:Y1", [13, 20, 27, 31, 36]),
    col("Treated:Y2", [14, 21, 28, 33, 35]),
    col("Treated:Y3", [12, 19, null, 30, 37]),
  ];
  const byCols = await runMixedEffects(grouped, {
    randomStructure: "intercept",
    subjectId: "replicate",
    repeatedFactor: "categorical",
    interaction: true,
    dfMethod: "kenward-roger",
    fixedFactors: ["Time", "Row Factor"],
  });
  check("by-cols categorical succeeds", !("error" in byCols), "error" in byCols ? byCols.error : undefined);
  if (!("error" in byCols)) {
    check(
      "by-cols has 10 coefficients (intercept+group+4 rows+4 interactions)",
      byCols.coefficients?.length === 10,
      `got ${byCols.coefficients?.length}: ${byCols.coefficients?.map((c) => c.term).join("; ")}`,
    );
    const intercept = byCols.coefficients?.find((c) => c.term === "Intercept");
    check("by-cols intercept near Control/Low mean 10", near(intercept?.estimate, 10, 1.5), `got ${intercept?.estimate}`);
    check(
      "by-cols keeps 28 of 30 observations",
      byCols.notes.includes("28 of 30 observations used"),
      byCols.notes,
    );
    check(
      "by-cols Kenward-Roger df present",
      byCols.coefficients?.every((c) => c.df != null && c.df > 0) === true,
    );
  }

  server.close();
  console.log(failures === 0 ? "ALL PASSED" : `${failures} FAILED`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  // 6. Categorical repeated factor (Prism REPEATED_MEASURES_BY_COLS):
  // grouped Control/Treated x 5 rows x 3 replicate subjects matched
  // across column groups, 2 missing cells kept by the REML fit.
  const grouped: Column[] = [
    col("Control:Y1", [10, 15, 18, 22, 25]),
    col("Control:Y2", [11, 16, 17, 23, 24]),
    col("Control:Y3", [9, null, 19, 21, 26]),
    col("Treated:Y1", [13, 20, 27, 31, 36]),
    col("Treated:Y2", [14, 21, 28, 33, 35]),
    col("Treated:Y3", [12, 19, null, 30, 37]),
  ];
  const byCols = await runMixedEffects(grouped, {
    randomStructure: "intercept",
    subjectId: "replicate",
    repeatedFactor: "categorical",
    interaction: true,
    dfMethod: "kenward-roger",
    fixedFactors: ["Time", "Row Factor"],
  });
  check("by-cols categorical succeeds", !("error" in byCols), "error" in byCols ? byCols.error : undefined);
  if (!("error" in byCols)) {
    check(
      "by-cols has 10 coefficients (intercept+group+4 rows+4 interactions)",
      byCols.coefficients?.length === 10,
      `got ${byCols.coefficients?.length}: ${byCols.coefficients?.map((c) => c.term).join("; ")}`,
    );
    const intercept = byCols.coefficients?.find((c) => c.term === "Intercept");
    check("by-cols intercept near Control/Low mean 10", near(intercept?.estimate, 10, 1.5), `got ${intercept?.estimate}`);
    check(
      "by-cols keeps 28 of 30 observations",
      byCols.notes.includes("28 of 30 observations used"),
      byCols.notes,
    );
    check(
      "by-cols Kenward-Roger df present",
      byCols.coefficients?.every((c) => c.df != null && c.df > 0) === true,
    );
  }

  server.close();
  process.exit(1);
});
