import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ClsiEp17LobLodPanel } from "../../src/components/clsi-ep17-lob-lod-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <ClsiEp17LobLodPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
