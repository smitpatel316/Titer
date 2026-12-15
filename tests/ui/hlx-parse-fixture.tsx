// The Tauri mock MUST load first (see tauri-internals-mock.ts): the app's
// `native` module reads `isNative` once at load time.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { serializeProjectFile, parseProjectText } from "../../src/lib/project-file";
import { parseProjectTextAsync } from "../../src/lib/project-parse";
import { getOpeningStatus, setOpeningStatus, subscribeOpeningStatus } from "../../src/lib/open-status";

setTauriInvokeHandler(() => {
  throw new Error("unexpected native invoke in hlx-parse fixture");
});

function makeText(n: number): string {
  const rows: (string | null)[][] = new Array(n);
  for (let i = 0; i < n; i++)
    rows[i] = [`s${i}`, `${i % 1000}`, Math.sin(i * 0.01).toFixed(6), (Math.cos(i * 0.007) * 100).toFixed(4)];
  return serializeProjectFile({
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        parentId: null,
        name: "Data",
        tableType: "xy",
        data: { columns: ["Title", "X", "Y1", "Y2"], rows },
      },
    },
    rootOrder: ["t1"],
    childOrder: {},
    activeNodeId: "t1",
  });
}

declare global {
  interface Window {
    __hlx: {
      makeText: (n: number) => string;
      parse: (text: string) => Promise<{ rows: number; progressCalls: number; lastCell: string | null }>;
      parseSyncRows: (text: string) => number;
    };
  }
}

window.__hlx = {
  makeText,
  parseSyncRows: (text: string) => {
    const r = parseProjectText(text);
    if ("error" in r) throw new Error(r.error);
    return r.project.nodes.t1.data!.rows.length;
  },
  parse: async (text: string) => {
    let progressCalls = 0;
    setOpeningStatus("Opening big.hlx…");
    try {
      const r = await parseProjectTextAsync(text, undefined, {
        onProgress: (f) => {
          progressCalls++;
          setOpeningStatus(`Opening big.hlx… ${Math.round(f * 100)}%`);
        },
      });
      if ("error" in r) throw new Error(r.error);
      const rows = r.project.nodes.t1.data!.rows;
      return { rows: rows.length, progressCalls, lastCell: rows[rows.length - 1]?.[2] ?? null };
    } finally {
      setOpeningStatus(null);
    }
  },
};

function Harness() {
  const status = React.useSyncExternalStore(subscribeOpeningStatus, getOpeningStatus, getOpeningStatus);
  return <div data-testid="opening-status">{status ?? ""}</div>;
}

createRoot(document.getElementById("root")!).render(<Harness />);
