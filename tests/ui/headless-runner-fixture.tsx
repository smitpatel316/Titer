import { runHeadlessWorkflow } from "../../src/lib/headless-runner";
import { serializeProjectFile } from "../../src/lib/project-file";

const projectJson = serializeProjectFile({
  activeNodeId: "t1",
  rootOrder: ["t1"],
  childOrder: { t1: [] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Assay",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "Ctrl", "Drug"], rows: [["1", "10", "20"]] },
    },
  },
});

const res = runHeadlessWorkflow({
  projectJson,
  dataCsv: "Title,Ctrl,Drug\n1,11,22\n2,13,26\n",
  scriptText: 'GoTo D 1\nDuplicateDataTable\nSetProjectName "Browser Batch"\n',
});

document.getElementById("result")!.textContent = JSON.stringify({
  ok: res.ok,
  tables: res.ok ? res.summary.tables : 0,
  heading: res.ok ? res.reportMarkdown.split("\n")[0] : "",
});
