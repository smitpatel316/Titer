import {
  buildRoCrateArchive,
  inspectRoCrateArchive,
  RO_CRATE_CONTEXT,
} from "../../src/lib/ro-crate";
import type { ProjectNode } from "../../src/store/types";

void (async () => {
  const project = {
    filePath: "demo.hlx",
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "ELISA Plate",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A", "B"], rows: [["1", "2.1", "4.2"]] },
      } as unknown as ProjectNode,
    },
  };

  const archive = await buildRoCrateArchive(project, {
    title: "Browser Test Crate",
    generatedAt: "2026-12-25T00:00:00Z",
  });
  const inspected = await inspectRoCrateArchive(archive.bytes);
  document.getElementById("result")!.textContent = JSON.stringify({
    contextMatches: archive.manifest["@context"] === RO_CRATE_CONTEXT,
    byteLength: archive.bytes.byteLength,
    inspected,
  });
})();
