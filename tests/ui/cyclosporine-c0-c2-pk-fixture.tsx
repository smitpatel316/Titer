import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CyclosporineC0C2PkDialog } from "../../src/components/cyclosporine-c0-c2-pk-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CyclosporineC0C2PkDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
