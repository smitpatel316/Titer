import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { TableData } from "../../src/store/types";
import { MvRolePicker } from "../../src/views/analyses/wizards/mv-role-picker";

const DATA: TableData = {
  columns: ["Title", "Response", "Group", "Dose", "Time", "Event", "BadEvent"],
  rows: [
    ["1", "10", "Ctrl", "1", "5", "1", "yes"],
    ["2", "14", "Ctrl", "1", "8", "0", "no"],
    ["3", "42", "Drug", "10", "12", "1", "yes"],
  ],
};

function Fixture() {
  const [adapted, setAdapted] = useState("none");
  return (
    <main>
      <h1>MV Role Picker</h1>
      <MvRolePicker
        data={DATA}
        initialRoles={{ response: "Response", group: "Group", x: "Dose", y: "Response", time: "Time", event: "Event" }}
        onAdapted={({ mode, table }) => setAdapted(`${mode}:${table.columns.join(",")}`)}
      />
      <p id="adapted">{adapted}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
