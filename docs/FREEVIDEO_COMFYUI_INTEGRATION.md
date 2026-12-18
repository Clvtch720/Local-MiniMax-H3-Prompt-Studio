# FreeVideo / MiniMax H3 integration (v2.25.0)

This connector targets the local open-source FlashML-org FreeVideo project. FreeVideo runs MiniMax H3 locally as a ComfyUI plugin and provides both a dedicated Create workspace and a node editor. The screenshots supplied for this project show the native `FreeVideo - Media` and `FreeVideo - Generate & Preview` nodes.

Repository: https://github.com/FlashML-org/FreeVideo

## Native workflow mapping

The repository's example visual workflow identifies the generation node as `FreeVideoGenerate`, with a string widget/input named `text`. The media node is `FreeVideoMedia`. The connector uses that native mapping:

- `FreeVideoGenerate.text`: the only input replaced with a correction prompt.
- `FreeVideoGenerate.width`, `height`, `seconds`, `seed`, and other generation controls: preserved.
- `FreeVideoGenerate.first`, `last`, `references`, `loras`, `conditioning`, and `media`: preserved as saved in the workflow.
- `FreeVideoMedia` assets and connected references: preserved.

The connector auto-detects the node ID and `text` input from the API-format workflow. It also recognizes a visual workflow export, but does not submit it because ComfyUI's queue endpoint expects API-format prompt JSON, not the canvas workflow representation.

## Requirements

- FreeVideo installed and launched in the same Windows environment as Prompt Studio, or otherwise reachable by the Prompt Studio server on loopback.
- A known-good FreeVideo workflow already configured and working.
- ComfyUI API-format workflow JSON exported from the node editor.

Default local address: `http://127.0.0.1:8188`. FreeVideo may use another port if 8188 is occupied; use the address shown in your browser.

## Setup

1. Open FreeVideo and launch its ComfyUI workspace.
2. Open the workflow you have already tested manually.
3. In the ComfyUI node editor, choose **File → Export Workflow (API)** (wording may vary by frontend version). Do not use the ordinary visual workflow export for queue submission.
4. In Prompt Studio, create a video correction plan.
5. Load the API-format JSON in the FreeVideo connector.
6. The connector should automatically detect `FreeVideoGenerate` and its `text` input. Confirm the displayed node mapping.
7. Check the local connection and submit one correction segment as a test.
8. Refresh the job status. When complete, open the returned output and review it before using it.

## What is changed

The server clones the imported API workflow and replaces only `FreeVideoGenerate.text`. It leaves width, height, duration, seed, first/last frames, references, LoRAs, media inputs, and all other workflow nodes untouched. Each correction segment is submitted as a separate ComfyUI job.

The connector accepts loopback hosts only (`127.0.0.1`, `localhost`, `::1`) and uses the ComfyUI `/system_stats`, `/queue`, `/prompt`, `/history/{prompt_id}`, and `/view` endpoints. It does not use a hosted FreeVideo API.

## Important limits

- The connector does not synthesize a workflow from scratch. Use a workflow that already runs successfully in your FreeVideo installation.
- A visual workflow JSON can be inspected to detect the native node, but must be re-exported in API format before submission.
- A timestamped correction prompt does not guarantee FreeVideo can render only that exact source-video interval. Generated clips still need manual timeline editing.
- The connector does not automatically splice clips, preserve temporal context outside the prompt, or certify character continuity. Review each output and run the sampled-frame audit again.
- A correction prompt replaces the full `text` prompt on the generation node for that job. It does not append to the existing prompt. Save a copy of the original workflow if you want to preserve it separately.

## Troubleshooting

- **Connection refused:** launch FreeVideo / ComfyUI and confirm the port shown in the browser address bar.
- **Visual workflow detected:** export again using the API-format option.
- **FreeVideoGenerate not detected:** confirm the workflow contains the native FreeVideo Generate & Preview node and export a fresh API workflow.
- **Node validation error:** reopen the workflow in FreeVideo, confirm all custom nodes and models load, then export a fresh API workflow.
- **No output after completion:** inspect the ComfyUI queue/history and ensure the workflow output node is configured to save a video.


## Project continuity checkpoints (v2.26.0)
The Prompt Studio can capture a checkpoint from a loaded API-format workflow and its detected `FreeVideoGenerate` node. A checkpoint stores the generation node inputs except `text`, plus character/prop maps, Story Bible, approved master prompt, and reference metadata. Comparing a checkpoint with the current workflow reports changed generation settings; prompt text is deliberately excluded because each corrected segment needs a different prompt.

Continuity packs are portable JSON records, not runnable workflows. They do not embed reference image bytes or generated videos. Use the full project JSON export when image assets must travel with the project.
