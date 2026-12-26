// Pure flow cytometry spillover matrix QC auditor & Gaussian-elimination inverter (Roadmap D4-1b).

export interface SpilloverQcIssue {
  severity: "error" | "warning";
  row: number;
  col: number;
  message: string;
}

export interface SpilloverQcReport {
  channels: string[];
  invertible: boolean;
  determinant: number;
  maxOffDiagonal: number;
  issues: SpilloverQcIssue[];
  inverseMatrix: number[][] | null;
  ok: boolean;
}

const EPS = 1e-12;

/** Compute determinant and inverse via Gauss-Jordan elimination with partial pivoting. */
function invertAndDet(matrix: readonly (readonly number[])[]): {
  det: number;
  inverse: number[][] | null;
} {
  const n = matrix.length;
  const aug: number[][] = matrix.map((row, i) => {
    const id = Array.from({ length: n }, (_, j) => (i === j ? 1 : 0));
    return [...row, ...id];
  });
  let det = 1;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(aug[col]![col]!);
    for (let r = col + 1; r < n; r++) {
      const a = Math.abs(aug[r]![col]!);
      if (a > pivotAbs) {
        pivotAbs = a;
        pivotRow = r;
      }
    }
    if (pivotAbs < EPS || !Number.isFinite(pivotAbs)) {
      return { det: 0, inverse: null };
    }
    if (pivotRow !== col) {
      const tmp = aug[col]!;
      aug[col] = aug[pivotRow]!;
      aug[pivotRow] = tmp;
      det = -det;
    }
    const pivot = aug[col]![col]!;
    det *= pivot;
    for (let j = 0; j < 2 * n; j++) aug[col]![j]! /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]!;
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) aug[r]![j]! -= factor * aug[col]![j]!;
    }
  }
  const inverse = aug.map((row) => row.slice(n));
  return { det, inverse };
}

/** Audit a fluorescence spillover matrix for shape, diagonal unity, overlap warnings, and invertibility. */
export function auditSpilloverMatrix(
  channels: readonly string[],
  matrix: readonly (readonly number[])[],
): SpilloverQcReport {
  const n = channels.length;
  const issues: SpilloverQcIssue[] = [];
  if (n === 0 || matrix.length !== n || matrix.some((row) => row.length !== n)) {
    issues.push({
      severity: "error",
      row: -1,
      col: -1,
      message: `Spillover matrix must be a non-empty square ${n}×${n} matrix matching channel count.`,
    });
    return {
      channels: [...channels],
      invertible: false,
      determinant: 0,
      maxOffDiagonal: 0,
      issues,
      inverseMatrix: null,
      ok: false,
    };
  }

  let maxOffDiagonal = 0;
  let hasNonFinite = false;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = matrix[r]![c]!;
      if (!Number.isFinite(v)) {
        hasNonFinite = true;
        issues.push({
          severity: "error",
          row: r,
          col: c,
          message: `Non-finite entry at ${channels[r]} → ${channels[c]}.`,
        });
        continue;
      }
      if (r === c) {
        if (Math.abs(v - 1) > 1e-6) {
          issues.push({
            severity: "error",
            row: r,
            col: c,
            message: `Diagonal entry for ${channels[r]} must be 1.0 (got ${v}).`,
          });
        }
      } else {
        const av = Math.abs(v);
        if (av > maxOffDiagonal) maxOffDiagonal = av;
        if (v < 0) {
          issues.push({
            severity: "warning",
            row: r,
            col: c,
            message: `Negative spillover (${(v * 100).toFixed(1)}%) from ${channels[r]} into ${channels[c]}.`,
          });
        } else if (v > 0.85) {
          issues.push({
            severity: "warning",
            row: r,
            col: c,
            message: `Severe spectral overlap (${(v * 100).toFixed(1)}%) from ${channels[r]} into ${channels[c]} (> 85%).`,
          });
        }
      }
    }
  }

  if (hasNonFinite) {
    return {
      channels: [...channels],
      invertible: false,
      determinant: 0,
      maxOffDiagonal,
      issues,
      inverseMatrix: null,
      ok: false,
    };
  }

  const { det, inverse } = invertAndDet(matrix);
  if (!inverse) {
    issues.push({
      severity: "error",
      row: -1,
      col: -1,
      message: "Spillover matrix is singular / non-invertible and cannot be used for compensation.",
    });
  }

  return {
    channels: [...channels],
    invertible: inverse !== null,
    determinant: det,
    maxOffDiagonal,
    issues,
    inverseMatrix: inverse,
    ok: issues.length === 0 && inverse !== null,
  };
}

/** Render a concise Markdown QC summary of a spillover matrix report. */
export function formatSpilloverQcMarkdown(report: SpilloverQcReport): string {
  const lines = [
    `# Spillover Matrix QC (${report.channels.length}×${report.channels.length})`,
    `- Invertible: ${report.invertible ? "Yes" : "No"}`,
    `- Determinant: ${report.determinant.toFixed(6)}`,
    `- Max off-diagonal spillover: ${(report.maxOffDiagonal * 100).toFixed(2)}%`,
    `- Status: ${report.ok ? "OK" : report.invertible ? "Warnings" : "Invalid"}`,
  ];
  if (report.issues.length > 0) {
    lines.push("", "## Issues");
    for (const issue of report.issues) {
      lines.push(`- [${issue.severity.toUpperCase()}] ${issue.message}`);
    }
  }
  return lines.join("\n");
}
