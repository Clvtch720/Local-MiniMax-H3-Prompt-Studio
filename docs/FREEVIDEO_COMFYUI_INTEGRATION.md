# FreeVideo / MiniMax H3 integration (v2.24.0)

This integration targets the local open-source FlashML-org FreeVideo project installed as a ComfyUI plugin. FreeVideo is not treated as a hosted HTTP generation API. The studio talks to the local ComfyUI HTTP API, which is the supported queue/history interface for ComfyUI workflows.

## Requirements

- FreeVideo installed and launched in the same Windows environment as the Prompt Studio, or otherwise reachable from the Prompt Studio server on loopback.
- The FreeVideo ComfyUI workspace / workflow configured and working in ComfyUI first.
- A workflow exported in **API format** from ComfyUI.

Default ComfyUI address is `http://127.0.0.1:8188`. Change it in the studio only if your local ComfyUI server uses another loopback port.

## Setup

1. Open FreeVideo and launch its ComfyUI workspace.
2. Open the FreeVideo workflow that you have already tested manually.
3. In the ComfyUI frontend, choose **File → Export Workflow (API)**. This is different from the regular UI workflow save.
4. In MiniMax H3 Prompt Studio, run a generated-video audit and create a correction plan.
5. In the FreeVideo connector, set the local ComfyUI URL and load the API-format JSON.
6. Inspect the exported JSON to identify the node ID that receives the positive text prompt and its exact input key. Enter both in the connector. Do not assume the node ID or input key; they depend on the saved workflow and installed FreeVideo version.
7. Check the connection, then click **Generate this correction with FreeVideo** on a segment.
8. Refresh the job status. When completed, open the returned output file, inspect it, and edit it into your timeline yourself.

## What is sent / changed

The studio clones the imported API workflow and replaces only the selected node input with the segment replacement prompt. The rest of the workflow—including model nodes, sampling settings, reference inputs and output nodes—remains as saved in the imported JSON. Each segment is submitted as a separate ComfyUI prompt job.

The backend accepts loopback hosts only (`127.0.0.1`, `localhost`, `::1`) to avoid turning the local server into an arbitrary network proxy. It uses ComfyUI `/system_stats`, `/queue`, `/prompt`, `/history/{prompt_id}` endpoints. Returned output links point to the local ComfyUI `/view` endpoint.

## Important limits

- This connector does not synthesize a valid FreeVideo workflow from scratch. Use a known-good workflow exported from your own installation.
- Prompt node ID and input name are workflow-specific and must be selected by the user.
- The workflow's reference images, start/end frames, video/audio references, duration, aspect ratio, quality preset and other generation parameters are inherited unchanged. This connector changes only the selected prompt input.
- A timestamped correction prompt does not guarantee that FreeVideo can regenerate only that exact time range. The segment must be aligned and edited in a video editor.
- The app does not automatically splice clips, preserve seed across jobs, or prove character continuity. Review each result and run the sampled-frame audit again.
- This is a local integration; no FreeVideo cloud API or cloud account is required for the FlashML-org project.

## Troubleshooting

- **Connection refused:** launch FreeVideo / ComfyUI and confirm the port shown in the browser address bar.
- **Workflow node not found:** use the API-format JSON and copy the key from the top-level node object.
- **Input key not found:** inspect that node's `inputs` object. It may be named `text`, `prompt`, or something else depending on the node.
- **Unknown node / node validation error:** reopen the same FreeVideo workflow in ComfyUI, ensure all custom nodes and models load, then export a fresh API workflow.
- **No output after completion:** inspect the ComfyUI queue/history and the workflow's output/save node configuration.
