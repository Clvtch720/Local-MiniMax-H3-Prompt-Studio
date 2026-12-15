# MiniMax H3 Prompt Studio v0.8

A local-first prompt workspace for planning and writing structured MiniMax H3 video prompts. Prompt writing and reference-image analysis run through Ollama on your own computer; this project does not call a cloud LLM API.

## v0.5 workspace additions

- Browser autosave for the current text/settings draft.
- Saved project snapshots, open saved projects, JSON import, and JSON export.
- Editable scene summary and style-opening sections.
- Editable chronological shot timeline with add/remove controls.
- Separate global audio mode, environmental sound/effects, and music direction.
- The local prompt-generation request now includes these authored sections, rather than asking the model to invent a generic timeline.

## Requirements

- Windows 10/11 64-bit (or another supported Node.js platform)
- Node.js 20 or newer
- Ollama installed and running: https://ollama.com/download
- A local text model and a local vision model. Example defaults:

```powershell
ollama pull qwen2.5:7b
ollama pull qwen2.5vl:3b
```

The text model and vision model are configurable in the Local AI Engine panel. On an 8 GB GPU, performance depends on quantization, context size, RAM, and Ollama offloading. If the 7B text model is too slow or runs out of memory, choose a smaller installed text model.

## Run

1. Extract this ZIP.
2. Open PowerShell in the extracted `minimax-h3-prompt-studio` folder.
3. Install dependencies:

```powershell
npm install
```

4. Start the frontend and local API:

```powershell
npm run dev
```

5. Open http://localhost:5173.

The local API listens on `127.0.0.1:3001` and connects to Ollama at `http://127.0.0.1:11434` by default.

## Saved data and image privacy

- The current text/settings draft and saved project snapshots are stored in this browser's localStorage.
- Use Export to create a portable JSON copy; Import restores that JSON into the editor.
- Uploaded image files are analyzed by the local Ollama vision model during generation. Image binaries are not included in browser autosave or JSON project exports. Re-add images after reloading or importing a project.
- The project does not upload prompt content or images to a cloud AI provider. The app uses local network requests to its own backend and Ollama.

## Current limits

- This is a prompt-writing workspace, not a MiniMax video renderer. It does not submit jobs to a hosted MiniMax service.
- Local usage has no per-prompt cloud API charge, but is still limited by your hardware, memory, time, electricity, and model licenses/terms.
- Picture tokens are assigned from a monotonic upload sequence across the start image, reference images, and final image. Removing an image does not renumber other images in the active upload session; a fresh browser session or re-upload assigns new tokens.
- The generated prompt is model output. Review the timeline and reference mapping before using it.

## Build

```powershell
npm run build
```

## Git

```powershell
git init
git add .
git commit -m "MiniMax H3 Prompt Studio v0.8"
```


## v0.6 — Reference Intelligence

- Assign a specific control role to each reference image (identity, wardrobe, environment layout, prop design, lighting, composition, or general reference).
- Add per-image relationship notes so the local vision and text models know exactly what each image governs.
- Toggle environment architecture/layout locking and character identity/wardrobe locking.
- Define prop ownership and continuity rules (who carries, holds, receives, or uses each object).
- Picture tokens are assigned from a monotonic upload sequence and do not renumber when another image is removed during the current project session.
- All reference analysis and prompt writing remain local through Ollama.

**Image persistence note:** Uploaded image files are still not embedded in browser autosave or JSON project exports. Re-add them after reloading or importing a project. Token stability applies to the active upload session; a fresh session assigns new tokens.


## v0.7 — Character & Scene Relationship Builder

- Create named character records and link each one to an uploaded identity reference token.
- Define each character's story role and identity/wardrobe continuity requirements.
- Create prop records with an explicit owner/handler, optional prop reference token, and handling rules.
- Add per-shot scene and continuity assignments alongside the chronological action timeline.
- These structured maps are included in local prompt-generation requests and project autosave/export.
- All inference remains local through Ollama.

**Reminder:** image binaries are not included in autosave or JSON exports. After reopening a project, re-add the images and reselect their reference tokens in the character/prop maps.


## v0.8 — Advanced Shot Director

- Direct each timeline shot with an explicit camera angle, framing/shot size, and camera movement.
- Specify screen direction and the 180-degree axis to reduce accidental left/right reversals between shots.
- Describe character blocking, entrances/exits, spacing, gaze, and movement paths per shot.
- Choose a transition for each shot boundary.
- Add optional exact dialogue and timing notes; the model is instructed not to invent dialogue.
- Shot direction fields are saved in browser autosave and JSON project snapshots and are passed to the local Ollama text model.

**Direction reminder:** Camera and transition labels are prompt-writing guidance, not guaranteed renderer controls. Review generated shot timing and continuity before using the prompt.


## v0.9 — Continuity & Prompt Quality Inspector

Adds a local, rule-based pre-generation inspector for invalid shot ranges, shots exceeding the selected duration, uncovered timing gaps, overlapping shots, non-chronological shot order, likely left/right screen-direction reversals, continuous-take camera changes, missing character/prop assignments, and unavailable reference tokens. Findings are sent with the generation request so the local prompt model can account for them without silently changing the user's story or timing. The inspector is advisory and cannot guarantee how a video model will render the prompt.
