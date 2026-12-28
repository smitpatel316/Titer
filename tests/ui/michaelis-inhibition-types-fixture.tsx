import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MichaelisInhibitionTypesDialog } from "../../src/components/michaelis-inhibition-types-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><MichaelisInhibitionTypesDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
