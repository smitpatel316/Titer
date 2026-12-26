import { useState } from "react";
import { createRoot } from "react-dom/client";
import { RedactedDiagDialog } from "../../src/components/redacted-diag-dialog";
import type { ProjectNode } from "../../src/store/types";

const SECRET_CELL = "PRIVATE_VALUE_42";
const SECRET_EMAIL = "scientist@example.org";
const SECRET_PATH = "/Users/example/private/study.hlx";

const INPUT = {
  generatedAt: "2026-12-26T00:00:00.000Z",
  platform: "darwin",
  arch: "arm64",
  errorLog: [`Could not load ${SECRET_PATH} for ${SECRET_EMAIL}`],
  project: {
    filePath: SECRET_PATH,
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Private Study",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "Val"], rows: [["1", SECRET_CELL]] },
      } as unknown as ProjectNode,
    },
  },
};

function Fixture() {
  const [downloaded, setDownloaded] = useState("none");
  return (
    <main>
      <RedactedDiagDialog
        open
        onClose={() => undefined}
        input={INPUT}
        forbiddenTokens={[SECRET_CELL, SECRET_EMAIL, SECRET_PATH, "Private Study"]}
        onDownloadBundle={(filename, json) =>
          setDownloaded(`${filename}:${json.includes("errorLog")}:${!json.includes(SECRET_CELL)}`)
        }
      />
      <p id="downloaded">{downloaded}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
