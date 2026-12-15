# MiniMax H3 Prompt Studio — Local AI v0.3

Local-first React + Vite prompt writer connected to Ollama through a small local Express API.

## Included
- Local LLM prompt generation using Ollama; no cloud LLM API key or per-prompt cloud fee.
- Scenario, duration, aspect ratio, resolution, style, camera, and motion settings.
- Optional start/final image and categorized reference images.
- Sequential `<Picture1>`, `<Picture2>`, ... reference tokens.
- Continuity options, chronological timeline instructions, and negative instructions.

## Windows setup
1. Install Node.js 20+.
2. Install Ollama for Windows: https://ollama.com/download
3. In PowerShell or CMD, download a local model:

```bash
ollama pull qwen2.5:7b
```

4. Open a terminal in this project folder and run:

```bash
npm install
npm run dev
```

5. Open http://localhost:5173. The Local AI Engine panel should show whether Ollama is connected. The default model is `qwen2.5:7b`; enter another installed Ollama model name if preferred.

## Local/unlimited clarification
Prompt writing runs on your own computer. There is no app-imposed per-prompt cloud quota or cloud API charge. Practical usage is still limited by available RAM/VRAM, compute speed, storage, electricity, and model license/terms.

**Important current limitation:** image files are previewed locally, but only their IDs, categories, and filenames are sent to the text model. The model does not inspect image pixels yet. The generated prompt references the pictures for the downstream video workflow.

This app writes prompts; it does not generate video or call MiniMax's video-generation service.

## Architecture
- React/Vite frontend: `src/`
- Express local API: `server/index.js`
- Ollama local inference endpoint: `http://127.0.0.1:11434`
- Local API: `http://127.0.0.1:3001`

## Git
```bash
git init
git add .
git commit -m "Add local Ollama prompt generation"
```

Keep API keys out of source code. This starter does not need a cloud API key.
