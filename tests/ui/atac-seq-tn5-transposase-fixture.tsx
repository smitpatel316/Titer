import { useState } from "react"; import { createRoot } from "react-dom/client"; import { AtacSeqTn5TransposaseDialog } from "../../src/components/atac-seq-tn5-transposase-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><AtacSeqTn5TransposaseDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
