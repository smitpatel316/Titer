import {
  computeQpcrDdct,
  registerQpcrDdctPlugin,
} from "../../src/plugins/examples/qpcr-ddct";
import {
  computeElisaPlateQc,
  registerElisaQcPlugin,
} from "../../src/plugins/examples/elisa-4pl-qc";

const qReg = registerQpcrDdctPlugin();
const eReg = registerElisaQcPlugin();
const qRes = computeQpcrDdct({
  targetCtrl: [25],
  refCtrl: [20],
  targetTreat: [23],
  refTreat: [20],
});
const eRes = computeElisaPlateQc({
  positiveControls: [98, 102],
  negativeControls: [9, 11],
  ddof: 0,
});

document.getElementById("result")!.textContent = JSON.stringify({
  qEnabled: !("errors" in qReg) && qReg.record.status === "enabled",
  eEnabled: !("errors" in eReg) && eReg.record.status === "enabled",
  foldChange: "error" in qRes ? null : qRes.foldChange,
  zPrime: "error" in eRes ? null : eRes.zPrime,
  verdict: "error" in eRes ? null : eRes.verdict,
});
