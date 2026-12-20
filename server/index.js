import { buildPromptContinuityContext } from "../src/prompt-continuity.js";
import { calculateReadinessScore } from "../src/readiness-score.js";
import { scoreSceneDivision } from "../src/scene-division-score.js";
import { calculateOneShotScore } from "../src/one-shot-score.js";
import { calculateVideoOutputScore } from "../src/video-output-score.js";
import { injectPromptIntoApiWorkflow, inspectFreeVideoWorkflow, validateFreeVideoBaseUrl } from "../src/freevideo-integration.js";
import express from "express";

const app = express();
const PORT = Number(process.env.PORT || 3001);
const OLLAMA_URL = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const DEFAULT_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:7b";
const DEFAULT_VISION_MODEL = process.env.OLLAMA_VISION_MODEL || "qwen2.5vl:3b";

app.use(express.json({ limit: "50mb" }));

async function ollamaChat({ model, messages, options, keep_alive, format }) {
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, stream: false, options, keep_alive, ...(format ? { format } : {}) })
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
      appVersion: "2.29.4",
      api: "express-local",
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


app.post("/api/auto-direct", async (req, res) => {
  const { scenario, scriptText = "", scenes = [], duration = 8, aspect = "9:16", resolution = "1080p", model, visionModel, images = [] } = req.body || {};
  if (!String(scenario || "").trim()) return res.status(400).json({ error: "Enter a scenario before asking the AI Director to plan it." });
  if (!Array.isArray(scenes) || !scenes.length || scenes.length > 30 || scenes.some(scene => !String(scene?.title || "").trim() || !String(scene?.description || "").trim())) return res.status(400).json({ error: "Confirm a scene breakdown with a title and description for every scene before shot planning." });
  if (!Array.isArray(images) || images.length > 12) return res.status(400).json({ error: "Please use no more than 12 images." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const selectedVisionModel = String(visionModel || DEFAULT_VISION_MODEL).trim();
  try {
    const imageDescriptions = [];
    for (const image of images) {
      if (!image?.base64 || !image?.id) continue;
      if (image.base64.length > 12_000_000) throw new Error(`${image.name || image.id} is too large after resizing.`);
      const roleLabel = image.role === "start" ? "opening/start frame" : image.role === "final" ? "ending/final frame" : `${image.category || "general"} reference`;
      const description = await ollamaChat({
        model: selectedVisionModel,
        messages: [{ role: "user", content: `You are preparing a visual production plan. Analyze this image only for visible facts. Reference token: ${image.id}. File: ${image.name}. Slot: ${roleLabel}. User role: ${image.referenceRole || roleLabel}. Authority: ${image.authority || "Supporting reference"}. Scope: ${image.appliesTo || "Not specified"}. Notes: ${image.usageNotes || "None"}. Identify visible people/objects, spatial layout, composition, lighting, colors, and continuity anchors relevant to this role. Do not guess identities or unseen facts.`, images: [image.base64] }],
        options: { temperature: 0.2 }, keep_alive: 0
      });
      imageDescriptions.push({ id: image.id, name: image.name, slot: roleLabel, category: image.category, role: image.referenceRole, authority: image.authority, appliesTo: image.appliesTo, description });
    }
    const system = `You are an expert film director, cinematographer, script supervisor and MiniMax H3 prompt engineer. Convert the supplied scenario and visual reference analysis into a complete, internally consistent production plan. Return ONLY valid JSON, no markdown.
Rules: preserve the user's scenario and all essential actions; treat the supplied source_screenplay_or_outline and confirmed_scene_breakdown as the source of truth; treat the confirmed_scene_breakdown as the authoritative scene order; do not merge, reorder, or invent scenes; map every shot to a supplied scene using sceneAssignment; do not invent plot events, dialogue, characters, props or locations. Make creative choices for unspecified technical details, including duration (choose from 4, 5, 6, 8, 10, 12, 15 seconds), aspect ratio (9:16, 16:9, 1:1, 4:3, 3:4), and resolution (720p or 1080p; choose 1080p unless a clear reason suggests otherwise). Treat the user-selected values as preferences, not mandatory constraints. Allocate every shot a contiguous chronological time range covering 0 to your chosen duration with no gaps/overlaps (last end equals duration). Use concise but actionable camera and blocking directions. Set coverageRole from Master / establishing, Wide master, Two-shot, Over-the-shoulder A to B, Over-the-shoulder B to A, Single / close-up, Reaction shot, Detail / insert, Cutaway, POV, Neutral transition. Set cameraAxisSide from Side A of 180° axis, Side B of 180° axis, On-axis / neutral, High / low neutral angle, Motivated axis crossing. Keep the 180-degree axis coherent. Use exact supplied Picture tokens only. Map characters and props to references only when evidence supports it; otherwise leave referenceId empty. Start and final frame references are endpoints, not character identity references. If both endpoints exist, plan a plausible visual transition without changing unrelated designs. Choose visualStyle exactly from Cinematic realism, Historical drama, Photorealistic, Anime, Stylized 3D, Documentary, Custom / scenario-led. Choose cameraDirection exactly from Choose automatically, Wide establishing shot, Medium shot, Close-up, Tracking shot, Dolly in, Pan left / right, Static camera, Over-the-shoulder. Choose motionDirection exactly from Natural, physically believable movement, Slow and deliberate movement, Dynamic cinematic movement, Subtle expressions and gestures, Custom / scenario-led. Choose audioMode exactly from Diegetic ambience and synchronized sound effects, Dialogue, ambience, and synchronized sound effects, Music-led cinematic soundscape, Silent video / no audio direction, Custom audio direction. Keep environment and character locks enabled when references exist. Avoid overcomplicated coverage for very short videos. The storyboard is a planning aid, not a guarantee of renderer behavior.
JSON shape:
{"projectName":"...","durationSeconds":8,"aspectRatio":"16:9","resolutionTarget":"1080p","referenceAssignments":[{"id":"<Picture1>","referenceRole":"...","authority":"Primary authority or Supporting reference or Inspiration only","appliesTo":"...","usageNotes":"..."}],"visualStyle":"...","cameraDirection":"...","motionDirection":"...","sceneSummary":"...","styleOpening":"...","audioMode":"...","soundscape":"...","music":"...","keepCharacters":true,"keepEnvironment":true,"lockEnvironment":true,"lockWardrobe":true,"propContinuity":"...","characters":[{"id":1,"name":"...","role":"...","referenceId":"<Picture1> or empty","continuity":"...","homeZone":"...","facing":"..."}],"props":[{"id":1,"name":"...","owner":"...","referenceId":"...","handling":"..."}],"spatialMap":{"orientation":"...","anchor":"...","preserveBackground":true},"shots":[{"id":1,"start":0,"end":2,"action":"...","cameraAngle":"...","framing":"...","cameraMove":"...","screenDirection":"...","blocking":"...","transition":"Cut","dialogue":"","coverageRole":"...","cameraAxisSide":"Side A of 180° axis","visibleCharacters":"...","focusSubject":"...","eyelineTarget":"...","reversePairId":"","sceneAssignment":"...","storyboardReferenceId":"<PictureN> or empty","storyboardNotes":"...","characterStates":{},"propStates":{}}]}
Use IDs as integers starting at 1. Output no extra keys outside this structure.`;
    const user = { scenario, source_screenplay_or_outline: String(scriptText || ""), confirmed_scene_breakdown: Array.isArray(scenes) ? scenes.map(({ title, description, location, time, duration, costumes, props, transition }) => ({ title, description, location, time, duration, costumes, props, transition })) : [], requested_video: { duration_seconds: Number(duration), aspect_ratio: aspect, resolution_target: resolution }, analyzed_references: imageDescriptions, start_frame_token: images.find(x => x.role === "start")?.id || "", end_frame_token: images.find(x => x.role === "final")?.id || "", instruction: "Make technical production decisions automatically, but treat confirmed_scene_breakdown as authoritative. Preserve its scene order, do not merge or invent scenes, and assign each shot to the relevant supplied scene using sceneAssignment. The user has already reviewed and confirmed these scenes. Populate the production plan and shots from the source scenario, screenplay/outline text, and this confirmed scene breakdown." };
    const raw = await ollamaChat({ model: selectedModel, messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(user, null, 2) }], options: { temperature: 0.35 }, keep_alive: "5m", format: "json" });
    let plan;
    try { const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""); plan = JSON.parse(clean); }
    catch { throw new Error("The local model did not return a valid structured plan. Try again or use a smaller/stronger local model."); }
    if (!Array.isArray(plan.shots) || !plan.shots.length) throw new Error("The AI Director returned no shot plan. Try again.");
    if (plan.shots.length > 12) plan.shots = plan.shots.slice(0, 12);
    const allowedDurations = [4, 5, 6, 8, 10, 12, 15];
    const proposedDuration = Number(plan.durationSeconds);
    const total = allowedDurations.includes(proposedDuration) ? proposedDuration : (allowedDurations.includes(Number(duration)) ? Number(duration) : 8);
    if (!["9:16", "16:9", "1:1", "4:3", "3:4"].includes(plan.aspectRatio)) plan.aspectRatio = aspect;
    if (!["720p", "1080p"].includes(plan.resolutionTarget)) plan.resolutionTarget = resolution;
    plan.durationSeconds = total;
    const weights = plan.shots.map(shot => Math.max(0.25, Number(shot.end) - Number(shot.start) || 1));
    const weightTotal = weights.reduce((a,b) => a+b, 0);
    let cursor = 0;
    plan.shots = plan.shots.map((shot, index) => {
      const start = Number(cursor.toFixed(2));
      const end = index === plan.shots.length - 1 ? total : Number((cursor + total * weights[index] / weightTotal).toFixed(2));
      cursor = end;
      return { ...shot, id: Number(shot.id) || index + 1, start, end };
    });
    plan.durationSeconds = total;
    res.json({ plan, imageDescriptions, model: selectedModel, visionModel: selectedVisionModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Local AI Director planning failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/breakdown-script", async (req, res) => {
  const { script, model } = req.body || {};
  const source = String(script || "").trim();
  if (!source) return res.status(400).json({ error: "Paste a screenplay or story outline first." });
  if (source.length > 30000) return res.status(413).json({ error: "Script is too long. Please keep it under 30,000 characters or split it into episodes." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const system = `You are a screenplay analyst and script supervisor. Break the user's supplied screenplay or story outline into a chronological, editable scene list. Return ONLY valid JSON with this exact shape: {"scenes":[{"title":"...","description":"...","location":"...","time":"...","duration":8,"costumes":"...","props":"...","transition":"..."}]}.
Rules:
- Preserve the source story, its order, named characters, actions, relationships, dialogue meaning, and established locations. Do not add plot events, characters, props, or dialogue.
- Create a new scene only when the location, time, dramatic beat, or continuous action meaningfully changes. Do not split every sentence into a scene.
- Keep descriptions concrete and filmable. Include the scene's opening situation, essential visible action, emotional beat when explicit, and ending state.
- Use concise titles. Location and time must be "Unspecified" if the source does not establish them; do not guess.
- Duration is an estimate in seconds, integer 5–90, based on action density; use 8 when uncertain.
- Costume and prop notes must preserve known facts only. If no change is specified, explicitly say to preserve established continuity. Never invent a wardrobe or prop change.
- Transition should describe only a supported transition; otherwise use "Cut; preserve chronological continuity."
- Return between 1 and 30 scenes. If the source is very long, prioritize a faithful high-level breakdown rather than truncating the ending.
- Do not include markdown, commentary, or keys other than scenes.`;
  try {
    const raw = await ollamaChat({
      model: selectedModel,
      messages: [{ role: "system", content: system }, { role: "user", content: source }],
      options: { temperature: 0.2 }, keep_alive: "5m", format: "json"
    });
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model did not return valid scene JSON. Try again or use a model with stronger instruction following."); }
    if (!Array.isArray(parsed.scenes) || !parsed.scenes.length) throw new Error("The model returned no scenes. Add more story detail and retry.");
    const scenes = parsed.scenes.slice(0, 30).map((scene, index) => ({
      title: String(scene.title || `Scene ${index + 1}`).slice(0, 160),
      description: String(scene.description || "").slice(0, 5000),
      location: String(scene.location || "Unspecified").slice(0, 240),
      time: String(scene.time || "Unspecified").slice(0, 120),
      duration: Math.min(90, Math.max(5, Math.round(Number(scene.duration) || 8))),
      costumes: String(scene.costumes || "Preserve established character identities and wardrobe; no change specified.").slice(0, 1200),
      props: String(scene.props || "Preserve established prop ownership and physical state; no change specified.").slice(0, 1200),
      transition: String(scene.transition || "Cut; preserve chronological continuity.").slice(0, 600)
    }));
    if (scenes.some(scene => !scene.description.trim())) throw new Error("At least one drafted scene has no description. Try again.");
    res.json({ scenes, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Local script breakdown failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});


function normalizeSceneCandidates(items) {
  if (!Array.isArray(items) || !items.length || items.length > 30) throw new Error("Provide between 1 and 30 scenes.");
  return items.map((scene, index) => ({
    title: String(scene.title || `Scene ${index + 1}`).slice(0, 160),
    description: String(scene.description || "").slice(0, 5000),
    location: String(scene.location || "Unspecified").slice(0, 240),
    time: String(scene.time || "Unspecified").slice(0, 120),
    duration: Math.min(90, Math.max(5, Math.round(Number(scene.duration) || 8))),
    costumes: String(scene.costumes || "Preserve established character identities and wardrobe; no change specified.").slice(0, 1200),
    props: String(scene.props || "Preserve established prop ownership and physical state; no change specified.").slice(0, 1200),
    transition: String(scene.transition || "Cut; preserve chronological continuity.").slice(0, 600)
  }));
}



async function auditSceneDivision({ source, scriptText = "", scenes, model }) {
  const compactScenes = scenes.map((scene, index) => ({ order: index + 1, ...scene }));
  const system = `You are a strict screenplay script supervisor. Audit whether these scenes faithfully divide the supplied source. Return ONLY valid JSON matching this schema: {"overallStatus":"pass|review|fail","summary":"...","scenarioCoverage":"complete|partial|poor","chronology":"consistent|uncertain|inconsistent","sceneReviews":[{"order":1,"title":"...","status":"pass|review|fail","coverage":"...","missingBeats":[],"unsupportedAdditions":[],"continuityConcerns":[]}],"findings":[{"severity":"critical|high|medium|low","category":"coverage|invention|chronology|duplication|continuity|structure","title":"...","evidence":"...","recommendation":"...","sceneOrders":[1]}]}. CRITICAL: sceneReviews must contain exactly ${scenes.length} entries, one for EACH scene in supplied order, with order values 1 through ${scenes.length}. Do not omit entries, even if a scene has no issues. Compare every important source event against ordered scenes. Flag omissions, invented facts, chronology errors, duplicated/wrongly split/merged scenes, vague filmability and continuity contradictions. Do not invent evidence. Keep each review extremely concise (coverage <= 20 words; each issue array <= 2 items, each <= 12 words). Return exactly one review per supplied scene, never a numbered list of extra reviews. Every scene must have one review. pass only if coverage complete, chronology consistent, and no material issues remain. Treat unspecified facts as unknown.`;
  const userContent = JSON.stringify({ source, screenplay: String(scriptText).slice(0, 30000), scenes: compactScenes });
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const messages = [
      { role: "system", content: system },
      { role: "user", content: userContent },
      ...(attempt > 1 ? [{ role: "user", content: `Your previous response was incomplete or invalid. Retry from scratch. You are auditing exactly ${scenes.length} supplied scenes. Output exactly ${scenes.length} sceneReviews, no more and no less, with order values 1-${scenes.length}; each entry must correspond to the scene at that order. Keep coverage to one short sentence and issue arrays to at most 2 short items. Do not include any extra reviews, commentary, or markdown fences.` }] : [])
    ];
    const raw = await ollamaChat({ model, messages, options: { temperature: 0.1, num_predict: 8192 }, keep_alive: "5m", format: "json" });
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { lastError = new Error("Ollama returned invalid scene-audit JSON."); continue; }
    if (!Array.isArray(parsed.sceneReviews) || !Array.isArray(parsed.findings)) {
      lastError = new Error(`Ollama returned an invalid scene audit (${Array.isArray(parsed.sceneReviews) ? parsed.sceneReviews.length : 0}/${scenes.length} scene reviews).`);
      continue;
    }
    // Models may emit duplicates/extras. Retain exactly one review per requested scene by order.
    const reviewByOrder = new Map();
    for (const review of parsed.sceneReviews) {
      const order = Number(review?.order);
      if (Number.isInteger(order) && order >= 1 && order <= scenes.length && !reviewByOrder.has(order)) reviewByOrder.set(order, review);
    }
    const normalizedReviews = Array.from({ length: scenes.length }, (_, i) => reviewByOrder.get(i + 1));
    if (normalizedReviews.some(review => !review)) {
      lastError = new Error(`Ollama returned an incomplete scene audit (${reviewByOrder.size}/${scenes.length} distinct scene reviews).`);
      continue;
    }
    const allowed = new Set(["critical", "high", "medium", "low"]);
    const findings = parsed.findings.slice(0, 50).map(f => ({ severity: allowed.has(f.severity) ? f.severity : "medium", category: String(f.category || "structure"), title: String(f.title || "Scene issue").slice(0, 180), evidence: String(f.evidence || "").slice(0, 800), recommendation: String(f.recommendation || "Review against the source.").slice(0, 800), sceneOrders: Array.isArray(f.sceneOrders) ? f.sceneOrders.filter(n => Number.isInteger(n) && n >= 1 && n <= scenes.length).slice(0, 10) : [] }));
    return { overallStatus: ["pass", "review", "fail"].includes(parsed.overallStatus) ? parsed.overallStatus : "review", summary: String(parsed.summary || "Review the scene breakdown."), scenarioCoverage: ["complete", "partial", "poor"].includes(parsed.scenarioCoverage) ? parsed.scenarioCoverage : "partial", chronology: ["consistent", "uncertain", "inconsistent"].includes(parsed.chronology) ? parsed.chronology : "uncertain", sceneReviews: normalizedReviews.map((r, i) => ({ order: i + 1, title: String(r.title || scenes[i].title), status: ["pass", "review", "fail"].includes(r.status) ? r.status : "review", coverage: String(r.coverage || "No explanation returned."), missingBeats: Array.isArray(r.missingBeats) ? r.missingBeats.slice(0, 12).map(String) : [], unsupportedAdditions: Array.isArray(r.unsupportedAdditions) ? r.unsupportedAdditions.slice(0, 12).map(String) : [], continuityConcerns: Array.isArray(r.continuityConcerns) ? r.continuityConcerns.slice(0, 12).map(String) : [] })), findings };
  }
  throw lastError || new Error("Ollama could not complete the scene audit after 3 attempts.");
}

app.post("/api/optimize-scene-division", async (req, res) => {
  const { source, scriptText = "", scenes: proposedScenes = [], model } = req.body || {};
  const sourceText = String(source || "").trim();
  if (!sourceText) return res.status(400).json({ error: "Provide the original scenario or screenplay." });
  if (sourceText.length > 30000) return res.status(413).json({ error: "Source is too long; split it into episodes." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  let bestScenes;
  try { bestScenes = normalizeSceneCandidates(proposedScenes); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  if (bestScenes.some(scene => !scene.title.trim() || !scene.description.trim())) return res.status(400).json({ error: "Every proposed scene needs a title and description." });
  const history = [];
  const seen = new Set();
  try {
    let audit = await auditSceneDivision({ source: sourceText, scriptText, scenes: bestScenes, model: selectedModel });
    let bestScore = scoreSceneDivision(audit);
    history.push({ cycle: 0, label: "Initial analysis", score: bestScore, findings: audit.findings.length, summary: audit.summary });
    seen.add(JSON.stringify(bestScenes));
    for (let cycle = 1; cycle <= 20 && bestScore < 100; cycle++) {
      const repairSystem = `You are a source-faithfulness scene-breakdown editor. EVERY cycle must independently re-check the CURRENT BEST scene list against the ORIGINAL SCENARIO and screenplay, not merely chase a numeric score. First internally identify: (1) source events/beats missing or weakened, (2) inaccurate or unsupported scene details, (3) chronology/order errors, (4) character/relationship/prop continuity gaps, (5) vague scene descriptions. Then repair the scene list by addressing those source-grounded issues specifically. Use the audit findings as additional evidence, not as a substitute for reading/comparing the source. Also review the prior rejected candidate audit, if supplied, and avoid repeating its failed approach. Return ONLY JSON {"scenes":[{"title":"...","description":"...","location":"...","time":"...","duration":8,"costumes":"...","props":"...","transition":"..."}]}. Preserve all source events, order, named characters, dialogue-relevant actions, relationships and established facts. Fix cited and source-detected omissions, unsupported additions, chronology, boundaries or clarity problems. Do not add plot material or infer details absent from source. Keep between 1 and 30 scenes. Do not merge distinct locations/times or split continuous action without reason. Keep unknown location/time as Unspecified. Prioritize source coverage and factual fidelity over stylistic elaboration.`;
      const repairRaw = await ollamaChat({ model: selectedModel, messages: [{ role: "system", content: repairSystem }, { role: "user", content: JSON.stringify({ cycle, authoritativeOriginalScenario: sourceText, authoritativeScreenplay: String(scriptText).slice(0, 30000), currentBestScenes: bestScenes, currentBestAudit: audit, priorRejectedCandidateAudit: lastAttemptAudit, instruction: "Compare each current scene against the original source line/beats. Make the next candidate fix the concrete gaps detected in this cycle. Do not make cosmetic changes just to seek score points." }) }], options: { temperature: 0.15 }, keep_alive: "5m", format: "json" });
      let repaired;
      try { repaired = JSON.parse(repairRaw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
      catch { history.push({ cycle, label: "Repair rejected · retrying", score: bestScore, findings: audit.findings.length, summary: "Invalid repair JSON; retained best version. The next cycle will retry with source-grounded repair instructions." }); continue; }
      let candidate;
      try { candidate = normalizeSceneCandidates(repaired.scenes); }
      catch { history.push({ cycle, label: "Repair rejected · retrying", score: bestScore, findings: audit.findings.length, summary: "Invalid scene structure; retained best version. The next cycle will retry." }); continue; }
      const fingerprint = JSON.stringify(candidate);
      if (seen.has(fingerprint)) { history.push({ cycle, label: "Stopped", score: bestScore, findings: audit.findings.length, summary: "Repeated scene version; retained best version." }); break; }
      seen.add(fingerprint);
      const candidateAudit = await auditSceneDivision({ source: sourceText, scriptText, scenes: candidate, model: selectedModel });
      const candidateScore = scoreSceneDivision(candidateAudit);
      lastAttemptAudit = candidateAudit;
      if (candidateScore > bestScore) {
        bestScenes = candidate; audit = candidateAudit; bestScore = candidateScore;
        history.push({ cycle, label: "Improved version kept", score: bestScore, findings: audit.findings.length, summary: audit.summary });
      } else {
        history.push({ cycle, label: "No improvement · source re-check required; retrying", score: bestScore, candidateScore, findings: candidateAudit.findings.length, summary: "Candidate was not retained. The next cycle will compare the original source against the best scenes again and use this candidate audit to avoid repeating the failed repair." });
        // Keep searching: a single rejected candidate is not proof that no better repair exists.
        // The seen-signature guard prevents endless repetition; the cycle limit bounds model calls.
      }
    }
    res.json({ scenes: bestScenes, score: bestScore, audit, history, reached100: bestScore === 100, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Scene division optimization failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/analyze-scenes", async (req, res) => {
  const { scenario, scriptText = "", scenes = [], model } = req.body || {};
  const source = String(scenario || "").trim();
  if (!source) return res.status(400).json({ error: "Enter the scenario before analyzing scene suitability." });
  if (!Array.isArray(scenes) || !scenes.length || scenes.length > 30) return res.status(400).json({ error: "Provide between 1 and 30 scenes for review." });
  if (scenes.some(scene => !String(scene?.title || "").trim() || !String(scene?.description || "").trim())) return res.status(400).json({ error: "Every scene needs a title and description before analysis." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const compactScenes = scenes.map((scene, index) => ({ order: index + 1, title: String(scene.title).slice(0, 160), description: String(scene.description).slice(0, 5000), location: String(scene.location || "Unspecified"), time: String(scene.time || "Unspecified"), duration: Number(scene.duration) || 8, costumes: String(scene.costumes || ""), props: String(scene.props || ""), transition: String(scene.transition || "") }));
  const system = `You are a strict screenplay script supervisor. Audit whether scenes faithfully represent the source scenario. Return ONLY JSON: {"overallStatus":"pass|review|fail","summary":"...","scenarioCoverage":"complete|partial|poor","chronology":"consistent|uncertain|inconsistent","sceneReviews":[{"order":1,"title":"...","status":"pass|review|fail","coverage":"...","missingBeats":[],"unsupportedAdditions":[],"continuityConcerns":[]}],"findings":[{"severity":"critical|high|medium|low","category":"coverage|invention|chronology|duplication|continuity|structure","title":"...","evidence":"...","recommendation":"...","sceneOrders":[1]}]}. The scenes provided are exactly ${compactScenes.length}. Return exactly ${compactScenes.length} sceneReviews with unique integer order values 1 through ${compactScenes.length}, one review per scene, and no extras. Keep each review concise: coverage one short sentence, each issue array at most 2 brief entries. Compare important source beats, characters, relationships, actions, outcomes, chronology, and continuity. Identify omissions, inventions, vague filmability, and contradictions. Never invent evidence. Source is authoritative. Use fail for major omissions/contradictions, review for minor ambiguities, pass only when faithful. Treat unspecified facts as unknown.`;

  try {
  let lastAuditError;
  let parsed;
  let normalizedReviews;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const messages = [{ role: "system", content: system }, { role: "user", content: JSON.stringify({ scenario: source, screenplay: String(scriptText || "").slice(0, 30000), scenes: compactScenes }) }];
      if (attempt > 1) messages.push({ role: "user", content: `RETRY ${attempt}/4: Previous audit did not validate. Return a fresh complete JSON object. Exactly ${compactScenes.length} reviews; each distinct order 1..${compactScenes.length}. Do not provide surplus review entries. Ensure findings is an array, even if empty. Shorten responses to avoid truncation.` });
      const raw = await ollamaChat({ model: selectedModel, messages, options: { temperature: 0.0, num_predict: 4096 }, keep_alive: "5m", format: "json" });
      parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
      if (!Array.isArray(parsed.sceneReviews) || !Array.isArray(parsed.findings)) throw new Error(`Audit JSON missing required arrays (${Array.isArray(parsed.sceneReviews) ? parsed.sceneReviews.length : 0}/${compactScenes.length} reviews).`);
      let byOrder = new Map();
      for (const review of parsed.sceneReviews) {
        const order = Number(review?.order);
        if (Number.isInteger(order) && order >= 1 && order <= compactScenes.length && !byOrder.has(order)) byOrder.set(order, review);
      }
      // Some local models omit order fields. Only use positional mapping when the response
      // contains exactly the requested number of reviews; never silently accept excess rows.
      if (byOrder.size !== compactScenes.length && parsed.sceneReviews.length === compactScenes.length) {
        byOrder = new Map(parsed.sceneReviews.map((review, index) => [index + 1, review]));
      }
      normalizedReviews = Array.from({ length: compactScenes.length }, (_, index) => byOrder.get(index + 1));
      if (normalizedReviews.some(review => !review || typeof review !== "object")) throw new Error(`Audit incomplete: ${byOrder.size}/${compactScenes.length} distinct scene reviews.`);
      lastAuditError = null;
      break;
    } catch (err) {
      lastAuditError = err;
    }
  }
  if (lastAuditError) throw new Error(`Scene audit could not be validated after 4 attempts: ${lastAuditError.message}`);
  const allowed = new Set(["critical", "high", "medium", "low"]);
  const findings = parsed.findings.slice(0, 60).map(f => ({ severity: allowed.has(f.severity) ? f.severity : "medium", category: String(f.category || "coverage").slice(0, 40), title: String(f.title || "Scene suitability concern").slice(0, 180), evidence: String(f.evidence || "").slice(0, 800), recommendation: String(f.recommendation || "Review this issue against the source.").slice(0, 800), sceneOrders: Array.isArray(f.sceneOrders) ? f.sceneOrders.filter(n => Number.isInteger(n) && n >= 1 && n <= compactScenes.length).slice(0, 10) : [] }));
  const status = ["pass", "review", "fail"].includes(parsed.overallStatus) ? parsed.overallStatus : "review";
  res.json({ overallStatus: status, summary: String(parsed.summary || "Review the scene findings before confirmation."), scenarioCoverage: ["complete", "partial", "poor"].includes(parsed.scenarioCoverage) ? parsed.scenarioCoverage : "partial", chronology: ["consistent", "uncertain", "inconsistent"].includes(parsed.chronology) ? parsed.chronology : "uncertain", sceneReviews: normalizedReviews.map((r, i) => ({ order: i + 1, title: String(r.title || compactScenes[i].title), status: ["pass", "review", "fail"].includes(r.status) ? r.status : "review", coverage: String(r.coverage || "No coverage explanation returned."), missingBeats: Array.isArray(r.missingBeats) ? r.missingBeats.slice(0, 12).map(x => String(x).slice(0, 300)) : [], unsupportedAdditions: Array.isArray(r.unsupportedAdditions) ? r.unsupportedAdditions.slice(0, 12).map(x => String(x).slice(0, 300)) : [], continuityConcerns: Array.isArray(r.continuityConcerns) ? r.continuityConcerns.slice(0, 12).map(x => String(x).slice(0, 300)) : [] })), findings, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Scene suitability analysis failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/story-bible", async (req, res) => {
  const { model, scenario, current = {} } = req.body || {};
  if (!String(scenario || "").trim()) return res.status(400).json({ error: "Enter a scenario before building the Story Bible." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const safeInput = {
    scenario: String(scenario).slice(0, 8000),
    scene_summary: String(current.summaryText || "").slice(0, 3000),
    style_opening: String(current.styleOpening || "").slice(0, 2000),
    characters: Array.isArray(current.characterMap) ? current.characterMap.slice(0, 30) : [],
    props: Array.isArray(current.propMap) ? current.propMap.slice(0, 30) : [],
    geography: current.spatialMap || {},
    shots: Array.isArray(current.timeline) ? current.timeline.slice(0, 30) : [],
    existing_story_bible: current.existing || {}
  };
  const system = `You are a meticulous story editor and script supervisor. Extract a concise project-level Story Bible using ONLY facts explicitly supported by the supplied scenario and production plan. Do not invent backstory, motivations, relationships, history, worldbuilding, prop meaning, or resolutions. Mark uncertainty as unresolved in openThreads rather than guessing. Preserve explicit facts from the existing Story Bible unless contradicted by newer explicit user-authored scenario/plan data; if there is a conflict, record it in openThreads and do not silently choose. Return ONLY valid JSON with exactly these string keys: {"premise":"...","worldRules":"...","characterFacts":"...","propFacts":"...","continuityRules":"...","openThreads":"..."}. Use concise bullet-like lines separated by newlines. Empty string is allowed when there is no supported information. Distinguish explicit facts from uncertain items.`;
  try {
    const raw = await ollamaChat({ model: selectedModel, messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(safeInput, null, 2) }], options: { temperature: 0.1 }, keep_alive: "5m", format: "json" });
    let bible;
    try { bible = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model did not return a valid Story Bible. Try again."); }
    const fields = ["premise", "worldRules", "characterFacts", "propFacts", "continuityRules", "openThreads"];
    const storyBible = Object.fromEntries(fields.map(key => [key, typeof bible?.[key] === "string" ? bible[key].slice(0, 5000) : ""]));
    res.json({ storyBible, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Local Story Bible extraction failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/revise-plan", async (req, res) => {
  const { instruction, model, scenario, current } = req.body || {};
  if (!String(instruction || "").trim()) return res.status(400).json({ error: "Enter a revision instruction." });
  if (!current || !Array.isArray(current.timeline)) return res.status(400).json({ error: "The current production plan is missing." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const safeCurrent = {
    scenario: String(scenario || ""),
    settings: { duration: current.duration, aspect: current.aspect, resolution: current.resolution, style: current.style, camera: current.camera, motion: current.motion },
    summaryText: current.summaryText, styleOpening: current.styleOpening,
    audio: { audioMode: current.audioMode, soundscape: current.soundscape, music: current.music },
    continuity: { keepCharacters: current.keepCharacters, keepEnvironment: current.keepEnvironment, lockEnvironment: current.lockEnvironment, lockWardrobe: current.lockWardrobe, propContinuity: current.propContinuity },
    spatialMap: current.spatialMap, characterMap: current.characterMap, propMap: current.propMap, storyBible: current.storyBible || {},
    timeline: current.timeline, references: current.references
  };
  const system = `You are an expert film director and script supervisor editing an existing video production plan. Return ONLY valid JSON. Make the smallest possible patch that fulfills the user's instruction. CRITICAL: do not rewrite the scenario, project name, image references, reference tokens, IDs, or any field not required by the instruction. Treat the supplied Story Bible as established project canon; never contradict it unless the user explicitly instructs a canon change. Preserve all existing user-authored constraints. Do not create, delete, reorder, or renumber shots, characters, or props. Do not alter shot timing unless the instruction explicitly requests timing/duration changes. If the instruction is ambiguous or conflicts with a hard continuity constraint, return an empty updates object and explain why. Only return fields that genuinely need to change.
Allowed updates keys: duration (number from 4,5,6,8,10,12,15), aspect (9:16,16:9,1:1,4:3,3:4), resolution (720p,1080p,4K (prompt target)), style, camera, motion, summaryText, styleOpening, audioMode, soundscape, music, keepCharacters (boolean), keepEnvironment (boolean), lockEnvironment (boolean), lockWardrobe (boolean), propContinuity, spatialMap (partial object with orientation, anchor, preserveBackground), timeline (array of {id,changes}), characterMap (array of {id,changes}), propMap (array of {id,changes}). For timeline changes use only relevant existing fields such as action, cameraAngle, framing, cameraMove, screenDirection, blocking, transition, dialogue, coverageRole, cameraAxisSide, visibleCharacters, focusSubject, eyelineTarget, reversePairId, sceneAssignment, storyboardReferenceId, storyboardNotes, characterStates, propStates, start, end. Character changes may use name, role, referenceId, continuity, homeZone, facing. Prop changes may use name, owner, referenceId, handling. Do not return IDs that do not exist in the supplied plan. Do not invent Picture tokens. Output shape: {"updates":{},"explanation":"short plain-language summary","warnings":[]}.`;
  try {
    const raw = await ollamaChat({ model: selectedModel, messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify({ instruction: String(instruction).slice(0, 3000), current_plan: safeCurrent }, null, 2) }], options: { temperature: 0.15 }, keep_alive: "5m", format: "json" });
    let patch;
    try { patch = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model did not return a valid revision patch. Try a more specific instruction."); }
    const updates = patch?.updates && typeof patch.updates === "object" ? patch.updates : {};
    const allowed = new Set(["duration","aspect","resolution","style","camera","motion","summaryText","styleOpening","audioMode","soundscape","music","keepCharacters","keepEnvironment","lockEnvironment","lockWardrobe","propContinuity","spatialMap","timeline","characterMap","propMap"]);
    for (const key of Object.keys(updates)) if (!allowed.has(key)) delete updates[key];
    const cleanChanges = (items, existing, fields) => {
      if (!Array.isArray(items)) return undefined;
      const valid = new Set(existing.map(x => String(x.id)));
      return items.filter(item => item && valid.has(String(item.id)) && item.changes && typeof item.changes === "object").map(item => {
        const changes = {};
        for (const [key, value] of Object.entries(item.changes)) if (fields.has(key)) changes[key] = value;
        return { id: item.id, changes };
      }).filter(item => Object.keys(item.changes).length);
    };
    if (updates.timeline) updates.timeline = cleanChanges(updates.timeline, current.timeline, new Set(["action","cameraAngle","framing","cameraMove","screenDirection","blocking","transition","dialogue","coverageRole","cameraAxisSide","visibleCharacters","focusSubject","eyelineTarget","reversePairId","sceneAssignment","storyboardReferenceId","storyboardNotes","characterStates","propStates","start","end"]));
    if (updates.characterMap) updates.characterMap = cleanChanges(updates.characterMap, current.characterMap || [], new Set(["name","role","referenceId","continuity","homeZone","facing"]));
    if (updates.propMap) updates.propMap = cleanChanges(updates.propMap, current.propMap || [], new Set(["name","owner","referenceId","handling"]));
    if (updates.spatialMap && typeof updates.spatialMap === "object") { const clean = {}; for (const key of ["orientation","anchor","preserveBackground"]) if (key in updates.spatialMap) clean[key] = updates.spatialMap[key]; updates.spatialMap = clean; }
    for (const key of ["style","camera","motion","summaryText","styleOpening","audioMode","soundscape","music","propContinuity"]) if (key in updates && typeof updates[key] !== "string") delete updates[key];
    for (const key of ["keepCharacters","keepEnvironment","lockEnvironment","lockWardrobe"]) if (key in updates && typeof updates[key] !== "boolean") delete updates[key];
    if ("duration" in updates && ![4,5,6,8,10,12,15].includes(Number(updates.duration))) delete updates.duration;
    if ("aspect" in updates && !["9:16","16:9","1:1","4:3","3:4"].includes(updates.aspect)) delete updates.aspect;
    if ("resolution" in updates && !["720p","1080p","4K (prompt target)"].includes(updates.resolution)) delete updates.resolution;
    res.json({ patch: { updates, explanation: String(patch.explanation || "Revision patch prepared."), warnings: Array.isArray(patch.warnings) ? patch.warnings.slice(0, 8).map(x => String(x).slice(0, 300)) : [] }, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Local plan revision failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/repair-scene", async (req, res) => {
  const { model, scenario, scenes = [], sceneId, storyBible = {}, characterMap = [], propMap = [], instruction = "" } = req.body || {};
  if (!Array.isArray(scenes) || !sceneId) return res.status(400).json({ error: "Select a scene to repair." });
  const index = scenes.findIndex(scene => String(scene.id) === String(sceneId));
  if (index < 0) return res.status(404).json({ error: "The selected scene was not found." });
  const target = scenes[index];
  if (!String(target.prompt || "").trim()) return res.status(400).json({ error: "Generate a scene prompt before repairing it." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const safeScenes = scenes.map((scene, i) => ({ order: i + 1, id: scene.id, title: scene.title, description: scene.description, location: scene.location, time: scene.time, duration: scene.duration, costumes: scene.costumes, props: scene.props, transition: scene.transition, prompt: scene.prompt }));
  const system = `You are a film script supervisor performing a minimal continuity repair on ONE existing generated scene prompt. Treat the Story Bible as canon. Use adjacent scenes as evidence of continuity. Preserve the target scene's intended action, dialogue, characters, location, tone, and technical intent. Do not invent plot events, props, wardrobe changes, injuries, handovers, time jumps, or new characters. Repair only contradictions or ambiguities supported by the supplied data. If evidence is insufficient, preserve the prompt and list the uncertainty rather than guessing. Return ONLY valid JSON: {"repairedPrompt":"complete revised prompt","changes":["short concrete change"],"unresolved":["uncertainty, if any"]}. The repaired prompt must be a complete standalone prompt, not a diff.`;
  try {
    const raw = await ollamaChat({ model: selectedModel, messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify({ instruction: String(instruction).slice(0, 2000), projectScenario: String(scenario || ""), storyBible, characterMap, propMap, scenes: safeScenes, targetSceneId: sceneId, targetSceneOrder: index + 1 }, null, 2) }], options: { temperature: 0.12 }, keep_alive: "5m", format: "json" });
    let result;
    try { result = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model did not return a valid repair. Try again with a more specific instruction."); }
    const repairedPrompt = String(result.repairedPrompt || "").trim();
    if (!repairedPrompt) throw new Error("The model returned an empty repaired prompt.");
    res.json({ repair: { sceneId, repairedPrompt, changes: Array.isArray(result.changes) ? result.changes.slice(0, 12).map(x => String(x).slice(0, 400)) : [], unresolved: Array.isArray(result.unresolved) ? result.unresolved.slice(0, 12).map(x => String(x).slice(0, 400)) : [] }, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Scene continuity repair failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});



app.post("/api/shot-intelligence", async (req, res) => {
  const { model, scenario = "", duration = 8, scenes = [], shots = [], characterMap = [], propMap = [], storyBible = {}, spatialMap = {} } = req.body || {};
  if (!Array.isArray(shots) || shots.length < 1) return res.status(400).json({ error: "Add at least one shot before running Shot Intelligence." });
  if (shots.length > 60) return res.status(400).json({ error: "Shot Intelligence supports up to 60 shots per review." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const safeShots = shots.map((shot, index) => ({
    shotNumber: index + 1, id: String(shot.id ?? index + 1), start: Number(shot.start), end: Number(shot.end),
    action: String(shot.action || "").slice(0, 1200), framing: String(shot.framing || ""),
    cameraAngle: String(shot.cameraAngle || ""), cameraMove: String(shot.cameraMove || ""),
    coverageRole: String(shot.coverageRole || ""), cameraAxisSide: String(shot.cameraAxisSide || ""),
    visibleCharacters: String(shot.visibleCharacters || ""), focusSubject: String(shot.focusSubject || ""),
    eyelineTarget: String(shot.eyelineTarget || ""), blocking: String(shot.blocking || "").slice(0, 700),
    screenDirection: String(shot.screenDirection || "").slice(0, 500), transition: String(shot.transition || ""),
    dialogue: String(shot.dialogue || "").slice(0, 500), storyboardReferenceId: String(shot.storyboardReferenceId || ""),
    storyboardNotes: String(shot.storyboardNotes || "").slice(0, 500), sceneAssignment: String(shot.sceneAssignment || "").slice(0, 300), characterStates: shot.characterStates || {}, propStates: shot.propStates || {}
  }));
  const system = `You are a senior film director, editor, cinematographer and script supervisor. Review a proposed shot sequence for production readiness. Base every finding ONLY on supplied project data. Do not invent story facts or claim to have seen reference images; image tokens are labels only. Distinguish objective errors from creative preferences. Return ONLY valid JSON with this exact shape: {"overallScore":0,"summary":"...","strengths":["..."],"pacing":{"assessment":"...","totalCoveredSeconds":0,"gaps":["..."],"overlaps":["..."]},"coverageGaps":["..."],"findings":[{"severity":"high|medium|low","category":"continuity|coverage|composition|pacing|clarity|axis|transition","shotNumber":1,"title":"...","evidence":"Quote or name the supplied field that supports this finding.","recommendation":"Specific, actionable recommendation; do not silently rewrite the shot."}],"nextActions":["..."]}. Give an advisory aiScore from 0-100 based on internal consistency and completeness, not artistic merit. Check: time ranges, chronological order, gaps/overlaps, missing action/framing/camera/coverage, repeated framing or camera moves where variety is needed, screen direction and 180-degree axis conflicts, unclear blocking/eyelines, character/prop state continuity, reverse-shot pairing, transition logic, and whether coverage is proportionate to the scene. Do not penalize intentional repetition when it supports continuity. Keep findings concise, maximum 18. If there are no issues, return an empty findings array and say so. Evidence must cite supplied shot numbers and fields. Recommendations are advisory and must not change the story. Return the AI score in overallScore; the server separately computes a transparent rule-weighted readiness score.`;
  try {
    const raw = await ollamaChat({ model: selectedModel, messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify({ scenario: String(scenario).slice(0, 5000), confirmedScenes: Array.isArray(scenes) ? scenes.slice(0, 30).map(scene => ({ id: scene.id, title: scene.title, description: scene.description, location: scene.location, time: scene.time, props: scene.props, costumes: scene.costumes })) : [], targetDurationSeconds: Number(duration), shots: safeShots, characterMap, propMap, storyBible, spatialMap }, null, 2) }
    ], options: { temperature: 0.15 }, keep_alive: "5m", format: "json" });
    let report;
    try { report = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model returned an invalid Shot Intelligence report. Try again."); }
    report.aiScore = Math.max(0, Math.min(100, Number(report.overallScore) || 0));
    report.strengths = Array.isArray(report.strengths) ? report.strengths.slice(0, 8).map(x => String(x).slice(0, 500)) : [];
    report.coverageGaps = Array.isArray(report.coverageGaps) ? report.coverageGaps.slice(0, 12).map(x => String(x).slice(0, 500)) : [];
    report.nextActions = Array.isArray(report.nextActions) ? report.nextActions.slice(0, 8).map(x => String(x).slice(0, 500)) : [];
    report.findings = Array.isArray(report.findings) ? report.findings.slice(0, 18).map(f => ({ severity: ["high","medium","low"].includes(f.severity) ? f.severity : "low", category: String(f.category || "clarity").slice(0, 40), shotNumber: Math.max(0, Math.min(safeShots.length, Number(f.shotNumber) || 0)), title: String(f.title || "Review item").slice(0, 160), evidence: String(f.evidence || "").slice(0, 500), recommendation: String(f.recommendation || "").slice(0, 700) })) : [];
    if (!report.pacing || typeof report.pacing !== "object") report.pacing = { assessment: "Not assessed", totalCoveredSeconds: 0, gaps: [], overlaps: [] };
    const readiness = calculateReadinessScore({ shots: safeShots, duration, findings: report.findings });
    report.overallScore = readiness.score;
    report.readinessChecks = readiness.checks;
    report.approvalEligible = readiness.eligible;
    report.scoreMethod = "Deterministic structural score: 100 minus objective timing and required-shot-field penalties. AI findings and AI opinion are advisory and do not change this score.";
    res.json({ report, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Shot Intelligence review failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});


app.post("/api/repair-shot-sequence", async (req, res) => {
  const { model, scenario = "", duration = 8, scenes = [], shots = [], characterMap = [], propMap = [], storyBible = {}, spatialMap = {}, findings = [] } = req.body || {};
  if (!Array.isArray(shots) || shots.length < 1 || shots.length > 60) return res.status(400).json({ error: "Provide between 1 and 60 shots for repair." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const allowed = ["action", "start", "end", "framing", "cameraAngle", "cameraMove", "transition", "blocking", "screenDirection", "coverageRole", "focusSubject", "eyelineTarget", "sceneAssignment", "storyboardNotes"];
  const safeShots = shots.map((shot, index) => ({
    id: String(shot.id ?? index + 1), shotNumber: index + 1, start: Number(shot.start), end: Number(shot.end),
    action: String(shot.action || "").slice(0, 1200), framing: String(shot.framing || ""), cameraAngle: String(shot.cameraAngle || ""),
    cameraMove: String(shot.cameraMove || ""), transition: String(shot.transition || ""), blocking: String(shot.blocking || "").slice(0, 700),
    screenDirection: String(shot.screenDirection || "").slice(0, 500), coverageRole: String(shot.coverageRole || ""),
    focusSubject: String(shot.focusSubject || ""), eyelineTarget: String(shot.eyelineTarget || ""), sceneAssignment: String(shot.sceneAssignment || "").slice(0, 500),
    storyboardNotes: String(shot.storyboardNotes || "").slice(0, 500), visibleCharacters: String(shot.visibleCharacters || ""),
    characterStates: shot.characterStates || {}, propStates: shot.propStates || {}
  }));
  const system = `You are a careful film editor and script supervisor. Propose minimal repairs to the EXISTING shot sequence using only the supplied story, confirmed scene breakdown, Story Bible, cast, props, spatial map and findings. Confirmed scene locations and descriptions are authoritative; never replace a bedroom with a reception hall or import geography from another scene. Do not invent story events, characters, props, locations, dialogue, wardrobe, or outcomes. Preserve shot count, shot IDs, scene order, character identity, prop ownership, established geography, and the original story intent. Repair only fields that need correction. For every actionable finding supplied, you MUST propose at least one minimal correction to the affected existing shot. Do not return an empty repairs array while actionable findings remain. For a pacing overlap, make adjacent shots serve distinct visual beats; do not remove a story beat. Keep time ranges valid, chronological, within target duration, and avoid overlaps unless explicitly motivated. Keep all unchanged fields out of changes. Only use these editable fields: ${allowed.join(", ")}. Return ONLY JSON: {"repairs":[{"id":"existing shot id as string","changes":{"action":"..."},"reason":"why this change is needed"}],"summary":"brief summary","unresolved":["issues that cannot safely be fixed from supplied evidence"]}. repairs may be empty. Do not return full replacement shots. Do not change IDs or shot count. If a finding is merely a creative preference, do not repair it.`;
  try {
    const raw = await ollamaChat({ model: selectedModel, messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify({ scenario: String(scenario).slice(0, 6000), confirmedScenes: Array.isArray(scenes) ? scenes.slice(0, 30).map(scene => ({ title: scene.title, description: scene.description, location: scene.location, time: scene.time, props: scene.props, costumes: scene.costumes })) : [], duration: Number(duration), shots: safeShots, characterMap, propMap, storyBible, spatialMap, findings }, null, 2) }
    ], options: { temperature: 0.12 }, keep_alive: "5m", format: "json" });
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model returned an invalid repair proposal. Try again."); }
    const byId = new Map(safeShots.map(shot => [shot.id, shot]));
    const repairs = (Array.isArray(parsed.repairs) ? parsed.repairs : []).slice(0, 60).flatMap(item => {
      const id = String(item.id ?? "");
      if (!byId.has(id) || !item.changes || typeof item.changes !== "object") return [];
      const changes = {};
      for (const key of allowed) if (Object.prototype.hasOwnProperty.call(item.changes, key)) {
        const value = item.changes[key];
        if (["start", "end"].includes(key)) { const n = Number(value); if (Number.isFinite(n)) changes[key] = n; }
        else if (typeof value === "string" && value.trim()) changes[key] = value.trim().slice(0, key === "action" ? 1200 : 700);
      }
      if (!Object.keys(changes).length) return [];
      const current = byId.get(id);
      const merged = { ...current, ...changes };
      if (!Number.isFinite(merged.start) || !Number.isFinite(merged.end) || merged.start < 0 || merged.end <= merged.start || merged.end > Number(duration)) return [];
      return [{ id, shotNumber: current.shotNumber, changes, reason: String(item.reason || "Continuity or pacing improvement.").slice(0, 500) }];
    });
    res.json({ proposal: { repairs, summary: String(parsed.summary || "Review the proposed minimal shot corrections.").slice(0, 1000), unresolved: Array.isArray(parsed.unresolved) ? parsed.unresolved.slice(0, 12).map(x => String(x).slice(0, 500)) : [] }, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Shot repair failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/optimize-cinematic-prompt", async (req, res) => {
  const { model, mode = "Text-to-video", prompt = "", description = "", scene = {}, cameraDirection = {}, storyBible = {}, characterMap = [], propMap = [], referenceImagePresent = false, referenceSummary = [] } = req.body || {};
  if (!String(prompt || description || "").trim()) return res.status(400).json({ error: "Provide a scene prompt or description to optimize." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const imageMode = String(mode).toLowerCase().includes("image") || String(mode).toLowerCase().includes("reference") || String(mode).toLowerCase().includes("frame");
  const system = `You are a cinematic prompt editor and camera director for AI video generation, especially MiniMax H3. Produce concise, production-ready instructions. Apply these evidence-informed rules:
1) Front-load subject and primary action; use a clear ordered structure: subject, action, setting, camera, lighting, style, and audio only when the model/workflow supports audio.
2) Use concrete film language: shot size, angle, camera path, lighting direction/quality, lens/depth, palette/style. Avoid relying on vague words such as cinematic, beautiful, amazing, professional, high quality or epic.
3) Choose ONE primary camera movement for this generated shot. Do not stack unrelated pans/orbits/pushes/tilts. Static/locked-off counts as one movement choice.
4) Keep the primary action physically clear and manageable. Replace generic speed adjectives with observable physical motion and cause/effect.
5) Keep the prompt focused; remove redundant adjectives and competing instructions. A compact prompt is preferred; do not force a hard word limit if story-critical detail requires more.
6) State desired outcomes positively (stable silhouette, steady lighting, natural hand motion) rather than appending a generic negative list, unless a separate negative field is explicitly supported. This endpoint has no separate negative field.
7) For image-to-video/reference modes, the uploaded image already defines visible subject appearance/composition. Do not re-describe those pixels in conflicting detail; direct motion, camera behavior and preservation constraints. Do not invent unseen details.
8) Respect the supplied Story Bible, character/prop maps and scene continuity exactly. Never invent wardrobe, props, ownership, location changes, dialogue, injuries or chronology.
9) For multiple-shot/reference workflows, use explicit shot timing and transitions only when the input mode supports them; do not collapse multiple shots into one camera move.
Return ONLY valid JSON: {"quality":"Strong"|"Needs review"|"Major conflicts","summary":"brief","optimizedPrompt":"complete revised prompt","wordCount":0,"shotPlan":"one-sentence camera rationale","findings":[{"level":"high"|"medium"|"low","title":"...","detail":"..."}],"avoided":["..."],"modelNotes":"audio/model compatibility note"}. Do not include markdown fences. Keep up to 8 findings. If source prompt conflicts with canon, preserve canon and report the conflict instead of silently changing story facts.`;
  try {
    const raw = await ollamaChat({
      model: selectedModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify({
          generationMode: mode, sourcePrompt: String(prompt).slice(0, 10000), sceneDescription: String(description).slice(0, 5000),
          scene: { title: scene.title, location: scene.location, time: scene.time, duration: scene.duration, costumes: scene.costumes, props: scene.props, transition: scene.transition },
          requestedCameraDirection: cameraDirection, storyBible, characterMap: Array.isArray(characterMap) ? characterMap.slice(0, 40) : [],
          propMap: Array.isArray(propMap) ? propMap.slice(0, 40) : [], referenceImagePresent: Boolean(referenceImagePresent),
          referenceRoles: Array.isArray(referenceSummary) ? referenceSummary.slice(0, 12) : []
        }, null, 2) }
      ],
      options: { temperature: 0.15 }, keep_alive: "5m", format: "json"
    });
    let report;
    try { report = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model did not return a valid prompt report. Try again."); }
    const optimizedPrompt = String(report.optimizedPrompt || "").trim().slice(0, 12000);
    if (!optimizedPrompt) throw new Error("The local model returned no optimized prompt.");
    const findings = Array.isArray(report.findings) ? report.findings.slice(0, 8).map(item => ({
      level: ["high","medium","low"].includes(item.level) ? item.level : "low",
      title: String(item.title || "Prompt check").slice(0, 160), detail: String(item.detail || "").slice(0, 500)
    })) : [];
    res.json({ report: {
      quality: ["Strong","Needs review","Major conflicts"].includes(report.quality) ? report.quality : "Needs review",
      summary: String(report.summary || "Prompt optimized using the selected cinematic direction.").slice(0, 700),
      optimizedPrompt, wordCount: optimizedPrompt.split(/\\s+/).filter(Boolean).length,
      shotPlan: String(report.shotPlan || "").slice(0, 500), findings,
      avoided: Array.isArray(report.avoided) ? report.avoided.slice(0, 10).map(x => String(x).slice(0, 180)) : [],
      modelNotes: String(report.modelNotes || (imageMode ? "Image/reference mode: prompt focuses on motion and preservation, not re-describing visible pixels." : "Audio instructions should be retained only if the selected generation model supports audio.")).slice(0, 500)
    }, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Prompt optimization failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/visual-identity-audit", async (req, res) => {
  const { model, visionModel, scenario, images = [], characterMap = [], propMap = [], storyBible = {}, scenes = [] } = req.body || {};
  if (!Array.isArray(images) || images.length < 1 || images.length > 8) {
    return res.status(400).json({ error: "Provide between 1 and 8 character/wardrobe reference images." });
  }
  if (!Array.isArray(characterMap) || characterMap.length < 1) {
    return res.status(400).json({ error: "Add at least one character to the Character Map." });
  }
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const selectedVisionModel = String(visionModel || DEFAULT_VISION_MODEL).trim();
  try {
    const profiles = [];
    for (const image of images) {
      if (!image?.base64 || !image?.id) continue;
      if (image.base64.length > 12_000_000) throw new Error(`${image.name || image.id} is too large after resizing.`);
      const prompt = `Analyze this film-production reference image only for visible evidence. Do not identify a real person. Reference ID: ${image.id}. File: ${image.name || "unnamed"}. Category: ${image.category || "unspecified"}. Slot: ${image.slot || "reference"}. Declared role: ${image.referenceRole || "unspecified"}. Authority: ${image.authority || "Supporting reference"}. Scope: ${image.appliesTo || "Not specified"}. Notes: ${image.usageNotes || "None"}. Return concise JSON with fields: visibleIdentity (face shape/features, apparent age range only if visually clear, body/build, distinguishing visible features), stableTraits (array), wardrobe (array), hairstyle (array), accessories (array), visibleInjuriesOrPhysicalState (array), poseAndFraming (string), uncertain (array). Separate visible facts from uncertainty. Do not infer personality, ethnicity, identity, or hidden details.`;
      const raw = await ollamaChat({
        model: selectedVisionModel,
        messages: [{ role: "user", content: prompt, images: [image.base64] }],
        options: { temperature: 0.1 }, keep_alive: "5m", format: "json"
      });
      let visual;
      try { visual = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
      catch { visual = { visibleIdentity: raw.slice(0, 2500), stableTraits: [], wardrobe: [], hairstyle: [], accessories: [], visibleInjuriesOrPhysicalState: [], poseAndFraming: "", uncertain: ["Vision model returned non-JSON; profile is unstructured."] }; }
      profiles.push({
        referenceId: String(image.id).slice(0, 80), name: String(image.name || "").slice(0, 160),
        character: String(image.appliesTo || image.referenceRole || "Unassigned subject").slice(0, 160),
        authority: String(image.authority || "Supporting reference").slice(0, 60),
        visibleIdentity: String(visual.visibleIdentity || "").slice(0, 1200),
        stableTraits: Array.isArray(visual.stableTraits) ? visual.stableTraits.slice(0, 12).map(x => String(x).slice(0, 240)) : [],
        wardrobe: Array.isArray(visual.wardrobe) ? visual.wardrobe.slice(0, 12).map(x => String(x).slice(0, 240)) : [],
        hairstyle: Array.isArray(visual.hairstyle) ? visual.hairstyle.slice(0, 8).map(x => String(x).slice(0, 240)) : [],
        accessories: Array.isArray(visual.accessories) ? visual.accessories.slice(0, 8).map(x => String(x).slice(0, 240)) : [],
        visibleInjuriesOrPhysicalState: Array.isArray(visual.visibleInjuriesOrPhysicalState) ? visual.visibleInjuriesOrPhysicalState.slice(0, 8).map(x => String(x).slice(0, 240)) : [],
        uncertain: Array.isArray(visual.uncertain) ? visual.uncertain.slice(0, 10).map(x => String(x).slice(0, 240)) : []
      });
    }
    if (!profiles.length) throw new Error("No usable reference image data was received.");
    const safeScenes = (Array.isArray(scenes) ? scenes : []).slice(0, 80).map((s, i) => ({
      order: i + 1, id: String(s.id || ""), title: String(s.title || ""), description: String(s.description || "").slice(0, 1600),
      costumes: String(s.costumes || "").slice(0, 1200), props: String(s.props || "").slice(0, 1200),
      prompt: String(s.prompt || "").slice(0, 7000)
    }));
    const system = `You are a film script supervisor and visual continuity auditor. Compare the supplied visual reference profiles with the declared character map, Story Bible, and generated scene prompts. Treat only explicit canon as authoritative. Reference authority and scope matter: Primary authority governs its declared scope; Supporting reference corroborates; Inspiration only is not binding. Do not treat differences in pose, lighting, camera angle, expression, or image quality as identity changes. Do not infer hidden traits or make unsupported claims. Distinguish definite conflicts from possible deviations and missing evidence. If no generated scene prompts exist, report that prompt-level comparison is limited. Return ONLY valid JSON: {"overall":"Consistent"|"Review recommended"|"Conflicts found","summary":"brief result","profiles":[{"referenceId":"...","character":"...","authority":"...","visibleIdentity":"...","stableTraits":["..."],"uncertain":["..."]}],"issues":[{"severity":"high"|"medium"|"low","category":"Face / identity"|"Hair"|"Wardrobe"|"Accessories"|"Injury / physical state"|"Reference authority"|"Prompt mismatch"|"Unassigned reference"|"Other","title":"...","detail":"evidence-grounded mismatch","affected":"character/scene/reference IDs","suggestion":"concrete correction"}],"limitations":"brief limitation statement"}. Maximum 20 findings. A visual reference is not proof of what happens in unpictured scenes.`;
    const raw = await ollamaChat({
      model: selectedModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify({
          scenario: String(scenario || "").slice(0, 5000), characterMap: characterMap.slice(0, 40),
          propMap: propMap.slice(0, 40), storyBible, scenes: safeScenes, visualReferenceProfiles: profiles
        }, null, 2) }
      ],
      options: { temperature: 0.1 }, keep_alive: "5m", format: "json"
    });
    let audit;
    try { audit = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local text model did not return a valid visual identity report. Try again."); }
    const severities = new Set(["high", "medium", "low"]);
    const issues = Array.isArray(audit.issues) ? audit.issues.slice(0, 20).filter(x => x && severities.has(x.severity)).map(x => ({
      severity: x.severity, category: String(x.category || "Other").slice(0, 60),
      title: String(x.title || "Potential visual mismatch").slice(0, 160),
      detail: String(x.detail || "").slice(0, 700), affected: String(x.affected || "").slice(0, 180),
      suggestion: String(x.suggestion || "").slice(0, 400)
    })) : [];
    const overall = ["Consistent", "Review recommended", "Conflicts found"].includes(audit.overall)
      ? audit.overall : (issues.some(x => x.severity === "high") ? "Conflicts found" : issues.length ? "Review recommended" : "Consistent");
    res.json({
      audit: { overall, summary: String(audit.summary || "Visual identity review complete.").slice(0, 700),
        profiles: profiles.map(p => ({ ...p, character: p.character || "Unassigned subject" })),
        issues, limitations: String(audit.limitations || "AI visual analysis is advisory. It does not perform biometric face recognition, pixel-level matching, or guarantee that a video generator will preserve identity.") },
      model: selectedModel, visionModel: selectedVisionModel, provider: "ollama"
    });
  } catch (error) {
    const message = error.message || "Visual identity audit failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/review-plan", async (req, res) => {
  const { model, scenario, current } = req.body || {};
  if (!current || !Array.isArray(current.timeline)) return res.status(400).json({ error: "The current production plan is missing." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const requestedEnd = Number(current.auditWindow?.endSeconds ?? 200);
  const auditEndSeconds = Math.max(0, Math.min(200, Number.isFinite(requestedEnd) ? requestedEnd : 200));
  const safePlan = {
    scenario: String(scenario || "").slice(0, 6000),
    auditWindow: { startSeconds: 0, endSeconds: auditEndSeconds, maxSeconds: 200 },
    settings: current.settings || {}, scenes: current.scenes || [], summaryText: current.summaryText || "", styleOpening: current.styleOpening || "",
    continuity: current.continuity || {}, spatialMap: current.spatialMap || {},
    characters: current.characterMap || [], props: current.propMap || [], storyBible: current.storyBible || {}, timeline: current.timeline || [],
    references: current.references || []
  };
  const system = `You are the AI Film Continuity Auditor and a meticulous film script supervisor. Audit only the supplied production evidence; never invent canon. Treat confirmed Story Bible entries as authoritative and openThreads/unresolved facts as unresolved, not facts. The requested audit window is 0 to ${auditEndSeconds} seconds (hard maximum 200 seconds). Use shot start/end values when present; otherwise derive order and cumulative timing from scene and shot durations. Flag when timing data is absent or cannot be mapped instead of fabricating timestamps. Audit ALL of these dimensions: (1) character identity and stable facial/body appearance; (2) costume, wardrobe, hairstyle, accessories, injuries and physical condition; (3) props including identity, ownership, holder, handovers, duplication, disappearance and spatial position; (4) location geography, room orientation, anchors, blocking and character positions; (5) chronology, elapsed time, day/night and impossible or overlapping progression; (6) transitions, prior-scene ending, next-scene opening and action carry-over; (7) every generated scene prompt against shared Story Bible premise, world rules, character facts, prop facts, continuity rules and unresolved threads. Also assess camera axis/screen direction and reference authority/scope. Compare adjacent scenes and shots, not just isolated records. Distinguish definite contradictions from ambiguity or missing information. Do NOT rewrite or repair anything. Return ONLY valid JSON in this exact shape: {"overall":"Consistent"|"Review recommended"|"Conflicts found","summary":"short assessment","issues":[{"severity":"high"|"medium"|"low","category":"Character identity"|"Wardrobe / physical state"|"Prop continuity"|"Location / spatial continuity"|"Chronology"|"Scene transition"|"Story Bible conflict"|"Camera continuity"|"Reference conflict"|"Scenario mismatch"|"Audio"|"Other","title":"short title","detail":"specific explanation grounded in supplied fields; include timestamps or scene identifiers when available","affected":"scene/shot/character/prop identifiers or section","suggestion":"a concrete optional fix"}]}. Only report actionable issues supported by supplied data. Do not infer a missing handover or costume change as definite if the evidence is ambiguous. If there are no issues, return an empty issues array and say so. Maximum 20 issues. This is advisory analysis, not a guarantee of renderer behavior.`;
  try {
    const raw = await ollamaChat({ model: selectedModel, messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(safePlan, null, 2) }], options: { temperature: 0.1 }, keep_alive: "5m", format: "json" });
    let review;
    try { review = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model did not return a valid consistency report. Try again."); }
    const allowedSeverity = new Set(["high", "medium", "low"]);
    const issues = Array.isArray(review.issues) ? review.issues.slice(0, 20).filter(x => x && allowedSeverity.has(x.severity)).map(x => ({ severity: x.severity, category: String(x.category || "Other").slice(0, 60), title: String(x.title || "Potential conflict").slice(0, 160), detail: String(x.detail || "").slice(0, 600), affected: String(x.affected || "").slice(0, 160), suggestion: String(x.suggestion || "").slice(0, 400) })) : [];
    const overall = ["Consistent", "Review recommended", "Conflicts found"].includes(review.overall) ? review.overall : (issues.some(x => x.severity === "high") ? "Conflicts found" : issues.length ? "Review recommended" : "Consistent");
    res.json({ review: { overall, summary: String(review.summary || "Review complete.").slice(0, 600), issues, auditEndSeconds }, model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Local consistency review failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/generate", async (req, res) => {
  const {
    scenario, duration, aspect, resolution, style, camera, motion,
    startImageId, finalImageId, references = [], images = [],
    keepCharacters, keepEnvironment, lockEnvironment, lockWardrobe, propContinuity = "", includeTimeline, negative, model,
    visionModel, timeline = [], scenes = [], activeSceneId = "", prompt_continuity_context = null, summaryText = "", styleOpening = "", audioMode = "", soundscape = "", music = "", characterMap = [], propMap = [], spatialMap = {}, qualityReport = [], referenceConflicts = [], promptSections = {}, storyBible = {}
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
    const continuityContext = prompt_continuity_context || buildPromptContinuityContext({ scenario, scenes, timeline, spatialMap, activeSceneId, summaryText, styleOpening });
    const effectiveSpatialMap = continuityContext.global_spatial_map_conflicts_with_scene_location && continuityContext.canonical_environment
      ? { orientation: `Follow the authored location for scene ${continuityContext.canonical_environment.scene_title || continuityContext.canonical_environment.location}.`, anchor: continuityContext.canonical_environment.fixed_spatial_anchors, preserveBackground: false }
      : spatialMap;
    // Analyze each image separately and sequentially. keep_alive: 0 asks Ollama to
    // release the vision model after each request, helping 8 GB GPUs share memory.
    const imageDescriptions = [];
    for (const image of images) {
      if (!image?.base64 || !image?.id) continue;
      if (image.base64.length > 12_000_000) {
        throw new Error(`${image.name || image.id} is too large after local image resizing. Try a smaller image.`);
      }
      const roleLabel = image.role === "start" ? "opening/start frame" : image.role === "final" ? "ending/final frame" : `${image.category || "reference"} reference`;
      const referencePurpose = image.referenceRole || roleLabel;
      const usageNotes = image.usageNotes || "No additional usage notes supplied.";
      const description = await ollamaChat({
        model: selectedVisionModel,
        messages: [{
          role: "user",
          content: `Analyze this image for a MiniMax H3 video prompt. Token: ${image.id}. Slot: ${roleLabel}. User-assigned control: ${referencePurpose}. Authority level: ${image.authority || "Supporting reference"}. Applies to: ${image.appliesTo || "Not specified"}. User relationship notes: ${usageNotes}. Prioritize visual evidence relevant to the assigned control and scope. Describe only visible facts; do not infer hidden details. Identify the exact details this image should govern and any visible continuity anchors.`,
          images: [image.base64]
        }],
        options: { temperature: 0.2 },
        keep_alive: 0
      });
      imageDescriptions.push({ id: image.id, name: image.name || image.id, category: image.category, role: image.role, referenceRole: image.referenceRole, usageNotes: image.usageNotes, authority: image.authority || "Supporting reference", appliesTo: image.appliesTo || "", sequence: image.sequence, description });
    }

    const referenceList = [
      ...(startImageId ? [{ id: startImageId, role: "START FRAME", control: imageDescriptions.find((item) => item.id === startImageId)?.referenceRole || "Exact opening composition", authority: imageDescriptions.find((item) => item.id === startImageId)?.authority || "Primary authority", scope: imageDescriptions.find((item) => item.id === startImageId)?.appliesTo || "Opening composition", relationship_notes: imageDescriptions.find((item) => item.id === startImageId)?.usageNotes || "", instruction: "Use as the exact opening visual reference." }] : []),
      ...references.map((r) => { const detail = imageDescriptions.find((item) => item.id === r.id); return { id: r.id, role: r.category || "REFERENCE", control: detail?.referenceRole || "General visual reference", authority: detail?.authority || "Supporting reference", scope: detail?.appliesTo || "", relationship_notes: detail?.usageNotes || "", instruction: "Use only for its assigned visual responsibility; do not transfer unrelated details." }; }),
      ...(finalImageId ? [{ id: finalImageId, role: "FINAL FRAME", control: imageDescriptions.find((item) => item.id === finalImageId)?.referenceRole || "Target ending composition", authority: imageDescriptions.find((item) => item.id === finalImageId)?.authority || "Primary authority", scope: imageDescriptions.find((item) => item.id === finalImageId)?.appliesTo || "Ending composition", relationship_notes: imageDescriptions.find((item) => item.id === finalImageId)?.usageNotes || "", instruction: "Guide the video toward this final visual composition." }] : [])
    ];

    const system = `You are a professional AI video prompt writer. Transform the user's scenario, settings, and locally analyzed image descriptions into a clear, detailed, production-ready MiniMax H3 prompt.

Rules:
- Preserve the user's story, characters, actions, and intended meaning. Do not add plot events that were not requested.
- Treat the supplied project Story Bible as established canon. Preserve its confirmed facts across every shot; do not invent resolutions for open threads or contradict canon to make a shot more dramatic.
- Use exact image reference tokens such as <Picture1>. Never invent, renumber, omit, or alter supplied tokens.
- Treat each image description as visual evidence for its matching token. Do not confuse one reference with another.
- Explicitly explain what each image controls using its assigned control role, authority level, scope, and relationship notes. A primary authority governs only its stated scope; supporting references may add detail but must not override primary references; inspiration-only references may influence mood but must not dictate exact identity, layout, or object design. Keep image responsibilities separate.
- When environment locking is enabled, treat the assigned environment image(s) as authoritative for architecture, spatial layout, furniture placement, central aisle, entrances, and lighting direction. Do not redesign, rearrange, add, or remove structural elements unless the user explicitly requests it.
- When character/wardrobe locking is enabled, preserve each referenced character's face, age appearance, hairstyle, clothing layers, accessories, and silhouette across every shot. Do not merge identities or transfer clothing between characters.
- Follow the structured character relationship map. Each named character must match its assigned image token, story role, and continuity requirements; never merge identities or transfer appearance between characters.
- Follow the structured prop ownership map. Each named prop must match its assigned reference and owner/handler; preserve its handling rules and physical possession across shots. Never duplicate, swap, teleport, or silently transfer a prop.
- The prompt_continuity_context object is a mandatory deterministic continuity brief. Follow its source_of_truth_order exactly. Treat authored_scene_locations and canonical_environment as hard constraints.
- Treat the authored scene location and scene description as the authority for what physical environment exists. A global geography map is subordinate and must be ignored where it contradicts an explicitly authored scene location. Never import architecture, furniture, guests, or spatial anchors from another location. Use only the effective scene geography map supplied in the user data. Character default zones and facing directions establish their baseline blocking. A per-shot zone override takes precedence for that shot only.
- When preserve_background_positions is enabled, background guests retain their assigned seating and positions across camera angle changes; a new camera view must not rearrange the room or move extras. Camera reframing changes what is visible, not the underlying geography.
- A character changing zones must follow a physically plausible, explicitly described path. Do not teleport characters between seats, aisle, platform, or room zones. Respect shot-by-shot zone overrides and report unexplained jumps rather than inventing choreography.
- For start and final frames, preserve their distinct roles and describe a coherent transition between them without changing unrelated design details.
- Describe visible actions chronologically with physically plausible movement and continuity.
- Treat each timeline entry as a complete shot-direction record. Respect its camera angle, framing/shot size, camera movement, screen direction/axis, character blocking, transition, and optional dialogue fields.
- Treat storyboard reference tokens and storyboard notes on each timeline entry as additional visual planning guidance. A schematic storyboard is only a blocking/composition aid, not a literal image reference; do not invent visual elements from it.
- Treat each shot's cinematic coverage plan as explicit editorial intent: honor its coverage role (master, two-shot, over-the-shoulder, single, reaction, insert, cutaway, POV), visible-character list, focus subject, eyeline target, camera side of the 180-degree axis, and paired reverse-shot ID. Do not add coverage shots that are not present in the authored timeline.
- Keep paired reverse shots on a consistent established axis and maintain matching eyelines, screen positions, and shot/reverse-shot geography. A camera-side change requires a clearly motivated axis crossing or a neutral re-establishing shot; never reverse left/right relationships merely to vary composition.
- Camera coverage changes what the viewer sees, not the room's physical layout or the positions of off-screen characters. Do not relocate background guests to fit a new frame.
- Keep screen direction and the 180-degree axis consistent across adjacent shots unless the user explicitly directs a motivated axis change. Do not reverse travel direction or swap left/right character positions accidentally.
- Blocking must preserve character positions, entrances/exits, spacing, gaze, movement paths, and prop possession. Do not add unrequested choreography.
- Treat each shot's characterStates as an explicit continuity ledger: preserve visibility status (present, entering, exiting, off-screen) and the stated position/eyeline. Do not make a character reappear after being off-screen or exiting unless the shot explicitly marks an entrance or describes the transition.
- Treat each shot's propStates as an explicit possession ledger: preserve the named holder or stationary/off-screen state and the stated location/handling. A change of holder requires an explicitly described handover, pass, placement, or pickup; never silently transfer an object.
- When adjacent shot ledger entries show a character changing sides, describe a clear motivated crossing path only if the user supplied one. Otherwise preserve the established screen side and flag the inconsistency rather than inventing movement.
- The continuity ledger is more specific than generic blocking prose when both are supplied. If they contradict, preserve the user's exact authored instructions and surface the conflict clearly instead of silently choosing.
- Treat dialogue as exact user-authored text. Do not invent dialogue; if the field is empty, do not add speech. Preserve any supplied speaker and timing notes.
- Make transitions between shots coherent. Do not describe a cut and a continuous take for the same boundary.
- Review the supplied reference conflict findings. If two images claim the same exclusive authority, explain the conflict and preserve the user-authored notes rather than guessing which image wins. Findings are advisory.
- Review the supplied rule-based quality inspection findings. Do not silently change user-authored timing or story beats to hide a warning; preserve intent and add a concise clarification note in the prompt only when a conflict cannot be reconciled.
- If timeline is enabled, use the user-authored shot timeline in its exact chronological order and preserve its shot count and time ranges. The timeline is coverage structure, not permission to omit story beats: every explicit event in the scenario and authored scene descriptions must appear in the appropriate existing shot when feasible. In particular, complete an action through its stated outcome (for example, opening an envelope includes showing/reading the letter and its stated revelation when the source says so). Do not add a shot or invent an event. If a beat cannot fit, clearly identify it as not depicted rather than imply it happened off-screen.
- Use the supplied scene summary and style opening as the prompt foundation, without contradicting the scenario.
- Include the supplied audio mode, environmental sound effects, and music direction as separate audio guidance. Do not invent dialogue.
- Include concise negative instructions only when enabled.
- Do not claim undocumented MiniMax parameters or unsupported controls. Output only the finished prompt with useful section headings.`;

    const user = {
      scenario,
      video_settings: { duration_seconds: duration, aspect_ratio: aspect, resolution_target: resolution, visual_style: style, camera_direction: camera, motion_direction: motion },
      image_references: referenceList,
      locally_analyzed_images: imageDescriptions,
      project_story_bible: storyBible,
      authored_scenes: scenes,
      active_scene_id: activeSceneId,
      prompt_continuity_context: continuityContext,
      scene_geography_and_choreography_map: effectiveSpatialMap,
      scene_summary: continuityContext.scene_summary_conflicts_with_scene_location ? (scenes.find(scene => String(scene.id) === String(activeSceneId))?.description || scenario) : summaryText,
      style_opening: continuityContext.style_opening_conflicts_with_scene_location ? "Use the selected visual style without importing location-specific set dressing." : styleOpening,
      user_authored_shot_timeline: timeline,
      audio_direction: { mode: audioMode, environmental_sound_and_effects: soundscape, music_direction: music },
      consistency: { preserve_character_consistency: !!keepCharacters, preserve_environment_consistency: !!keepEnvironment, lock_environment_architecture_and_layout: !!lockEnvironment, lock_character_identity_and_wardrobe: !!lockWardrobe },
      character_relationship_map: characterMap,
      prop_ownership_map: propMap,
      prop_ownership_and_continuity_rules: propContinuity,
      pre_generation_quality_inspection: qualityReport,
      reference_conflict_inspection: referenceConflicts,
      requested_prompt_sections: promptSections,
      include_chronological_timeline: !!includeTimeline && promptSections.shots !== false,
      include_negative_instructions: !!negative && promptSections.negative !== false,
      output_request: `Write one coherent MiniMax H3 video prompt. Include these requested sections only where relevant: ${Object.entries(promptSections).filter(([,v])=>v).map(([k])=>k).join(", ") || "core scene description only"}. Address any supplied quality-inspection warnings transparently without inventing new events or silently changing the user’s timing. Include detailed reference, character, environment, shot, camera, and audio guidance only when the corresponding requested section is enabled; preserve essential safety and continuity constraints from the supplied data. Use only supplied shot beats; do not fabricate events.`
    };

    const modelPrompt = await ollamaChat({
      model: selectedModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(user, null, 2) }
      ],
      options: { temperature: 0.65 },
      keep_alive: "5m"
    });

    const continuityLines = [];
    for (const lock of continuityContext.scene_environment_locks || []) {
      continuityLines.push(`Environment continuity lock for ${lock.scene_title || lock.location}: This scene takes place in ${lock.location}. Keep its camera and action within this location. Preserve these spatial anchors: ${lock.fixed_spatial_anchors}. Do not import a different venue or architecture.`);
    }
    for (const action of continuityContext.authored_scene_actions_that_must_not_be_lost || []) {
      continuityLines.push(`Required authored scene action (preserve its complete outcome): ${action}`);
    }
    const continuityAppendix = continuityLines.length
      ? `\n\n### Mandatory Story & Environment Continuity Locks\n${continuityLines.map(line => `- ${line}`).join("\n")}`
      : "";
    const prompt = `${modelPrompt.trim()}${continuityAppendix}`;
    res.json({ prompt, imageDescriptions, model: selectedModel, visionModel: selectedVisionModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "Local image analysis or prompt generation failed.";
    const status = /not found|pull model/i.test(message) ? 400 : 502;
    res.status(status).json({ error: message });
  }
});

app.post("/api/one-shot/generate", async (req, res) => {
  const { originalScenario, sourceLabel = "user-provided scenario", scenes = [], style = "Cinematic realism", aspect = "16:9", model } = req.body || {};
  const source = String(originalScenario || "").trim();
  if (!source) return res.status(400).json({ error: "Provide the original scenario before generating a one-shot prompt." });
  if (source.length > 30000) return res.status(413).json({ error: "Original scenario exceeds 30,000 characters. Split the episode or shorten the source." });
  if (!Array.isArray(scenes) || scenes.length > 30) return res.status(400).json({ error: "Scene context must contain no more than 30 scenes." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const compactScenes = scenes.map((scene, index) => ({
    order: index + 1,
    title: String(scene?.title || ""),
    description: String(scene?.description || ""),
    location: String(scene?.location || ""),
    time: String(scene?.time || ""),
    durationEstimateSeconds: Number(scene?.duration) || null,
    costumes: String(scene?.costumes || ""),
    props: String(scene?.props || ""),
    transition: String(scene?.transition || "")
  }));
  const system = `You are a senior screenplay-faithful AI video prompt engineer specializing in MiniMax H3. Create ONE unified master video-generation prompt from the ORIGINAL SCENARIO. This means one master prompt for the whole story, not necessarily one uninterrupted camera take.
SOURCE AUTHORITY:
- The original scenario is the sole authority for plot, characters, actions, dialogue, chronology, locations, and props.
- Scene notes and existing per-scene prompts are optional secondary context. They may clarify production interpretation but must never override or silently alter the original scenario.
- If the original says the screenplay is novel-style and has no storyboard, do not claim camera angles, shot list, or exact duration came from an approved storyboard.
- Do not force a 30-second duration. Runtime authority: honor an explicit total runtime stated anywhere in the original scenario. If the source explicitly specifies 600 seconds / 10 minutes, the finished video must target exactly 600 seconds. The source may omit per-scene durations; allocate the runtime across the supplied beats using restrained performance pauses, reactions, blocking, atmosphere, and transitions. Do not invent plot events or pad with unrelated material. If no total runtime is explicitly supplied, do not invent an exact runtime; label any estimate as an editorial recommendation.
- Dialogue/audio language authority: explicit language requirements in the scenario override the language in which the scenario was typed. If the scenario says all dialogue and audio must be Chinese, write every spoken line, narration, voice-over, and vocalization in natural, fluent Mandarin Chinese (Simplified Chinese characters in the prompt). Translate English dialogue faithfully into Chinese, preserving intent, emotional tone, speaker, and sequence; do not leave English dialogue untranslated. No English speech, English voice-over, or English ad-libs. Non-verbal ambience, music, and sound effects may be used without spoken words. Keep character names consistent and do not translate or rename them inconsistently.
- Preserve every meaningful story beat, every named character, character appearance, wardrobe, prop identity/ownership, location, chronology, and ending hook. Preserve dialogue verbatim only when no explicit translation/language requirement overrides the source wording; otherwise translate faithfully as specified above.
- Never invent plot events, dialogue, supernatural effects, characters, locations, props, or outcomes.
- Where technical details are unspecified, make restrained production recommendations and label them as production choices rather than source facts.
- Resolve contradictions by following the original scenario and list unresolved ambiguities in a short "Production notes / unresolved source gaps" section. Do not silently guess.
MANDATORY POSITIVE / NEGATIVE / CONSISTENCY / SMOOTHNESS RULES:
- Include a clearly labeled GLOBAL POSITIVE PROMPT covering photorealistic materials and skin, coherent anatomy, stable character identity, wardrobe, props, environment, physically plausible weight/gravity/contact, natural facial expressions, motivated camera movement, temporal stability, and smooth transitions.
- Include a clearly labeled GLOBAL NEGATIVE PROMPT covering cartoon/CGI-looking output when realism is requested, waxy/plastic skin, identity drift, age/body/face changes, wardrobe or prop discontinuity, extra/missing fingers or limbs, deformed anatomy, floating/teleporting objects, impossible motion, foot sliding, jitter, flicker, warping, abrupt unmotivated camera changes, inconsistent lighting, text artifacts, and unsupported story additions.
- Include scene/action-specific positive and negative constraints in the chronological beat sequence. Global rules apply to every beat; scene-specific rules may add detail but must not contradict global locks or source facts.
- Smoothness rules must preserve action anticipation, contact, follow-through, momentum, screen direction, character positions, prop state, and transition continuity. Do not invent intermediate story events.
- Distinguish required source facts from restrained production recommendations. Never claim these textual rules guarantee perfect rendered video.
OUTPUT:
Write a single complete, coherent, copy-ready prompt with headings for source-faithful story/action progression, global positive rules, global negative rules, scene-specific positive/negative constraints, character identity locks, environment/prop continuity, realistic physics and smooth motion, cinematic direction, dialogue/audio, and final validation. Include a chronological beat sequence that covers the entire source. Keep the prompt detailed enough for production but avoid duplicating the same instructions. Explicit language requirements in the source take precedence over the language used to write the source: when Chinese is required, all spoken dialogue, narration, voice-over, and vocalizations must be natural Mandarin Chinese in Chinese characters; translate English dialogue faithfully rather than retaining English spoken lines. Honor any explicit total runtime, including 600 seconds / 10 minutes, and allocate time across the provided beats without adding plot. The result must be one master prompt, not separate independent prompts.`;
  try {
    const prompt = await ollamaChat({
      model: selectedModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify({
          original_scenario_verbatim: source,
          source_label: String(sourceLabel || "user-provided scenario"),
          mandatory_source_use: "The prompt must visibly describe the exact events, characters, relationships, props, locations, chronology, ending, and dialogue present in original_scenario_verbatim. Do not replace the source with generic cinematic instructions. If the source explicitly requires a spoken language, obey it even if the scenario is written in English; translate dialogue faithfully into the required language. Honor an explicit total runtime. Do not add plot events to fill runtime.",
          optional_scene_context_not_authoritative: compactScenes,
          visual_style_preference: style,
          aspect_ratio_preference: aspect,
          instruction: "Create the master prompt from the original scenario. Honor explicit total runtime and spoken-language requirements even when the scenario text is written in another language. Do not claim a storyboard exists when none was supplied."
        }, null, 2) }
      ],
      options: { temperature: 0.25 },
      keep_alive: "5m"
    });
    const sourceBlock = `\n\n### AUTHORITATIVE ORIGINAL SCENARIO — VERBATIM\nThe following source text is the story authority. Preserve its characters, events, chronology, dialogue, props, locations, and ending exactly; do not invent or omit story beats.\n\n${source}`;
    const finalPrompt = `${prompt.trim()}${sourceBlock}`;
    res.json({ prompt: finalPrompt, model: selectedModel, provider: "ollama", sourceCharacters: source.length, sceneContextCount: compactScenes.length, sourceLabel: String(sourceLabel || "user-provided scenario") });
  } catch (error) {
    const message = error.message || "One-shot prompt generation failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/one-shot/verify", async (req, res) => {
  const { originalScenario, prompt, model } = req.body || {};
  const source = String(originalScenario || "").trim();
  const candidate = String(prompt || "").trim();
  if (!source || !candidate) return res.status(400).json({ error: "Both the original scenario and candidate one-shot prompt are required." });
  if (source.length > 30000 || candidate.length > 60000) return res.status(413).json({ error: "Scenario or prompt is too long for one verification request." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const system = `You are an adversarial but fair screenplay-to-video-prompt compliance auditor. Compare the candidate prompt against the original scenario. Do not rewrite the prompt. Return ONLY valid JSON:
{"summary":"...","categories":[{"id":"source_fidelity|character_consistency|chronology_actions|environment_props|camera_direction|timing_transitions|dialogue_audio|h3_suitability","status":"pass|partial|fail","evidence":"specific evidence from source and candidate","issues":["specific actionable defect"]}],"findings":[{"severity":"critical|high|medium|low","category":"...","issue":"specific defect","correction":"specific repair","sourceEvidence":"short source evidence"}],"limitations":["genuine limitation or missing source detail"]}.
Return exactly eight category entries, one per required id, no duplicates. The server calculates the score; do not output a score.
RUBRIC:
source_fidelity: all essential beats and source facts retained; no unsupported plot changes.
character_consistency: named characters' age/appearance/wardrobe/accessories and roles remain stable.
chronology_actions: every action and outcome appears in correct order with physically plausible continuity.
environment_props: locations, time of day, prop identity, ownership, handling and state are consistent.
camera_direction: cinematic guidance is usable and does not contradict source; if source has no storyboard, reasonable production choices are allowed when not falsely presented as source-approved.
timing_transitions: no impossible compression, missing beats, or contradictory transitions. Honor an explicit total runtime exactly; when scene durations are absent, pacing allocations may be labeled production recommendations. If source provides no total duration, a clearly labeled estimate is acceptable.
dialogue_audio: every dialogue line is assigned to the correct speaker and preserves meaning, intent, and emotional tone. Explicit language requirements override source-text language; if Chinese is required, all spoken content must be natural Mandarin Chinese, with supplied English dialogue faithfully translated and no English spoken lines.
h3_suitability: one coherent master prompt, actionable MiniMax H3 instructions, explicit positive and negative rules, realism, physical plausibility, smooth motion and temporal consistency, no fake claims about unsupported model parameters.
ADDITIONAL REQUIRED CHECKS — SEMANTIC / ADVERSARIAL REVIEW:
- Build a private source-fact ledger before scoring: list every named character, supplied appearance/wardrobe detail, location/time, prop and its owner/state, ordered action/outcome, exact dialogue line and ending beat. Compare each ledger item with the candidate; do not rely on keyword presence alone.
- Check chronology as state transitions: who is where, which hand holds each prop, what changes after physical contact, and what remains unchanged. Flag impossible jumps, duplicated actions, missing consequences, unexplained prop transfers, and character teleportation.
- Check positive/negative conflicts at the same scope. A negative rule must not prohibit a required source action or required visual effect. Global rules apply by default; a source-supported scene-specific exception may narrow a global rule, but must be explicit and must not silently change identity, wardrobe, location, or story facts.
- Check camera and motion instructions for mutually incompatible simultaneous demands (for example, locked-off camera and continuous tracking in the same moment), unclear screen direction, abrupt position changes, missing anticipation/contact/follow-through, foot sliding, momentum resets, and transitions that skip required beats. Distinguish intentional cuts from continuity errors.
- Check realism without over-constraining the story: natural anatomy, facial expressions, gaze, hand-object contact, weight transfer, gravity, collisions, shadows/reflections, material response, and temporal stability. Avoid treating stylistic slow motion or supernatural source events as errors when explicitly required by the source.
- Check dialogue meaning, speaker attribution, intent, and emotional tone against the source. Explicit spoken-language requirements override the source text's writing language; verify faithful translation into the required language (for example, Mandarin Chinese) and reject untranslated English spoken lines when Chinese is required. Do not invent lip-sync guarantees or unsupported audio controls.
- Check every scene/beat has both applicable positive and negative constraints, while avoiding generic repetitive filler. Scene constraints must be concrete and traceable to the source or clearly labeled production recommendations.
- For every finding, provide the affected source beat or exact short source evidence, describe the consequence in the candidate, and give a minimal source-faithful repair. If evidence is insufficient, mark partial and state what cannot be verified instead of guessing.
- Never award pass solely because headings or keywords exist. Assess whether instructions are specific, mutually compatible, complete for the source, and operational for video generation. Missing or contradictory rules must be reported under the relevant category.
STATUS RULES:
pass only when the category is fully satisfied and issues is empty. partial when a non-critical weakness or unverifiable detail remains. fail for a material contradiction, omission, or unsupported addition. If no storyboard/timing exists in source, do NOT automatically fail; judge whether candidate transparently treats technical choices as recommendations. Cite concise exact evidence from the supplied texts, never invent evidence. Put all material defects in findings. If any finding exists, at least one relevant category must be partial or fail.`;
  try {
    const raw = await ollamaChat({
      model: selectedModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify({ original_scenario: source, candidate_one_shot_prompt: candidate }, null, 2) }
      ],
      options: { temperature: 0.1 },
      keep_alive: "5m",
      format: "json"
    });
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^\u0060{3}(?:json)?\s*/i, "").replace(/\s*\u0060{3}$/, "")); }
    catch { throw new Error("The verifier returned invalid JSON. Try again or choose a stronger local model."); }
    const expected = ["source_fidelity", "character_consistency", "chronology_actions", "environment_props", "camera_direction", "timing_transitions", "dialogue_audio", "h3_suitability"];
    if (!Array.isArray(parsed.categories) || parsed.categories.length !== expected.length ||
        !Array.isArray(parsed.findings) ||
        new Set(parsed.categories.map(item => item?.id)).size !== expected.length ||
        expected.some(id => !parsed.categories.some(item => item.id === id))) {
      throw new Error("The verifier did not return exactly eight unique required rubric categories. Retry verification.");
    }
    const result = calculateOneShotScore(parsed);
    res.json({ ...result, model: selectedModel, provider: "ollama", verifiedAt: new Date().toISOString() });
  } catch (error) {
    const message = error.message || "One-shot prompt verification failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

app.post("/api/one-shot/repair", async (req, res) => {
  const { originalScenario, prompt, audit, model } = req.body || {};
  const source = String(originalScenario || "").trim();
  const candidate = String(prompt || "").trim();
  if (!source || !candidate || !audit) return res.status(400).json({ error: "Original scenario, candidate prompt, and verification findings are required." });
  if (source.length > 30000 || candidate.length > 60000) return res.status(413).json({ error: "Scenario or prompt is too long for one repair request." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const system = `You are a precision prompt-repair editor. Repair the candidate master video prompt using ONLY the supplied original scenario and verification findings.
Rules:
- Preserve every original story fact, all exact dialogue, chronological order, character descriptions, costumes, props, locations, and ending.
- Fix every listed issue and only make changes supported by the original source.
- Do not add plot, dialogue, characters, locations, props, actions, powers, or outcomes.
- Do not invent exact duration or claim an unprovided storyboard exists. Label any technical direction not specified in source as a production recommendation.
- Keep one unified master prompt, not a set of independent scene prompts.
- Ensure the repaired prompt explicitly contains global positive rules, global negative rules, photorealism/physical realism constraints, character/wardrobe/prop/environment locks, and smooth-motion/temporal-continuity rules.
- Repair chronology as explicit state transitions: preserve positions, prop ownership/hand, contact, consequence, momentum, screen direction, and final state across adjacent beats.
- Resolve positive/negative conflicts by preserving source-required actions and effects. Keep global defaults and add only narrowly scoped, source-supported scene exceptions.
- Replace vague quality adjectives with concrete observable direction (for example, hand closes around the document, fingers maintain contact, wrist and arm follow the movement) only when consistent with the source.
- Preserve exact dialogue and speaker attribution. Never fill source gaps with invented plot details; list unresolved ambiguities instead.
- Remove redundant or mutually incompatible instructions without weakening any required source beat.
- Do not claim the prompt has passed; the independent verifier will score it again.
- Output ONLY the complete revised prompt, no explanation or markdown code fences.`;
  try {
    const revised = await ollamaChat({
      model: selectedModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify({ original_scenario: source, candidate_prompt: candidate, required_repairs: audit.findings || [], category_reviews: audit.categories || [], previous_summary: audit.summary || "" }, null, 2) }
      ],
      options: { temperature: 0.15 },
      keep_alive: "5m"
    });
    res.json({ prompt: revised.trim(), model: selectedModel, provider: "ollama" });
  } catch (error) {
    const message = error.message || "One-shot prompt repair failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});


app.post("/api/video/verify-output", async (req, res) => {
  const { originalScenario, approvedPrompt, frames = [], model } = req.body || {};
  const source = String(originalScenario || "").trim();
  const prompt = String(approvedPrompt || "").trim();
  if (!source || !prompt) return res.status(400).json({ error: "The original scenario and approved master prompt are both required." });
  if (source.length > 30000 || prompt.length > 60000) return res.status(413).json({ error: "Scenario or prompt exceeds the supported length." });
  if (!Array.isArray(frames) || frames.length < 3 || frames.length > 12) return res.status(400).json({ error: "Provide between 3 and 12 sampled video frames." });
  let totalBytes = 0;
  for (const frame of frames) {
    if (!frame?.base64 || !Number.isFinite(Number(frame.timestamp))) return res.status(400).json({ error: "Every frame needs image data and a timestamp." });
    if (!/^image\/(jpeg|png|webp)$/.test(String(frame.mimeType || "image/jpeg"))) return res.status(400).json({ error: "Frames must be JPEG, PNG, or WebP images." });
    if (frame.base64.length > 7_000_000) return res.status(413).json({ error: "A sampled frame is too large. Reduce the frame resolution and retry." });
    totalBytes += frame.base64.length;
  }
  if (totalBytes > 36_000_000) return res.status(413).json({ error: "Combined frame data is too large. Use fewer or smaller samples." });
  const selectedModel = String(model || DEFAULT_VISION_MODEL).trim();
  const frameImages = frames.map(frame => String(frame.base64).replace(/^data:image\/(?:jpeg|png|webp);base64,/, ""));
  const frameIndex = frames.map((frame, index) => ({ frame: index + 1, timestamp_seconds: Number(Number(frame.timestamp).toFixed(2)) }));
  const system = `You are a strict visual script supervisor evaluating an ACTUAL GENERATED VIDEO using only the supplied sampled frames. The original scenario is story authority; the approved master prompt is the intended visual execution. Compare visible evidence in the supplied frames against both. Do not infer events between samples or claim an action happened if the frames do not show evidence. Do not reward the prompt's description as proof that the video contains it. Assess only what is visibly supported. If a category cannot be confidently verified from these sparse samples, mark partial and explain the sampling limitation; never guess pass. Return ONLY JSON with exactly this shape: {"summary":"...","categories":[{"id":"story_beat_visibility|character_identity|wardrobe_appearance|prop_continuity|environment_continuity|action_physics|visual_effects|ending_match","status":"pass|partial|fail","evidence":"...","issues":[]}],"findings":[{"severity":"critical|high|medium|low","category":"...","issue":"...","correction":"...","timestamp":0,"evidence":"..."}],"limitations":[]}. Include exactly eight unique categories, one for each required id. Pass only when the supplied frames visibly support the expected visual requirements; partial when evidence is incomplete; fail when visible evidence contradicts the source/prompt or a key visible requirement is absent. Findings must cite frame number and timestamp when possible. Keep claims conservative. Do NOT assess dialogue, Mandarin pronunciation, audio, music, lip synchronization, exact motion between sampled frames, or any unsampled part of the video; explicitly list these limitations. Do not treat absence from a sampled frame as proof that an event never occurs.`;
  const user = { original_scenario: source, approved_master_prompt: prompt, sampled_frame_index: frameIndex, review_instruction: "Compare the visible video frames against the original scenario and approved prompt. Identify actual visual mismatches, not hypothetical prompt risks." };
  try {
    const raw = await ollamaChat({ model: selectedModel, messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(user, null, 2), images: frameImages }], options: { temperature: 0.1 }, keep_alive: "5m", format: "json" });
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The vision model returned invalid JSON. Retry with a compatible vision model."); }
    const expected = ["story_beat_visibility", "character_identity", "wardrobe_appearance", "prop_continuity", "environment_continuity", "action_physics", "visual_effects", "ending_match"];
    if (!Array.isArray(parsed.categories) || parsed.categories.length !== 8 || new Set(parsed.categories.map(item => item?.id)).size !== 8 || expected.some(id => !parsed.categories.some(item => item.id === id)) || !Array.isArray(parsed.findings)) {
      throw new Error("The vision model did not return all eight required visual review categories. Retry the verification.");
    }
    const result = calculateVideoOutputScore(parsed);
    res.json({ ...result, sampledFrames: frameIndex, model: selectedModel, provider: "ollama", verifiedAt: new Date().toISOString() });
  } catch (error) {
    const message = error.message || "Generated video verification failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});


app.post("/api/video/correction-plan", async (req, res) => {
  const { originalScenario, approvedPrompt, findings = [], durationSeconds, model } = req.body || {};
  const source = String(originalScenario || "").trim();
  const prompt = String(approvedPrompt || "").trim();
  const duration = Number(durationSeconds);
  if (!source || !prompt) return res.status(400).json({ error: "The original scenario and approved master prompt are required." });
  if (source.length > 30000 || prompt.length > 60000) return res.status(413).json({ error: "Scenario or prompt exceeds the supported length." });
  if (!Array.isArray(findings) || findings.length < 1 || findings.length > 40) return res.status(400).json({ error: "A correction plan requires 1–40 verified video findings." });
  if (!Number.isFinite(duration) || duration <= 0 || duration > 3600) return res.status(400).json({ error: "Provide the generated video's duration in seconds." });
  const selectedModel = String(model || DEFAULT_MODEL).trim();
  const indexedFindings = findings.map((item, index) => ({
    findingId: index + 1,
    severity: ["critical", "high", "medium", "low"].includes(item?.severity) ? item.severity : "medium",
    category: String(item?.category || "visual_review").slice(0, 100),
    issue: String(item?.issue || "Unspecified visual mismatch.").slice(0, 1000),
    suggestedCorrection: String(item?.correction || "Review the relevant segment.").slice(0, 1000),
    timestamp: Number.isFinite(Number(item?.timestamp)) && item.timestamp !== null ? Math.max(0, Math.min(duration, Number(item.timestamp))) : null,
    evidence: String(item?.evidence || "").slice(0, 700)
  }));
  const system = `You are a senior video editor and MiniMax H3 prompt engineer. Create a conservative, actionable correction plan for an already generated video. The original scenario is the story authority; the approved master prompt is the visual/style/character continuity authority; the supplied findings are the only verified defects. Do not invent additional defects or story events. Do not rewrite the entire film when only a segment is affected. Group findings that occur close together into one segment where practical. For each segment provide startSeconds and endSeconds within the video's duration, a concise issueSummary, findingIds, and a standalone replacementPrompt for regenerating ONLY that segment. Include enough preceding/following context to preserve action continuity, but do not add new plot. Explicitly preserve character identity, face, body proportions, costume, props, location, lighting, color grade, screen direction, camera axis, and established style from the approved prompt whenever applicable. Preserve exact source dialogue only if the finding requires dialogue; do not invent dialogue. If a finding has no timestamp, create a separate manualReview item and do not fabricate a time range. Do not claim to render or regenerate video. Return ONLY JSON: {"summary":"...","segments":[{"id":"segment-1","findingIds":[1],"startSeconds":0,"endSeconds":4,"issueSummary":"...","replacementPrompt":"...","continuityLocks":["..."]}],"manualReview":[{"findingId":2,"reason":"...","suggestedAction":"..."}],"globalNotes":["..."]}. Ensure each finding ID appears exactly once across segments and manualReview. Time ranges must be valid, within duration, and at least 1 second where possible. If precise boundaries are unknown, use a tight window centered on the finding timestamp and say it must be adjusted after visual review. Replacement prompts must be directly usable in an external video generator, not instructions to this assistant.`;
  try {
    const raw = await ollamaChat({ model: selectedModel, messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify({ original_scenario: source, approved_master_prompt: prompt, video_duration_seconds: duration, verified_findings: indexedFindings, instruction: "Generate only targeted segment-level correction prompts. No automatic video rendering is available in this workflow." }, null, 2) }
    ], options: { temperature: 0.2 }, keep_alive: "5m", format: "json" });
    let parsed;
    try { parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); }
    catch { throw new Error("The local model returned invalid correction-plan JSON. Retry with a compatible text model."); }
    if (!Array.isArray(parsed.segments) || !Array.isArray(parsed.manualReview) || !Array.isArray(parsed.globalNotes)) throw new Error("The model did not return the required correction-plan structure.");
    const segments = parsed.segments.slice(0, 20).map((item, index) => {
      const start = Math.max(0, Math.min(duration, Number(item.startSeconds)));
      const end = Math.max(0, Math.min(duration, Number(item.endSeconds)));
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !String(item.replacementPrompt || "").trim()) throw new Error(`Correction segment ${index + 1} is missing a valid time range or replacement prompt.`);
      return { id: String(item.id || `segment-${index + 1}`).slice(0, 50), findingIds: Array.isArray(item.findingIds) ? item.findingIds.map(Number).filter(Number.isInteger) : [], startSeconds: Number(start.toFixed(2)), endSeconds: Number(end.toFixed(2)), issueSummary: String(item.issueSummary || "Visual mismatch identified.").slice(0, 1200), replacementPrompt: String(item.replacementPrompt).slice(0, 12000), continuityLocks: Array.isArray(item.continuityLocks) ? item.continuityLocks.map(x => String(x).slice(0, 400)).slice(0, 12) : [] };
    });
    const manualReview = parsed.manualReview.slice(0, 40).map(item => ({ findingId: Number(item.findingId), reason: String(item.reason || "No reliable timestamp was available.").slice(0, 800), suggestedAction: String(item.suggestedAction || "Review the full video manually.").slice(0, 800) }));
    const covered = [...segments.flatMap(x => x.findingIds), ...manualReview.map(x => x.findingId)];
    if (indexedFindings.some(x => covered.filter(id => id === x.findingId).length !== 1)) throw new Error("The correction plan did not account for each verified finding exactly once. Retry generation.");
    res.json({ summary: String(parsed.summary || "Targeted correction plan generated.").slice(0, 2000), segments, manualReview, globalNotes: parsed.globalNotes.map(x => String(x).slice(0, 800)).slice(0, 12), durationSeconds: duration, model: selectedModel, provider: "ollama", generatedAt: new Date().toISOString(), renderingAvailable: false });
  } catch (error) {
    const message = error.message || "Video correction plan generation failed.";
    res.status(/not found|pull model/i.test(message) ? 400 : 502).json({ error: message });
  }
});

// FreeVideo runs as a local ComfyUI integration. Only loopback endpoints are accepted.
async function freeVideoRequest(baseUrl, path, options = {}) {
  const origin = validateFreeVideoBaseUrl(baseUrl);
  const response = await fetch(`${origin}${path}`, { ...options, signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `ComfyUI returned HTTP ${response.status}.`);
  return data;
}

app.post("/api/freevideo/status", async (req, res) => {
  try {
    const baseUrl = validateFreeVideoBaseUrl(req.body?.baseUrl || "http://127.0.0.1:8188");
    const [system, queue] = await Promise.all([
      freeVideoRequest(baseUrl, "/system_stats"),
      freeVideoRequest(baseUrl, "/queue")
    ]);
    res.json({ ok: true, baseUrl, system, queue, provider: "FreeVideo via ComfyUI API" });
  } catch (error) {
    res.status(503).json({ ok: false, error: `${error.message} Start FreeVideo / ComfyUI and confirm its local address.` });
  }
});

app.post("/api/freevideo/submit", async (req, res) => {
  const { baseUrl = "http://127.0.0.1:8188", workflow, nodeId, inputName = "text", promptText } = req.body || {};
  if (!String(promptText || "").trim()) return res.status(400).json({ error: "A non-empty segment correction prompt is required." });
  if (String(promptText).length > 12000) return res.status(413).json({ error: "The correction prompt exceeds 12,000 characters." });
  try {
    const origin = validateFreeVideoBaseUrl(baseUrl);
    const detected = inspectFreeVideoWorkflow(workflow);
    if (!detected.canSubmit) throw new Error(detected.message);
    if (String(detected.nodeId) !== String(nodeId) || detected.inputName !== inputName) throw new Error("The selected mapping does not match the detected FreeVideoGenerate.text input.");
    const apiWorkflow = injectPromptIntoApiWorkflow(workflow, nodeId, inputName, promptText);
    const data = await freeVideoRequest(origin, "/prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: apiWorkflow, client_id: "minimax-h3-prompt-studio" }) });
    if (!data.prompt_id) throw new Error(data.error || "ComfyUI did not return a prompt_id. Check that the API-format workflow is valid.");
    res.json({ ok: true, promptId: data.prompt_id, number: data.number ?? null, nodeErrors: data.node_errors || {}, baseUrl: origin, submittedAt: new Date().toISOString(), provider: "FreeVideo via ComfyUI API" });
  } catch (error) {
    res.status(502).json({ error: error.message || "Could not submit the workflow to FreeVideo." });
  }
});

app.post("/api/freevideo/history", async (req, res) => {
  const { baseUrl = "http://127.0.0.1:8188", promptId } = req.body || {};
  if (!/^[a-f0-9-]{8,80}$/i.test(String(promptId || ""))) return res.status(400).json({ error: "A valid ComfyUI prompt ID is required." });
  try {
    const origin = validateFreeVideoBaseUrl(baseUrl);
    const [history, queue] = await Promise.all([
      freeVideoRequest(origin, `/history/${encodeURIComponent(promptId)}`),
      freeVideoRequest(origin, "/queue")
    ]);
    const record = history[promptId] || history;
    const outputs = [];
    for (const [nodeId, output] of Object.entries(record?.outputs || {})) {
      for (const kind of ["videos", "gifs", "images"]) {
        for (const file of output?.[kind] || []) outputs.push({ nodeId, kind, filename: file.filename, subfolder: file.subfolder || "", type: file.type || "output", url: `${origin}/view?filename=${encodeURIComponent(file.filename)}&subfolder=${encodeURIComponent(file.subfolder || "")}&type=${encodeURIComponent(file.type || "output")}` });
      }
    }
    const pending = (queue.queue_running || []).some(item => item[1] === promptId) || (queue.queue_pending || []).some(item => item[1] === promptId);
    res.json({ ok: true, promptId, completed: Boolean(record?.outputs && Object.keys(record.outputs).length), pending, status: record?.status || null, outputs, baseUrl: origin });
  } catch (error) {
    res.status(502).json({ error: error.message || "Could not read FreeVideo job history." });
  }
});

// Return actionable JSON for unknown API paths instead of Express' default HTML 404.
app.use("/api", (req, res) => {
  res.status(404).json({
    error: `API route not found: ${req.method} ${req.originalUrl}. The frontend and local API server may be from different project versions. Stop old Node/Vite terminals and restart with npm run dev.`,
    appVersion: "2.29.4"
  });
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`MiniMax Prompt Studio local API: http://127.0.0.1:${PORT}`);
  console.log(`Ollama endpoint: ${OLLAMA_URL}`);
});
