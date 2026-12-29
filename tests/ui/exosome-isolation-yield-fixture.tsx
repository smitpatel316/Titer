import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ExosomeIsolationYieldDialog } from "../../src/components/exosome-isolation-yield-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ExosomeIsolationYieldDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
