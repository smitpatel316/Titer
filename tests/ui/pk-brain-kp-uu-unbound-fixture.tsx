import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PkBrainKpUuUnboundDialog } from "../../src/components/pk-brain-kp-uu-unbound-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PkBrainKpUuUnboundDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
