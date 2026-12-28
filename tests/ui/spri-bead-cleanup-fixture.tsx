import { useState } from "react"; import { createRoot } from "react-dom/client"; import { SpriBeadCleanupDialog } from "../../src/components/spri-bead-cleanup-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><SpriBeadCleanupDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
