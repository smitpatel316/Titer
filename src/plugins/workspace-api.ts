// Type-only authoring interface. Use feature detection on older Titer hosts.
// A method being present does not indicate the user has granted permission.
export interface CapturedTable {
  snapshotId: string;
  tableName: string;
  tableType: string;
  revision: number;
  tableSha256: string;
  columns: string[];
  rows: (string | null)[][];
  excluded: string[];
  derived: boolean;
}

export interface WorkspaceAPI {
  captureTable?: {
    (request: { action: "capture" }): Promise<CapturedTable>;
    (request: { action: "check"; snapshotId: string }): Promise<{ current: boolean }>;
  };
  flowSummary?: (request: Record<string, never>) => Promise<{ eventCount: number; channels: string[] }>;
  openLink?: (request: { url: string }) => Promise<{ ok: boolean }>;
}
