import { useState } from "react"; import { createRoot } from "react-dom/client"; import { BaumgartnerWeissSchindlerPanel } from "../../src/components/baumgartner-weiss-schindler-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><BaumgartnerWeissSchindlerPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
