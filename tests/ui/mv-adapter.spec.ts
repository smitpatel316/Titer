import { expect, test } from "./fixtures";
import {
  adaptMvToColumnTable,
  adaptMvToGroupedTable,
  adaptMvToSurvivalTable,
  adaptMvToXyTable,
} from "../../src/stats/multiple/mv-adapter";
import type { TableData } from "../../src/store/types";

test("all 4 MV adapters run cleanly in browser runtime", async () => {
  const mv: TableData = {
    columns: ["Title", "Group", "Time", "Y", "Event"],
    rows: [
      ["1", "A", "1", "10", "0"],
      ["2", "B", "2", "20", "1"],
    ],
  };
  const col = adaptMvToColumnTable(mv, { response: "Y", group: "Group" });
  const grp = adaptMvToGroupedTable(mv, { response: "Y", rowFactor: "Time", colFactor: "Group" });
  const xy = adaptMvToXyTable(mv, { x: "Time", y: "Y", seriesBy: "Group" });
  const surv = adaptMvToSurvivalTable(mv, { time: "Time", event: "Event", group: "Group" });
  expect("error" in col).toBe(false);
  expect("error" in grp).toBe(false);
  expect("error" in xy).toBe(false);
  expect("error" in surv).toBe(false);
});
