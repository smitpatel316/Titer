import { useState } from "react"; import { createRoot } from "react-dom/client"; import { SirnaKnockdownTransfectDialog } from "../../src/components/sirna-knockdown-transfect-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><SirnaKnockdownTransfectDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
