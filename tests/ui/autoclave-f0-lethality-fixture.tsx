import { useState } from "react"; import { createRoot } from "react-dom/client"; import { AutoclaveF0LethalityDialog } from "../../src/components/autoclave-f0-lethality-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><AutoclaveF0LethalityDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
