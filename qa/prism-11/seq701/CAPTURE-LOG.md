# Seq 701 Prism fixture capture log
Date: 2026-12-12 (PT). Prism 11.2.0 (337), /Applications/Prism 11.app.
Welcome dialog shows "Version 11.2.0 (337)".
Licence dialog on launch (verbatim): "License about to expire. / Your license will expire on Jan 03, 2027. Please renew your subscription by then in order to continue using Prism. / • Just renewed? Get new expiration date / • Have another license? Activate / • Need help? Contact support" [button: Remind Me Later]
Licence restriction seen in t-test Options tab (verbatim): "Standardized effect sizes (Cohen's d, Hedges' g, Glass's Δ) are not available for your current Prism license." + "Learn more..."
Defaults: 4 significant digits (Options tab), two-tailed, 95% CI, P value style "GP: 0.1234 (ns), 0.0332 (*), 0.0021 (**), 0.0002 (***), <0.0001 (****)".
Method: synthetic TSV data pasted (numbers, then column titles) into new table; verified visually vs TSV. Results sheets copied verbatim (Edit > Select > All, Edit > Copy) to out/results-text/*.txt; values below from that copy (Prism copy format, quotes/tabs preserved in files; ± shown as � in terminal encoding).

## 1. seq701-ttest-unpaired.prism — DONE
Input column-two-group.tsv, Column table (Enter replicate values, stacked), titles Control/Treated, n=8/8.
Analyses (Analyze > Group Comparison > T Tests (and Nonparametric Tests), new results sheet each):
- Student: Unpaired, Normal, "Unpaired t test. Assume both populations have the same SD." P<0.0001 **** Yes Two-tailed t=8.108, df=14; meanA 10.35 meanB 12.08 diff 1.725 ± 0.2128 CI 1.269 to 2.181 R2 0.8244; F 1.195,7,7 P0.8204 ns. [ttest-student.txt] Matches cross-check t/df; P displayed in GP style (<0.0001) vs scipy 1.17e-6.
- Welch (default radio): "Welch's t test. Do not assume equal SDs." P<0.0001 **** t=8.108, df=13.89; diff 1.725 ± 0.2128 CI 1.268 to 2.182 R2 0.8255. [ttest-welch.txt] Matches cross-check.
- Mann-Whitney: Nonparametric, "Mann-Whitney test. Compare ranks." P=0.0002 Exact *** Two-tailed; sum of ranks A,B = 36,100; Mann-Whitney U=0; medianA 10.30 n=8 medianB 12.05 n=8 diff actual 1.750 Hodges-Lehmann 1.700. [ttest-mannwhitney.txt] DIVERGENCE (convention): Prism reports U=0 (smaller U; all Treated > all Control) vs cross-check U=64 (opposite direction); P 0.0002 is GP-style rounding of exact ~0.000155.
Saved after Student (24,788 B), re-saved after all three (48,403 B at 11:47 PT; shipped file 48,400 B after the final save). Save dialog worked; no disabled-Save hazard.

## 12. Template/method — PARTIAL (from seq701-ttest-unpaired, data sheet selected)
Menu: File > Save Special > Save Template... / Save Method... (also Save Example..., Save a Copy..., Save Family As...).
Prism 11 native extension is .prismt for BOTH (not .pzt/.pzm): saved to ~/Library/Application Support/GraphPad/Prism/11/Templates/seq701/seq701-template.prismt (32,167 B) and .../Methods/seq701/seq701-method.prismt (32,164 B), category "seq701" created via Add New Category... Copied to out/ under native name plus manifest name (.pzt/.pzm, identical bytes).
Template dialog: Choose a category / Choose a name (Create new template | Overwrite an existing template) / Create the template from: "This data table and its info sheets, analysis and graphs" [chosen] | "The entire project" / "Description and/or instructions (optional):" = "Seq701 synthetic template: paste two-group column data into Control/Treated, then run unpaired t test. https://example.invalid/seq701". No separate link field offered; link is plain text in instructions.
Method dialog: category/name/"Description and/or instructions (optional):" = "Seq701 synthetic method: unpaired t test (Student/Welch/Mann-Whitney analyses from two-group project). https://example.invalid/seq701-method". Note: saved while Data sheet selected with 3 analyses in project; which analysis the method carries not yet verified on reopen.
File format: Zip archive (document.json, analyses/*/parameters.json+results.json, data/tables/*/data.csv, graphs/*). Instructions survive in document.json "templateDescription" verbatim incl. URL. DATA NOT CLEARED: template data.csv contains 10.2,12.1... — Prism template-from-table keeps data. OWED: redo template with data cleared (duplicate project, clear values, overwrite) and verify reopen behaviour for both.

## 2. seq701-ttest-paired.prism — DONE
Input column-paired.tsv, Column table (Enter paired or repeated measures data), titles Before/After, 8 pairs.
- Paired t (Paired + Normal): P<0.0001 **** Two-tailed t=20.32, df=7, pairs 8; mean diff 1.475 SD 0.2053 SEM 0.07258 CI 1.303 to 1.647 R2 0.9833; pairing r=0.9016 P(one-tailed)=0.0011 **. [paired-t.txt] Matches cross-check.
- Wilcoxon (Paired + Nonparametric, "Wilcoxon matched-pairs signed rank test"): P=0.0078 Exact ** Two-tailed; sum positive,negative ranks 36.00,0.000; Sum of signed ranks (W)=36.00; pairs 8 ties 0; median diff 1.450; Spearman rs=0.9048 P=0.0023. [paired-wilcoxon.txt] DIVERGENCE (convention): W=36 signed vs cross-check W=0 (smaller rank sum); P 0.0078 = GP rounding of 0.00781.
Saved 24,745 B after paired t, 32,384 B final.

## 3. seq701-ttest-onesample.prism — DONE
Input column-one-sample.tsv, Column replicate, title Sample, n=8. Analyze > Group Comparison > One Sample T and Wilcoxon Test, hypothetical value 10.
- One sample t test: theoretical mean 10.00 actual 10.35 t=2.230, df=7 P(two tailed)=0.0610 ns No; discrepancy 0.3500 SD 0.4440 SEM 0.1570 CI -0.02120 to 0.7212 R2 0.4153. [onesample-t.txt] Exact cross-check match.
- Wilcoxon signed-rank test (offered; "Ignore that value entirely" default for ties with hypothetical, "Calculate CI of the discrepancy" unchecked): theoretical median 10.00 actual median 10.30; W=26.00, positive ranks 31.00, negative -5.000, P(two tailed)=0.0859 Exact. [onesample-wilcoxon.txt]

## 4. seq701-anova-oneway.prism — DONE
Input column-three-group.tsv, Column replicate, GroupA/B/C n=6 each. Analyze > Group Comparison > One-Way ANOVA (and Nonparametric or Mixed); results have ANOVA results + Multiple comparisons tabs (both copied).
Licence note on Options tab (verbatim): "Standardized effect sizes are not available for your current Prism license."
- Ordinary (Normal, equal SDs) + Tukey all-pairs ("Compare the mean of each column with the mean of every other", Options test "Tukey (recommended)"): F=32.92 P<0.0001 **** R2=0.8144; BF test F=0.6132 (2,15) P=0.5546 ns; Bartlett 0.5534 P=0.7583 ns; ANOVA table Treatment SS3.321 DF2 MS1.661 F(2,15)=32.92 P<0.0001, Residual SS0.7567 DF15 MS0.05044, Total 4.078/17. [anova-oneway.txt] Tukey: A-B -1.050 CI -1.387 to -0.7132 **** adjP<0.0001 q11.45; A-C -0.5833 CI -0.9202 to -0.2465 ** 0.0012 q6.362; B-C 0.4667 CI 0.1298 to 0.8035 ** 0.0070 q5.090; means 5.067/6.117/5.650 SE diff 0.1297 DF15; letters B=A,C=B,A=C. [anova-tukey.txt] F matches cross-check; P GP-style.
- Kruskal-Wallis (Nonparametric) + Dunn all-pairs (Options "Dunn's"): P<0.0001 Exact ****, KW statistic 14.19. [anova-kw.txt] DIVERGENCE: Prism exact P<0.0001 vs cross-check asymptotic H=14.19 p=0.000830 (statistic matches; exact vs chi-square approx). Dunn: A-B rank diff -11.58 Yes *** adjP0.0005 Z3.764; A-C -6.167 No ns 0.1353 Z2.004; B-C 5.417 No ns 0.2352 Z1.760; mean ranks A3.583 B15.17 C9.750. [anova-dunn.txt]
- Brown-Forsythe/Welch (Normal, "No. Use Brown-Forsythe and Welch ANOVA tests") + Dunnett T3 all-pairs (Options "Dunnett T3. Recommended when n<50/group"): BF F*=32.92 (2.000,13.87) P<0.0001; Welch W=27.80 (2.000,9.820) P<0.0001. [anova-bf-welch.txt] Dunnett T3: A-B -1.050 CI -1.444 to -0.6561 **** <0.0001; A-C -0.5833 CI -0.9134 to -0.2533 ** 0.0016; B-C 0.4667 CI 0.08559 to 0.8477 * 0.0181 (see file for test details). [anova-dunnett-t3.txt]

## 5. seq701-anova-twoway.prism — DONE (29718 B)
Grouped table, Enter 3 replicate values in side-by-side subcolumns; rows Low/Mid/High, groups Control/Treated, grouped-twoway.tsv pasted incl row titles. Analyze > Group Comparison > Two-Way ANOVA (or Mixed Model); Model full (interaction) checked; no SS-type choice offered (balanced design). MC: "Compare each cell mean with the other cell mean in that row." NOTE: Tukey not offered for this comparison kind — Options test choices Bonferroni / Sidak (more power, recommended) / Holm-Sidak only; used default Sidak.
- Interaction SS28.00 DF2 MS14.00 F(2,12)=14.00 P=0.0007 *** 5.105% var; Row SS364.0 DF2 MS182.0 F(2,12)=182.0 P<0.0001 66.36%; Column SS144.5 DF1 MS144.5 F(1,12)=144.5 P<0.0001 26.34%; Residual SS12.00 DF12 MS1.000; Total 548.5/17. Column means Control14.33 Treated20.00 diff -5.667 SE0.4714 CI -6.694 to -4.640. [anova-twoway.txt; MC anova-twoway-mc.txt]

## 6. seq701-contingency.prism — DONE (2 data tables, 3 analyses)
Contingency tables; Data1 contingency-2x2.tsv (Control12/38 Treated22/28, Event/NoEvent), Data2 contingency-3x2.tsv (Low8/42 Mid15/35 High24/26). Analyze > Group Comparison > Chi-Square (and Fisher Exact) Test.
Licence verbatim: "Phi coefficient (phi) is not available for your current Prism license." (2x2); "Cramer's V is not available for your current Prism license." (3x2, with accents).
- Fisher (default radio) + Odds ratio checked: P=0.0567 ns Two-sided No; OR=0.4019 CI 0.1780 to 0.9153, reciprocal 2.488 CI 1.093 to 5.618, CI method Baptista-Pike. [contingency-fisher.txt] Matches cross-check.
- Chi-square (no Yates) + OR: Chi-square,df = 4.456,1; z=2.111; P=0.0348 * Yes; same OR. [contingency-chi2.txt] Matches. Results banner verbatim: "Consider using Fisher's test instead of chi-square. Fisher's test calculates an exact P value, while chi-square only calculates an approximation. With large samples, the difference is trivial. With small samples, the difference can be important."
- 3x2 Chi-square: Chi-square,df = 11.96,2; P=0.0025 ** Yes, One- or two-sided NA. [contingency-3x2.txt] Matches cross-check (11.96/0.00253).

## 7. seq701-survival-options.prism — DONE (37622 B at capture; shipped file 37,642 B after the final save)
Survival table (elapsed time), survival-two-group.tsv Time/Control/Treated 1=event 0=censored. Prism auto-created Survival analysis on table creation; defaults. Tabs: # at risk / Curve comparison / Data summary (latter two copied).
- Logrank (Mantel-Cox): Chi square 3.338 df1 P=0.0677 ns No. Gehan-Breslow-Wilcoxon: Chi square 2.604 df1 P=0.1066 ns No.
- Median survival Control 6.0000 Treated 10.0000 ratio 0.6000 (recip 1.667) CI 0.1935 to 1.860 / 0.5375 to 5.168; Data summary lower 95% CI 2.0000/4.0000 upper +infinity both; censored 2/2 deaths 6/6.
- Hazard Ratio (Mantel-Haenszel) A/B 3.682 (B/A 0.2716) CI 0.9094 to 14.90 / 0.06710 to 1.100. Hazard Ratio (logrank) A/B 2.489 (0.4017) CI 0.7122 to 8.699 / 0.1149 to 1.404. [survival-curve-comparison.txt, survival-data-summary.txt]

## 8. seq701-multiple-regression.prism — DONE
Multiple Variables table, mv-multiple-regression.tsv Y/X1/X2 n=8. Licence banner on table (verbatim): "This feature is not available for your current Prism license. Learn more..." (calculated-variable/formula panel; regression itself NOT gated).
- Multiple linear regression (Least squares, Y ~ Intercept + X1 + X2): Regression SS103.6 DF2 MS51.78 F(2,5)=16978 P<0.0001; X1 SS37.76 F(1,5)=12381 P<0.0001; X2 SS0.006298 F(1,5)=2.065 P=0.2102; Residual SS0.01525 DF5 MS0.003050; Total 103.6/7. R squared 0.9999 DF5.
  Parameter estimates (95% CI profile likelihood, no SE column): Intercept 1.613 CI 1.480 to 1.745 |t|31.21 P<0.0001; X1 1.587 CI 1.550 to 1.623 |t|111.3 P<0.0001; X2 -0.03833 CI -0.1069 to 0.03024 |t|1.437 P=0.2102 ns. VIF X1/X2 2.800 R2other 0.6429. [multiple-regression.txt]
- Correlation matrix (Pearson, two-tailed, heatmap): displayed Y-X1 1.000, Y-X2 0.797, X1-X2 0.802; copied full precision 0.999895978954135 / 0.797040452888752 / 0.801783725737273. [correlation-matrix.txt]

## 9. seq701-profile-4pl-truncated.prism — DONE (2 analyses)
XY single Y, xy-4pl-truncated.tsv LogDose/Response 7 pts. Nonlinear regression, Dose-response Stimulation > log(agonist) vs. response -- Variable slope (four parameters). Confidence tab defaults: Asymmetrical (profile-likelihood) CI checked, Identify unstable parameters (recommended); second analysis Symmetrical (asymptotic) approximate CI + Show SE of parameters.
- Best fit (both): Bottom 3.982 Top 99.16 LogEC50 -0.6440 HillSlope 0.8859 EC50 0.2270 Span 95.18; DF3 R2 1.000 SS0.02221 Sy.x0.08604. No warnings, no unstable flags (fit is well-determined despite truncation).
- Profile 95% CI: Bottom 3.721 to 4.239; Top 97.74 to 100.7; LogEC50 -0.6609 to -0.6260; HillSlope 0.8662 to 0.9057; EC50 0.2183 to 0.2366. [profile-4pl.txt]
- Wald/SE: see profile-4pl-wald.txt.

## 10. seq701-profile-exp-decay.prism — DONE (2 analyses)
XY single Y, xy-exp-decay-sparse.tsv Time/Signal 6 pts. One phase decay (K>0 constraint noted in results).
- Best fit: Y0 100.0 Plateau 11.67 K 0.2277 Half Life 3.045 Tau 4.392 Span 88.38; DF3 R2 1.000 SS0.1319 Sy.x0.2097. No warnings/unstable flags.
- Profile 95% CI: Y0 99.47 to 100.6; Plateau 10.87 to 12.45; K 0.2218 to 0.2337; Half Life 2.966 to 3.125; Tau 4.280 to 4.509. [profile-exp-decay.txt]
- Wald/SE: see profile-exp-decay-wald.txt.

## 11. seq701-linear-interp-runs.prism — DONE
XY single Y, xy-linear-interp-runs.tsv X/Y 10 pts. Simple linear regression unconstrained; options checked: Show the 95% confidence bands of the best-fit line; Test departure from linearity with runs test; 95% CI of Y when X = 5.5 (default checked, value set); 95% CI of X when Y = 0 left checked. More choices... prompts switch to nonlinear (declined No).
- Slope 1.951 SE 0.06904 CI 1.792 to 2.110; Equation Y = 1.951*X + 0.8200; X-intercept -0.4203 CI -1.000 to 0.08026; 1/slope 0.5126; R2 0.9901 Sy.x 0.6271; F 798.4 DFn,DFd 1,8 P<0.0001 Significant.
- Interpolation: Y value when X = 5.5 is 11.55, SE 0.1983, 95% CI 11.09 to 12.01. No separate prediction interval offered in Simple linear regression parameters (only CI of Y / CI of X).
- Runs test: above 5 below 5 runs 7 P 0.8333 Not Significant.
- Bands data on Line tab (X Seq. / Mean / +Error / -Error) copied to linear-bands.txt. [linear-regression.txt]

## 12. Template/method — COMPLETED Dec 12 ~12:32 PT
- Data-cleared template redo: copy of unpaired project, Control/Treated values cleared (empty paste), File > Save Special > Save Template..., category seq701, Overwrite an existing template (seq701-template), This data table and its info sheets, analysis and graphs; description auto-carried verbatim. New template 26,300 B (was 32,167 with data). Verified zip: data/tables/*/data.csv = 8 empty rows; document.json templateDescription verbatim incl. https://example.invalid/seq701. Copied to out/seq701-template.prismt + .pzt.
- Analyses inside template AND method zips: only 2 analysis dirs — Unpaired t test of Data 1 + Mann-Whitney test of Data 1 (Welch analysis not stored as separate analysis; estimation-plot graphs present). Method 32,164 B unchanged, description verbatim in document.json.
- Reopen: opening each .prismt shows dialog "Template description and/or instructions / Template: ~/seq701-capture/out/seq701-template.prismt" (resp. method) with instructions + URL verbatim; OK dismisses. No separate link field; URL is plain text in description.
- Titer template.ts envelope accept/reject: not tested (outside Mac GUI) — owed parent-side.

## 13. seq701-layout-linked-table.prism + .pdf — DONE
Copy of unpaired project. Insert > New Layout... (Portrait, Array of graphs 1 across by 2 down, Standard arrangement, Fill the layout with graphs starting with Data 1). Results sheet Select All + Copy, Layout sheet Edit > Paste Table embeds linked results table (Insert > Embedded Table... disabled on layout). Table dragged beside graph.
- Saved seq701-layout-linked-table.prism 52,061 B (shipped file 46,567 B after revert + resave); File > Export... layout PDF seq701-layout-linked-table.pdf 44,627 B, MediaBox [0 0 551 699] pt.
- Link test: Control 10.2 -> 20.2; embedded table updated P value <0.0001 **** -> 0.7089 ns, graph rescaled. Reverted to 10.2 and saved. Original item 1 fixture untouched (worked on copy).

## 14. seq701-table-script.pzc + seq701-table-output.txt — DONE
File > Run Script > New Script... (Sample script template, Save in an external (.pzc) file) created seq701-table-script.pzc in out/; script edited to:
  SetPath "~/seq701-capture/out/"
  GoTo R 1
  OpenOutput "seq701-table-output.txt", Clear
  Table Text
  WTable "P value", 8, 1
  NextRow
  WTable "t, df", 12, 1
  EndTable
  CloseOutput
Syntax notes from in-dialog reference: Table Text <&> <delimiter>; WTable [Column title] [row] [col] <subcol> (cell on current results table); EndTable; NextRow; OpenOutput [filename], <clear>, <"delimiter">. First run without OpenOutput errored verbatim: "ERROR! STOPPED! There is no output file open PROBLEM! Not completed because of error."
Run via File > Run Script > Open Script File... > Run in layout-copy project (first results sheet Unpaired t test). Log: COMPLETE! No Errors. (seq701-table-script.log, UTF-16-ish spaced text)
seq701-table-output.txt exact bytes (31 B):
P value
<0.0001
t=8.108, df=14
(second WTable title not emitted; NextRow puts value under first column)

## Result-text encoding (Low #17)

Three copied results sheets are not valid UTF-8: Prism's copy encoding is Mac Roman, so `ttest-student.txt` / `ttest-welch.txt` carry single-byte `0xB1` (±, the same code point in Mac Roman and Windows-1252) and `anova-twoway-mc.txt` carries `0x92` (í) and `0x87` (á) — its comparison line reads `"?ídák's multiple comparison"`, where the leading `?` is already in the source bytes (the Š of Šídák's was lost before these bytes were written). The originals are preserved byte-identical (covered by `SHA256SUMS.txt`); lossless UTF-8 transcodes sit beside them (`ttest-student.utf8.txt`, `ttest-welch.utf8.txt`, `anova-twoway-mc.utf8.txt`, also listed in `SHA256SUMS.txt`) and decode-under-Mac-Roman round-trips exactly to the originals. Strict UTF-8 readers should use the `.utf8.txt` copies. The Method line above (Prism copy with ± shown as � in terminal encoding) refers to this encoding.
