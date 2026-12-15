# MiniMax H3 Prompt Studio — Local Vision AI v0.4

A local-first React + Vite prompt writer connected to Ollama through a local Express API. This version adds real local image understanding: uploaded images are resized in the browser, sent only to your local Ollama service, analyzed by a vision model, and then used as grounded context for prompt writing.

## What's new in v0.4
- Local vision analysis of start frame, final frame, characters, environments, props, and other references.
- Stable `<Picture1>`, `<Picture2>`, ... IDs follow the order in which images were first uploaded across all image slots.
- Each image description is associated with its exact Picture ID and role.
- Vision analysis runs sequentially; the vision model is asked to unload after each image so the text model can run afterward. This helps reduce VRAM pressure on 8 GB GPUs, though it does not guarantee all models will fit or run quickly.
- Images are resized locally to a maximum 1280-pixel long edge before being sent to the local API.
- Shows the image-analysis descriptions used to generate the prompt.

## Windows setup
1. Install Node.js 20+.
2. Install/update Ollama: https://ollama.com/download
3. Open PowerShell or CMD and download the recommended models:

```bash
ollama pull qwen2.5:7b
ollama pull qwen2.5vl:3b
```

`qwen2.5vl:3b` is a vision-language model with image input. Its Ollama library listing reports a 3.2 GB model download and requires Ollama 0.7.0 or later. See [Ollama qwen2.5vl](https://ollama.com/library/qwen2.5vl) and [the 3B model tag](https://ollama.com/library/qwen2.5vl:3b).

4. Open a terminal in this project folder and run:

```bash
npm install
npm run dev
```

5. Open http://localhost:5173. The Local AI Engine panel should show whether Ollama is connected.
6. Keep the text model field as `qwen2.5:7b` and vision model field as `qwen2.5vl:3b`, unless you have installed different compatible models.

## Hardware note for your 8 GB RTX 5060
Start with the 3B vision model. The model file size is not the same as runtime VRAM use; image resolution, context, Ollama overhead, and the text model also affect memory. This app processes images one at a time and asks Ollama to release the vision model before text generation. If you get out-of-memory errors or very slow generation, try a smaller text model such as `qwen2.5:3b`, close other GPU-heavy applications, and check `ollama ps` to see model placement.

## Privacy and local-use behavior
- Browser-side resizing happens on your computer.
- The app sends image bytes to `127.0.0.1:3001`; the local server forwards them to `127.0.0.1:11434` (Ollama).
- No external cloud LLM API is used by this app. Do not expose the local server port to the public internet.
- There is no app-imposed per-prompt cloud quota or per-prompt API fee. Practical usage is limited by your hardware, electricity, storage, model license/terms, and generation speed; “unlimited” does not mean infinite compute.

## Current scope
This app writes MiniMax H3 prompts; it does not generate videos or call MiniMax's video-generation service. The website you supplied is used as a workflow/UI reference. This version has not yet implemented all of its saved-prompt, import/export, task-relationship, builder-draft, and global-audio controls; those are planned as subsequent feature work.

## Architecture
- React/Vite frontend: `src/`
- Express local API: `server/index.js`
- Ollama endpoint: `http://127.0.0.1:11434`
- Local API: `http://127.0.0.1:3001`

## Git
```bash
git init
git add .
git commit -m "Add local vision analysis to MiniMax prompt studio"
```
