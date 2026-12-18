// Import/export loss report for the converter CLI (seq 945).
//
// Plane 31: the bucket builders moved to `src/lib/import-loss-summary.ts`
// (canonical home, shared with the in-app import summary dialogs). This
// module re-exports them so the CLI's import path and output stay
// byte-identical to the seq 945 behaviour pinned in tests/plane27/c.ts.

export {
  failedLossReport,
  formatBatchReportText,
  formatFileLossReport,
  prismLossReport,
  pzfxLossReport,
  skippedLossReport,
  summarizeBatch,
  writeLossReport,
} from "../../src/lib/import-loss-summary";
export type {
  BatchLossReport,
  BatchTotals,
  FileLossReport,
  LossFormat,
  LossIssue,
  PrismReportLike,
  PzfxImportLike,
  WriteReportLike,
} from "../../src/lib/import-loss-summary";
