import { useState } from "react"; import { createRoot } from "react-dom/client"; import { BenzoEquivDialog } from "../../src/components/benzo-equiv-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><BenzoEquivDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
