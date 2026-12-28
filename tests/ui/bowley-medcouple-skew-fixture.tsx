import { useState } from "react"; import { createRoot } from "react-dom/client"; import { BowleyMedcoupleSkewPanel } from "../../src/components/bowley-medcouple-skew-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><BowleyMedcoupleSkewPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
