import express from "express";

const app = express();
const PORT = Number(process.env.PORT || 3001);
const OLLAMA_URL = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const DEFAULT_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:7b";
const DEFAULT_VISION_MODEL = process.env.OLLAMA_VISION_MODEL || "qwen2.5vl:3b";

app.use(express.json({ limit: "50mb" }));

async function ollamaChat({ model, messages, options, keep_alive }) {
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, stream: false, options, keep_alive })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Ollama request failed with HTTP ${response.status}.`);
  const content = data.message?.content?.trim();
  if (!content) throw new Error(`Model ${model} returned an empty response.`);
  return content;
}

app.get("/api/health", async (_req, res) => {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}`);
    const data = await response.json();
    res.json({
      ok: true,
      provider: "ollama",
      models: (data.models || []).map((m) => m.name),
      defaultModel: DEFAULT_MODEL,
      defaultVisionModel: DEFAULT_VISION_MODEL
    });
  } catch {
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
    startImageId, finalImageId, references = [], images = [],
    keepCharacters, keepEnvironment, includeTimeline, negative, model,
    visionModel, timeline = [], summaryText = "", styleOpening = "", audioMode = "", soundscape = "", music = ""
  } = req.body || {};

  if (!scenario?.trim()) return res.status(400).json({ error: "Please enter a scenario first." });
  if (!Array.isArray(images) || images.length > 12) {
    return res.status(400).json({ error: "Please use no more than 12 reference images per generation." });
  }

  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const selectedVisionModel = String(visionModel || DEFAULT_VISION_MODEL).trim();
  if (!selectedModel || !selectedVisionModel) {
    return res.status(400).json({ error: "Choose both a local text model and a local vision model." });
  }

  try {
    // Analyze each image separately and sequentially. keep_alive: 0 asks Ollama to
    // release the vision model after each request, helping 8 GB GPUs share memory.
    const imageDescriptions = [];
    for (const image of images) {
      if (!image?.base64 || !image?.id) continue;
      if (image.base64.length > 12_000_000) {
        throw new Error(`${image.name || image.id} is too large after local image resizing. Try a smaller image.`);
      }
      const roleLabel = image.role === "start" ? "opening/start frame" : image.role === "final" ? "ending/final frame" : `${image.category || "reference"} reference`;
      const description = await ollamaChat({
        model: selectedVisionModel,
        messages: [{
          role: "user",
          content: `Analyze this image for a MiniMax H3 video prompt. It is ${image.id}, used as a ${roleLabel}. Describe only visible facts: subject identity/appearance, clothing, pose, objects, architecture, spatial layout, lighting, colors, composition, camera angle, and distinctive details as relevant. Do not invent hidden details or events. Be concise but specific. Explain what must remain visually consistent.`,
          images: [image.base64]
        }],
        options: { temperature: 0.2 },
        keep_alive: 0
      });
      imageDescriptions.push({ id: image.id, name: image.name || image.id, category: image.category, role: image.role, description });
    }

    const referenceList = [
      ...(startImageId ? [{ id: startImageId, role: "START FRAME", instruction: "Use as the exact opening visual reference." }] : []),
      ...references.map((r) => ({ id: r.id, role: r.category || "REFERENCE", instruction: "Use for the corresponding visual details." })),
      ...(finalImageId ? [{ id: finalImageId, role: "FINAL FRAME", instruction: "Guide the video toward this final visual composition." }] : [])
    ];

    const system = `You are a professional AI video prompt writer. Transform the user's scenario, settings, and locally analyzed image descriptions into a clear, detailed, production-ready MiniMax H3 prompt.

Rules:
- Preserve the user's story, characters, actions, and intended meaning. Do not add plot events that were not requested.
- Use exact image reference tokens such as <Picture1>. Never invent, renumber, omit, or alter supplied tokens.
- Treat each image description as visual evidence for its matching token. Do not confuse one reference with another.
- Explicitly explain what each image controls: character identity/wardrobe, environment/layout, props, style, opening frame, or final frame.
- For start and final frames, preserve their distinct roles and describe a coherent transition between them without changing unrelated design details.
- Describe visible actions chronologically with physically plausible movement and continuity.
- Specify camera framing and movement without conflicting instructions.
- Preserve faces, clothing, props, environment layout, lighting, and screen direction when requested.
- If timeline is enabled, use the user-authored shot timeline in its exact chronological order. Preserve its intended actions and time ranges; flag no new events. Ensure timing fits the requested duration.
- Use the supplied scene summary and style opening as the prompt foundation, without contradicting the scenario.
- Include the supplied audio mode, environmental sound effects, and music direction as separate audio guidance. Do not invent dialogue.
- Include concise negative instructions only when enabled.
- Do not claim undocumented MiniMax parameters or unsupported controls. Output only the finished prompt with useful section headings.`;

    const user = {
      scenario,
      video_settings: { duration_seconds: duration, aspect_ratio: aspect, resolution_target: resolution, visual_style: style, camera_direction: camera, motion_direction: motion },
      image_references: referenceList,
      locally_analyzed_images: imageDescriptions,
      scene_summary: summaryText,
      style_opening: styleOpening,
      user_authored_shot_timeline: timeline,
      audio_direction: { mode: audioMode, environmental_sound_and_effects: soundscape, music_direction: music },
      consistency: { preserve_character_consistency: !!keepCharacters, preserve_environment_consistency: !!keepEnvironment },
      include_chronological_timeline: !!includeTimeline,
      include_negative_instructions: !!negative,
      output_request: "Write one coherent MiniMax H3 video prompt. Include the scene summary, style opening, exact Picture-token reference guide, chronological shot timeline, camera/action continuity, and separate audio/music directions. Use only the supplied shot beats; do not fabricate events."
    };

    const prompt = await ollamaChat({
      model: selectedModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(user, null, 2) }
      ],
      options: { temperature: 0.65 },
      keep_alive: "5m"
    });

    res.json({ prompt, imageDescriptions, model: selectedModel, visionModel: selectedVisionModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Local image analysis or prompt generation failed.";
    const status = /not found|pull model/i.test(message) ? 400 : 502;
    res.status(status).json({ error: message });
  }
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`MiniMax Prompt Studio local API: http://127.0.0.1:${PORT}`);
  console.log(`Ollama endpoint: ${OLLAMA_URL}`);
});
