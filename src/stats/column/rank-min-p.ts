// Seq 965 (Helix 1.1.8 clean-room, behaviour spec only): rank tests on
// very small samples cannot reach P < 0.05 no matter how separated the
// data are, and the result should say so instead of leaving a
// non-significant P to be read as "no difference". These helpers give
// the smallest P value the exact distribution allows for the sample
// sizes, so the runners can warn exactly when that floor sits above
// 0.05 for the tails the user chose.

/** Format a minimum P for the notes: 4 significant digits, plain decimal
 *  (these floors are all > 0.05 when shown, so no exponent form). */
export const formatMinP = (p: number): string => String(Number(p.toPrecision(4)));

/** log C(n, k), summed directly — n is tiny wherever the floor can
 *  exceed 0.05 (the warning only fires then), and the log form keeps
 *  large-n calls finite instead of overflowing a factorial. */
function logChoose(n: number, k: number): number {
  const m = Math.min(k, n - k);
  let s = 0;
  for (let i = 1; i <= m; i++) s += Math.log(n - m + i) - Math.log(i);
  return s;
}

/** Smallest exact Mann-Whitney P for groups of n0 and n1: complete
 *  separation is one of the C(n0+n1, n0) rank assignments in each tail.
 *  With tied values the conditional floor is this or higher (cross-group
 *  ties make separation itself impossible), so warning off this floor
 *  never overclaims: if it exceeds 0.05, no arrangement of these sample
 *  sizes reaches significance. */
export function mannWhitneyMinP(n0: number, n1: number, tails: string): number {
  if (n0 < 1 || n1 < 1) return 1;
  const oneTail = Math.exp(-logChoose(n0 + n1, n0));
  return tails === "two-sided" ? Math.min(1, 2 * oneTail) : oneTail;
}

/** Smallest exact Wilcoxon signed-rank P for n non-zero differences:
 *  all signs alike is one of the 2^n sign assignments in each tail.
 *  Seq 970: R 4.6's wilcox.test computes the exact conditional
 *  distribution even with tied |differences| (verified: five tied
 *  same-sign differences give P = 2/2^5 = 0.0625, below which the
 *  normal approximation would have crossed 0.05), so the floor binds with ties too — callers
 *  warn from it regardless. (At n ≥ 50 R switches to the normal
 *  approximation, where this floor is far below 0.05 anyway.) */
export function wilcoxonMinP(n: number, tails: string): number {
  if (n < 1) return 1;
  const oneTail = Math.pow(2, -n);
  return tails === "two-sided" ? Math.min(1, 2 * oneTail) : oneTail;
}

/** The warning sentence, or "" when P < 0.05 is reachable. `sizes`
 *  names the sample sizes in the user's terms ("3 vs 3 values",
 *  "5 non-zero differences"). With zero differences present R uses
 *  the normal approximation, whose P can sit slightly BELOW the
 *  exact floor (5 non-zero + 1 zero: ~0.0591, not 0.0625) while
 *  still clearing 0.05 — `exactFloor: false` keeps the conclusion
 *  and suppresses the numeric floor it would contradict
 *  (sweep 163). */
export function unreachablePWarning(minP: number, sizes: string, exactFloor = true): string {
  if (!(minP > 0.05)) return "";
  return (
    ` With ${sizes}, this test cannot reach P < 0.05 however separated the data are` +
    (exactFloor
      ? ` — the smallest P value these sample sizes allow is ${formatMinP(minP)}. `
      : ` — the normal approximation used with zero differences can report a P slightly below the exact-distribution floor, but still above 0.05 at this size. `) +
    `A non-significant result here is a sample-size limit, not evidence of no difference.`
  );
}
