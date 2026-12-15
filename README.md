# MiniMax H3 Prompt Studio — Starter v0.1

A React + Vite starter for a video-prompt writing interface.

## Requirements
- Node.js 20+ recommended
- npm

## Run locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite (usually http://localhost:5173).

## Build
```bash
npm run build
npm run preview
```

## Included
- Scenario text input
- Duration, aspect ratio, resolution, and visual style settings
- Optional start image and final image
- Categorized reference uploads (characters, environments, props, other)
- Automatically assigned sequential `<Picture1>`, `<Picture2>`, ... IDs
- Camera and motion direction settings
- Character/environment consistency toggles
- Optional timeline and negative instructions
- Local prompt generation and copy button

## Important implementation notes
- This is a front-end starter. It does not call MiniMax or an LLM API and does not generate video.
- The generated timeline is a simple template, not semantic scene understanding. Connect an LLM backend for intelligent action breakdown and prompt refinement.
- Image IDs are recalculated in this starter using the order: Start image, reference images in their upload order, Final image. If you need strict chronological upload order across every slot, store a single global upload sequence and derive the role from each item.
- The `<Picture1>` token format follows the format requested for this project. Verify the exact syntax and image-role behavior against the specific MiniMax H3 interface/API version you intend to target before production.
- Browser object URLs are temporary previews. Persist files only if/when a backend or storage layer is added.

## Suggested next phase
1. Add an LLM API endpoint (keep API keys on the server, never in browser code).
2. Send scenario, settings, reference IDs, roles, and image descriptions to the model.
3. Validate that every `<PictureN>` referenced by the prompt exists in the current upload set.
4. Add prompt versions/history and editable timeline beats.
5. Add provider-specific prompt presets once the target MiniMax H3 workflow is confirmed.

## Git setup
The project includes a `.gitignore` for dependencies, build output, local environment files, logs, editor files, and caches. `.env.example` documents future server-side LLM settings without containing secrets.

To initialize Git:
```bash
git init
git add .
git commit -m "Initial MiniMax H3 Prompt Studio"
```
