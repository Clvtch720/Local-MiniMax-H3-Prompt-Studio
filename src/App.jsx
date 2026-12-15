import React, { useMemo, useRef, useState } from "react";
import {
  Sparkles, ImagePlus, Film, Copy, RefreshCw, Trash2, Upload,
  ChevronDown, Clapperboard, Users, Building2, Package, Camera,
  Clock3, WandSparkles, Check, FileImage, X
} from "lucide-react";

const initialScenario = `A wealthy aristocratic man enters a traditional Chinese reception hall. His attendant follows behind carrying a black wooden jade box with both hands. Guests turn their heads to look at him as he walks toward the central aisle.`;

const durations = [4, 5, 6, 8, 10, 12, 15];
const categories = [
  { key: "character", label: "Characters", icon: Users, hint: "People, appearance, clothing" },
  { key: "environment", label: "Environments", icon: Building2, hint: "Locations, architecture, layout" },
  { key: "prop", label: "Props", icon: Package, hint: "Objects and important details" },
  { key: "other", label: "Other references", icon: FileImage, hint: "Style, composition, details" },
];

function makeId(index) {
  return `<Picture${index + 1}>`;
}

function fileToAsset(file, category, role = "reference", sequence = 0) {
  return {
    uid: `${file.name}-${file.lastModified}-${Math.random().toString(16).slice(2)}`,
    file,
    url: URL.createObjectURL(file),
    name: file.name,
    sequence,
    id: makeId(sequence),
    category,
    role,
  };
}

export default function App() {
  const [scenario, setScenario] = useState(initialScenario);
  const [duration, setDuration] = useState(8);
  const [aspect, setAspect] = useState("9:16");
  const [resolution, setResolution] = useState("1080p");
  const [style, setStyle] = useState("Cinematic realism");
  const [camera, setCamera] = useState("Choose automatically");
  const [motion, setMotion] = useState("Natural, physically believable movement");
  const [startImage, setStartImage] = useState(null);
  const [finalImage, setFinalImage] = useState(null);
  const [references, setReferences] = useState([]);
  const [includeTimeline, setIncludeTimeline] = useState(true);
  const [keepCharacters, setKeepCharacters] = useState(true);
  const [keepEnvironment, setKeepEnvironment] = useState(true);
  const [negative, setNegative] = useState(true);
  const [generated, setGenerated] = useState("");
  const [copied, setCopied] = useState(false);
  const [model, setModel] = useState("qwen2.5:7b");
  const [visionModel, setVisionModel] = useState("qwen2.5vl:3b");
  const [imageAnalysis, setImageAnalysis] = useState([]);
  const [localStatus, setLocalStatus] = useState({ checking: true, ok: false, models: [], error: "" });
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const uploadSequence = useRef(0);

  React.useEffect(() => {
    let active = true;
    fetch("/api/health").then(async (r) => {
      const data = await r.json();
      if (active) setLocalStatus({ checking: false, ok: !!data.ok, models: data.models || [], error: data.error || "" });
    }).catch(() => {
      if (active) setLocalStatus({ checking: false, ok: false, models: [], error: "Local API is not running. Start the app with npm run dev." });
    });
    return () => { active = false; };
  }, []);

  const allImages = useMemo(() => {
    // IDs follow upload order across all uploaded image slots.
    const ordered = [
      ...(startImage ? [{ ...startImage, slot: "start" }] : []),
      ...references.map((r) => ({ ...r, slot: "reference" })),
      ...(finalImage ? [{ ...finalImage, slot: "final" }] : []),
    ].sort((a, b) => a.sequence - b.sequence);
    return ordered;
  }, [startImage, finalImage, references]);

  const findId = (asset) => allImages.find((item) => item.uid === asset?.uid)?.id;

  function uploadSingle(file, setter, role) {
    if (!file || !file.type.startsWith("image/")) return;
    setter(fileToAsset(file, role, role, uploadSequence.current++));
  }

  function uploadReferences(fileList, category) {
    const incoming = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
    setReferences((old) => [
      ...old,
      ...incoming.map((file) => fileToAsset(file, category, "reference", uploadSequence.current++)),
    ]);
  }

  function removeReference(uid) {
    setReferences((old) => old.filter((item) => item.uid !== uid));
  }

  async function imageToBase64(file) {
    // Resize locally before sending to the local Ollama server.
    const bitmap = await createImageBitmap(file);
    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!blob) throw new Error(`Could not process image: ${file.name}`);
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(new Error(`Could not read image: ${file.name}`));
      reader.readAsDataURL(blob);
    });
  }

  async function buildPrompt() {
    if (!scenario.trim()) {
      setGenerationError("Please enter a scenario first.");
      return;
    }
    setGenerating(true);
    setGenerationError("");
    setCopied(false);
    try {
    const payload = {
      scenario, duration, aspect, resolution, style, camera, motion, model, visionModel,
      images: await Promise.all(allImages.map(async (image) => ({
        id: image.id, name: image.name, category: image.category, role: image.slot,
        base64: await imageToBase64(image.file)
      }))),
      startImageId: findId(startImage),
      finalImageId: findId(finalImage),
      references: references.map((r) => ({ id: findId(r), category: r.category, name: r.name })),
      keepCharacters, keepEnvironment, includeTimeline, negative
    };
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Local prompt generation failed.");
      setGenerated(data.prompt);
      setImageAnalysis(data.imageDescriptions || []);
    } catch (error) {
      setGenerationError(error.message || "Could not generate prompt locally.");
    } finally {
      setGenerating(false);
    }
  }

  function makeTimeline(seconds, text) {
    const beats = Math.min(4, Math.max(2, Math.ceil(seconds / 2)));
    const words = text.trim().split(/\s+/).filter(Boolean);
    const actions = [
      "Establish the setting, composition, and positions of the visible subjects.",
      "Begin the primary character action with clear, readable movement.",
      "Continue the action while preserving spatial and character continuity.",
      "Complete the action and settle into a clear final composition.",
    ];
    return Array.from({ length: beats }, (_, i) => {
      const start = Math.round((seconds * i / beats) * 10) / 10;
      const end = Math.round((seconds * (i + 1) / beats) * 10) / 10;
      const action = actions[Math.min(i, actions.length - 1)];
      return `${start.toFixed(1)}–${end.toFixed(1)}s: ${action}`;
    }).join("\n");
  }

  async function copyPrompt() {
    if (!generated) return;
    try {
      await navigator.clipboard.writeText(generated);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function ImageDrop({ title, description, asset, onFile, onRemove }) {
    return (
      <div className="image-slot">
        <div className="slot-head">
          <div><strong>{title}</strong><small>{description}</small></div>
          <span className="optional">Optional</span>
        </div>
        <label className={`dropzone ${asset ? "has-image" : ""}`}>
          {asset ? (
            <>
              <img src={asset.url} alt={title} />
              <span className="image-overlay"><RefreshCw size={15} /> Replace image</span>
            </>
          ) : (
            <><ImagePlus size={23} /><b>Choose image</b><small>PNG, JPG, WEBP</small></>
          )}
          <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {asset && <button className="remove-link" onClick={onRemove}><Trash2 size={13} /> Remove image</button>}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Clapperboard size={19}/></div><div><b>Prompt Studio</b><small>MINIMAX H3 WORKFLOW</small></div></div>
        <div className="side-label">WORKSPACE</div>
        <div className="nav-item active"><WandSparkles size={17}/> Prompt builder</div>
        <div className="nav-item"><Film size={17}/> Prompt history <span className="soon">Soon</span></div>
        <div className="side-note"><Sparkles size={16}/><p>Turn a scene idea and visual references into a structured video prompt.</p></div>
        <div className="sidebar-bottom">Initial project · v0.1</div>
      </aside>

      <main className="main">
        <header className="topbar"><div><span className="eyebrow">VIDEO PROMPT WORKSPACE</span><h1>MiniMax H3 Prompt Writer</h1><p>Plan the scene. Assign references. Generate your prompt.</p></div><div className="model-pill"><span className="status-dot"/> Prompt mode</div></header>
        <div className="workspace">
          <section className="editor">
            <div className="section-card">
              <div className="section-title"><span className="step">01</span><div><h2>Scenario</h2><p>Describe what happens in your video.</p></div></div>
              <textarea className="scenario" value={scenario} onChange={(e) => setScenario(e.target.value)} placeholder="Describe the scene, characters, actions, and what should happen..."/>
              <div className="field-foot"><span>Be specific about who does what, where, and in what order.</span><span>{scenario.length} characters</span></div>
            </div>

            <div className="section-card">
              <div className="section-title"><span className="step">02</span><div><h2>Video settings</h2><p>Set the target video format and duration.</p></div></div>
              <div className="settings-grid">
                <label className="field"><span>Duration</span><select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>{durations.map((d) => <option key={d} value={d}>{d} seconds</option>)}</select></label>
                <label className="field"><span>Aspect ratio</span><select value={aspect} onChange={(e) => setAspect(e.target.value)}><option>9:16</option><option>16:9</option><option>1:1</option><option>4:3</option><option>3:4</option></select></label>
                <label className="field"><span>Resolution target</span><select value={resolution} onChange={(e) => setResolution(e.target.value)}><option>720p</option><option>1080p</option><option>4K (prompt target)</option></select></label>
                <label className="field"><span>Visual style</span><select value={style} onChange={(e) => setStyle(e.target.value)}>{["Cinematic realism","Historical drama","Photorealistic","Anime","Stylized 3D","Documentary","Custom / scenario-led"].map((s) => <option key={s}>{s}</option>)}</select></label>
              </div>
            </div>

            <div className="section-card">
              <div className="section-title"><span className="step">03</span><div><h2>Start & final frame</h2><p>Optional images to guide the opening and ending of the video.</p></div></div>
              <div className="two-columns">
                <ImageDrop title="Start image" description="Opening frame reference" asset={startImage} onFile={(f) => uploadSingle(f, setStartImage, "start")} onRemove={() => setStartImage(null)}/>
                <ImageDrop title="Final image" description="Ending frame target" asset={finalImage} onFile={(f) => uploadSingle(f, setFinalImage, "final")} onRemove={() => setFinalImage(null)}/>
              </div>
              <p className="hint"><span className="info-dot">i</span> Both are optional. If both are supplied, the prompt will describe a coherent transition from the start image toward the final image.</p>
            </div>

            <div className="section-card">
              <div className="section-title"><span className="step">04</span><div><h2>Reference images</h2><p>Add characters, environments, props, or other visual references.</p></div></div>
              <div className="reference-groups">
                {categories.map(({key,label,icon:Icon,hint}) => (
                  <div className="reference-group" key={key}>
                    <div className="reference-heading"><div className="ref-icon"><Icon size={16}/></div><div><b>{label}</b><small>{hint}</small></div></div>
                    <label className="add-reference"><Upload size={16}/><span>Add images</span><input type="file" accept="image/*" multiple onChange={(e) => {uploadReferences(e.target.files,key); e.target.value="";}}/></label>
                    <div className="thumb-grid">
                      {references.filter((r) => r.category === key).map((r) => (
                        <div className="thumb" key={r.uid}><img src={r.url} alt={r.name}/><div className="thumb-meta"><b>{findId(r)}</b><small>{r.name}</small></div><button aria-label="Remove reference" onClick={() => removeReference(r.uid)}><X size={13}/></button></div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="hint"><span className="info-dot">i</span> IDs are assigned automatically as <code>&lt;Picture1&gt;</code>, <code>&lt;Picture2&gt;</code>, etc. The generated prompt uses the current upload order.</p>
            </div>

            <div className="section-card">
              <div className="section-title"><span className="step">05</span><div><h2>Direction & consistency</h2><p>Choose how the scene should be directed.</p></div></div>
              <div className="settings-grid">
                <label className="field"><span>Camera direction</span><select value={camera} onChange={(e) => setCamera(e.target.value)}>{["Choose automatically","Wide establishing shot","Medium shot","Close-up","Tracking shot","Dolly in","Pan left / right","Static camera","Over-the-shoulder"].map((s)=><option key={s}>{s}</option>)}</select></label>
                <label className="field"><span>Motion direction</span><select value={motion} onChange={(e) => setMotion(e.target.value)}>{["Natural, physically believable movement","Slow and deliberate movement","Dynamic cinematic movement","Subtle expressions and gestures","Custom / scenario-led"].map((s)=><option key={s}>{s}</option>)}</select></label>
              </div>
              <div className="toggle-list">
                <Toggle label="Maintain character consistency" detail="Preserve faces, clothing, and identity." checked={keepCharacters} onChange={setKeepCharacters}/>
                <Toggle label="Maintain environment consistency" detail="Preserve layout, architecture, and lighting." checked={keepEnvironment} onChange={setKeepEnvironment}/>
                <Toggle label="Generate chronological timeline" detail="Break the video into timed action beats." checked={includeTimeline} onChange={setIncludeTimeline}/>
                <Toggle label="Include negative instructions" detail="Reduce flicker, distortion, and continuity errors." checked={negative} onChange={setNegative}/>
              </div>
            </div>

            <button className="generate" onClick={buildPrompt} disabled={generating}><Sparkles size={18}/> {generating ? "Generating locally…" : "Generate MiniMax H3 prompt"}</button>
          </section>

          <aside className="output-column">
            <div className="output-card">
              <div className="output-head"><div><span className="eyebrow">YOUR LOCAL AI RESULT</span><h2>Generated prompt</h2></div><span className="output-icon"><WandSparkles size={18}/></span></div>
              {generated ? (
                <>
                  <div className="output-content"><pre>{generated}</pre></div>
                  <div className="output-actions"><button className="copy-button" onClick={copyPrompt}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? "Copied" : "Copy prompt"}</button><button className="icon-button" title="Regenerate" onClick={buildPrompt}><RefreshCw size={16}/></button></div>
                </>
              ) : (
                <div className="empty-output"><div className="empty-icon"><Sparkles size={24}/></div><b>Your prompt will appear here</b><p>Enter your scenario, add any optional reference images, choose your video settings, then generate.</p></div>
              )}
            </div>
            <div className="summary-card local-ai-card">
              <h3><WandSparkles size={15}/> Local AI engine</h3>
              <div className={`connection-state ${localStatus.ok ? "connected" : "disconnected"}`}>
                <span className="status-dot"/>{localStatus.checking ? "Checking Ollama…" : localStatus.ok ? "Ollama connected" : "Ollama not connected"}
              </div>
              <label className="field model-field"><span>Text generation model</span><input value={model} onChange={(e) => setModel(e.target.value)} placeholder="qwen2.5:7b"/></label>
              <label className="field model-field"><span>Vision model (image analysis)</span><input value={visionModel} onChange={(e) => setVisionModel(e.target.value)} placeholder="qwen2.5vl:3b"/></label>
              <small className="model-hint">Recommended lightweight vision model: qwen2.5vl:3b. Image analysis runs locally before prompt writing.</small>
              {localStatus.ok && localStatus.models.length > 0 && <small className="model-hint">Installed: {localStatus.models.join(", ")}</small>}
              {!localStatus.ok && <small className="model-hint">{localStatus.error || "Install Ollama and download a model to enable local AI."}</small>}
            </div>
            {imageAnalysis.length > 0 && <div className="summary-card"><h3><ImagePlus size={15}/> Local image analysis</h3>{imageAnalysis.map((item) => <div className="analysis-item" key={item.id}><b>{item.id} · {item.name}</b><p>{item.description}</p></div>)}</div>}
            {generationError && <div className="error-box">{generationError}</div>}
            <div className="summary-card"><h3><Clock3 size={15}/> Project summary</h3><Summary label="Duration" value={`${duration} seconds`}/><Summary label="Format" value={`${aspect} · ${resolution}`}/><Summary label="Start image" value={startImage ? "Added" : "Not added"}/><Summary label="Final image" value={finalImage ? "Added" : "Not added"}/><Summary label="Reference images" value={`${references.length} uploaded`}/><Summary label="Prompt engine" value="Local Ollama + vision"/></div>
            <div className="notice"><b>Local-first generation</b><p>Prompt writing runs through a model installed on your own computer using Ollama. No cloud LLM API key or per-prompt service fee is required. Speed and practical usage depend on your hardware and model size.</p></div>
          </aside>
        </div>
      </main>
    </div>
  );
}

function Toggle({label,detail,checked,onChange}) {
  return <label className="toggle-row"><span><b>{label}</b><small>{detail}</small></span><input type="checkbox" checked={checked} onChange={(e)=>onChange(e.target.checked)}/><i className="switch"/></label>;
}
function Summary({label,value}) {
  return <div className="summary-row"><span>{label}</span><b>{value}</b></div>;
}