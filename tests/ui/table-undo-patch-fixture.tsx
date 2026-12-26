import { buildColumnarTable, columnarCellText } from "../../src/lib/columnar-table";
import {
  applyCellEditsImmutable,
  applyTableEditPatch,
  invertTableEditPatch,
} from "../../src/lib/table-undo-patch";

const base = {
  columns: ["Title", "A", "B"],
  rows: [
    ["1", "10", "20"],
    ["2", "30", "40"],
  ],
};
const cache = buildColumnarTable(base);
const edited = applyCellEditsImmutable(
  base,
  [
    { row: 0, col: 1, value: "99" },
    { row: 0, col: 1, value: "123" },
  ],
  cache,
);
const undone = applyTableEditPatch(edited.data, invertTableEditPatch(edited.patch), edited.cache);
const redone = applyTableEditPatch(undone.data, edited.patch, undone.cache);

document.getElementById("result")!.textContent = JSON.stringify({
  sharedRow1: edited.data.rows[1] === base.rows[1],
  afterVal: columnarCellText(edited.cache!, 0, 1),
  undoneVal: columnarCellText(undone.cache!, 0, 1),
  redoneVal: columnarCellText(redone.cache!, 0, 1),
});
