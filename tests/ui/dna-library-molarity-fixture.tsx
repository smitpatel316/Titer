import { useState } from "react"; import { createRoot } from "react-dom/client"; import { DnaLibraryMolarityPanel } from "../../src/components/dna-library-molarity-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><DnaLibraryMolarityPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
