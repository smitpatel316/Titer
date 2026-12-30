import { useState } from "react"; import { createRoot } from "react-dom/client"; import { TacrolimusTroughPkDialog } from "../../src/components/tacrolimus-trough-pk-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><TacrolimusTroughPkDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
