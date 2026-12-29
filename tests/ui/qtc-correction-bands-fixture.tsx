import { useState } from "react"; import { createRoot } from "react-dom/client"; import { QtcBandsDialog } from "../../src/components/qtc-bands-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><QtcBandsDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
