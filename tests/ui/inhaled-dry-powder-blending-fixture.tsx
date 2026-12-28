import { useState } from "react"; import { createRoot } from "react-dom/client"; import { InhaledDryPowderBlendingDialog } from "../../src/components/inhaled-dry-powder-blending-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><InhaledDryPowderBlendingDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
