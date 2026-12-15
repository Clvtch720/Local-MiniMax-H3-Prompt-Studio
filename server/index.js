import express from "express";

const app = express();
const PORT = Number(process.env.PORT || 3001);
const OLLAMA_URL = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const DEFAULT_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:7b";

app.use(express.json({ limit: "2mb" }));

app.get("/api/health", async (_req, res) => {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}`);
    const data = await response.json();
    res.json({
      ok: true,
      provider: "ollama",
      models: (data.models || []).map((m) => m.name),
      defaultModel: DEFAULT_MODEL
    });
  } catch (error) {
    res.status(503).json({
      ok: false,
      provider: "ollama",
      error: `Cannot reach Ollama at ${OLLAMA_URL}. Start Ollama and try again.`
    });
  }
});

app.post("/api/generate", async (req, res) => {
  const {
    scenario, duration, aspect, resolution, style, camera, motion,
    startImageId, finalImageId, references = [],
    keepCharacters, keepEnvironment, includeTimeline, negative, model
  } = req.body || {};

  if (!scenario?.trim()) {
    return res.status(400).json({ error: "Please enter a scenario first." });
  }

  const selectedModel = String(model || DEFAULT_MODEL).trim();
  if (!selectedModel) return res.status(400).json({ error: "Choose a local Ollama model." });

  const referenceList = [
    ...(startImageId ? [{ id: startImageId, role: "START FRAME", instruction: "Use as the exact opening visual reference." }] : []),
    ...references.map((r) => ({ id: r.id, role: r.category || "REFERENCE", instruction: "Use for the corresponding visual details." })),
    ...(finalImageId ? [{ id: finalImageId, role: "FINAL FRAME", instruction: "Guide the video toward this final visual composition." }] : [])
  ];

  const system = `You are a professional AI video prompt writer. Your task is to transform a user's scenario and settings into a clear, detailed, production-ready prompt for MiniMax H3 video generation.

Rules:
- Preserve the user's story, characters, actions, and intended meaning. Do not add plot events that were not requested.
- Use the exact image reference tokens supplied, such as <Picture1>. Never invent, renumber, omit, or alter a supplied token.
- Explain each image token's role explicitly. Start frame and final frame roles must remain distinct.
- Describe visible actions in chronological order, with physically plausible movement and continuity.
- Specify camera framing/movement only where it helps the scene; do not overload the prompt with conflicting camera instructions.
- Keep character identity, clothing, props, environment layout, lighting, and screen direction consistent when requested.
- If timeline is enabled, allocate action beats across the requested total duration. The beats must add up to that duration.
- Include concise negative instructions only when enabled.
- Do not claim to know undocumented MiniMax parameters. Output only the finished prompt, with useful section headings.`;

  const user = {
    scenario,
    video_settings: { duration_seconds: duration, aspect_ratio: aspect, resolution_target: resolution, visual_style: style, camera_direction: camera, motion_direction: motion },
    image_references: referenceList,
    consistency: { preserve_character_consistency: !!keepCharacters, preserve_environment_consistency: !!keepEnvironment },
    include_chronological_timeline: !!includeTimeline,
    include_negative_instructions: !!negative,
    output_request: "Write one coherent MiniMax H3 video prompt. Reference uploaded images using their exact tokens."
  };

  try {
    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: selectedModel,
        stream: false,
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(user, null, 2) }
        ],
        options: { temperature: 0.7 }
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error || `Ollama request failed with HTTP ${response.status}.`
      });
    }

    const prompt = data.message?.content?.trim();
    if (!prompt) return res.status(502).json({ error: "The local model returned an empty response." });
    res.json({ prompt, model: selectedModel, provider: "ollama" });
  } catch (_error) {
    res.status(503).json({
      error: `Could not connect to Ollama at ${OLLAMA_URL}. Make sure Ollama is running and the selected model is installed.`
    });
  }
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`MiniMax Prompt Studio local API: http://127.0.0.1:${PORT}`);
  console.log(`Ollama endpoint: ${OLLAMA_URL}`);
});
