import { useState } from "react"; import { createRoot } from "react-dom/client"; import { YeastTetradDissectionDialog } from "../../src/components/yeast-tetrad-dissection-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><YeastTetradDissectionDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
