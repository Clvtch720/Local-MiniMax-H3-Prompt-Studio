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
  const uploadSequence = useRef(0);

  const allImages = useMemo(() => {
    // IDs follow upload order across all uploaded image slots.
    const ordered = [
      ...(startImage ? [{ ...startImage, slot: "start" }] : []),
      ...references.map((r) => ({ ...r, slot: "reference" })),
      ...(finalImage ? [{ ...finalImage, slot: "final" }] : []),
    ].sort((a, b) => a.sequence - b.sequence);
    return ordered.map((item, i) => ({ ...item, id: makeId(i) }));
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

  function buildPrompt() {
    const ids = {
      start: findId(startImage),
      final: findId(finalImage),
      refs: references.map((r) => ({ ...r, id: findId(r) })),
    };
    const lines = [];
    lines.push(`Create a ${duration}-second ${style.toLowerCase()} video.`);
    lines.push("");
    lines.push("SCENARIO:");
    lines.push(scenario.trim() || "[Add a scenario before generating the prompt.]");
    lines.push("");
    lines.push("REFERENCE IMAGE INSTRUCTIONS:");
    if (ids.start) lines.push(`- ${ids.start} is the START FRAME. Use it as the exact visual starting point. Preserve its composition, subject identity, pose, framing, lighting, and visible environment unless the scenario explicitly requires movement.`);
    if (ids.final) lines.push(`- ${ids.final} is the FINAL FRAME target. Guide the action and camera toward this composition naturally by the end of the video.`);
    ids.refs.forEach((r) => {
      const label = categories.find((c) => c.key === r.category)?.label || "Reference";
      lines.push(`- ${r.id} is a ${label.toLowerCase()} reference (${r.name}). Use it to guide the relevant visual details; do not treat it as an unrelated scene or insert its image as a separate shot.`);
    });
    if (!ids.start && !ids.final && !ids.refs.length) lines.push("- No reference images supplied. Create the visuals from the scenario.");
    lines.push("");
    lines.push("VISUAL AND VIDEO SETTINGS:");
    lines.push(`- Aspect ratio: ${aspect}.`);
    lines.push(`- Resolution target: ${resolution}.`);
    lines.push(`- Visual style: ${style}.`);
    lines.push(`- Camera direction: ${camera}.`);
    lines.push(`- Motion: ${motion}.`);
    lines.push("");
    if (includeTimeline) {
      lines.push("CHRONOLOGICAL ACTION / TIMELINE:");
      lines.push(makeTimeline(duration, scenario));
      lines.push("");
    }
    lines.push("CONTINUITY:");
    if (keepCharacters) lines.push("- Maintain each character's identity, facial features, hairstyle, age, body proportions, and clothing throughout.");
    if (keepEnvironment) lines.push("- Preserve the environment's architectural style, spatial layout, furniture placement, lighting direction, and key background details.");
    lines.push("- Keep object ownership, hand positions, movement direction, and screen-space continuity physically consistent.");
    lines.push("- Use smooth transitions between actions. Do not introduce unexplained cuts, teleportation, duplicate people, or changing props.");
    if (negative) {
      lines.push("");
      lines.push("AVOID:");
      lines.push("- Face or clothing changes, extra limbs or fingers, duplicated characters, warped objects, flicker, jitter, sudden camera jumps, inconsistent lighting, unintended text, logos, watermarks, and abrupt scene changes.");
    }
    lines.push("");
    lines.push("OUTPUT:");
    lines.push("Generate one coherent video that follows the scenario, respects the supplied image references and their assigned roles, and maintains visual continuity from the opening to the ending.");
    setGenerated(lines.join("\n"));
    setCopied(false);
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

            <button className="generate" onClick={buildPrompt}><Sparkles size={18}/> Generate MiniMax H3 prompt</button>
          </section>

          <aside className="output-column">
            <div className="output-card">
              <div className="output-head"><div><span className="eyebrow">YOUR RESULT</span><h2>Generated prompt</h2></div><span className="output-icon"><WandSparkles size={18}/></span></div>
              {generated ? (
                <>
                  <div className="output-content"><pre>{generated}</pre></div>
                  <div className="output-actions"><button className="copy-button" onClick={copyPrompt}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? "Copied" : "Copy prompt"}</button><button className="icon-button" title="Regenerate" onClick={buildPrompt}><RefreshCw size={16}/></button></div>
                </>
              ) : (
                <div className="empty-output"><div className="empty-icon"><Sparkles size={24}/></div><b>Your prompt will appear here</b><p>Enter your scenario, add any optional reference images, choose your video settings, then generate.</p></div>
              )}
            </div>
            <div className="summary-card"><h3><Clock3 size={15}/> Project summary</h3><Summary label="Duration" value={`${duration} seconds`}/><Summary label="Format" value={`${aspect} · ${resolution}`}/><Summary label="Start image" value={startImage ? "Added" : "Not added"}/><Summary label="Final image" value={finalImage ? "Added" : "Not added"}/><Summary label="Reference images" value={`${references.length} uploaded`}/><Summary label="Prompt engine" value="Local template (starter)"/></div>
            <div className="notice"><b>Starter version</b><p>This initial project builds prompts locally using a template. It does not call a language model or generate video. An LLM API can be connected in the next phase to interpret scenarios and produce smarter action timelines.</p></div>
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