export function validateFreeVideoBaseUrl(value) {
  let url;
  try { url = new URL(String(value || "http://127.0.0.1:8188")); }
  catch { throw new Error("Enter a valid local ComfyUI URL, such as http://127.0.0.1:8188."); }
  const host = url.hostname.toLowerCase();
  if (!(["127.0.0.1", "localhost", "::1"].includes(host))) throw new Error("For safety, this connector only accepts a ComfyUI service running on this computer (localhost / 127.0.0.1).");
  if (!(["http:", "https:"].includes(url.protocol))) throw new Error("The ComfyUI URL must use HTTP or HTTPS.");
  return url.origin;
}

export function injectPromptIntoApiWorkflow(workflow, nodeId, inputName, promptText) {
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow)) throw new Error("Load a ComfyUI API-format workflow JSON object first.");
  const node = workflow[String(nodeId)];
  if (!node || typeof node !== "object" || !node.inputs || typeof node.inputs !== "object") throw new Error(`Node ${nodeId} was not found in the API workflow or has no inputs.`);
  if (!(inputName in node.inputs)) throw new Error(`Input '${inputName}' was not found on node ${nodeId}. Check the workflow's API-format JSON.`);
  const copy = structuredClone(workflow);
  copy[String(nodeId)].inputs[inputName] = String(promptText || "");
  return copy;
}
