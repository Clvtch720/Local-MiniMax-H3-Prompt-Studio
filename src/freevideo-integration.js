export function validateFreeVideoBaseUrl(value) {
  let url;
  try { url = new URL(String(value || "http://127.0.0.1:8188")); }
  catch { throw new Error("Enter a valid local ComfyUI URL, such as http://127.0.0.1:8188."); }
  const host = url.hostname.toLowerCase();
  if (!( ["127.0.0.1", "localhost", "::1"].includes(host))) throw new Error("For safety, this connector only accepts a ComfyUI service running on this computer (localhost / 127.0.0.1).");
  if (!( ["http:", "https:"].includes(url.protocol))) throw new Error("The ComfyUI URL must use HTTP or HTTPS.");
  return url.origin;
}

// FreeVideo's visual workflow uses a FreeVideoGenerate node with a `text` widget.
// API-format exports become an object keyed by node ID; regular UI exports use nodes[].
export function inspectFreeVideoWorkflow(workflow) {
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow)) throw new Error("Load a FreeVideo workflow JSON object first.");
  if (Array.isArray(workflow.nodes)) {
    const nodes = workflow.nodes.filter(node => node && (node.type === "FreeVideoGenerate" || node.properties?.['Node name for S&R'] === "FreeVideoGenerate"));
    if (!nodes.length) throw new Error("This workflow does not contain a FreeVideoGenerate node.");
    const node = nodes.find(item => Array.isArray(item.inputs) && item.inputs.some(input => input.name === "text")) || nodes[0];
    return { format: "ui", canSubmit: false, nodeId: String(node.id), inputName: "text", nodeType: "FreeVideoGenerate", message: "FreeVideo node detected. This is a visual/UI workflow; export it again using ComfyUI's API-format export before submitting jobs." };
  }
  const entries = Object.entries(workflow);
  const candidates = entries.filter(([, node]) => node && typeof node === "object" && node.class_type === "FreeVideoGenerate" && node.inputs && typeof node.inputs === "object");
  if (!candidates.length) throw new Error("No FreeVideoGenerate node with a text input was found. Load the API-format export of your FreeVideo workflow.");
  const preferred = candidates.find(([, node]) => node.class_type === "FreeVideoGenerate") || candidates[0];
  if (!("text" in preferred[1].inputs)) throw new Error(`FreeVideoGenerate node ${preferred[0]} has no text input in this API workflow.`);
  return { format: "api", canSubmit: true, nodeId: String(preferred[0]), inputName: "text", nodeType: preferred[1].class_type || "unknown", message: `Detected FreeVideoGenerate node ${preferred[0]} and its text input.` };
}

export function injectPromptIntoApiWorkflow(workflow, nodeId, inputName, promptText) {
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow) || Array.isArray(workflow.nodes)) throw new Error("Load a ComfyUI API-format workflow JSON object first, not the visual workflow export.");
  const node = workflow[String(nodeId)];
  if (!node || typeof node !== "object" || !node.inputs || typeof node.inputs !== "object") throw new Error(`Node ${nodeId} was not found in the API workflow or has no inputs.`);
  if (!(inputName in node.inputs)) throw new Error(`Input '${inputName}' was not found on node ${nodeId}. Check the workflow's API-format JSON.`);
  if (node.class_type !== "FreeVideoGenerate") throw new Error(`Node ${nodeId} is ${node.class_type || "an unknown node"}, not FreeVideoGenerate. Select the FreeVideo generation node. `);
  if (inputName !== "text") throw new Error("For FreeVideoGenerate, only the text input is replaced; other generation settings and references are preserved.");
  const copy = structuredClone(workflow);
  copy[String(nodeId)].inputs[inputName] = String(promptText || "");
  return copy;
}
