import { useState } from "react"; import { createRoot } from "react-dom/client"; import { FilterIntegrityTestDialog } from "../../src/components/filter-integrity-test-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><FilterIntegrityTestDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
