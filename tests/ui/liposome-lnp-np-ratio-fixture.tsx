import { useState } from "react"; import { createRoot } from "react-dom/client"; import { LiposomeLnpNpRatioDialog } from "../../src/components/liposome-lnp-np-ratio-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><LiposomeLnpNpRatioDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
