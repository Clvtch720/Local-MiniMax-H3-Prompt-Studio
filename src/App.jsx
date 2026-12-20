import React, { useMemo, useRef, useState } from "react";
import { createSceneFingerprint, isSceneBreakdownConfirmed, isSceneAuditEligible, createShotFingerprint, validateShotSequence, isShotSequenceLocked, canUseProductionHandoff } from "./workflow-gates.js";
import { buildPromptContinuityContext } from "./prompt-continuity.js";
import { inspectFreeVideoWorkflow } from "./freevideo-integration.js";
import { createContinuitySnapshot, compareGenerationSettings, validateContinuityPack } from "./continuity-manager.js";
import { DEFAULT_GLOBAL_POSITIVE, DEFAULT_GLOBAL_NEGATIVE, buildUnifiedScenePrompt } from "./prompt-layers.js";
import {
  Sparkles, ImagePlus, Film, Copy, RefreshCw, Trash2, Upload,
  ChevronDown, Clapperboard, Users, Building2, Package, Camera,
  Clock3, WandSparkles, Check, FileImage, X, Plus, Save, Download, FolderOpen, Music2, ListOrdered, CopyPlus
} from "lucide-react";

const initialScenario = `A wealthy aristocratic man enters a traditional Chinese reception hall. His attendant follows behind carrying a black wooden jade box with both hands. Guests turn their heads to look at him as he walks toward the central aisle.`;

const durations = [4, 5, 6, 8, 10, 12, 15];
const categories = [
  { key: "character", label: "Characters", icon: Users, hint: "People, appearance, clothing" },
  { key: "environment", label: "Environments", icon: Building2, hint: "Locations, architecture, layout" },
  { key: "prop", label: "Props", icon: Package, hint: "Objects and important details" },
  { key: "other", label: "Other references", icon: FileImage, hint: "Style, composition, details" },
];


const IMAGE_DB = "mh3-image-store";
function openImageDb() { return new Promise((resolve, reject) => { const req = indexedDB.open(IMAGE_DB, 2); req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains("bundles")) db.createObjectStore("bundles"); if (!db.objectStoreNames.contains("drafts")) db.createObjectStore("drafts"); }; req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }
async function saveCurrentDraftRecord(draft) { const db = await openImageDb(); await new Promise((resolve, reject) => { const tx = db.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(draft, "current"); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error("Draft save was aborted.")); }); db.close(); }
async function readCurrentDraftRecord() { const db = await openImageDb(); const value = await new Promise((resolve, reject) => { const tx = db.transaction("drafts", "readonly"); const req = tx.objectStore("drafts").get("current"); req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error); }); db.close(); return value; }
async function saveImageBundle(key, assets) { const db = await openImageDb(); const records = await Promise.all(assets.map(async (a) => ({ ...a, file: undefined, url: undefined, dataUrl: await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(a.file); }) }))); await new Promise((resolve, reject) => { const tx = db.transaction("bundles", "readwrite"); tx.objectStore("bundles").put(records, key); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); db.close(); }
async function readImageBundle(key) { const db = await openImageDb(); const value = await new Promise((resolve, reject) => { const tx = db.transaction("bundles", "readonly"); const req = tx.objectStore("bundles").get(key); req.onsuccess = () => resolve(req.result || []); req.onerror = () => reject(req.error); }); db.close(); return value.map((a) => { const [head, body] = a.dataUrl.split(","); const mime = head.match(/data:(.*?);base64/)[1]; const raw = atob(body); const bytes = Uint8Array.from(raw, c => c.charCodeAt(0)); const file = new File([bytes], a.name, { type: mime }); return { ...a, file, url: URL.createObjectURL(file) }; }); }
function assetToDataUrl(file) { return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(file); }); }

function normalizeScriptText(value) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(normalizeScriptText).filter(Boolean).join("\\n\\n");
  if (typeof value === "object") {
    const preferred = ["text", "content", "script", "scenario", "screenplay", "story", "outline", "prompt", "value", "description"];
    for (const key of preferred) {
      if (value[key] != null) {
        const normalized = normalizeScriptText(value[key]);
        if (normalized.trim()) return normalized;
      }
    }
    // If the object is a structured source without a conventional text field,
    // show its readable JSON rather than JavaScript's "[object Object]".
    try { return JSON.stringify(value, null, 2); } catch { return ""; }
  }
  return "";
}

function makeId(index) {
  return `<Picture${index + 1}>`;
}

const roleOptions = ["Identity and face", "Wardrobe and accessories", "Environment architecture and layout", "Prop design and appearance", "Lighting and color", "Composition and camera", "General visual reference"];
const authorityOptions = ["Primary authority", "Supporting reference", "Inspiration only"];
const spatialZones = ["Rear-left", "Rear-center", "Rear-right", "Mid-left", "Center", "Mid-right", "Front-left", "Front-center", "Front-right", "Central aisle", "Entrance", "Platform / dais", "Seated left", "Seated right", "Custom / describe below"];
const coverageRoles = ["Master / establishing", "Wide master", "Two-shot", "Over-the-shoulder A to B", "Over-the-shoulder B to A", "Single / close-up", "Reaction shot", "Detail / insert", "Cutaway", "POV", "Neutral transition"];
const cameraAxisSides = ["Side A of 180° axis", "Side B of 180° axis", "On-axis / neutral", "High / low neutral angle", "Motivated axis crossing"];
function suggestCoverage(shot, index, total) {
  const text = `${shot.action || ""} ${shot.framing || ""}`.toLowerCase();
  if (/reaction|turn their heads|look at|gaze|respond/.test(text)) return "Reaction shot";
  if (/hand|box|letter|sword|cup|object|detail|insert/.test(text)) return "Detail / insert";
  if (/dialogue|conversation|speaks|talks/.test(text)) return index % 2 ? "Over-the-shoulder B to A" : "Over-the-shoulder A to B";
  if (/face|expression|eyes|close/.test(text)) return "Single / close-up";
  if (/establish|hall|room|crowd|arrives|enters/.test(text) || index === 0) return "Master / establishing";
  if (/two|together|both|between/.test(text)) return "Two-shot";
  return index === total - 1 ? "Wide master" : "Neutral transition";
}

function StoryboardFrame({ shot, index, characterMap, compact = false }) {
  const names = String(shot.visibleCharacters || '').split(',').map(x => x.trim()).filter(Boolean);
  const actors = (names.length ? names : characterMap.map(c => c.name).filter(Boolean)).slice(0, 5);
  const close = /close|single|detail|insert|reaction/i.test(`${shot.framing || ''} ${shot.coverageRole || ''}`);
  const two = /two-shot|over-the-shoulder/i.test(`${shot.framing || ''} ${shot.coverageRole || ''}`);
  const positions = actors.map((name, i) => {
    const character = characterMap.find(c => c.name === name);
    const state = shot.characterStates?.[String(character?.id)] || {};
    const zone = `${state.zone || state.position || character?.homeZone || ''}`.toLowerCase();
    let x = 25 + (i * (two ? 42 : 25));
    if (/left/.test(zone)) x = 24; else if (/right/.test(zone)) x = 76; else if (/center|aisle|dais/.test(zone)) x = 50;
    if (close) x = i === 0 ? 50 : 78;
    return { name, x, visible: state.status !== 'Off-screen' };
  }).filter(a => a.visible);
  return <svg className={`storyboard-svg ${compact ? 'compact' : ''}`} viewBox="0 0 320 180" role="img" aria-label={`Storyboard sketch for shot ${index + 1}`}>
    <rect x="1" y="1" width="318" height="178" rx="8" fill="#171923" stroke="#55516d"/>
    <path d="M12 145 L308 145 M18 24 L302 24" stroke="#4b4d5c" strokeDasharray="4 4"/>
    <path d="M22 24 L22 145 M298 24 L298 145" stroke="#353847"/>
    <path d="M125 145 L145 82 L175 82 L195 145" fill="#27283a" stroke="#56516f"/>
    {positions.length === 0 ? <text x="160" y="92" fill="#aaa6bd" fontSize="11" textAnchor="middle">Add visible characters</text> : positions.map((a,i)=><g key={`${a.name}-${i}`} transform={`translate(${a.x*3.2},${close ? 76 : 105})`}>
      <circle cx="0" cy={close ? -30 : -17} r={close ? 13 : 8} fill={i===0 ? '#b8a8ff' : '#8e9bb6'}/>
      <path d={close ? 'M-18 18 Q0 -8 18 18 L22 52 L-22 52 Z' : 'M-9 -7 L-12 27 L12 27 L9 -7 Z'} fill={i===0 ? '#655b91' : '#526075'} stroke="#d2c9ff" strokeWidth="1"/>
      <text x="0" y={close ? 66 : 43} fill="#e6e2f4" fontSize="8" textAnchor="middle">{a.name.slice(0,16)}</text>
    </g>)}
    <text x="12" y="15" fill="#aaa3d2" fontSize="8">SHOT {String(index+1).padStart(2,'0')}</text>
    <text x="308" y="15" fill="#aaa3d2" fontSize="8" textAnchor="end">{shot.cameraAngle || 'Eye-level'}</text>
    <text x="160" y="169" fill="#aaa6bd" fontSize="8" textAnchor="middle">{shot.framing || 'Choose framing'} · {shot.cameraMove || 'Static'}</text>
  </svg>;
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function inspectPromptQuality({ timeline, duration, images, characterMap, propMap }) {
  const issues = [];
  const add = (level, title, detail) => issues.push({ level, title, detail });
  if (!timeline.length) add("warning", "No shots defined", "Add at least one shot or disable the chronological timeline before generation.");
  const ordered = [...timeline].sort((a, b) => Number(a.start) - Number(b.start));
  if (timeline.some((shot, i) => i > 0 && Number(shot.start) < Number(timeline[i - 1].start))) add("warning", "Shot list is not chronological", "The displayed shot order differs from start-time order. Reorder shots or adjust their start times.");
  timeline.forEach((shot, i) => {
    const start = Number(shot.start), end = Number(shot.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) add("error", `Shot ${i + 1}: invalid time range`, "End time must be greater than start time, and both values must be zero or greater.");
    if (end > Number(duration)) add("warning", `Shot ${i + 1}: exceeds video duration`, `This shot ends at ${end}s, beyond the selected ${duration}s duration.`);
    if (!String(shot.action || "").trim()) add("warning", `Shot ${i + 1}: missing action`, "Describe what visibly happens in this shot.");
    if (shot.storyboardReferenceId && !images.some(image => image.id === shot.storyboardReferenceId)) add("warning", `Shot ${i + 1}: storyboard reference unavailable`, `${shot.storyboardReferenceId} is no longer among the uploaded images. Choose another reference or clear the link.`);
  });
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1], cur = ordered[i];
    const gap = Number(cur.start) - Number(prev.end);
    if (gap > 0.05) add("warning", `Timing gap: ${gap.toFixed(1)}s`, `There is an uncovered interval between shots ending at ${prev.end}s and starting at ${cur.start}s.`);
    if (gap < -0.05) add("warning", `Shot overlap: ${Math.abs(gap).toFixed(1)}s`, `These shots overlap in time. Confirm that the overlap is intentional.`);
    const prevDir = String(prev.screenDirection || "").toLowerCase();
    const curDir = String(cur.screenDirection || "").toLowerCase();
    const opposite = (prevDir.includes("left to right") && curDir.includes("right to left")) || (prevDir.includes("right to left") && curDir.includes("left to right"));
    if (opposite) add("warning", "Possible screen-direction reversal", `Shots ${timeline.indexOf(prev) + 1} and ${timeline.indexOf(cur) + 1} specify opposite travel directions. Check the 180-degree axis.`);
    if ((prev.transition || "").toLowerCase() === "continuous take" && ((prev.cameraAngle || "") !== (cur.cameraAngle || "") || (prev.framing || "") !== (cur.framing || ""))) add("warning", "Continuous-take camera change", `Shot ${timeline.indexOf(prev) + 1} requests a continuous take but the next shot changes angle or framing. Clarify whether this is one moving take or a cut.`);
  }
  const tokens = new Set(images.map((im) => im.id));
  characterMap.forEach((c) => {
    if (!String(c.name || "").trim()) add("warning", "Unnamed character", "Give each character a name so shot instructions can refer to the correct person.");
    if (c.name && !c.referenceId) add("warning", `Character reference missing: ${c.name}`, "Assign an identity image token, or leave the character intentionally unreferenced.");
    else if (c.referenceId && !tokens.has(c.referenceId)) add("error", `Character token unavailable: ${c.name}`, `${c.referenceId} is not among the currently uploaded images.`);
  });
  propMap.forEach((p) => {
    if (p.name && !p.owner) add("warning", `Prop owner missing: ${p.name}`, "Assign a character or explicitly describe the prop as unowned/shared.");
    if (p.name && !p.referenceId) add("warning", `Prop reference missing: ${p.name}`, "Assign a visual reference if exact prop appearance matters.");
    else if (p.referenceId && !tokens.has(p.referenceId)) add("error", `Prop token unavailable: ${p.name}`, `${p.referenceId} is not among the currently uploaded images.`);
  });
  // Compare explicitly entered character/prop states across adjacent chronological shots.
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1], cur = ordered[i];
    const prevChars = prev.characterStates || {}, curChars = cur.characterStates || {};
    characterMap.forEach((character) => {
      const before = prevChars[String(character.id)] || {};
      const after = curChars[String(character.id)] || {};
      if (["Off-screen", "Exiting"].includes(before.status) && after.status === "Present") {
        add("warning", `Character reappears without an entrance: ${character.name}`, `Between shots ${timeline.indexOf(prev) + 1} and ${timeline.indexOf(cur) + 1}, ${character.name} changes from ${before.status.toLowerCase()} to present. Mark the character as entering or explain the transition in blocking.`);
      }
      const oldSide = /\bleft\b/i.test(before.position || "") ? "left" : /\bright\b/i.test(before.position || "") ? "right" : "";
      const newSide = /\bleft\b/i.test(after.position || "") ? "left" : /\bright\b/i.test(after.position || "") ? "right" : "";
      if (oldSide && newSide && oldSide !== newSide && !/cross|move|walk|travel|pass|behind|around/i.test(`${cur.blocking || ""} ${cur.sceneAssignment || ""}`)) {
        add("warning", `Possible position jump: ${character.name}`, `${character.name} changes from ${oldSide} to ${newSide} between adjacent shots without an explicit crossing path. Confirm the blocking and 180-degree axis.`);
      }
      const oldZone = before.zone || character.homeZone || "";
      const newZone = after.zone || character.homeZone || "";
      if (oldZone && newZone && oldZone !== newZone && !/cross|move|walk|travel|enter|exit|approach|retreat|step|turn/i.test(`${cur.action || ""} ${cur.blocking || ""} ${cur.sceneAssignment || ""}`)) {
        add("warning", `Unexplained zone change: ${character.name}`, `${character.name} moves from ${oldZone} to ${newZone} between adjacent shots without a described movement. Add the path or correct the zone.`);
      }
    });
    const prevProps = prev.propStates || {}, curProps = cur.propStates || {};
    propMap.forEach((prop) => {
      const before = prevProps[String(prop.id)] || {};
      const after = curProps[String(prop.id)] || {};
      if (before.holder && after.holder && before.holder !== after.holder && !/hand.?over|pass(?:es|ed)?|transfer(?:s|red)?|give|receive|place|set down|pick up/i.test(`${cur.action || ""} ${cur.blocking || ""} ${cur.sceneAssignment || ""}`)) {
        add("warning", `Possible unexplained prop transfer: ${prop.name}`, `Holder changes from “${before.holder}” to “${after.holder}” between shots ${timeline.indexOf(prev) + 1} and ${timeline.indexOf(cur) + 1}, but no handover is described. Add the transfer action or correct the holder.`);
      }
    });
  }
  const missing = images.filter((im) => !im.referenceRole || !String(im.referenceRole).trim());
  missing.forEach((im) => add("warning", `Reference role missing: ${im.id}`, "Choose what this image controls to reduce visual-reference ambiguity."));
  timeline.forEach((shot, i) => {
    if (shot.cameraAxisSide === "Motivated axis crossing" && !/motivated|cross|re-establish|neutral/i.test(`${shot.screenDirection || ""} ${shot.blocking || ""} ${shot.sceneAssignment || ""}`)) {
      add("warning", `Shot ${i + 1}: axis crossing needs motivation`, "You selected a motivated axis crossing, but the shot notes do not explain the camera or character movement that re-establishes screen direction.");
    }
    if (shot.reversePairId && !timeline.some(other => String(other.id) === String(shot.reversePairId))) add("warning", `Shot ${i + 1}: missing reverse-shot partner`, "The selected paired shot no longer exists. Choose another partner or clear the pairing.");
    const paired = timeline.find(other => String(other.id) === String(shot.reversePairId));
    if (paired && shot.cameraAxisSide && paired.cameraAxisSide && shot.cameraAxisSide === paired.cameraAxisSide && shot.cameraAxisSide !== "On-axis / neutral" && shot.cameraAxisSide !== "High / low neutral angle") {
      add("warning", `Shots ${i + 1} and ${timeline.indexOf(paired) + 1}: review reverse-shot axis`, "Paired reverse coverage is assigned to the same side of the 180-degree axis. Confirm that this is intentional and that eyelines remain consistent.");
    }
  });
  if (!issues.length) add("success", "No obvious conflicts found", "Basic timing, reference assignments, continuity, and camera coverage checks look consistent. This is a rule-based check, not a guarantee of video quality.");
  return issues;
}

function defaultReferenceRole(category) {
  return category === "character" ? "Identity and face" : category === "environment" ? "Environment architecture and layout" : category === "prop" ? "Prop design and appearance" : "General visual reference";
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
    referenceRole: role === "reference" ? defaultReferenceRole(category) : (role === "start" ? "Exact opening composition" : "Target ending composition"),
    usageNotes: "",
    authority: role === "start" || role === "final" ? "Primary authority" : "Supporting reference",
    appliesTo: "",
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
  const [lockEnvironment, setLockEnvironment] = useState(true);
  const [lockWardrobe, setLockWardrobe] = useState(true);
  const [propContinuity, setPropContinuity] = useState("Keep every prop with its assigned owner. Do not duplicate, swap, redesign, or make props disappear between shots.");
  const [characterMap, setCharacterMap] = useState([{ id: 1, name: "Aristocratic man", referenceId: "", role: "Primary character", continuity: "Preserve the same face, hairstyle, age appearance, costume, and accessories in every shot.", homeZone: "Central aisle", facing: "Toward the dais" }, { id: 2, name: "Attendant", referenceId: "", role: "Supporting character", continuity: "Remain visually distinct from the aristocratic man; preserve costume and appearance.", homeZone: "Central aisle", facing: "Toward the dais" }]);
  const [propMap, setPropMap] = useState([{ id: 1, name: "Black wooden jade box", owner: "Attendant", referenceId: "", handling: "The attendant carries it with both hands. Keep it in his possession until an explicitly described handover." }]);
  const [spatialMap, setSpatialMap] = useState({ orientation: "Camera faces the dais; entrance is behind camera", anchor: "Central aisle runs from entrance toward the raised dais", preserveBackground: true });
  const [negative, setNegative] = useState(true);
  const [generated, setGenerated] = useState("");
  const [generatedPromptMode, setGeneratedPromptMode] = useState("draft");
  const [generatedPromptFingerprint, setGeneratedPromptFingerprint] = useState("");
  const [imageBundleReady, setImageBundleReady] = useState(false);
  const [compareHistoryId, setCompareHistoryId] = useState("");
  const [promptSections, setPromptSections] = useState({ references: true, characters: true, environment: true, shots: true, camera: true, audio: true, negative: true });
  const [copied, setCopied] = useState(false);
  const [model, setModel] = useState("qwen2.5:7b");
  const [visionModel, setVisionModel] = useState("qwen2.5vl:3b");
  const [imageAnalysis, setImageAnalysis] = useState([]);
  const [localStatus, setLocalStatus] = useState({ checking: true, ok: false, models: [], error: "" });
  const [generating, setGenerating] = useState(false);
  const [directing, setDirecting] = useState(false);
  const [directorStatus, setDirectorStatus] = useState("");
  const [revisionInstruction, setRevisionInstruction] = useState("");
  const [revising, setRevising] = useState(false);
  const [revisionStatus, setRevisionStatus] = useState("");
  const [revisionUndo, setRevisionUndo] = useState(null);
  const [reviewingPlan, setReviewingPlan] = useState(false);
  const [consistencyReview, setConsistencyReview] = useState(null);
  const [auditEndSeconds, setAuditEndSeconds] = useState(200);
  const [buildingStoryBible, setBuildingStoryBible] = useState(false);
  const [storyBibleStatus, setStoryBibleStatus] = useState("");
  const [storyBible, setStoryBible] = useState({ premise: "", worldRules: "", characterFacts: "", propFacts: "", continuityRules: "", openThreads: "" });
  const [sceneApprovalFingerprint, setSceneApprovalFingerprint] = useState("");
  const [globalPositivePrompt, setGlobalPositivePrompt] = useState(DEFAULT_GLOBAL_POSITIVE);
  const [globalNegativePrompt, setGlobalNegativePrompt] = useState(DEFAULT_GLOBAL_NEGATIVE);
  const [scenes, setScenes] = useState([{ id: "scene-1", title: "Scene 1 — The Arrival", description: initialScenario, location: "Traditional Chinese reception hall", time: "Day · interior", duration: 8, costumes: "Preserve each character's established wardrobe from the Story Bible and character references.", props: "Attendant carries the black wooden jade box with both hands.", transition: "Cut to the next scene; preserve spatial and story continuity.", positivePrompt: "", negativePrompt: "", prompt: "" }]);
  const [activeSceneId, setActiveSceneId] = useState("scene-1");
  const [scriptDraft, setScriptDraft] = useState("");
  const [scriptBreakdown, setScriptBreakdown] = useState(null);
  const [scriptBreakdownBusy, setScriptBreakdownBusy] = useState(false);
  const [scriptBreakdownStatus, setScriptBreakdownStatus] = useState("");
  const [sceneDivisionOptimizing, setSceneDivisionOptimizing] = useState(false);
  const [sceneDivisionOptimization, setSceneDivisionOptimization] = useState(null);
  const [sceneSuitabilityAudit, setSceneSuitabilityAudit] = useState(null);
  const [sceneSuitabilityBusy, setSceneSuitabilityBusy] = useState(false);
  const [sceneSuitabilityStatus, setSceneSuitabilityStatus] = useState("");

  const [sceneGenerating, setSceneGenerating] = useState(false);
  const [sceneStatus, setSceneStatus] = useState("");
  const [completeVideoPrompt, setCompleteVideoPrompt] = useState("");
  const [completeVideoPromptBusy, setCompleteVideoPromptBusy] = useState(false);
  const [oneShotGenerateStatus, setOneShotGenerateStatus] = useState("");
  const [oneShotOriginalPrompt, setOneShotOriginalPrompt] = useState("");
  const [oneShotAudit, setOneShotAudit] = useState(null);
  const [oneShotHistory, setOneShotHistory] = useState([]);
  const [oneShotVerifyBusy, setOneShotVerifyBusy] = useState(false);
  const [oneShotVerifyStatus, setOneShotVerifyStatus] = useState("");
  const [oneShotApprovedFingerprint, setOneShotApprovedFingerprint] = useState("");
  const [videoFile, setVideoFile] = useState(null);
  const [videoOutputAudit, setVideoOutputAudit] = useState(null);
  const [videoOutputBusy, setVideoOutputBusy] = useState(false);
  const [videoOutputStatus, setVideoOutputStatus] = useState("");
  const [videoCorrectionPlan, setVideoCorrectionPlan] = useState(null);
  const [videoCorrectionBusy, setVideoCorrectionBusy] = useState(false);
  const [videoCorrectionStatus, setVideoCorrectionStatus] = useState("");
  const [freeVideoUrl, setFreeVideoUrl] = useState("http://127.0.0.1:8188");
  const [freeVideoWorkflowText, setFreeVideoWorkflowText] = useState("");
  const [freeVideoWorkflowInfo, setFreeVideoWorkflowInfo] = useState(null);
  const [freeVideoNodeId, setFreeVideoNodeId] = useState("");
  const [freeVideoInputName, setFreeVideoInputName] = useState("text");
  const [freeVideoConnection, setFreeVideoConnection] = useState(null);
  const [freeVideoStatus, setFreeVideoStatus] = useState("");
  const [freeVideoBusy, setFreeVideoBusy] = useState(false);
  const [freeVideoJobs, setFreeVideoJobs] = useState([]);
  const [freeVideoBusySegment, setFreeVideoBusySegment] = useState("");
  const [continuitySnapshots, setContinuitySnapshots] = useState([]);
  const [continuityLabel, setContinuityLabel] = useState("Production checkpoint");
  const [continuityNotes, setContinuityNotes] = useState("");
  const [continuityDrift, setContinuityDrift] = useState([]);
  const [continuityStatus, setContinuityStatus] = useState("");
  const [sceneRepairing, setSceneRepairing] = useState(false);
  const [sceneRepairPreview, setSceneRepairPreview] = useState(null);
  const [identityAuditing, setIdentityAuditing] = useState(false);
  const [identityAudit, setIdentityAudit] = useState(null);
  const [identityAuditStatus, setIdentityAuditStatus] = useState("");
  const [shotIntelligenceBusy, setShotIntelligenceBusy] = useState(false);
  const [shotIntelligence, setShotIntelligence] = useState(null);
  const [shotIntelligenceFingerprint, setShotIntelligenceFingerprint] = useState("");
  const [autoRepairQualifiedFingerprint, setAutoRepairQualifiedFingerprint] = useState("");
  const [shotIntelligenceStatus, setShotIntelligenceStatus] = useState("");
  const [shotRepairBusy, setShotRepairBusy] = useState(false);
  const [shotRepairProposal, setShotRepairProposal] = useState(null);
  const [shotRepairStatus, setShotRepairStatus] = useState("");
  const [autoRepairBusy, setAutoRepairBusy] = useState(false);
  const [autoRepairStatus, setAutoRepairStatus] = useState("");
  const [autoRepairHistory, setAutoRepairHistory] = useState([]);

  const [generationError, setGenerationError] = useState("");
  const [projectName, setProjectName] = useState("Untitled video prompt");
  const [savedProjects, setSavedProjects] = useState(() => { try { return JSON.parse(localStorage.getItem("mh3-saved-projects") || "[]"); } catch { return []; } });
  const [promptHistory, setPromptHistory] = useState(() => { try { return JSON.parse(localStorage.getItem("mh3-prompt-history") || "[]"); } catch { return []; } });
  const [templateChoice, setTemplateChoice] = useState("custom");
  const [approvedShotFingerprint, setApprovedShotFingerprint] = useState("");
  const [workflowStatus, setWorkflowStatus] = useState("Shot sequence is a working draft. Review it, then explicitly approve and lock it before production exports.");
  const [timeline, setTimeline] = useState([
    { id: 1, start: 0, end: 2, action: "Establish the reception hall and show the guests in their positions.", cameraAngle: "Eye-level", framing: "Wide establishing shot", cameraMove: "Slow push-in", screenDirection: "Establish geography; preserve screen direction", blocking: "Guests remain in their established positions.", transition: "Cut", dialogue: "" },
    { id: 2, start: 2, end: 4, action: "The aristocratic man enters with his attendant carrying the jade box.", cameraAngle: "Eye-level", framing: "Wide shot", cameraMove: "Gentle tracking", screenDirection: "Enter from the established entrance; maintain travel direction", blocking: "Attendant follows behind the man, carrying the box with both hands.", transition: "Cut", dialogue: "" },
    { id: 3, start: 4, end: 6, action: "Guests turn their heads and follow the man's movement.", cameraAngle: "Eye-level", framing: "Medium-wide reaction shot", cameraMove: "Controlled pan", screenDirection: "Maintain established screen direction", blocking: "Only the guests' heads and gaze shift; preserve their seating positions.", transition: "Cut", dialogue: "" },
    { id: 4, start: 6, end: 8, action: "The man advances along the central aisle; settle on the final composition.", cameraAngle: "Eye-level", framing: "Wide shot", cameraMove: "Slow dolly", screenDirection: "Maintain travel direction along the central aisle", blocking: "The attendant remains behind the man and retains possession of the jade box.", transition: "Hold", dialogue: "", sceneAssignment: "Keep the reception hall layout and guest positions unchanged." }
  ]);
  const [summaryText, setSummaryText] = useState("A formal arrival interrupts the quiet reception as every guest turns to observe the newcomer.");
  const [styleOpening, setStyleOpening] = useState("A cinematic historical Chinese period drama, grounded photorealism, refined natural lighting, richly detailed wood and silk textures.");
  const [audioMode, setAudioMode] = useState("Diegetic ambience and synchronized sound effects");
  const [soundscape, setSoundscape] = useState("Soft room ambience, subtle fabric movement, measured footsteps, quiet guest murmurs.");
  const [music, setMusic] = useState("Restrained traditional Chinese instrumental score, low in the mix; build gently as the guests notice the arrival.");
  const [autoSaved, setAutoSaved] = useState(false);
  const [persistenceMessage, setPersistenceMessage] = useState("Restoring project…");
  const saveRevision = useRef(0);
  const hydrated = useRef(false);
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

  React.useEffect(() => { try { localStorage.setItem("mh3-saved-projects", JSON.stringify(savedProjects)); } catch { /* browser storage may be full */ } }, [savedProjects]);
  React.useEffect(() => { try { localStorage.setItem("mh3-prompt-history", JSON.stringify(promptHistory.slice(0, 40))); } catch { /* history is optional */ } }, [promptHistory]);

  React.useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      let d = null;
      try { d = await readCurrentDraftRecord(); } catch { /* use the legacy localStorage backup below */ }
      if (!d) {
        try { d = JSON.parse(localStorage.getItem("mh3-current-draft") || "null"); } catch { d = null; }
      }
      if (cancelled) return;
      if (d) {
        setProjectName(d.projectName || "Untitled video prompt"); setScenario(normalizeScriptText(d.scenario) || initialScenario); setScriptDraft(normalizeScriptText(d.scriptDraft));
        if (Array.isArray(d.scenes) && d.scenes.length) { setScenes(d.scenes.map(scene => ({ positivePrompt: "", negativePrompt: "", ...scene }))); setActiveSceneId(d.activeSceneId || d.scenes[0].id); setSceneApprovalFingerprint(d.sceneApprovalFingerprint || ""); }
        setGlobalPositivePrompt(d.globalPositivePrompt || DEFAULT_GLOBAL_POSITIVE); setGlobalNegativePrompt(d.globalNegativePrompt || DEFAULT_GLOBAL_NEGATIVE);
        setDuration(d.duration || 8); setAspect(d.aspect || "9:16"); setResolution(d.resolution || "1080p");
        setStyle(d.style || "Cinematic realism"); setCamera(d.camera || "Choose automatically"); setMotion(d.motion || "Natural, physically believable movement");
        setCompleteVideoPrompt(d.completeVideoPrompt || ""); setOneShotOriginalPrompt(d.oneShotOriginalPrompt || ""); setOneShotAudit(d.oneShotAudit || null); setOneShotHistory(Array.isArray(d.oneShotHistory) ? d.oneShotHistory : []);
        setIncludeTimeline(d.includeTimeline ?? true); setKeepCharacters(d.keepCharacters ?? true); setKeepEnvironment(d.keepEnvironment ?? true); setLockEnvironment(d.lockEnvironment ?? true); setLockWardrobe(d.lockWardrobe ?? true); setPropContinuity(d.propContinuity || "Keep every prop with its assigned owner. Do not duplicate, swap, redesign, or make props disappear between shots.");
        if (Array.isArray(d.characterMap)) setCharacterMap(d.characterMap); if (Array.isArray(d.propMap)) setPropMap(d.propMap); if (d.spatialMap) setSpatialMap(d.spatialMap); setNegative(d.negative ?? true);
        if (Array.isArray(d.timeline)) { setTimeline(d.timeline); setApprovedShotFingerprint(d.approvedShotFingerprint || ""); }
        setSummaryText(d.summaryText || ""); setStyleOpening(d.styleOpening || ""); setAudioMode(d.audioMode || "Diegetic ambience and synchronized sound effects"); setSoundscape(d.soundscape || ""); setMusic(d.music || "");
        setGenerated(d.generated || ""); setGeneratedPromptMode(d.generatedPromptMode || "draft"); setGeneratedPromptFingerprint(d.generatedPromptFingerprint || ""); if (d.promptSections) setPromptSections(d.promptSections);
        if (d.storyBible) setStoryBible({ premise: "", worldRules: "", characterFacts: "", propFacts: "", continuityRules: "", openThreads: "", ...d.storyBible });
        if (Array.isArray(d.continuitySnapshots)) setContinuitySnapshots(d.continuitySnapshots);
      }
      try {
        const assets = await readImageBundle("current");
        if (!cancelled && assets.length) {
          setStartImage(assets.find(a => a.role === "start") || null); setFinalImage(assets.find(a => a.role === "final") || null); setReferences(assets.filter(a => a.role === "reference"));
          uploadSequence.current = Math.max(0, ...assets.map(a => Number(a.sequence) + 1));
        }
      } catch { /* missing image storage does not prevent restoring text */ }
      if (!cancelled) {
        setImageBundleReady(true); hydrated.current = true;
        setPersistenceMessage(d ? "Project restored from this browser." : "New project — changes will autosave in this browser.");
      }
    };
    restore();
    return () => { cancelled = true; };
  }, []);

  React.useEffect(() => {
    if (!hydrated.current) return;
    const draft = { version: 2.9, continuitySnapshots, projectName, scenario, scriptDraft, duration, aspect, resolution, style, camera, motion, globalPositivePrompt, globalNegativePrompt, scenes, completeVideoPrompt, oneShotOriginalPrompt, oneShotAudit, oneShotHistory, activeSceneId, includeTimeline, keepCharacters, keepEnvironment, lockEnvironment, lockWardrobe, propContinuity, characterMap, propMap, spatialMap, negative, timeline, approvedShotFingerprint, summaryText, styleOpening, audioMode, soundscape, music, generated, generatedPromptMode, generatedPromptFingerprint, promptSections, storyBible, sceneApprovalFingerprint, savedAt: new Date().toISOString() };
    const revision = ++saveRevision.current;
    setPersistenceMessage("Saving project…");
    saveCurrentDraftRecord(draft).then(() => {
      if (revision !== saveRevision.current) return;
      try { localStorage.setItem("mh3-current-draft", JSON.stringify(draft)); } catch { /* IndexedDB is the primary store; backup may exceed localStorage quota */ }
      setAutoSaved(true); setPersistenceMessage(`Saved in this browser · ${new Date().toLocaleTimeString()}`);
    }).catch((error) => {
      if (revision !== saveRevision.current) return;
      try { localStorage.setItem("mh3-current-draft", JSON.stringify(draft)); setAutoSaved(true); setPersistenceMessage("Saved using browser backup storage."); }
      catch { setAutoSaved(false); setPersistenceMessage(`Save failed: ${error?.message || "browser storage unavailable"}. Export a project JSON backup.`); }
    });
  }, [projectName, scenario, duration, aspect, resolution, style, camera, motion, scenes, completeVideoPrompt, oneShotOriginalPrompt, oneShotAudit, oneShotHistory, activeSceneId, includeTimeline, keepCharacters, keepEnvironment, lockEnvironment, lockWardrobe, propContinuity, characterMap, propMap, spatialMap, negative, timeline, summaryText, styleOpening, audioMode, soundscape, music, generated, generatedPromptMode, generatedPromptFingerprint, promptSections, storyBible, approvedShotFingerprint, sceneApprovalFingerprint, scriptDraft, continuitySnapshots, globalPositivePrompt, globalNegativePrompt]);

  function projectSnapshot() {
    return { version: 2.9, continuitySnapshots, projectName, scenario, scriptDraft, duration, aspect, resolution, style, camera, motion, globalPositivePrompt, globalNegativePrompt, scenes, completeVideoPrompt, oneShotOriginalPrompt, oneShotAudit, oneShotHistory, sceneApprovalFingerprint, activeSceneId, includeTimeline, keepCharacters, keepEnvironment, lockEnvironment, lockWardrobe, propContinuity, characterMap, propMap, spatialMap, negative, timeline, approvedShotFingerprint, summaryText, styleOpening, audioMode, soundscape, music, generated, generatedPromptMode, generatedPromptFingerprint, promptSections, storyBible, updatedAt: new Date().toISOString() };
  }
  function saveProject() {
    const item = { ...projectSnapshot(), id: `p-${Date.now()}` };
    setSavedProjects((old) => [item, ...old.filter((p) => p.projectName !== projectName)].slice(0, 100));
    saveImageBundle(`project:${item.id}`, allImages).catch(() => setGenerationError("Project text saved, but its image bundle could not be stored."));
  }
  function duplicateProject() {
    setProjectName(`${projectName} (copy)`);
    const item = { ...projectSnapshot(), projectName: `${projectName} (copy)`, id: `p-${Date.now()}` };
    setSavedProjects((old) => [item, ...old].slice(0, 100));
    saveImageBundle(`project:${item.id}`, allImages).catch(() => setGenerationError("Project duplicated, but its image bundle could not be copied."));
  }
  async function loadProject(item) {
    setImageBundleReady(false);
    setProjectName(item.projectName || "Untitled video prompt"); setScenario(normalizeScriptText(item.scenario)); setScriptDraft(normalizeScriptText(item.scriptDraft)); setCompleteVideoPrompt(item.completeVideoPrompt || ""); setOneShotOriginalPrompt(item.oneShotOriginalPrompt || ""); setOneShotAudit(item.oneShotAudit || null); setOneShotHistory(Array.isArray(item.oneShotHistory) ? item.oneShotHistory : []); setScenes(Array.isArray(item.scenes) && item.scenes.length ? item.scenes.map(scene => ({ positivePrompt: "", negativePrompt: "", ...scene })) : [{ id: "scene-1", title: "Scene 1", description: item.scenario || "", location: "", time: "", duration: item.duration || 8, costumes: "", props: "", transition: "Cut", positivePrompt: "", negativePrompt: "", prompt: "" }]); setGlobalPositivePrompt(item.globalPositivePrompt || DEFAULT_GLOBAL_POSITIVE); setGlobalNegativePrompt(item.globalNegativePrompt || DEFAULT_GLOBAL_NEGATIVE); setSceneApprovalFingerprint(item.sceneApprovalFingerprint || ""); setActiveSceneId(item.activeSceneId || item.scenes?.[0]?.id || "scene-1"); setDuration(item.duration || 8); setAspect(item.aspect || "9:16"); setResolution(item.resolution || "1080p"); setStyle(item.style || "Cinematic realism"); setCamera(item.camera || "Choose automatically"); setMotion(item.motion || "Natural, physically believable movement");
    setIncludeTimeline(item.includeTimeline ?? true); setKeepCharacters(item.keepCharacters ?? true); setKeepEnvironment(item.keepEnvironment ?? true); setLockEnvironment(item.lockEnvironment ?? true); setLockWardrobe(item.lockWardrobe ?? true); setPropContinuity(item.propContinuity || ""); setCharacterMap(item.characterMap || []); setPropMap(item.propMap || []); setSpatialMap(item.spatialMap || { orientation: "", anchor: "", preserveBackground: true }); setNegative(item.negative ?? true); setTimeline(item.timeline || []); setApprovedShotFingerprint(item.approvedShotFingerprint || ""); setSummaryText(item.summaryText || ""); setStyleOpening(item.styleOpening || ""); setAudioMode(item.audioMode || ""); setSoundscape(item.soundscape || ""); setMusic(item.music || ""); setGenerated(item.generated || ""); setGeneratedPromptMode(item.generatedPromptMode || "draft"); setGeneratedPromptFingerprint(item.generatedPromptFingerprint || ""); setPromptSections(item.promptSections || { references: true, characters: true, environment: true, shots: true, camera: true, audio: true, negative: true }); setStoryBible({ premise: "", worldRules: "", characterFacts: "", propFacts: "", continuityRules: "", openThreads: "", ...(item.storyBible || {}) }); setContinuitySnapshots(Array.isArray(item.continuitySnapshots) ? item.continuitySnapshots : []); setContinuityDrift([]); setStoryBibleStatus(""); setConsistencyReview(null);
    setImageAnalysis([]);
    try { const assets = await readImageBundle(`project:${item.id}`); setStartImage(assets.find(a => a.role === "start") || null); setFinalImage(assets.find(a => a.role === "final") || null); setReferences(assets.filter(a => a.role === "reference")); uploadSequence.current = Math.max(0, ...assets.map(a => Number(a.sequence) + 1)); } catch { setStartImage(null); setFinalImage(null); setReferences([]); } finally { setImageBundleReady(true); }
  }
  async function exportProject() {
    const imageRecords = await Promise.all(allImages.map(async (a) => ({ name: a.name, sequence: a.sequence, id: a.id, category: a.category, role: a.role, referenceRole: a.referenceRole, usageNotes: a.usageNotes, authority: a.authority, appliesTo: a.appliesTo, dataUrl: await assetToDataUrl(a.file) })));
    const blob = new Blob([JSON.stringify({ ...projectSnapshot(), images: imageRecords }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${(projectName || "minimax-prompt").replace(/[^a-z0-9-_]+/gi, "-")}.json`; a.click(); URL.revokeObjectURL(url);
  }
  function importProject(file) {
    if (!file) return; setImageBundleReady(false); const reader = new FileReader(); reader.onload = async () => { try { const item = JSON.parse(String(reader.result)); await loadProject(item); setImageBundleReady(false); if (Array.isArray(item.images)) { const records = item.images.map(a => { const [head, body] = a.dataUrl.split(","); const mime = head.match(/data:(.*?);base64/)[1]; const bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0)); const f = new File([bytes], a.name, { type: mime }); return { ...a, file: f }; }); await saveImageBundle("current", records); const assets = await readImageBundle("current"); setStartImage(assets.find(a => a.role === "start") || null); setFinalImage(assets.find(a => a.role === "final") || null); setReferences(assets.filter(a => a.role === "reference")); } setImageBundleReady(true); } catch { setImageBundleReady(true); setGenerationError("That project file is invalid or its images could not be restored."); } }; reader.readAsText(file);
  }
  const activeScene = scenes.find(scene => scene.id === activeSceneId) || scenes[0];
  const sceneBreakdownConfirmed = isSceneBreakdownConfirmed({ scenario, scriptDraft, scenes, approvedFingerprint: sceneApprovalFingerprint });
  const currentSceneAuditFingerprint = createSceneFingerprint({ scenario, scriptDraft, scenes });
  const sceneAuditIsCurrent = sceneSuitabilityAudit?.fingerprint === currentSceneAuditFingerprint;
  const sceneAuditHasBlockers = !!sceneSuitabilityAudit && !isSceneAuditEligible({ audit: sceneSuitabilityAudit, currentFingerprint: currentSceneAuditFingerprint }) && sceneAuditIsCurrent;
  async function analyzeSceneSuitability() {
    if (!scenario.trim() || !scenes.length) { setSceneSuitabilityStatus("Add a scenario and at least one scene first."); return; }
    if (!localStatus.ok) { setSceneSuitabilityStatus("Ollama is not connected. Start Ollama and try again."); return; }
    setSceneSuitabilityBusy(true); setSceneSuitabilityAudit(null); setSceneSuitabilityStatus("Comparing every scene with the scenario, story events, and chronology using local Ollama…");
    try {
      const response = await fetch("/api/analyze-scenes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenario, scriptText: scriptDraft, scenes, model }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Scene suitability analysis failed.");
      setSceneSuitabilityAudit({ ...data, fingerprint: createSceneFingerprint({ scenario, scriptDraft, scenes }) });
      setSceneSuitabilityStatus(`Scene analysis complete: ${data.overallStatus || "review"}. Check coverage, omissions, additions, and chronology below.`);
    } catch (error) { setSceneSuitabilityStatus(error.message || "Could not analyze scene suitability."); }
    finally { setSceneSuitabilityBusy(false); }
  }
  function confirmSceneBreakdown() {
    if (!scenario.trim() || !scenes.length || scenes.some(scene => !String(scene.title || "").trim() || !String(scene.description || "").trim())) { setScriptBreakdownStatus("Scene confirmation blocked: add a project source, a scene title, and a scene description for every scene."); return; }
    if (!sceneAuditIsCurrent) { setScriptBreakdownStatus("Scene confirmation blocked: run Analyze scene suitability on the current scenario and scene list first."); return; }
    if (!isSceneAuditEligible({ audit: sceneSuitabilityAudit, currentFingerprint: currentSceneAuditFingerprint })) { setScriptBreakdownStatus("Scene confirmation blocked: the audit found major omissions, unsupported story additions, or chronology problems. Correct the scenes and analyze them again."); return; }
    setSceneApprovalFingerprint(createSceneFingerprint({ scenario, scriptDraft, scenes }));
    setScriptBreakdownStatus(`Confirmed ${scenes.length} scenes after suitability review. AI shot planning can now use this reviewed scene order.`);
  }
  async function breakScriptIntoScenes(sourceText = scriptDraft) {
    const source = normalizeScriptText(sourceText).trim();
    if (!source) { setScriptBreakdownStatus("Enter a scenario, screenplay, or story outline first."); return; }
    setScriptDraft(source);
    setScriptBreakdownBusy(true); setScriptBreakdownStatus("Analyzing the story and identifying scene boundaries with local Ollama…"); setScriptBreakdown(null);
    try {
      const response = await fetch("/api/breakdown-script", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ script: source, model })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Script breakdown failed.");
      setScriptBreakdown(data.scenes || []);
      setScriptBreakdownStatus(`Identified ${data.scenes?.length || 0} scenes. Review the breakdown before applying it.`);
    } catch (error) { setScriptBreakdownStatus(error.message || "Could not break down the script."); }
    finally { setScriptBreakdownBusy(false); }
  }
  async function optimizeSceneDivision() {
    if (!scriptBreakdown?.length || !scenario.trim()) return;
    if (!localStatus.ok) { setScriptBreakdownStatus("Ollama is not connected. Start Ollama and try again."); return; }
    setSceneDivisionOptimizing(true); setSceneDivisionOptimization(null);
    setScriptBreakdownStatus("Scoring the proposed scene division, then repairing only when a new version improves the score…");
    try {
      const response = await fetch("/api/optimize-scene-division", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: scriptDraft.trim() || scenario, scriptText: scriptDraft, scenes: scriptBreakdown, model }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Scene division optimization failed.");
      setScriptBreakdown(data.scenes || scriptBreakdown); setSceneDivisionOptimization(data);
      setScriptBreakdownStatus(data.reached100 ? "Scene division reached 100/100. Review the scenes before applying." : `Optimization stopped at ${data.score}/100. The best-scoring version was retained; review remaining findings before applying.`);
    } catch (error) { setScriptBreakdownStatus(error.message || "Could not optimize scene division."); }
    finally { setSceneDivisionOptimizing(false); }
  }
  function applyScriptBreakdown() {
    if (!scriptBreakdown?.length) return;
    const imported = scriptBreakdown.map((scene, index) => ({
      id: `scene-import-${Date.now()}-${index}`,
      title: scene.title || `Scene ${index + 1}`,
      description: scene.description || "",
      location: scene.location || "",
      time: scene.time || "",
      duration: Math.max(1, Number(scene.duration) || 8),
      costumes: scene.costumes || "Preserve established character identities and wardrobe unless a deliberate change is specified.",
      props: scene.props || "Preserve prop ownership and physical state; do not invent transfers.",
      transition: scene.transition || "Cut; preserve chronological and spatial continuity.",
      positivePrompt: scene.positivePrompt || "",
      negativePrompt: scene.negativePrompt || "",
      prompt: ""
    }));
    setScenes(imported); setActiveSceneId(imported[0].id); setScriptBreakdown(null);
    setSceneStatus(`Imported ${imported.length} scenes. Review each scene and generate its prompt when ready.`);
    setScriptBreakdownStatus("Script breakdown applied to the film timeline.");
  }
  function updateScene(id, key, value) { setScenes(old => old.map(scene => scene.id === id ? { ...scene, [key]: value } : scene)); }
  function addScene() {
    const id = `scene-${Date.now()}`;
    const next = { id, title: `Scene ${scenes.length + 1}`, description: "Describe the scene's action, emotional beat, and ending state.", location: activeScene?.location || "", time: activeScene?.time || "", duration: 8, costumes: "Maintain established character identities and wardrobe unless a deliberate change is described.", props: "Preserve prop ownership and physical state from the previous scene.", transition: "Match cut from the previous scene; carry forward character positions and prop state.", positivePrompt: "", negativePrompt: "", prompt: "" };
    setScenes(old => [...old, next]); setActiveSceneId(id); setSceneStatus("New scene added. Define its action and continuity before generating its prompt.");
  }
  function removeScene(id) {
    if (scenes.length <= 1) { setSceneStatus("A film must contain at least one scene."); return; }
    const next = scenes.filter(scene => scene.id !== id); setScenes(next); if (activeSceneId === id) setActiveSceneId(next[0].id); setSceneStatus("Scene removed. Remaining scene order has been preserved.");
  }
  async function generateActiveScenePrompt() {
    if (!activeScene?.description?.trim()) { setSceneStatus("Add a scene description first."); return; }
    setSceneGenerating(true); setSceneStatus("");
    try {
      const sequence = scenes.map((scene, index) => `${index + 1}. ${scene.title} (${scene.duration}s) — ${scene.location || "Location not specified"}; ${scene.time || "Time not specified"}. Transition: ${scene.transition || "Cut"}`).join("\n");
      const sceneContext = `GLOBAL POSITIVE RULES:\n${globalPositivePrompt}\n\nGLOBAL NEGATIVE RULES:\n${globalNegativePrompt}\n\nSCENE POSITIVE RULES:\n${activeScene.positivePrompt || "Add only scene-specific positive details; inherit global realism and continuity."}\n\nSCENE NEGATIVE RULES:\n${activeScene.negativePrompt || "Avoid scene-specific visual errors; inherit all global negative constraints."}\n\nFILM-WIDE SCENE ORDER:\n${sequence}\n\nCURRENT SCENE: ${activeScene.title}\nLOCATION: ${activeScene.location}\nTIME: ${activeScene.time}\nCOSTUME CONTINUITY: ${activeScene.costumes}\nPROP CONTINUITY: ${activeScene.props}\nTRANSITION TO NEXT SCENE: ${activeScene.transition}\n\nSCENE ACTION: ${activeScene.description}\n\nGenerate only this scene's standalone video prompt. Treat the shared Story Bible and global character/prop maps as canon. Preserve character identity, wardrobe, prop ownership, location geography, and chronological state from adjacent scenes. Do not invent changes that are not specified.`;
      const response = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenario: sceneContext, duration: activeScene.duration || 8, aspect, resolution, style, camera, motion, model, visionModel, images: [], references: [], keepCharacters: true, keepEnvironment: true, lockEnvironment: true, lockWardrobe: true, propContinuity, includeTimeline: false, negative: true, timeline: [], summaryText, styleOpening, audioMode, soundscape, music, characterMap, propMap, spatialMap, storyBible, promptSections: { references: false, characters: true, environment: true, shots: true, camera: true, audio: true, negative: true } }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Scene prompt generation failed.");
      const unifiedPrompt = buildUnifiedScenePrompt({ globalPositive: globalPositivePrompt, globalNegative: globalNegativePrompt, scenePositive: activeScene.positivePrompt, sceneNegative: activeScene.negativePrompt, generatedCore: data.prompt || "", includeGlobalNegative: negative });
      updateScene(activeScene.id, "prompt", unifiedPrompt); setSceneStatus(`Unified prompt generated for ${activeScene.title}. Global + scene positive and negative rules are included.`);
    } catch (error) { setSceneStatus(error.message || "Could not generate this scene prompt."); }
    finally { setSceneGenerating(false); }
  }


  function getOneShotSourceScenario() {
    const primaryScenario = String(scenario || "").trim();
    const screenplayDraft = String(scriptDraft || "").trim();
    const fallbackSummary = String(summaryText || "").trim();
    // Prefer a scenario the user has actually edited. If the main field is still
    // the untouched starter example, use the imported screenplay draft instead.
    if (primaryScenario && primaryScenario !== initialScenario.trim()) return primaryScenario;
    return screenplayDraft || primaryScenario || fallbackSummary;
  }

  async function generateCompleteVideoPrompt() {
    setOneShotGenerateStatus("");
    if (!localStatus.ok) { setOneShotGenerateStatus("Ollama is not connected. Start Ollama, then retry."); return; }
    const originalScenario = getOneShotSourceScenario();
    if (!originalScenario) { setOneShotGenerateStatus("No source scenario found. Paste your story into the main Scenario or Script-to-scenes importer first."); return; }
    const sourceLabel = originalScenario === String(scenario || "").trim() ? "Main Scenario" : "Script-to-scenes screenplay draft";
    setCompleteVideoPromptBusy(true);
    setOneShotGenerateStatus(`Using ${sourceLabel} (${originalScenario.length.toLocaleString()} characters). Connecting to Ollama…`);
    setOneShotAudit(null); setOneShotHistory([]); setOneShotVerifyStatus(""); setOneShotApprovedFingerprint("");
    try {
      const response = await fetch("/api/one-shot/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ originalScenario, sourceLabel, scenes: Array.isArray(scenes) ? scenes : [], style, aspect, model })
      });
      const raw = await response.text();
      let data = {};
      try { data = raw ? JSON.parse(raw) : {}; } catch {
        const preview = String(raw || "").replace(/\s+/g, " ").slice(0, 180);
        if (response.status === 404) {
          throw new Error(`HTTP 404: the local API server did not recognize POST /api/one-shot/generate. This route exists in v2.29.2, so an older/different server is probably running on port 3001. Stop all old app terminals, extract this version into a fresh folder, then run npm run dev. Server response: ${preview || "(empty)"}`);
        }
        throw new Error(`Generation endpoint returned a non-JSON response (HTTP ${response.status}). Check the local API server and Vite proxy. Response: ${preview || "(empty)"}`);
      }
      if (!response.ok) throw new Error(data.error || `One-shot generation failed (HTTP ${response.status}).`);
      const generated = String(data.prompt || "").trim();
      if (!generated) throw new Error("Ollama responded successfully but returned an empty prompt. Try another installed model.");
      setCompleteVideoPrompt(generated);
      setOneShotApprovedFingerprint("");
      setOneShotOriginalPrompt(generated);
      setOneShotGenerateStatus(`Master prompt generated from ${sourceLabel} (${originalScenario.length.toLocaleString()} source characters). Your editable prompt is shown below.`);
      setSceneStatus("Unified one-shot master prompt generated from the original scenario. Run independent verification before production.");
    } catch (error) {
      setOneShotGenerateStatus(error.message || "Could not generate the one-shot master prompt. Check Ollama and the app server logs.");
    } finally {
      setCompleteVideoPromptBusy(false);
    }
  }

  async function verifyAndAutoRepairOneShot() {
    if (!localStatus.ok) { setOneShotVerifyStatus("Ollama is not connected. Start Ollama and try again."); return; }
    const originalScenario = getOneShotSourceScenario();
    let candidate = String(completeVideoPrompt || "").trim();
    if (!originalScenario || !candidate) { setOneShotVerifyStatus("Both the original scenario and a generated or pasted master prompt are required."); return; }
    setOneShotVerifyBusy(true);
    setOneShotVerifyStatus("Starting independent eight-category verification…");
    setOneShotHistory([]);
    const history = [];
    const maxRepairRounds = 5;
    try {
      for (let round = 0; round <= maxRepairRounds; round += 1) {
        setOneShotVerifyStatus(round === 0 ? "Verifying original candidate…" : `Re-verifying corrected prompt · round ${round}/${maxRepairRounds}…`);
        const verifyResponse = await fetch("/api/one-shot/verify", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ originalScenario, prompt: candidate, model })
        });
        const audit = await verifyResponse.json();
        if (!verifyResponse.ok) throw new Error(audit.error || "One-shot verification failed.");
        history.push({ iteration: round, score: audit.score, prompt: candidate, audit });
        setOneShotHistory([...history]);
        setOneShotAudit(audit);
        setCompleteVideoPrompt(candidate);
        setOneShotApprovedFingerprint("");
        if (audit.passed && audit.score === 100) {
          setOneShotVerifyStatus(`PASS · 100/100 achieved after ${round} repair round(s). Source-compliance checks passed; visual video quality still requires a generation test.`);
          return;
        }
        if (round === maxRepairRounds) {
          setOneShotVerifyStatus(`Stopped after ${maxRepairRounds} repair rounds at ${audit.score}/100. Review remaining findings; 100/100 was not achieved.`);
          return;
        }
        setOneShotVerifyStatus(`Score ${audit.score}/100 · repairing ${audit.findings?.length || 0} finding(s)…`);
        const repairResponse = await fetch("/api/one-shot/repair", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ originalScenario, prompt: candidate, audit, model })
        });
        const repaired = await repairResponse.json();
        if (!repairResponse.ok) throw new Error(repaired.error || "Automatic prompt repair failed.");
        const nextCandidate = String(repaired.prompt || "").trim();
        if (!nextCandidate || nextCandidate === candidate) {
          setOneShotVerifyStatus(`Stopped at ${audit.score}/100 because the repair model made no further change. Review the unresolved findings.`);
          return;
        }
        candidate = nextCandidate;
        setCompleteVideoPrompt(candidate);
      }
    } catch (error) {
      setOneShotVerifyStatus(error.message || "One-shot verification and repair failed.");
    } finally {
      setOneShotVerifyBusy(false);
    }
  }

  async function extractVideoFrames(file, sampleCount = 10) {
    if (!file || !(file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|avi)$/i.test(file.name))) throw new Error("Choose a supported video file.");
    if (file.size > 250 * 1024 * 1024) throw new Error("Video is larger than 250 MB. Choose a smaller export.");
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;
    try {
      await new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error("Timed out reading video metadata. Try an MP4 or WebM export.")), 20000);
        video.onloadedmetadata = () => { window.clearTimeout(timeout); resolve(); };
        video.onerror = () => { window.clearTimeout(timeout); reject(new Error("This browser could not read the video. Try an MP4 or WebM file.")); };
      });
      const durationSeconds = Number(video.duration);
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0.1) throw new Error("The selected video has no usable duration.");
      const count = Math.min(12, Math.max(3, sampleCount));
      const start = Math.min(0.05, durationSeconds * 0.05);
      const end = Math.max(start, durationSeconds - Math.min(0.05, durationSeconds * 0.05));
      const times = Array.from({ length: count }, (_, i) => count === 1 ? start : start + (end - start) * i / (count - 1));
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Could not initialize the video frame sampler.");
      const scale = Math.min(1, 640 / Math.max(video.videoWidth || 640, video.videoHeight || 640));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const frames = [];
      for (const timestamp of times) {
        await new Promise((resolve, reject) => {
          const timeout = window.setTimeout(() => reject(new Error(`Timed out sampling video at ${timestamp.toFixed(1)}s.`)), 15000);
          video.onseeked = () => { window.clearTimeout(timeout); resolve(); };
          video.onerror = () => { window.clearTimeout(timeout); reject(new Error("Video decoding failed while sampling frames.")); };
          video.currentTime = timestamp;
        });
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        frames.push({ timestamp, mimeType: "image/jpeg", base64: dataUrl.split(",")[1] });
      }
      return { frames, durationSeconds };
    } finally {
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function verifyGeneratedVideo() {
    if (!localStatus.ok) { setVideoOutputStatus("Ollama is not connected. Start Ollama and try again."); return; }
    const originalScenario = getOneShotSourceScenario();
    const approvedPrompt = String(completeVideoPrompt || "").trim();
    if (!videoFile || !originalScenario || !approvedPrompt) {
      setVideoOutputStatus("Select a generated video and provide both the original scenario and approved master prompt.");
      return;
    }
    setVideoOutputBusy(true);
    setVideoOutputAudit(null);
    setVideoOutputStatus("Sampling up to 10 frames from the generated video…");
    try {
      const { frames, durationSeconds } = await extractVideoFrames(videoFile, 10);
      setVideoOutputStatus(`Comparing ${frames.length} sampled frames against the original scenario and approved prompt…`);
      const response = await fetch("/api/video/verify-output", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ originalScenario, approvedPrompt, frames, model: visionModel })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Generated video verification failed.");
      setVideoOutputAudit({ ...data, durationSeconds, fileName: videoFile.name });
      setVideoCorrectionPlan(null);
      setVideoOutputStatus(data.passed ? "Visual sample review passed. This does not certify audio or unsampled moments." : `Visual review complete · ${data.score}/100. Review findings and inspect the full video before approval.`);
    } catch (error) {
      setVideoOutputStatus(error.message || "Could not verify the generated video.");
    } finally {
      setVideoOutputBusy(false);
    }
  }


  async function generateVideoCorrectionPlan() {
    if (!localStatus.ok) { setVideoCorrectionStatus("Ollama is not connected. Start Ollama and try again."); return; }
    if (!videoOutputAudit?.findings?.length) { setVideoCorrectionStatus("Run a video output audit with at least one finding first."); return; }
    setVideoCorrectionBusy(true);
    setVideoCorrectionPlan(null);
    setVideoCorrectionStatus("Building targeted segment corrections from verified findings…");
    try {
      const response = await fetch("/api/video/correction-plan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ originalScenario: getOneShotSourceScenario(), approvedPrompt: String(completeVideoPrompt || "").trim(), findings: videoOutputAudit.findings, durationSeconds: videoOutputAudit.durationSeconds, model })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create the correction plan.");
      setVideoCorrectionPlan(data);
      setVideoCorrectionStatus(`Correction plan ready · ${data.segments.length} targeted segment(s) · ${data.manualReview.length} manual review item(s).`);
    } catch (error) {
      setVideoCorrectionStatus(error.message || "Could not create the correction plan.");
    } finally {
      setVideoCorrectionBusy(false);
    }
  }

  function updateVideoCorrectionPrompt(segmentId, value) {
    setVideoCorrectionPlan(current => current ? { ...current, segments: current.segments.map(segment => segment.id === segmentId ? { ...segment, replacementPrompt: value } : segment) } : current);
  }

  function copyAllVideoCorrections() {
    if (!videoCorrectionPlan) return;
    const text = videoCorrectionPlan.segments.map(segment => `SEGMENT ${segment.id} (${segment.startSeconds.toFixed(2)}s–${segment.endSeconds.toFixed(2)}s)\nISSUE: ${segment.issueSummary}\nREPLACEMENT PROMPT:\n${segment.replacementPrompt}\nCONTINUITY LOCKS:\n${segment.continuityLocks.map(item => `- ${item}`).join("\n")}`).join("\n\n---\n\n");
    navigator.clipboard.writeText(text);
    setVideoCorrectionStatus("All segment prompts copied. Paste each prompt into your external video generator and render only the indicated segment.");
  }

  async function loadFreeVideoWorkflowFile(file) {
    if (!file) return;
    try {
      const value = await file.text();
      const workflow = JSON.parse(value);
      const info = inspectFreeVideoWorkflow(workflow);
      setFreeVideoWorkflowText(value);
      setFreeVideoWorkflowInfo(info);
      setFreeVideoNodeId(info.nodeId);
      setFreeVideoInputName(info.inputName);
      setFreeVideoStatus(info.message);
    } catch (error) {
      setFreeVideoWorkflowText("");
      setFreeVideoWorkflowInfo(null);
      setFreeVideoStatus(error.message || "Could not inspect this workflow JSON.");
    }
  }

  async function checkFreeVideoConnection() {
    setFreeVideoBusy(true); setFreeVideoStatus("Checking local FreeVideo / ComfyUI connection…");
    try {
      const response = await fetch("/api/freevideo/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ baseUrl: freeVideoUrl }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not connect to FreeVideo.");
      setFreeVideoConnection(data);
      const gpu = data.system?.devices?.find(device => device.type === "cuda")?.name;
      setFreeVideoStatus(`Connected to local ComfyUI${gpu ? ` · ${gpu}` : ""}. Queue status loaded.`);
    } catch (error) { setFreeVideoConnection(null); setFreeVideoStatus(error.message); }
    finally { setFreeVideoBusy(false); }
  }

  async function submitCorrectionToFreeVideo(segment) {
    let workflow;
    try { workflow = JSON.parse(freeVideoWorkflowText); }
    catch { setFreeVideoStatus("The workflow JSON is not valid. Export an API-format workflow from ComfyUI and load it here."); return; }
    try {
      const info = inspectFreeVideoWorkflow(workflow);
      if (!info.canSubmit) { setFreeVideoStatus(info.message); return; }
      if (String(info.nodeId) !== String(freeVideoNodeId).trim() || info.inputName !== (freeVideoInputName.trim() || "text")) {
        setFreeVideoStatus("The selected node mapping does not match the detected FreeVideoGenerate text input. Reload the workflow to restore its automatic mapping."); return;
      }
    } catch (error) { setFreeVideoStatus(error.message); return; }
    if (!oneShotAudit?.passed || oneShotAudit.score !== 100 || oneShotApprovedFingerprint !== `${getOneShotSourceScenario()}::${String(completeVideoPrompt || "").trim()}`) { setFreeVideoStatus("Production is locked. Verify the current one-shot prompt to 100/100 and explicitly approve it before submitting to FreeVideo."); return; }
    if (!freeVideoNodeId.trim()) { setFreeVideoStatus("Load a valid FreeVideo API workflow first."); return; }
    setFreeVideoBusySegment(segment.id); setFreeVideoStatus(`Submitting ${segment.id} to FreeVideo…`);
    try {
      const response = await fetch("/api/freevideo/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ baseUrl: freeVideoUrl, workflow, nodeId: freeVideoNodeId.trim(), inputName: freeVideoInputName.trim() || "text", promptText: segment.replacementPrompt }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "FreeVideo submission failed.");
      setFreeVideoJobs(current => [{ ...data, segmentId: segment.id, statusLabel: "Queued", outputs: [] }, ...current.filter(job => job.promptId !== data.promptId)]);
      setFreeVideoStatus(`${segment.id} submitted successfully · Job ${data.promptId}. Monitor its status below.`);
    } catch (error) { setFreeVideoStatus(error.message); }
    finally { setFreeVideoBusySegment(""); }
  }

  function captureContinuityCheckpoint(segmentId = "MASTER") {
    try {
      const workflow = JSON.parse(freeVideoWorkflowText);
      const snapshot = createContinuitySnapshot({ label: continuityLabel, notes: continuityNotes, workflow, nodeId: freeVideoNodeId, characterMap, propMap, storyBible, references: allImages, prompt: completeVideoPrompt, segmentId });
      setContinuitySnapshots(current => [snapshot, ...current].slice(0, 200));
      setContinuityDrift([]);
      setContinuityStatus(`Saved checkpoint “${snapshot.label}” with ${snapshot.characterMap.length} character(s), ${snapshot.propMap.length} prop(s), and ${Object.keys(snapshot.generationSettings).length} generation settings.`);
    } catch (error) { setContinuityStatus(error.message || "Could not capture continuity checkpoint."); }
  }

  function compareContinuityCheckpoint(snapshot) {
    try {
      const workflow = JSON.parse(freeVideoWorkflowText);
      const drift = compareGenerationSettings(snapshot, workflow, freeVideoNodeId);
      setContinuityDrift(drift);
      setContinuityStatus(drift.length ? `${drift.length} generation setting(s) differ from “${snapshot.label}”.` : `Generation settings match “${snapshot.label}”. Prompt text is intentionally excluded from this comparison.`);
    } catch (error) { setContinuityStatus(error.message || "Could not compare workflow settings."); }
  }

  function exportContinuityPack() {
    const pack = { format: "minimax-h3-continuity-pack", version: 1, projectName, exportedAt: new Date().toISOString(), note: "Reference images are represented by metadata only. Use the full project JSON export to include image files.", snapshots: continuitySnapshots };
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${(projectName || "h3-project").replace(/[^a-z0-9-_]+/gi, "-")}-continuity.json`; a.click(); URL.revokeObjectURL(url);
    setContinuityStatus(`Exported ${continuitySnapshots.length} continuity checkpoint(s).`);
  }

  async function importContinuityPack(file) {
    if (!file) return;
    try {
      const pack = JSON.parse(await file.text());
      const snapshots = validateContinuityPack(pack);
      setContinuitySnapshots(current => [...snapshots, ...current].slice(0, 200));
      setContinuityStatus(`Imported ${snapshots.length} checkpoint(s). Reference image files are not embedded in continuity packs.`);
    } catch (error) { setContinuityStatus(error.message || "Could not import continuity pack."); }
  }

  async function refreshFreeVideoJob(job) {
    try {
      const response = await fetch("/api/freevideo/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ baseUrl: freeVideoUrl, promptId: job.promptId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not refresh job status.");
      setFreeVideoJobs(current => current.map(item => item.promptId === job.promptId ? { ...item, completed: data.completed, pending: data.pending, outputs: data.outputs, statusLabel: data.completed ? "Completed" : data.pending ? "Running / queued" : "Waiting for history" } : item));
      setFreeVideoStatus(data.completed ? `${job.segmentId} finished. Review the output file before using it.` : data.pending ? `${job.segmentId} is still running or queued.` : `${job.segmentId} has no completed output yet.`);
    } catch (error) { setFreeVideoStatus(error.message); }
  }

  async function runVisualIdentityAudit() {
    if (!localStatus.ok) { setIdentityAuditStatus("Ollama is not connected. Start Ollama and try again."); return; }
    const cast = Array.isArray(characterMap) ? characterMap : [];
    if (!cast.length) { setIdentityAuditStatus("Add at least one character to the Character Map first."); return; }
    const orderedRefs = [
      ...(startImage ? [{ ...startImage, slot: "opening frame" }] : []),
      ...references.map(r => ({ ...r, slot: "reference image" })),
      ...(finalImage ? [{ ...finalImage, slot: "ending frame" }] : [])
    ].filter(r => r.file && (r.category === "character" || /identity|face|wardrobe|costume/i.test(r.referenceRole || "")));
    if (!orderedRefs.length) { setIdentityAuditStatus("Upload at least one character or wardrobe reference image and assign its scope."); return; }
    setIdentityAuditing(true); setIdentityAudit(null);
    setIdentityAuditStatus("Analyzing reference images and comparing scene prompts with character canon…");
    try {
      const imagePayload = await Promise.all(orderedRefs.slice(0, 8).map(async image => ({
        id: image.id || image.uid, name: image.name, category: image.category, slot: image.slot,
        referenceRole: image.referenceRole, authority: image.authority, appliesTo: image.appliesTo,
        usageNotes: image.usageNotes, base64: await imageToBase64(image.file)
      })));
      const response = await fetch("/api/visual-identity-audit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model, visionModel, scenario, images: imagePayload,
          characterMap: cast, propMap, storyBible,
          scenes: scenes.map((scene, index) => ({
            order: index + 1, id: scene.id, title: scene.title, description: scene.description,
            costumes: scene.costumes, props: scene.props, prompt: scene.prompt
          }))
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Visual identity audit failed.");
      setIdentityAudit(data.audit);
      setIdentityAuditStatus(`Visual identity audit complete · ${data.audit.profiles?.length || 0} reference profiles · ${data.audit.issues?.length || 0} findings.`);
    } catch (error) {
      setIdentityAuditStatus(error.message || "Could not complete the visual identity audit.");
    } finally { setIdentityAuditing(false); }
  }

  async function proposeShotRepairs() {
    if (!timeline.length) { setShotRepairStatus("Add at least one shot before requesting repairs."); return; }
    if (!localStatus.ok) { setShotRepairStatus("Ollama is not connected. Start Ollama and try again."); return; }
    setShotRepairBusy(true); setShotRepairProposal(null); setShotRepairStatus("Preparing minimal continuity-safe repair suggestions with local Ollama…");
    try {
      const response = await fetch("/api/repair-shot-sequence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, scenario, duration, scenes, shots: timeline, characterMap, propMap, storyBible, spatialMap, findings: shotIntelligence?.findings || [] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Shot repair proposal failed.");
      setShotRepairProposal(data.proposal || { repairs: [], summary: "No proposal returned.", unresolved: [] });
      setShotRepairStatus(`Repair proposal ready · ${data.proposal?.repairs?.length || 0} shot${(data.proposal?.repairs?.length || 0) === 1 ? "" : "s"} affected. Nothing has changed yet.`);
    } catch (error) { setShotRepairStatus(error.message || "Could not prepare shot repairs."); }
    finally { setShotRepairBusy(false); }
  }

  function applyShotRepairProposal() {
    if (!shotRepairProposal?.repairs?.length) return;
    const repairMap = new Map(shotRepairProposal.repairs.map(item => [String(item.id), item.changes]));
    setTimeline(old => old.map(shot => repairMap.has(String(shot.id)) ? { ...shot, ...repairMap.get(String(shot.id)) } : shot));
    setApprovedShotFingerprint(""); setGenerated(""); setGeneratedPromptFingerprint(""); setGeneratedPromptMode("draft");
    setShotIntelligence(null); setShotRepairProposal(null);
    setWorkflowStatus("Shot sequence changed by accepted AI repair. Previous approval and timeline prompt were invalidated; review and approve the repaired sequence again.");
    setShotRepairStatus("Accepted repairs applied. Review the updated shots, then run Shot Intelligence again before approval.");
  }

  async function runShotIntelligence() {
    if (!timeline.length) { setShotIntelligenceStatus("Add at least one shot before running the review."); return; }
    if (!localStatus.ok) { setShotIntelligenceStatus("Ollama is not connected. Start Ollama and try again."); return; }
    setShotIntelligenceBusy(true); setShotIntelligence(null); setShotIntelligenceStatus("Reviewing shot coverage, timing, continuity, and edit rhythm with local Ollama…");
    try {
      const response = await fetch("/api/shot-intelligence", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, scenario, duration, scenes, shots: timeline, characterMap, propMap, storyBible, spatialMap })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Shot Intelligence review failed.");
      setShotIntelligence(data.report);
      setShotIntelligenceFingerprint(currentShotFingerprint);
      setShotIntelligenceStatus(`Review complete · ${data.report.findings?.length || 0} findings · ${data.model || model}. Your shot list was not changed.`);
    } catch (error) { setShotIntelligenceStatus(error.message || "Could not complete Shot Intelligence review."); }
    finally { setShotIntelligenceBusy(false); }
  }

  async function runAutonomousShotOptimization() {
    if (!timeline.length) { setAutoRepairStatus("Add at least one shot before optimizing."); return; }
    if (!localStatus.ok) { setAutoRepairStatus("Ollama is not connected. Start Ollama and try again."); return; }
    if (shotSequenceLocked) { setAutoRepairStatus("This sequence is locked. Unlock it before running automatic optimization."); return; }
    const maxCycles = 8;
    let workingShots = timeline.map(shot => ({ ...shot }));
    let bestShots = workingShots.map(shot => ({ ...shot }));
    let bestReport = null;
    let bestScore = -1;
    const history = [];
    const seen = new Set([JSON.stringify(workingShots)]);
    const fingerprintFor = shots => createShotFingerprint({ scenario, scriptDraft, duration, timeline: shots, scenes, characterMap, propMap, spatialMap, storyBible, references: allImages });
    const retainBest = (report, shots) => {
      bestShots = shots.map(shot => ({ ...shot }));
      bestReport = report;
      bestScore = Number(report.overallScore) || 0;
    };
    const restoreBest = (status) => {
      setTimeline(bestShots);
      if (bestReport) {
        setShotIntelligence(bestReport);
        setShotIntelligenceFingerprint(fingerprintFor(bestShots));
        if (Number(bestReport.overallScore) > 95 && bestReport.approvalEligible === true) setAutoRepairQualifiedFingerprint(fingerprintFor(bestShots));
      }
      setAutoRepairStatus(status);
    };
    setAutoRepairBusy(true); setAutoRepairHistory([]); setShotIntelligence(null); setAutoRepairQualifiedFingerprint("");
    setAutoRepairStatus("Starting automatic analysis. Only objectively improved drafts will be retained; final approval remains yours.");
    setApprovedShotFingerprint(""); setGenerated(""); setGeneratedPromptFingerprint(""); setGeneratedPromptMode("draft");
    try {
      for (let cycle = 0; cycle <= maxCycles; cycle += 1) {
        setAutoRepairStatus(`Analysis ${cycle + 1}: checking objective timing and shot completeness…`);
        const analysisResponse = await fetch("/api/shot-intelligence", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, scenario, duration, scenes, shots: workingShots, characterMap, propMap, storyBible, spatialMap })
        });
        const analysisData = await analysisResponse.json();
        if (!analysisResponse.ok) throw new Error(analysisData.error || "Shot analysis failed.");
        const report = analysisData.report;
        const score = Number(report.overallScore) || 0;
        history.push({ cycle, score, findings: report.findings?.length || 0, action: cycle === 0 ? "Initial analysis" : "Re-analysis" });
        setAutoRepairHistory([...history]);

        if (score > bestScore) retainBest(report, workingShots);
        else if (cycle > 0) {
          restoreBest(score < bestScore
            ? `Repair rolled back: score fell from ${bestScore} to ${score}/100. The best validated draft was restored.`
            : `Stopped: repair did not improve the objective score (${score}/100). The best validated draft was restored.`);
          return;
        }

        setShotIntelligence(bestReport);
        setShotIntelligenceFingerprint(fingerprintFor(bestShots));
        if (bestScore > 95 && bestReport?.approvalEligible === true) {
          setAutoRepairQualifiedFingerprint(fingerprintFor(bestShots));
          setTimeline(bestShots);
          setAutoRepairStatus(`Target reached: ${bestScore}/100. Best-scoring draft retained after ${cycle} repair cycle(s). Review the final shots, then Confirm & Lock the sequence.`);
          setWorkflowStatus(`Objective readiness reached ${bestScore}/100. Review the final sequence; your explicit approval is still required.`);
          return;
        }
        if (cycle === maxCycles) {
          restoreBest(`Stopped after ${maxCycles} repair cycles. Best objective score: ${bestScore}/100. The sequence is not eligible for approval yet.`);
          return;
        }
        setAutoRepairStatus(`Best score ${bestScore}/100. Preparing targeted corrections for the remaining findings…`);
        const repairResponse = await fetch("/api/repair-shot-sequence", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, scenario, duration, scenes, shots: workingShots, characterMap, propMap, storyBible, spatialMap, findings: [...(report.findings || []), ...(report.readinessChecks || []).map(check => ({ severity: "low", category: "structural", title: check.label, evidence: check.label, recommendation: `Correct this structural issue: ${check.label}` }))] })
        });
        const repairData = await repairResponse.json();
        if (!repairResponse.ok) throw new Error(repairData.error || "Automatic repair failed.");
        const repairs = repairData.proposal?.repairs || [];
        if (!repairs.length) {
          restoreBest(`Stopped at ${bestScore}/100: no safe targeted repairs were returned. The best draft was retained for manual review.`);
          return;
        }
        const repairMap = new Map(repairs.map(item => [String(item.id), item.changes || {}]));
        const repairedShots = workingShots.map(shot => repairMap.has(String(shot.id)) ? { ...shot, ...repairMap.get(String(shot.id)) } : shot);
        const signature = JSON.stringify(repairedShots);
        if (seen.has(signature) || signature === JSON.stringify(workingShots)) {
          restoreBest(`Stopped at ${bestScore}/100 because the proposed repair repeated an earlier version. The best draft was restored.`);
          return;
        }
        seen.add(signature);
        workingShots = repairedShots;
        history.push({ cycle: cycle + 1, score: null, findings: null, action: `${repairs.length} shot(s) proposed for repair` });
        setAutoRepairHistory([...history]);
      }
    } catch (error) {
      restoreBest(`Optimization stopped safely: ${error.message || "Unexpected error"}. The best analyzed draft was retained.`);
    } finally { setAutoRepairBusy(false); }
  }

  async function repairActiveScenePrompt() {
    if (!activeScene?.prompt?.trim()) { setSceneStatus("Generate a scene prompt before requesting a continuity repair."); return; }
    if (!localStatus.ok) { setSceneStatus("Ollama is not connected. Start Ollama and try again."); return; }
    setSceneRepairing(true); setSceneRepairPreview(null); setSceneStatus("Checking this scene against adjacent scenes and Story Bible canon…");
    try {
      const response = await fetch("/api/repair-scene", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, scenario, scenes, sceneId: activeScene.id, storyBible, characterMap, propMap, instruction: "Make the smallest continuity-safe correction. Preserve all established story facts." }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Scene repair failed.");
      setSceneRepairPreview(data.repair || null); setSceneStatus("Repair draft ready. Compare it before accepting; your original prompt is unchanged.");
    } catch (error) { setSceneStatus(error.message || "Could not repair this scene locally."); }
    finally { setSceneRepairing(false); }
  }

  function updateTimeline(id, key, value) { setTimeline((old) => old.map((shot) => shot.id === id ? { ...shot, [key]: value } : shot)); }
  function updateShotCharacter(id, characterId, key, value) {
    setTimeline((old) => old.map((shot) => shot.id === id ? { ...shot, characterStates: { ...(shot.characterStates || {}), [String(characterId)]: { ...(shot.characterStates?.[String(characterId)] || {}), [key]: value } } } : shot));
  }
  function updateShotProp(id, propId, key, value) {
    setTimeline((old) => old.map((shot) => shot.id === id ? { ...shot, propStates: { ...(shot.propStates || {}), [String(propId)]: { ...(shot.propStates?.[String(propId)] || {}), [key]: value } } } : shot));
  }
  function autoPlanCoverage() {
    setTimeline(old => old.map((shot, index) => ({
      ...shot,
      coverageRole: shot.coverageRole || suggestCoverage(shot, index, old.length),
      cameraAxisSide: shot.cameraAxisSide || "Side A of 180° axis",
      visibleCharacters: shot.visibleCharacters || characterMap.map(c => c.name).filter(Boolean).join(", "),
      focusSubject: shot.focusSubject || (characterMap[0]?.name || "Primary subject"),
      eyelineTarget: shot.eyelineTarget || "Maintain the established eyeline toward the scene partner or focal point"
    })));
  }
  function exportStoryboard() {
    if (!requireShotApproval("Storyboard HTML export")) return;
    const ordered = [...timeline].sort((a,b)=>Number(a.start)-Number(b.start));
    const cards = ordered.map((shot, i) => {
      const people = String(shot.visibleCharacters || characterMap.map(c=>c.name).filter(Boolean).join(', ')).split(',').map(x=>x.trim()).filter(Boolean);
      const actorSvg = people.slice(0,5).map((name,j)=>`<g transform="translate(${70+j*43},104)"><circle cx="0" cy="-18" r="8" fill="${j===0?'#b8a8ff':'#8e9bb6'}"/><path d="M-9 -8 L-12 25 L12 25 L9 -8 Z" fill="${j===0?'#655b91':'#526075'}" stroke="#d2c9ff"/><text x="0" y="42" fill="#eee" font-size="8" text-anchor="middle">${escapeHtml(name.slice(0,14))}</text></g>`).join('');
      return `<article class="card"><header><b>SHOT ${String(i+1).padStart(2,'0')}</b><span>${escapeHtml(shot.start)}s–${escapeHtml(shot.end)}s</span></header><svg viewBox="0 0 320 180"><rect x="1" y="1" width="318" height="178" rx="8" fill="#171923" stroke="#55516d"/><path d="M12 145H308 M18 24H302" stroke="#4b4d5c" stroke-dasharray="4 4"/><path d="M125 145L145 82H175L195 145" fill="#27283a" stroke="#56516f"/>${actorSvg}<text x="12" y="15" fill="#aaa3d2" font-size="8">${escapeHtml(shot.cameraAngle||'Eye-level')}</text><text x="160" y="169" fill="#aaa6bd" font-size="8" text-anchor="middle">${escapeHtml(shot.framing||'Choose framing')} · ${escapeHtml(shot.cameraMove||'Static')}</text></svg><h2>${escapeHtml(shot.coverageRole||shot.framing||'Shot')}</h2><p>${escapeHtml(shot.action)}</p><dl><dt>Focus</dt><dd>${escapeHtml(shot.focusSubject||'Not specified')}</dd><dt>Eyeline</dt><dd>${escapeHtml(shot.eyelineTarget||'Not specified')}</dd><dt>Blocking</dt><dd>${escapeHtml(shot.blocking||'Not specified')}</dd><dt>Reference</dt><dd>${escapeHtml(shot.storyboardReferenceId||'None')}</dd><dt>Notes</dt><dd>${escapeHtml(shot.storyboardNotes||'—')}</dd></dl></article>`;
    }).join('');
    const html=`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(projectName)} — Storyboard</title><style>body{font:14px Arial,sans-serif;background:#f4f3f8;color:#222;padding:28px}h1{margin-bottom:4px}.meta{color:#666;margin-bottom:24px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:18px}.card{background:#fff;border:1px solid #ddd;border-radius:12px;padding:14px;break-inside:avoid}.card header{display:flex;justify-content:space-between;color:#51477e}.card svg{width:100%;margin-top:12px;background:#171923;border-radius:8px}.card h2{font-size:16px}.card p,dd{line-height:1.5}.card dl{display:grid;grid-template-columns:85px 1fr;gap:5px}.card dt{font-weight:bold;color:#655b91}@media print{body{background:white;padding:0}.grid{grid-template-columns:repeat(2,1fr)}.card{break-inside:avoid}}</style></head><body><h1>${escapeHtml(projectName)} — Storyboard</h1><div class="meta">${ordered.length} shots · ${escapeHtml(duration)} seconds · Generated locally by MiniMax H3 Prompt Studio</div><main class="grid">${cards}</main></body></html>`;
    const url=URL.createObjectURL(new Blob([html],{type:'text/html'})); const a=document.createElement('a'); a.href=url; a.download=`${(projectName||'storyboard').replace(/[^a-z0-9-_]+/gi,'-')}-storyboard.html`; a.click(); URL.revokeObjectURL(url);
  }
  async function exportStoryboardPng() {
    if (!requireShotApproval("Storyboard PNG export")) return;
    const ordered = [...timeline].sort((a, b) => Number(a.start) - Number(b.start));
    if (!ordered.length) { setGenerationError("Add at least one shot before exporting a visual contact sheet."); return; }
    const columns = 2, cardW = 860, cardH = 470, gap = 36, pad = 54, headerH = 150;
    const rows = Math.ceil(ordered.length / columns);
    const canvas = document.createElement("canvas");
    canvas.width = pad * 2 + columns * cardW + gap;
    canvas.height = pad * 2 + headerH + rows * (cardH + gap);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#f3f1f8"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const wrap = (text, x, y, maxWidth, lineHeight, maxLines = 3) => {
      const words = String(text || "—").split(/\s+/); let line = "", lines = 0;
      for (const word of words) { const test = line ? `${line} ${word}` : word; if (ctx.measureText(test).width > maxWidth && line) { ctx.fillText(line, x, y + lines * lineHeight); lines++; line = word; if (lines >= maxLines) break; } else line = test; }
      if (lines < maxLines && line) ctx.fillText(line, x, y + lines * lineHeight);
    };
    ctx.fillStyle = "#241f35"; ctx.font = "700 42px Arial"; ctx.fillText(`${projectName || "Untitled project"} — Visual Storyboard`, pad, pad + 42);
    ctx.fillStyle = "#6e687d"; ctx.font = "20px Arial"; ctx.fillText(`${ordered.length} shots  ·  ${duration}s target  ·  ${aspect}  ·  Exported ${new Date().toLocaleString()}`, pad, pad + 82);
    const loadImage = (src) => new Promise(resolve => { if (!src) return resolve(null); const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src; });
    for (let i = 0; i < ordered.length; i++) {
      const shot = ordered[i], x = pad + (i % columns) * (cardW + gap), y = pad + headerH + Math.floor(i / columns) * (cardH + gap);
      ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#d9d4e4"; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#5b4a89"; ctx.font = "700 22px Arial"; ctx.fillText(`SHOT ${String(i + 1).padStart(2, "0")}`, x + 24, y + 38);
      ctx.fillStyle = "#6f6b79"; ctx.font = "18px Arial"; ctx.textAlign = "right"; ctx.fillText(`${shot.start}s – ${shot.end}s`, x + cardW - 24, y + 38); ctx.textAlign = "left";
      const sx = x + 24, sy = y + 60, sw = 500, sh = 282;
      ctx.fillStyle = "#171923"; ctx.fillRect(sx, sy, sw, sh); ctx.strokeStyle = "#55516d"; ctx.strokeRect(sx, sy, sw, sh);
      ctx.strokeStyle = "#4b4d5c"; ctx.setLineDash([7, 7]); ctx.beginPath(); ctx.moveTo(sx + 16, sy + sh - 48); ctx.lineTo(sx + sw - 16, sy + sh - 48); ctx.moveTo(sx + 16, sy + 36); ctx.lineTo(sx + sw - 16, sy + 36); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "#2b2a3b"; ctx.beginPath(); ctx.moveTo(sx + 190, sy + sh - 48); ctx.lineTo(sx + 220, sy + 128); ctx.lineTo(sx + 280, sy + 128); ctx.lineTo(sx + 310, sy + sh - 48); ctx.fill();
      const people = String(shot.visibleCharacters || characterMap.map(c => c.name).filter(Boolean).join(", ")).split(",").map(v => v.trim()).filter(Boolean).slice(0, 5);
      people.forEach((name, j) => { const px = sx + 85 + j * 82, py = sy + 150; ctx.fillStyle = j === 0 ? "#b8a8ff" : "#8e9bb6"; ctx.beginPath(); ctx.arc(px, py - 28, 17, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = j === 0 ? "#655b91" : "#526075"; ctx.fillRect(px - 20, py - 8, 40, 62); ctx.fillStyle = "#f0edf8"; ctx.font = "12px Arial"; ctx.textAlign = "center"; ctx.fillText(name.slice(0, 14), px, py + 72); }); ctx.textAlign = "left";
      ctx.fillStyle = "#c7baff"; ctx.font = "14px Arial"; ctx.fillText(shot.cameraAngle || "Eye-level", sx + 12, sy + 22);
      const linked = allImages.find(im => im.id === shot.storyboardReferenceId);
      if (linked?.url) { const img = await loadImage(linked.url); if (img) { const bx = x + 550, by = sy + 5, bw = 285, bh = 170, scale = Math.min(bw / img.width, bh / img.height); ctx.fillStyle = "#eceaf1"; ctx.fillRect(bx, by, bw, bh); ctx.drawImage(img, bx + (bw - img.width * scale) / 2, by + (bh - img.height * scale) / 2, img.width * scale, img.height * scale); ctx.fillStyle = "#62558b"; ctx.font = "14px Arial"; ctx.fillText(`${linked.id} · ${linked.name}`.slice(0, 38), bx, by + bh + 22); } }
      ctx.fillStyle = "#302b40"; ctx.font = "700 18px Arial"; wrap(shot.coverageRole || shot.framing || "Unassigned coverage", x + 550, sy + 220, 285, 24, 2);
      ctx.fillStyle = "#555160"; ctx.font = "16px Arial"; wrap(shot.action || "No action description", x + 550, sy + 278, 285, 22, 4);
      ctx.fillStyle = "#716b7d"; ctx.font = "14px Arial"; wrap(`Camera: ${shot.cameraAngle || "—"} · ${shot.framing || "—"} · ${shot.cameraMove || "Static"}`, x + 24, y + cardH - 54, cardW - 48, 18, 1);
      ctx.fillStyle = "#716b7d"; ctx.font = "14px Arial"; wrap(`Focus: ${shot.focusSubject || "Not set"}  |  Transition: ${shot.transition || "Cut"}`, x + 24, y + cardH - 28, cardW - 48, 18, 1);
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) { setGenerationError("The storyboard PNG could not be created in this browser."); return; }
    const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = `${(projectName || "storyboard").replace(/[^a-z0-9-_]+/gi, "-")}-visual-storyboard.png`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function exportProductionDossier() {
    if (!requireShotApproval("Production dossier export")) return;
    const ordered = [...timeline].sort((a, b) => Number(a.start) - Number(b.start));
    const embeddedImages = await Promise.all(allImages.map(async (image) => ({ ...image, dataUrl: await assetToDataUrl(image.file) })));
    const imageById = new Map(embeddedImages.map(image => [image.id, image]));
    const shotCards = ordered.map((shot, i) => {
      const people = String(shot.visibleCharacters || characterMap.map(c => c.name).filter(Boolean).join(', ')).split(',').map(x => x.trim()).filter(Boolean);
      const actors = people.slice(0, 5).map((name, j) => `<g transform="translate(${58+j*49},105)"><circle cx="0" cy="-18" r="8" fill="${j===0?'#b8a8ff':'#8e9bb6'}"/><path d="M-9 -8 L-12 25 L12 25 L9 -8 Z" fill="${j===0?'#655b91':'#526075'}" stroke="#d2c9ff"/><text x="0" y="42" fill="#eee" font-size="8" text-anchor="middle">${escapeHtml(name.slice(0,14))}</text></g>`).join('');
      const ref = imageById.get(shot.storyboardReferenceId);
      return `<article class="shot"><div class="shothead"><b>SHOT ${String(i+1).padStart(2,'0')} · ${escapeHtml(shot.coverageRole || shot.framing || 'Unassigned')}</b><span>${escapeHtml(shot.start)}s – ${escapeHtml(shot.end)}s</span></div><svg viewBox="0 0 320 180" role="img"><rect x="1" y="1" width="318" height="178" rx="8" fill="#171923" stroke="#777"/><path d="M12 145H308 M18 24H302" stroke="#4b4d5c" stroke-dasharray="4 4"/><path d="M125 145L145 82H175L195 145" fill="#27283a" stroke="#56516f"/>${actors}<text x="12" y="15" fill="#c5baff" font-size="8">${escapeHtml(shot.cameraAngle || 'Eye-level')}</text><text x="160" y="169" fill="#ddd" font-size="8" text-anchor="middle">${escapeHtml(shot.framing || 'Framing not set')} · ${escapeHtml(shot.cameraMove || 'Static')}</text></svg><p class="action">${escapeHtml(shot.action || 'No action description')}</p><dl><dt>Camera / axis</dt><dd>${escapeHtml(shot.cameraAngle || '—')} · ${escapeHtml(shot.cameraAxisSide || 'Axis not set')}</dd><dt>Visible cast</dt><dd>${escapeHtml(shot.visibleCharacters || people.join(', ') || 'Not specified')}</dd><dt>Focus / eyeline</dt><dd>${escapeHtml(shot.focusSubject || '—')} / ${escapeHtml(shot.eyelineTarget || '—')}</dd><dt>Blocking</dt><dd>${escapeHtml(shot.blocking || '—')}</dd><dt>Screen direction</dt><dd>${escapeHtml(shot.screenDirection || '—')}</dd><dt>Transition</dt><dd>${escapeHtml(shot.transition || 'Cut')}</dd><dt>Dialogue</dt><dd>${escapeHtml(shot.dialogue || 'None specified')}</dd><dt>Scene assignment</dt><dd>${escapeHtml(shot.sceneAssignment || '—')}</dd><dt>Storyboard notes</dt><dd>${escapeHtml(shot.storyboardNotes || '—')}</dd><dt>Reference</dt><dd>${escapeHtml(ref ? `${ref.id} · ${ref.name}` : 'None linked')}</dd></dl>${ref ? `<div class="linked"><img src="${ref.dataUrl}" alt="${escapeHtml(ref.name)}"><span>${escapeHtml(ref.id)} · ${escapeHtml(ref.name)}</span></div>` : ''}</article>`;
    }).join('');
    const castRows = characterMap.map(c => `<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.role)}</td><td>${escapeHtml(c.homeZone)}</td><td>${escapeHtml(c.facing)}</td><td>${escapeHtml(c.continuity)}</td></tr>`).join('');
    const propRows = propMap.map(x => `<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.owner)}</td><td>${escapeHtml(x.handling)}</td></tr>`).join('');
    const refCards = embeddedImages.map(im => `<article class="ref"><img src="${im.dataUrl}" alt="${escapeHtml(im.name)}"><div><b>${escapeHtml(im.id)} · ${escapeHtml(im.name)}</b><p>${escapeHtml(im.category || im.role || 'Reference')} · ${escapeHtml(im.authority || 'Authority not set')}</p><p><b>Scope:</b> ${escapeHtml(im.appliesTo || 'Not specified')}</p><p>${escapeHtml(im.usageNotes || '')}</p></div></article>`).join('');
    const promptStatus = generatedPromptMode === "draft" ? "DRAFT · NON-TIMELINE PROMPT — NOT AN APPROVED PRODUCTION HANDOFF" : generatedPromptMode === "edited" ? "USER-EDITED PROMPT — REVIEW BEFORE HANDOFF" : (generatedPromptFingerprint && generatedPromptFingerprint === currentShotFingerprint && shotSequenceLocked ? "APPROVED TIMELINE OUTPUT · CURRENT SHOT LOCK VALID" : "TIMELINE OUTPUT · APPROVAL STALE — REGENERATE BEFORE HANDOFF");
    const promptSection = generated ? `<section><h2>Generated prompt</h2><p><b>Status:</b> ${escapeHtml(promptStatus)}</p><pre>${escapeHtml(generated)}</pre></section>` : '';
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(projectName)} — Production dossier</title><style>
      *{box-sizing:border-box}body{font:14px/1.5 Arial,sans-serif;color:#252433;background:#f3f2f7;margin:0;padding:30px}main{max-width:1200px;margin:auto}h1{font-size:30px;margin:0}h2{font-size:20px;margin:30px 0 12px;border-bottom:2px solid #d8d3e9;padding-bottom:6px}h3{font-size:15px}.sub{color:#666;margin:5px 0 22px}.meta,.panel,.shot,.ref{background:#fff;border:1px solid #dedce6;border-radius:10px;padding:16px;margin-bottom:14px}.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.meta b{display:block;color:#665b93;font-size:11px;text-transform:uppercase}.meta span{font-weight:600}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:14px}.shot{break-inside:avoid}.shothead{display:flex;justify-content:space-between;gap:10px;color:#55477f}.shot svg{width:100%;background:#171923;border-radius:8px;margin-top:12px}.action{font-weight:600}.shot dl{display:grid;grid-template-columns:120px 1fr;gap:4px 10px}.shot dt{font-weight:bold;color:#655b91}.shot dd{margin:0}.linked{display:flex;align-items:center;gap:10px;border-top:1px solid #ddd;padding-top:9px}.linked img{width:70px;height:55px;object-fit:cover;border-radius:5px}.refs{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}.ref{display:flex;gap:12px;align-items:flex-start;break-inside:avoid}.ref img{width:110px;height:90px;object-fit:contain;background:#eee;border-radius:6px}.ref p{margin:4px 0;font-size:12px}table{border-collapse:collapse;width:100%;background:#fff}td,th{border:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}th{background:#eeeaf7}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#fff;padding:15px;border:1px solid #ddd;border-radius:8px}@media print{body{padding:0;background:white}.grid{grid-template-columns:repeat(2,1fr)}.shot,.panel,.ref{break-inside:avoid}h2{break-after:avoid}}
      </style></head><body><main><h1>${escapeHtml(projectName)} — Production dossier</h1><p class="sub">Prepared locally by MiniMax H3 Prompt Studio · ${new Date().toLocaleString()}</p><div class="meta"><div><b>Duration</b><span>${escapeHtml(duration)} seconds</span></div><div><b>Aspect ratio</b><span>${escapeHtml(aspect)}</span></div><div><b>Resolution target</b><span>${escapeHtml(resolution)}</span></div><div><b>Visual style</b><span>${escapeHtml(style)}</span></div><div><b>Camera direction</b><span>${escapeHtml(camera)}</span></div><div><b>Shots / references</b><span>${ordered.length} / ${embeddedImages.length}</span></div></div>
      <section><h2>Production brief</h2><div class="panel"><h3>Scene summary</h3><p>${escapeHtml(summaryText || scenario)}</p><h3>Scenario</h3><p>${escapeHtml(scenario)}</p><h3>Style opening</h3><p>${escapeHtml(styleOpening)}</p><h3>Motion direction</h3><p>${escapeHtml(motion)}</p><h3>Audio & music</h3><p><b>${escapeHtml(audioMode)}</b><br>${escapeHtml(soundscape)}<br>${escapeHtml(music)}</p></div></section>
      <section><h2>Cast & character continuity</h2><table><thead><tr><th>Character</th><th>Role</th><th>Home zone</th><th>Facing</th><th>Continuity requirements</th></tr></thead><tbody>${castRows || '<tr><td colspan="5">No character records.</td></tr>'}</tbody></table></section>
      <section><h2>Props & ownership</h2><table><thead><tr><th>Prop</th><th>Owner</th><th>Handling / continuity</th></tr></thead><tbody>${propRows || '<tr><td colspan="3">No prop records.</td></tr>'}</tbody></table><div class="panel"><b>Room orientation:</b> ${escapeHtml(spatialMap.orientation)}<br><b>Geography anchor:</b> ${escapeHtml(spatialMap.anchor)}<br><b>Prop continuity:</b> ${escapeHtml(propContinuity)}</div></section>
      <section><h2>Shot list & storyboard</h2><div class="grid">${shotCards || '<p>No shots defined.</p>'}</div></section>
      <section><h2>Reference image catalog</h2><div class="refs">${refCards || '<p>No reference images uploaded.</p>'}</div></section>${promptSection}<footer class="sub">This dossier is a planning and handoff document. Verify shot timing, reference authority, continuity, and final prompt before production.</footer></main></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a'); a.href = url; a.download = `${(projectName || 'production').replace(/[^a-z0-9-_]+/gi, '-')}-production-dossier.html`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportShotListCsv() {
    if (!requireShotApproval("Shot-list CSV export")) return;
    const columns = ['Shot','Start (s)','End (s)','Duration (s)','Coverage role','Camera angle','Framing','Camera movement','Axis side','Visible characters','Focus subject','Eyeline target','Action','Blocking','Screen direction','Transition','Dialogue','Scene assignment','Storyboard reference','Storyboard notes'];
    const ordered = [...timeline].sort((a,b)=>Number(a.start)-Number(b.start));
    const rows = ordered.map((shot,i) => [i+1,shot.start,shot.end,(Number(shot.end)-Number(shot.start)).toFixed(2),shot.coverageRole,shot.cameraAngle,shot.framing,shot.cameraMove,shot.cameraAxisSide,shot.visibleCharacters,shot.focusSubject,shot.eyelineTarget,shot.action,shot.blocking,shot.screenDirection,shot.transition,shot.dialogue,shot.sceneAssignment,shot.storyboardReferenceId,shot.storyboardNotes]);
    const csv = [columns,...rows].map(row => row.map(value => `"${String(value ?? '').replace(/"/g,'""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff',csv], {type:'text/csv;charset=utf-8'})); const a=document.createElement('a'); a.href=url; a.download=`${(projectName||'production').replace(/[^a-z0-9-_]+/gi,'-')}-shot-list.csv`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function addShot() { const last = timeline[timeline.length - 1]; const start = last ? Number(last.end) : 0; setTimeline((old) => [...old, { id: Date.now(), start, end: Math.min(duration, start + 2), action: "Describe the next visible action.", cameraAngle: "Eye-level", framing: "Choose for the action", cameraMove: "Static", screenDirection: "Maintain established screen direction", blocking: "Describe character positions and movement paths.", transition: "Cut", dialogue: "", characterStates: {}, propStates: {} }]); }

  const allImages = useMemo(() => {
    // IDs follow upload order across all uploaded image slots.
    const ordered = [
      ...(startImage ? [{ ...startImage, slot: "start" }] : []),
      ...references.map((r) => ({ ...r, slot: "reference" })),
      ...(finalImage ? [{ ...finalImage, slot: "final" }] : []),
    ].sort((a, b) => a.sequence - b.sequence);
    return ordered;
  }, [startImage, finalImage, references]);

  React.useEffect(() => { if (!hydrated.current) return; saveImageBundle("current", allImages).catch(() => setAutoSaved(false)); }, [allImages]);

  const findId = (asset) => allImages.find((item) => item.uid === asset?.uid)?.id;
  const qualityReport = useMemo(() => inspectPromptQuality({ timeline, duration, images: allImages, characterMap, propMap }), [timeline, duration, allImages, characterMap, propMap]);
  const currentShotFingerprint = createShotFingerprint({ scenario, scriptDraft, duration, timeline, scenes, characterMap, propMap, spatialMap, storyBible, references: allImages });
  const shotSequenceLocked = isShotSequenceLocked({ timeline, sceneConfirmed: sceneBreakdownConfirmed && imageBundleReady, approvedFingerprint: approvedShotFingerprint, currentFingerprint: currentShotFingerprint });
  function approveShotSequence() {
    if (!sceneBreakdownConfirmed) { setWorkflowStatus("Approval blocked: confirm the scene breakdown first. Review the scene list and select Confirm scene breakdown."); return; }
    if (!shotIntelligence || Number(shotIntelligence.overallScore) <= 95 || shotIntelligenceFingerprint !== currentShotFingerprint || autoRepairQualifiedFingerprint !== currentShotFingerprint) { setWorkflowStatus("Approval blocked: run Automatic Analyze & Repair and reach a validated production-readiness score above 95/100 before approval."); return; }
    const blockingIssues = validateShotSequence({ timeline, duration });
    if (blockingIssues.length) { setWorkflowStatus(`Approval blocked: ${blockingIssues.join(" ")}`); return; }
    setApprovedShotFingerprint(currentShotFingerprint);
    setWorkflowStatus(`Approved and locked ${timeline.length} shots. Any subsequent shot edit automatically invalidates this approval.`);
  }
  function unlockShotSequence() { setApprovedShotFingerprint(""); setWorkflowStatus("Shot sequence unlocked for editing. Re-approve it before production exports or timeline-based prompt generation."); }
  function requireShotApproval(action) {
    if (shotSequenceLocked) return true;
    setWorkflowStatus(`${action} is blocked. Review the shot sequence and use “Approve & lock shot sequence” first.`);
    return false;
  }
  const referenceConflicts = useMemo(() => {
    const issues = [];
    const grouped = new Map();
    allImages.forEach(x => { const key = String(x.referenceRole || "").toLowerCase(); if (!grouped.has(key)) grouped.set(key, []); grouped.get(key).push(x); });
    grouped.forEach((items) => {
      const primaries = items.filter(x => x.authority === "Primary authority");
      const scopes = primaries.map(x => String(x.appliesTo || "").trim().toLowerCase());
      const hasUnscoped = scopes.some(scope => !scope);
      const hasDuplicateScope = scopes.filter(Boolean).some((scope, i) => scopes.indexOf(scope) !== i);
      if (primaries.length > 1 && (hasUnscoped || hasDuplicateScope)) issues.push({ title: `Overlapping primary references: ${items[0].referenceRole}`, detail: `${primaries.map(x=>`${x.id}${x.appliesTo ? ` (${x.appliesTo})` : " (no scope)"}`).join(", ")} may claim overlapping authority. Give each image a distinct scope or choose one primary.` });
    });
    const notes = allImages.filter(x => String(x.usageNotes || "").trim());
    const exclusive = notes.filter(x => /only source|sole source|exclusive|ignore (all )?other|overrides? all/i.test(x.usageNotes));
    if (exclusive.length > 1) issues.push({ title: "Overlapping exclusive reference instructions", detail: `${exclusive.map(x=>x.id).join(", ")} contain exclusive/override wording. Check that they do not claim authority over the same visual domain.` });
    notes.forEach(x => { if (/conflict|contradict|different from|do not match/i.test(x.usageNotes)) issues.push({ title: `Possible conflict noted on ${x.id}`, detail: `Review the relationship note for ${x.name}: “${x.usageNotes}”` }); });
    return issues;
  }, [allImages]);
  const promptBlocks = useMemo(() => {
    if (!generated.trim()) return [];
    const matches = [...generated.matchAll(/^#{1,3}\s+(.+)$/gm)];
    if (!matches.length) return [{ title: "Full prompt", content: generated }];
    return matches.map((m, i) => ({ title: m[1].trim(), content: generated.slice(m.index, i + 1 < matches.length ? matches[i + 1].index : generated.length).trim() }));
  }, [generated]);
  const comparedPrompt = promptHistory.find(item => item.id === compareHistoryId)?.prompt || "";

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
  function updateReference(uid, key, value) {
    setReferences((old) => old.map((item) => item.uid === uid ? { ...item, [key]: value } : item));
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

  async function runAIDirector() {
    if (!sceneBreakdownConfirmed) { setDirectorStatus("Confirm the reviewed scene breakdown before generating the shot sequence."); return; }
    if (!scenario.trim()) { setGenerationError("Enter your scenario first."); return; }
    setDirecting(true); setGenerationError(""); setDirectorStatus("Analyzing your scenario and image references locally…");
    try {
      const images = await Promise.all(allImages.map(async image => ({
        id: image.id, name: image.name, category: image.category, role: image.slot,
        referenceRole: image.referenceRole, usageNotes: image.usageNotes,
        authority: image.authority || "Supporting reference", appliesTo: image.appliesTo || "",
        base64: await imageToBase64(image.file)
      })));
      setDirectorStatus("Building your complete production plan with Ollama…");
      const response = await fetch("/api/auto-direct", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenario, scriptText: scriptDraft, scenes, duration, aspect, resolution, model, visionModel, images }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI Director planning failed.");
      const p = data.plan;
      if (p.projectName) setProjectName(p.projectName);
      if ([4,5,6,8,10,12,15].includes(Number(p.durationSeconds))) setDuration(Number(p.durationSeconds));
      if (["9:16","16:9","1:1","4:3","3:4"].includes(p.aspectRatio)) setAspect(p.aspectRatio);
      if (["720p","1080p"].includes(p.resolutionTarget)) setResolution(p.resolutionTarget);
      if (p.visualStyle) setStyle(p.visualStyle);
      if (Array.isArray(p.referenceAssignments)) {
        const assignments = new Map(p.referenceAssignments.map(item => [item.id, item]));
        setReferences(old => old.map(image => { const a = assignments.get(image.id); return a ? { ...image, referenceRole: roleOptions.includes(a.referenceRole) ? a.referenceRole : image.referenceRole, authority: authorityOptions.includes(a.authority) ? a.authority : image.authority, appliesTo: a.appliesTo || image.appliesTo, usageNotes: a.usageNotes || image.usageNotes } : image; }));
      }
      if (p.cameraDirection) setCamera(p.cameraDirection);
      if (p.motionDirection) setMotion(p.motionDirection);
      setSummaryText(p.sceneSummary || ""); setStyleOpening(p.styleOpening || "");
      const allowedAudio = ["Diegetic ambience and synchronized sound effects","Dialogue, ambience, and synchronized sound effects","Music-led cinematic soundscape","Silent video / no audio direction","Custom audio direction"];
      setAudioMode(allowedAudio.includes(p.audioMode) ? p.audioMode : "Custom audio direction");
      setSoundscape(p.soundscape || ""); setMusic(p.music || "");
      setKeepCharacters(p.keepCharacters !== false); setKeepEnvironment(p.keepEnvironment !== false);
      setLockEnvironment(p.lockEnvironment !== false); setLockWardrobe(p.lockWardrobe !== false);
      setPropContinuity(p.propContinuity || "Preserve each prop's design, owner, physical possession, and handling across all shots.");
      const validTokens = new Set(allImages.map(image => image.id));
      const plannedCharacters = (p.characters || []).map((c,i) => ({ ...c, id: Number(c.id) || i+1, referenceId: validTokens.has(c.referenceId) ? c.referenceId : "", homeZone: spatialZones.includes(c.homeZone) ? c.homeZone : "Custom / describe below" }));
      const plannedNames = new Set(plannedCharacters.map(c => c.name));
      setCharacterMap(plannedCharacters);
      setPropMap((p.props || []).map((x,i) => ({ ...x, id: Number(x.id) || i+1, owner: plannedNames.has(x.owner) ? x.owner : "", referenceId: validTokens.has(x.referenceId) ? x.referenceId : "" })));
      if (p.spatialMap) setSpatialMap(p.spatialMap);
      const shots = (p.shots || []).map((shot,i) => ({
        ...shot, id: Number(shot.id) || Date.now()+i, start: Number(shot.start), end: Number(shot.end),
        cameraAngle: ["Eye-level","High angle","Low angle","Bird's-eye view","Dutch angle","Over-the-shoulder","POV","Custom / specify in notes"].includes(shot.cameraAngle) ? shot.cameraAngle : "Eye-level",
        framing: ["Choose for the action","Extreme wide shot","Wide establishing shot","Full shot","Medium-wide shot","Medium shot","Medium close-up","Close-up","Extreme close-up","Over-the-shoulder","Two-shot"].includes(shot.framing) ? shot.framing : "Medium shot",
        cameraMove: ["Static","Slow push-in","Slow pull-back","Dolly in","Dolly out","Tracking left","Tracking right","Follow / tracking","Pan left","Pan right","Tilt up","Tilt down","Handheld subtle","Crane / jib","Custom / specify in notes"].includes(shot.cameraMove) ? shot.cameraMove : "Static",
        screenDirection: shot.screenDirection || "Maintain established screen direction", blocking: shot.blocking || "",
        transition: ["Cut","Match cut","Dissolve","Fade in","Fade out","Continuous take","Whip pan","Hold on final frame"].includes(shot.transition) ? shot.transition : (i === (p.shots.length-1) ? "Hold on final frame" : "Cut"), dialogue: shot.dialogue || "",
        coverageRole: coverageRoles.includes(shot.coverageRole) ? shot.coverageRole : suggestCoverage(shot,i,p.shots.length),
        cameraAxisSide: cameraAxisSides.includes(shot.cameraAxisSide) ? shot.cameraAxisSide : "Side A of 180° axis",
        storyboardReferenceId: validTokens.has(shot.storyboardReferenceId) ? shot.storyboardReferenceId : "",
        reversePairId: shot.reversePairId ? String(shot.reversePairId) : "",
        characterStates: shot.characterStates || {}, propStates: shot.propStates || {}, storyboardNotes: shot.storyboardNotes || ""
      }));
      setTimeline(shots); setIncludeTimeline(true); setImageAnalysis(data.imageDescriptions || []); setGenerated("");
      setDirectorStatus(`Production plan created: ${shots.length} shots, ${p.characters?.length || 0} characters, ${p.props?.length || 0} props. Video settings, reference roles, camera coverage, continuity and audio have been populated. Review and edit before generating the final prompt.`);
    } catch (error) { setGenerationError(error.message || "Could not build the production plan locally."); setDirectorStatus(""); }
    finally { setDirecting(false); }
  }

  function captureRevisionState() {
    return { duration, aspect, resolution, style, camera, motion, summaryText, styleOpening, audioMode, soundscape, music, keepCharacters, keepEnvironment, lockEnvironment, lockWardrobe, propContinuity, characterMap: structuredClone(characterMap), propMap: structuredClone(propMap), spatialMap: structuredClone(spatialMap), timeline: structuredClone(timeline) };
  }

  function restoreRevisionState(snapshot) {
    if (!snapshot) return;
    setDuration(snapshot.duration); setAspect(snapshot.aspect); setResolution(snapshot.resolution);
    setStyle(snapshot.style); setCamera(snapshot.camera); setMotion(snapshot.motion);
    setSummaryText(snapshot.summaryText); setStyleOpening(snapshot.styleOpening);
    setAudioMode(snapshot.audioMode); setSoundscape(snapshot.soundscape); setMusic(snapshot.music);
    setKeepCharacters(snapshot.keepCharacters); setKeepEnvironment(snapshot.keepEnvironment);
    setLockEnvironment(snapshot.lockEnvironment); setLockWardrobe(snapshot.lockWardrobe);
    setPropContinuity(snapshot.propContinuity); setCharacterMap(snapshot.characterMap);
    setPropMap(snapshot.propMap); setSpatialMap(snapshot.spatialMap); setTimeline(snapshot.timeline);
  }

  async function applyDirectorRevision() {
    if (!revisionInstruction.trim()) { setRevisionStatus("Enter a revision instruction first."); return; }
    if (!localStatus.ok) { setRevisionStatus("Ollama is not connected. Start Ollama and try again."); return; }
    setRevising(true); setRevisionStatus("Asking the local director for a focused revision…"); setGenerationError("");
    try {
      const current = captureRevisionState();
      const response = await fetch("/api/revise-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instruction: revisionInstruction, model, scenario, current: { ...current, projectName, timeline, characterMap, propMap, spatialMap, references: allImages.map(({ id, name, category, referenceRole, authority, appliesTo, usageNotes }) => ({ id, name, category, referenceRole, authority, appliesTo, usageNotes })), storyBible } }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Revision failed.");
      const patch = data.patch || {};
      const updates = patch.updates || {};
      const hasChanges = Object.keys(updates).length > 0;
      if (!hasChanges) { setRevisionStatus(data.explanation || "The director found no safe changes to apply. Try a more specific instruction."); return; }
      setRevisionUndo(current);
      const allowedDurations = [4,5,6,8,10,12,15];
      if (allowedDurations.includes(Number(updates.duration))) setDuration(Number(updates.duration));
      if (["9:16","16:9","1:1","4:3","3:4"].includes(updates.aspect)) setAspect(updates.aspect);
      if (["720p","1080p","4K (prompt target)"].includes(updates.resolution)) setResolution(updates.resolution);
      for (const [key, setter] of Object.entries({ style:setStyle, camera:setCamera, motion:setMotion, summaryText:setSummaryText, styleOpening:setStyleOpening, audioMode:setAudioMode, soundscape:setSoundscape, music:setMusic, propContinuity:setPropContinuity })) if (typeof updates[key] === "string") setter(updates[key]);
      for (const [key, setter] of Object.entries({ keepCharacters:setKeepCharacters, keepEnvironment:setKeepEnvironment, lockEnvironment:setLockEnvironment, lockWardrobe:setLockWardrobe })) if (typeof updates[key] === "boolean") setter(updates[key]);
      if (updates.spatialMap && typeof updates.spatialMap === "object") setSpatialMap(old => ({ ...old, ...updates.spatialMap }));
      if (Array.isArray(updates.timeline)) setTimeline(old => old.map(shot => { const change = updates.timeline.find(item => String(item.id) === String(shot.id)); return change ? { ...shot, ...(change.changes || {}) } : shot; }));
      if (Array.isArray(updates.characterMap)) setCharacterMap(old => old.map(item => { const change = updates.characterMap.find(x => String(x.id) === String(item.id)); return change ? { ...item, ...(change.changes || {}) } : item; }));
      if (Array.isArray(updates.propMap)) setPropMap(old => old.map(item => { const change = updates.propMap.find(x => String(x.id) === String(item.id)); return change ? { ...item, ...(change.changes || {}) } : item; }));
      setGenerated("");
      const changed = ["timeline","characterMap","propMap","spatialMap"].filter(k => Array.isArray(updates[k]) ? updates[k].length : !!updates[k]);
      setRevisionStatus(`${data.explanation || "Revision applied."}${changed.length ? ` Updated: ${changed.join(", ")}.` : ""}${Array.isArray(patch.warnings) && patch.warnings.length ? ` Notes: ${patch.warnings.join("; ")}` : ""} Review the changes, then regenerate your prompt.`);
      setRevisionInstruction("");
    } catch (error) { setRevisionStatus(error.message || "Could not revise the plan locally."); }
    finally { setRevising(false); }
  }

  async function buildStoryBible() {
    if (!scenario.trim()) { setStoryBibleStatus("Enter a scenario first."); return; }
    setBuildingStoryBible(true); setStoryBibleStatus("Extracting established story facts with your local model…");
    try {
      const response = await fetch("/api/story-bible", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, scenario, current: { summaryText, styleOpening, characterMap, propMap, spatialMap, timeline, scenes, existing: storyBible } }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Story Bible generation failed.");
      setStoryBible({ premise: "", worldRules: "", characterFacts: "", propFacts: "", continuityRules: "", openThreads: "", ...(data.storyBible || {}) });
      setStoryBibleStatus("Story Bible updated from the current scenario and production plan. Review and edit every fact before relying on it.");
    } catch (error) { setStoryBibleStatus(error.message || "Could not build the Story Bible locally."); }
    finally { setBuildingStoryBible(false); }
  }

  function updateStoryBible(key, value) { setStoryBible(old => ({ ...old, [key]: value })); }

  async function reviewProductionPlan() {
    if (!localStatus.ok) { setRevisionStatus("Ollama is not connected. Start Ollama and try again."); return; }
    setReviewingPlan(true); setConsistencyReview(null); setRevisionStatus("Checking the full production plan for contradictions…");
    try {
      const current = captureRevisionState();
      const response = await fetch("/api/review-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, scenario, current: { settings: { duration, aspect, resolution, style, camera, motion }, auditWindow: { startSeconds: 0, endSeconds: auditEndSeconds, maxSeconds: 200 }, scenes, summaryText, styleOpening, continuity: { keepCharacters, keepEnvironment, lockEnvironment, lockWardrobe, propContinuity }, spatialMap, characterMap, propMap, timeline, references: allImages.map(({ id, name, category, referenceRole, authority, appliesTo, usageNotes }) => ({ id, name, category, referenceRole, authority, appliesTo, usageNotes })), storyBible } }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Consistency review failed.");
      setConsistencyReview(data.review || null);
      setRevisionStatus(data.review?.summary || "Consistency review complete.");
    } catch (error) { setRevisionStatus(error.message || "Could not review the production plan locally."); }
    finally { setReviewingPlan(false); }
  }

  async function buildPrompt() {
    if (!canUseProductionHandoff({ timelineEnabled: includeTimeline, shotLocked: shotSequenceLocked })) { requireShotApproval("Timeline-based prompt generation"); return; }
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
        referenceRole: image.referenceRole, usageNotes: image.usageNotes, authority: image.authority || "Supporting reference", appliesTo: image.appliesTo || "", sequence: image.sequence,
        base64: await imageToBase64(image.file)
      }))),
      startImageId: findId(startImage),
      finalImageId: findId(finalImage),
      references: references.map((r) => ({ id: findId(r), category: r.category, name: r.name })),
      scenes: scenes.map((scene, index) => ({ order: index + 1, title: scene.title, description: scene.description, location: scene.location, time: scene.time, props: scene.props, transition: scene.transition })),
      activeSceneId,
      prompt_continuity_context: buildPromptContinuityContext({ scenario, scenes, timeline, spatialMap, activeSceneId, summaryText, styleOpening }),
      camera_coverage_plan: timeline.map((shot, index) => ({ shot_number: index + 1, coverage_role: shot.coverageRole || "Not specified", camera_axis_side: shot.cameraAxisSide || "Not specified", visible_characters: shot.visibleCharacters || "Not specified", focus_subject: shot.focusSubject || "Not specified", eyeline_target: shot.eyelineTarget || "Not specified", reverse_shot_partner_id: shot.reversePairId || null })),
      keepCharacters, keepEnvironment, lockEnvironment, lockWardrobe, propContinuity, characterMap, propMap, spatialMap, includeTimeline, negative, timeline, summaryText, styleOpening, audioMode, soundscape, music, qualityReport, referenceConflicts, promptSections, storyBible
    };
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Local prompt generation failed.");
      setGenerated(data.prompt);
      setGeneratedPromptMode(includeTimeline ? "timeline" : "draft");
      setGeneratedPromptFingerprint(includeTimeline ? currentShotFingerprint : "");
      setPromptHistory(old => [{ id: `h-${Date.now()}`, projectName, prompt: data.prompt, mode: includeTimeline ? "timeline" : "draft", fingerprint: includeTimeline ? currentShotFingerprint : "", createdAt: new Date().toISOString(), model }, ...old].slice(0, 40));
      setImageAnalysis(data.imageDescriptions || []);
    } catch (error) {
      setGenerationError(error.message || "Could not generate prompt locally.");
    } finally {
      setGenerating(false);
    }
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
        <div className="brand"><div className="brand-mark"><Clapperboard size={19}/></div><div><b>Prompt Studio</b><small>MINIMAX H3 WORKFLOW · v2.11.0</small></div></div>
        <div className="side-label">WORKSPACE</div>
        <div className="nav-item active"><WandSparkles size={17}/> Prompt builder</div>
        <div className="nav-item"><Film size={17}/> Prompt history <span className="soon">{promptHistory.length}</span></div>
        <div className="side-note"><Sparkles size={16}/><p>Turn a scene idea and visual references into a structured video prompt.</p></div>
        <div className="sidebar-bottom">Production Studio · v2.11.0</div>
      </aside>

      <main className="main">
        <header className="topbar"><div><span className="eyebrow">VIDEO PROMPT WORKSPACE</span><h1>MiniMax H3 Film Director</h1><p>Build connected scenes. Preserve continuity. Direct the whole film.</p></div><div className="top-actions"><span className="autosave" title={persistenceMessage}>{autoSaved ? "● Draft autosaved" : persistenceMessage}</span><button className="toolbar-btn" onClick={saveProject}><Save size={14}/> Save</button><button className="toolbar-btn" onClick={duplicateProject}><CopyPlus size={14}/> Duplicate</button><button className="toolbar-btn" onClick={exportProject}><Download size={14}/> Export</button><label className="toolbar-btn import-btn"><FolderOpen size={14}/> Import<input type="file" accept="application/json,.json" onChange={(e)=>{importProject(e.target.files?.[0]);e.target.value="";}}/></label></div></header>
        <div className="project-bar"><input aria-label="Project name" value={projectName} onChange={(e)=>setProjectName(e.target.value)} /><select aria-label="Saved projects" defaultValue="" onChange={(e)=>{const p=savedProjects.find(x=>x.id===e.target.value);if(p)loadProject(p);e.target.value="";}}><option value="">Open saved project…</option>{savedProjects.map(p=><option key={p.id} value={p.id}>{p.projectName}</option>)}</select><span>{savedProjects.length} saved</span></div>
        <div className="workspace">
          <section className="editor">
            <div className="section-card">
              <div className="section-title"><span className="step">01</span><div><h2>Scenario</h2><p>Describe what happens in your video.</p></div></div>
              <label className="field template-picker"><span>Quick scene template</span><select value={templateChoice} onChange={(e) => { const v=e.target.value; setTemplateChoice(v); const templates={ establishing:{scenario:"Create an opening establishing shot that clearly introduces the location, spatial layout, time of day, atmosphere, and positions of all visible characters. Do not introduce unrequested events.",styleOpening:"Cinematic establishing shot, clear spatial geography, controlled camera movement, natural atmospheric detail."}, dialogue:{scenario:"Create a restrained dialogue scene between the named characters. Preserve their screen positions, eyelines, speaking turns, and exact user-provided dialogue. Do not invent lines.",styleOpening:"Cinematic dialogue coverage, natural performances, consistent eyelines, controlled shot-reverse-shot continuity."}, entrance:{scenario:"Show the specified character entering the established environment, moving along a clearly defined path while other characters react naturally without changing their positions.",styleOpening:"Cinematic character entrance, deliberate blocking, clear screen direction, consistent environment and identity."}, action:{scenario:"Create a physically believable action sequence with clear cause and effect, readable character positions, continuous prop ownership, and no unrequested choreography.",styleOpening:"Grounded cinematic action, readable spatial geography, physically plausible movement, coherent continuity."}, reaction:{scenario:"Show the specified characters reacting to the described event through restrained facial expressions, gaze shifts, and body language. Preserve seating and spatial positions.",styleOpening:"Cinematic reaction coverage, subtle performances, precise eyelines, natural facial expressions."}}; if(templates[v]){setScenario(templates[v].scenario);setStyleOpening(templates[v].styleOpening);setOneShotAudit(null);setOneShotHistory([]);} }}><option value="custom">Custom scenario</option><option value="establishing">Establishing shot</option><option value="dialogue">Dialogue scene</option><option value="entrance">Character entrance</option><option value="action">Action sequence</option><option value="reaction">Reaction shot</option></select></label>
              <textarea className="scenario" value={scenario} onChange={(e) => { setScenario(e.target.value); setOneShotAudit(null); setOneShotHistory([]); }} placeholder="Describe the scene, characters, actions, and what should happen..."/>
              <div className="field-foot"><span>Be specific about who does what, where, and in what order.</span><span>{scenario.length} characters</span></div>
              <div className="script-breakdown-actions scenario-split-actions"><button className="director-button" onClick={() => breakScriptIntoScenes(scenario)} disabled={scriptBreakdownBusy || !localStatus.ok || !scenario.trim()}><WandSparkles size={15}/>{scriptBreakdownBusy ? "Dividing scenario into scenes…" : "Automatically divide scenario into scenes"}</button><span>Local Ollama identifies meaningful scene changes. Review the proposed scenes before applying them.</span></div>
              <div className="ai-director-box"><div><b><Sparkles size={15}/> One-Click AI Director</b><p>Analyze your scenario and uploaded images, then automatically fill the production settings, cast, props, geography, shot timeline, camera coverage, continuity and audio.</p></div><button className="director-button" onClick={runAIDirector} disabled={directing || generating || !localStatus.ok || !sceneBreakdownConfirmed}><WandSparkles size={16}/>{directing ? "Building project locally…" : "Auto-build shot plan from confirmed scenes"}</button>{directorStatus && <p className="director-status">{directorStatus}</p>}</div>
            </div>

            <div className="section-card story-bible-card">
              <div className="section-title"><span className="step">AI</span><div><h2>Story Bible & Director Memory</h2><p>Keep established facts, world rules, character relationships, prop facts, and unresolved story threads together across scenes.</p></div></div>
              <div className="story-bible-toolbar"><button className="director-button" onClick={buildStoryBible} disabled={buildingStoryBible || revising || reviewingPlan || directing || generating || !localStatus.ok}><WandSparkles size={15}/>{buildingStoryBible ? "Building story bible locally…" : "Extract facts from this project"}</button><span>Generated locally from your scenario and current plan. You remain the authority.</span></div>
              <div className="story-bible-grid">
                {[ ["premise","Core premise / story facts","What is established as true in this story?"], ["worldRules","World rules & setting","Historical period, location rules, social customs, physical constraints…"], ["characterFacts","Character facts & relationships","Identity, roles, motivations explicitly established, relationships, status…"], ["propFacts","Important objects & ownership","What each important prop is, who owns or carries it, and why it matters…"], ["continuityRules","Persistent continuity rules","Facts that must remain true across all scenes and shots…"], ["openThreads","Open threads / unresolved questions","Events not yet resolved; do not let the AI invent an answer…"] ].map(([key,label,placeholder]) => <label className="field" key={key}><span>{label}</span><textarea value={storyBible[key] || ""} onChange={e=>updateStoryBible(key,e.target.value)} placeholder={placeholder}/></label>)}
              </div>
              {storyBibleStatus && <p className="director-status">{storyBibleStatus}</p>}
              <p className="story-bible-note">This project-level memory is saved with autosave, saved projects, and JSON export/import. It is not cross-project or permanent model memory.</p>
            </div>


            <div className="section-card identity-lock-card">
              <div className="section-title"><span className="step">v2.5</span><div><h2>AI Character & Visual Identity Lock</h2><p>Compare character and wardrobe reference images with your character canon and generated scene prompts. Reference images are evidence; the Story Bible and your approved character map remain authoritative.</p></div></div>
              <div className="scene-generate-row">
                <button className="director-button" onClick={runVisualIdentityAudit} disabled={identityAuditing || !localStatus.ok}>
                  <WandSparkles size={15}/>{identityAuditing ? "Auditing visual identity…" : "Run visual identity audit"}
                </button>
                <span>Uses the local Ollama vision model plus your local text model. Up to 8 relevant reference images per run.</span>
              </div>
              {identityAuditStatus && <p className="director-status">{identityAuditStatus}</p>}
              {identityAudit && <div className="identity-audit-results">
                <div className="audit-summary"><b>{identityAudit.overall || "Review recommended"}</b><p>{identityAudit.summary || "Review the findings below."}</p></div>
                {identityAudit.profiles?.length > 0 && <div className="identity-profile-grid">{identityAudit.profiles.map((profile, index) => <div className="identity-profile" key={`${profile.referenceId || "ref"}-${index}`}><b>{profile.character || "Unassigned subject"}</b><small>{profile.referenceId || "Reference"} · {profile.authority || "Supporting reference"}</small><p>{profile.visibleIdentity || "No visual profile returned."}</p>{profile.stableTraits?.length > 0 && <p><strong>Stable traits:</strong> {profile.stableTraits.join("; ")}</p>}{profile.uncertain?.length > 0 && <p><strong>Uncertain:</strong> {profile.uncertain.join("; ")}</p>}</div>)}</div>}
                {identityAudit.issues?.length > 0 ? <div className="identity-issues"><h3>Visual continuity findings</h3>{identityAudit.issues.map((issue, index) => <div className={`identity-issue severity-${issue.severity || "low"}`} key={index}><div><b>{issue.title || "Potential visual mismatch"}</b><span>{String(issue.severity || "low").toUpperCase()} · {issue.category || "Appearance"}</span></div><p>{issue.detail}</p>{issue.affected && <small>Affected: {issue.affected}</small>}{issue.suggestion && <p><strong>Suggested action:</strong> {issue.suggestion}</p>}</div>)}</div> : <p className="story-bible-note">No actionable visual identity conflicts were returned. This does not guarantee pixel-level identity matching in generated video.</p>}
                {identityAudit.limitations && <p className="story-bible-note">{identityAudit.limitations}</p>}
              </div>}
            </div>

            <div className="section-card multi-scene-card">
              <div className="section-title"><span className="step">v2.2</span><div><h2>Multi-Scene Film Director</h2><p>Build a connected film sequence. The Story Bible, character identities, and prop rules remain shared across every scene.</p></div></div>
              <div className="script-breakdown-panel">
                <div className="script-breakdown-heading"><div><b>Script-to-scenes importer</b><small>Turn a screenplay or story outline into an editable scene list using your local Ollama model.</small></div><span className="local-only-tag">LOCAL AI</span></div>
                <textarea className="script-breakdown-input" value={scriptDraft} onChange={e=>{setScriptDraft(e.target.value);setOneShotAudit(null);setOneShotHistory([]);}} placeholder="Paste your screenplay, episode outline, or story treatment here. Include scene headings if available…"/>
                <div className="script-breakdown-actions"><button className="director-button" onClick={breakScriptIntoScenes} disabled={scriptBreakdownBusy || !localStatus.ok || !scriptDraft.trim()}><WandSparkles size={15}/>{scriptBreakdownBusy ? "Breaking down script…" : "Analyze & draft scenes"}</button><span>Existing scenes are not changed until you apply the reviewed breakdown.</span></div>
                {scriptBreakdownStatus && <p className="director-status">{scriptBreakdownStatus}</p>}
                {scriptBreakdown?.length > 0 && <div className="script-breakdown-preview"><div className="script-breakdown-preview-head"><b>Proposed scene breakdown · {scriptBreakdown.length} scenes</b><div><button className="director-button" onClick={optimizeSceneDivision} disabled={sceneDivisionOptimizing || !localStatus.ok}><WandSparkles size={13}/>{sceneDivisionOptimizing ? "Optimizing scene division…" : "Analyze & improve score to 100"}</button><button className="toolbar-btn" onClick={applyScriptBreakdown}><Check size={13}/> Apply to film timeline</button><button className="toolbar-btn" onClick={()=>{setScriptBreakdown(null);setSceneDivisionOptimization(null);}}>Discard</button></div></div>{sceneDivisionOptimization && <div className="scene-division-score"><div><strong>{sceneDivisionOptimization.score}<small>/100</small></strong><span>Rule-weighted AI audit score · {sceneDivisionOptimization.reached100 ? "All rubric checks passed" : "Best version retained; not yet perfect"}</span></div><p>{sceneDivisionOptimization.audit?.summary}</p><small>Scoring: starts at 100; deducts for critical/high/medium/low findings, incomplete source coverage, chronology uncertainty, and scene-level review failures. The numeric score is computed locally from AI audit classifications, not generated by Ollama. A score of 100 means no reported issues; it is not a guarantee of artistic perfection.</small><div className="scene-division-history">{sceneDivisionOptimization.history?.map((entry,index)=><small key={`${entry.cycle}-${index}`}>{entry.label} · {entry.score}/100 · {entry.findings} finding(s){entry.candidateScore !== undefined ? ` · candidate ${entry.candidateScore}/100` : ""}</small>)}</div>{sceneDivisionOptimization.audit?.findings?.length > 0 && <ul>{sceneDivisionOptimization.audit.findings.map((finding,index)=><li key={index}><b>{finding.severity.toUpperCase()} · {finding.title}:</b> {finding.recommendation}</li>)}</ul>}</div>}{scriptBreakdown.map((scene,index)=><article className="script-scene-preview" key={`${index}-${scene.title}`}><b>{String(index+1).padStart(2,"0")} · {scene.title}</b><small>{scene.location || "Location unspecified"} · {scene.time || "Time unspecified"} · {scene.duration || 8}s</small><p>{scene.description}</p>{scene.transition && <small>Transition: {scene.transition}</small>}</article>)}</div>}
              </div>
              <div className="scene-toolbar"><div><b>{scenes.length} scene{scenes.length === 1 ? "" : "s"}</b><small>Film order · cumulative duration {scenes.reduce((sum, scene) => sum + (Number(scene.duration) || 0), 0)} seconds</small></div><button className="director-button" onClick={addScene}><Plus size={15}/> Add scene</button></div>
              <div className="scene-suitability-panel">
                <div className="scene-suitability-head"><div><b><WandSparkles size={15}/> AI Scene Suitability Audit</b><p>Check whether the scene list faithfully covers the scenario before you confirm it.</p></div><button className="director-button" onClick={analyzeSceneSuitability} disabled={sceneSuitabilityBusy || !localStatus.ok || !scenario.trim() || !scenes.length}><WandSparkles size={14}/>{sceneSuitabilityBusy ? "Analyzing scene suitability…" : "Analyze scene suitability"}</button></div>
                {sceneSuitabilityStatus && <p className="director-status">{sceneSuitabilityStatus}</p>}
                {sceneSuitabilityAudit && <div className="scene-audit-report">
                  <div className={`scene-audit-summary status-${sceneSuitabilityAudit.overallStatus}`}><b>{String(sceneSuitabilityAudit.overallStatus || "review").toUpperCase()} · {sceneSuitabilityAudit.scenarioCoverage || "partial"} scenario coverage</b><p>{sceneSuitabilityAudit.summary}</p><small>Chronology: {sceneSuitabilityAudit.chronology || "uncertain"} · {sceneSuitabilityAudit.findings.length} finding(s){sceneAuditIsCurrent ? " · matches current scene data" : " · STALE: rerun after edits"}</small></div>
                  {sceneSuitabilityAudit.findings.map((finding,index)=><article className={`scene-audit-finding severity-${finding.severity}`} key={`${index}-${finding.title}`}><b>{finding.severity.toUpperCase()} · {finding.title}</b><p>{finding.evidence}</p><small>Suggested correction: {finding.recommendation}{finding.sceneOrders?.length ? ` (Scenes ${finding.sceneOrders.join(", ")})` : ""}</small></article>)}
                  <div className="scene-audit-reviews">{sceneSuitabilityAudit.sceneReviews.map(review=><article className="scene-audit-review" key={review.order}><b>Scene {review.order} · {review.title} · {review.status.toUpperCase()}</b><p>{review.coverage}</p>{review.missingBeats.length>0 && <small>Missing: {review.missingBeats.join("; ")}</small>}{review.unsupportedAdditions.length>0 && <small>Unsupported additions: {review.unsupportedAdditions.join("; ")}</small>}{review.continuityConcerns.length>0 && <small>Continuity: {review.continuityConcerns.join("; ")}</small>}</article>)}</div>
                  {sceneAuditHasBlockers && <p className="scene-audit-blocked">Confirmation is blocked until the high-severity issues are corrected and this audit is rerun.</p>}
                </div>}
              </div>
              <div className={`workflow-gate ${sceneBreakdownConfirmed ? "is-locked" : "is-unlocked"}`}><div className="workflow-gate-copy"><b>{sceneBreakdownConfirmed ? "Scene breakdown confirmed" : "Scene review required before shot planning"}</b><p>{sceneBreakdownConfirmed ? "The current source text and scene list are confirmed. Editing either will require confirmation again." : "Run the AI Scene Suitability Audit on the current scenario and scene list. Correct major issues, rerun the audit after edits, then confirm."}</p><small>AI shot planning receives this exact scene list and must preserve its order.</small></div><div className="workflow-gate-actions">{sceneBreakdownConfirmed ? <button className="toolbar-btn" onClick={() => { setSceneApprovalFingerprint(""); setApprovedShotFingerprint(""); setWorkflowStatus("Shot approval cleared because scene review was reopened."); setScriptBreakdownStatus("Scene breakdown confirmation withdrawn. Confirm again before shot planning and re-approve the shot sequence."); }}>Reopen scene review</button> : <button className="director-button" onClick={confirmSceneBreakdown} disabled={!sceneAuditIsCurrent || !isSceneAuditEligible({ audit: sceneSuitabilityAudit, currentFingerprint: currentSceneAuditFingerprint })}><Check size={15}/> Confirm reviewed scenes</button>}</div></div>
              <div className="complete-video-prompt-panel one-shot-panel">
                <div className="scene-editor-head"><h3>One-shot master prompt · source-first</h3><span>Generates one unified prompt directly from the original scenario. It does not force a 30-second runtime or require every scene prompt first.</span></div>
                <button className="director-button" onClick={generateCompleteVideoPrompt} disabled={completeVideoPromptBusy || sceneGenerating || !localStatus.ok}>
                  <WandSparkles size={15}/>{completeVideoPromptBusy ? "Generating one-shot master prompt…" : "Generate one-shot master prompt"}
                </button>
                {oneShotGenerateStatus && <p className="director-status" role="status" aria-live="polite">{oneShotGenerateStatus}</p>}
                {completeVideoPrompt && <>
                  <label className="field spaced"><span>Unified master video prompt · editable</span><textarea className="scene-prompt-output" value={completeVideoPrompt} onChange={e => { setCompleteVideoPrompt(e.target.value); setOneShotAudit(null); setOneShotApprovedFingerprint(""); setVideoOutputAudit(null); setVideoOutputStatus("Master prompt edited. Re-run generated-video verification."); setOneShotVerifyStatus("Prompt edited. Re-run verification before approval."); }} rows={16}/></label>
                  <div className="scene-generate-row">
                    <button className="toolbar-btn" onClick={() => navigator.clipboard.writeText(completeVideoPrompt)}><Copy size={14}/> Copy master prompt</button>
                    {oneShotOriginalPrompt && completeVideoPrompt !== oneShotOriginalPrompt && <button className="toolbar-btn" onClick={() => { setCompleteVideoPrompt(oneShotOriginalPrompt); setOneShotAudit(null); setOneShotHistory([]); setOneShotVerifyStatus("Restored the original generated prompt. Re-run verification."); }}>Restore original version</button>}
                    <button className="director-button" onClick={verifyAndAutoRepairOneShot} disabled={oneShotVerifyBusy || !localStatus.ok}>
                      <WandSparkles size={14}/>{oneShotVerifyBusy ? "Verifying and repairing…" : "Verify & auto-repair to 100/100"}
                    </button>
                  </div>
                </>}
                {oneShotVerifyStatus && <p className="director-status">{oneShotVerifyStatus}</p>}
                {oneShotAudit && <div className="one-shot-audit">
                  <div className="one-shot-score"><strong>{oneShotAudit.score}/100</strong><span>{oneShotAudit.passed ? "All rubric checks passed" : "Corrections required"}</span></div>
                  <div className="one-shot-category-grid">{oneShotAudit.categories.map(item => <div className="one-shot-category" key={item.id}>
                    <div><b>{item.label}</b><span>{item.earned}/{item.weight}</span></div>
                    <small className={`audit-status-${item.status}`}>{item.status.toUpperCase()}</small>
                    <p>{item.evidence}</p>
                    {item.issues?.length > 0 && <ul>{item.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>}
                  </div>)}</div>
                  {oneShotAudit.findings?.length > 0 && <div className="one-shot-findings"><b>Outstanding findings</b>{oneShotAudit.findings.map((finding, i) => <div key={i}><strong>{finding.severity.toUpperCase()} · {finding.category}</strong><p>{finding.issue}</p><small>Correction: {finding.correction}</small></div>)}</div>}
                  {oneShotAudit.limitations?.length > 0 && <div className="one-shot-limitations"><b>Source limitations</b><ul>{oneShotAudit.limitations.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
                  <details className="one-shot-history"><summary>Verification and repair history ({oneShotHistory.length} rounds)</summary>{oneShotHistory.map(item => <div key={item.iteration}><b>Round {item.iteration} · {item.score}/100</b><p>{item.audit.summary}</p></div>)}</details>
                  <div className={`workflow-gate ${oneShotApprovedFingerprint === `${getOneShotSourceScenario()}::${String(completeVideoPrompt || "").trim()}` ? "is-locked" : "is-unlocked"}`}><div className="workflow-gate-copy"><b>{oneShotApprovedFingerprint === `${getOneShotSourceScenario()}::${String(completeVideoPrompt || "").trim()}` ? "One-shot prompt approved" : "Production approval required"}</b><p>{oneShotAudit.passed && oneShotAudit.score === 100 ? "All prompt checks passed. Explicit approval is required before production submission." : "FreeVideo submission remains locked until the current prompt reaches 100/100."}</p></div><div className="workflow-gate-actions"><button className="director-button" onClick={() => { const fingerprint = `${getOneShotSourceScenario()}::${String(completeVideoPrompt || "").trim()}`; if (!oneShotAudit?.passed || oneShotAudit.score !== 100) return; setOneShotApprovedFingerprint(fingerprint); setOneShotVerifyStatus("Approved: this exact scenario and prompt are unlocked for production. Any edit requires re-verification and approval."); }} disabled={!oneShotAudit?.passed || oneShotAudit.score !== 100 || oneShotVerifyBusy || oneShotApprovedFingerprint === `${getOneShotSourceScenario()}::${String(completeVideoPrompt || "").trim()}`}><Check size={14}/> Approve 100/100 prompt</button></div></div>
                </div>}
                <div className="video-output-review">
                  <div className="video-output-heading"><Film size={17}/><div><b>Generated video output verification</b><small>Compare the actual rendered video with the original scenario and approved master prompt.</small></div></div>
                  <label className="video-file-picker"><Upload size={15}/><span>{videoFile ? videoFile.name : "Choose generated video (MP4 / WebM recommended)"}</span><input type="file" accept="video/*" onChange={e => { const file = e.target.files?.[0] || null; setVideoFile(file); setVideoOutputAudit(null); setVideoCorrectionPlan(null); setVideoOutputStatus(file ? `Selected ${file.name}. Ready for sampled-frame review.` : ""); }}/></label>
                  <div className="video-output-actions"><button className="director-button" onClick={verifyGeneratedVideo} disabled={videoOutputBusy || !videoFile || !completeVideoPrompt || !localStatus.ok}><Film size={14}/>{videoOutputBusy ? "Analyzing sampled frames…" : "Verify generated video"}</button><span>Maximum 250 MB · up to 10 sampled frames</span></div>
                  <p className="video-output-disclaimer">Important: this is a sampled-frame visual audit, not full-video certification. It cannot verify dialogue, audio, lip-sync, exact motion between samples, or events that occur between sampled frames.</p>
                  {videoOutputStatus && <p className="director-status">{videoOutputStatus}</p>}
                  {videoOutputAudit && <div className="video-output-results">
                    <div className="one-shot-score"><strong>{videoOutputAudit.score}/100</strong><span>{videoOutputAudit.passed ? "Sampled visual checks passed" : "Visual corrections or review required"}</span></div>
                    <p className="video-output-meta">{videoOutputAudit.fileName} · {videoOutputAudit.durationSeconds.toFixed(1)}s · {videoOutputAudit.sampledFrames.length} frames · {videoOutputAudit.model}</p>
                    <div className="one-shot-category-grid">{videoOutputAudit.categories.map(item => <div className="one-shot-category" key={item.id}><div><b>{item.label}</b><span>{item.earned}/{item.weight}</span></div><small className={`audit-status-${item.status}`}>{item.status.toUpperCase()}</small><p>{item.evidence}</p>{item.issues.length > 0 && <ul>{item.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>}</div>)}</div>
                    {videoOutputAudit.findings.length > 0 && <div className="one-shot-findings"><b>Observed video findings</b>{videoOutputAudit.findings.map((finding, i) => <div key={i}><strong>{finding.severity.toUpperCase()} · {finding.category}{finding.timestamp !== null ? ` · ${finding.timestamp.toFixed(1)}s` : ""}</strong><p>{finding.issue}</p><small>Suggested correction: {finding.correction}</small>{finding.evidence && <small>Evidence: {finding.evidence}</small>}</div>)}</div>}
                    {videoOutputAudit.limitations.length > 0 && <div className="one-shot-limitations"><b>Verification limitations</b><ul>{videoOutputAudit.limitations.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
                    {videoOutputAudit.findings.length > 0 && <div className="video-correction-builder">
                      <div className="video-output-heading"><WandSparkles size={16}/><div><b>AI video correction planner</b><small>Turns observed defects into editable, timestamped replacement prompts. It does not render video automatically.</small></div></div>
                      <button className="director-button" onClick={generateVideoCorrectionPlan} disabled={videoCorrectionBusy || !localStatus.ok}><WandSparkles size={14}/>{videoCorrectionBusy ? "Building correction plan…" : "Create targeted correction prompts"}</button>
                      {videoCorrectionStatus && <p className="director-status">{videoCorrectionStatus}</p>}
                      {videoCorrectionPlan && <div className="video-correction-results">
                        <p className="video-correction-summary">{videoCorrectionPlan.summary}</p>
                        {videoCorrectionPlan.segments.map(segment => <article className="video-correction-segment" key={segment.id}>
                          <div className="video-correction-segment-head"><b>{segment.id}</b><span>{segment.startSeconds.toFixed(2)}s – {segment.endSeconds.toFixed(2)}s</span></div>
                          <p>{segment.issueSummary}</p>
                          <small>Findings: {segment.findingIds.join(", ") || "Review"}</small>
                          <label className="field"><span>Replacement prompt · editable</span><textarea value={segment.replacementPrompt} onChange={event => updateVideoCorrectionPrompt(segment.id, event.target.value)}/></label>
                          {segment.continuityLocks.length > 0 && <div className="video-correction-locks"><b>Continuity locks</b><ul>{segment.continuityLocks.map((lock, index) => <li key={index}>{lock}</li>)}</ul></div>}
                          <button className="toolbar-btn" onClick={() => navigator.clipboard.writeText(`Regenerate only ${segment.startSeconds.toFixed(2)}s–${segment.endSeconds.toFixed(2)}s. Preserve continuity with the approved master prompt.\n\n${segment.replacementPrompt}`)}><Copy size={13}/> Copy this segment prompt</button>
                          <button className="director-button" onClick={() => submitCorrectionToFreeVideo(segment)} disabled={Boolean(freeVideoBusySegment)}><Film size={13}/>{freeVideoBusySegment === segment.id ? "Submitting to H3…" : "Generate this correction with FreeVideo"}</button>
                        </article>)}
                        {videoCorrectionPlan.manualReview.length > 0 && <div className="one-shot-limitations"><b>Manual review required (no reliable timestamp)</b><ul>{videoCorrectionPlan.manualReview.map(item => <li key={item.findingId}>Finding {item.findingId}: {item.reason} {item.suggestedAction}</li>)}</ul></div>}
                        {videoCorrectionPlan.globalNotes.length > 0 && <div className="video-correction-locks"><b>Global continuity notes</b><ul>{videoCorrectionPlan.globalNotes.map((note, index) => <li key={index}>{note}</li>)}</ul></div>}
                        <button className="director-button" onClick={copyAllVideoCorrections}><Copy size={14}/> Copy all correction prompts</button>
                        <div className="freevideo-connector">
                          <div className="video-output-heading"><Film size={16}/><div><b>FreeVideo · MiniMax H3 local generation</b><small>Submit an individual correction segment through your local ComfyUI API.</small></div></div>
                          <div className="freevideo-connector-grid">
                            <label className="field"><span>Local ComfyUI URL</span><input value={freeVideoUrl} onChange={event => setFreeVideoUrl(event.target.value)} placeholder="http://127.0.0.1:8188" /></label>
                            <label className="field"><span>Prompt node ID</span><input value={freeVideoNodeId} onChange={event => setFreeVideoNodeId(event.target.value)} placeholder="e.g. 12" /></label>
                            <label className="field"><span>Prompt input name</span><input value={freeVideoInputName} onChange={event => setFreeVideoInputName(event.target.value)} placeholder="text" /></label>
                          </div>
                          <label className="video-file-picker"><Upload size={14}/><span>{freeVideoWorkflowText ? "FreeVideo workflow loaded — choose another JSON to replace" : "Load FreeVideo workflow JSON"}</span><input type="file" accept="application/json,.json" onChange={event => loadFreeVideoWorkflowFile(event.target.files?.[0])} /></label>
                          {freeVideoWorkflowInfo && <small className={`freevideo-workflow-loaded ${freeVideoWorkflowInfo.canSubmit ? "" : "workflow-warning"}`}>{freeVideoWorkflowInfo.message} {freeVideoWorkflowInfo.canSubmit ? "API format · ready for submission" : "Visual format · API export required"}</small>}
                          {freeVideoWorkflowText && <small className="freevideo-workflow-loaded">API workflow loaded · {Math.round(freeVideoWorkflowText.length / 1024)} KB</small>}
                          <div className="video-output-actions"><button className="director-button" onClick={checkFreeVideoConnection} disabled={freeVideoBusy}><RefreshCw size={14}/>{freeVideoBusy ? "Checking…" : "Check FreeVideo connection"}</button><span>{freeVideoConnection ? "Local ComfyUI API reachable" : "Not connected yet"}</span></div>
                          {freeVideoStatus && <p className="director-status">{freeVideoStatus}</p>}
                          {freeVideoConnection && <small className="freevideo-workflow-loaded">Connection OK · {freeVideoConnection.queue?.queue_running?.length || 0} running · {freeVideoConnection.queue?.queue_pending?.length || 0} queued</small>}
                          {freeVideoJobs.length > 0 && <div className="freevideo-jobs"><b>Submitted H3 jobs</b>{freeVideoJobs.map(job => <div className="freevideo-job" key={job.promptId}><span><strong>{job.segmentId}</strong><small>{job.statusLabel} · {job.promptId}</small></span><button className="toolbar-btn" onClick={() => refreshFreeVideoJob(job)}>Refresh status</button>{job.outputs?.map((output, index) => <a key={`${output.filename}-${index}`} href={output.url} target="_blank" rel="noreferrer">Open {output.kind} output · {output.filename}</a>)}</div>)}</div>}
                          <p className="video-output-disclaimer">FreeVideo-specific mapping: the connector detects the FreeVideoGenerate node and its text input automatically. Load the API-format workflow export; the regular visual workflow JSON is recognized for inspection but cannot be submitted. Each job replaces only FreeVideoGenerate.text; width, height, duration, seed, first/last frames, references, LoRAs, media inputs and other workflow settings are kept from your saved workflow. The connector accepts localhost only and does not send workflow data to a cloud service.</p>
                        </div>
                        <div className="continuity-manager">
                          <div className="video-output-heading"><Save size={16}/><div><b>FreeVideo · Project continuity manager</b><small>Save checkpoints of story identity and H3 generation settings between segments. Prompt text may change; generation settings are compared separately.</small></div></div>
                          <div className="continuity-form-grid">
                            <label className="field"><span>Checkpoint name</span><input value={continuityLabel} onChange={event => setContinuityLabel(event.target.value)} placeholder="e.g. Episode 1 · Part 1" /></label>
                            <label className="field"><span>Notes / continuity decisions</span><input value={continuityNotes} onChange={event => setContinuityNotes(event.target.value)} placeholder="e.g. lock cast wardrobe and seed" /></label>
                          </div>
                          <div className="video-output-actions"><button className="director-button" onClick={() => captureContinuityCheckpoint(videoCorrectionPlan?.segments?.[0]?.id || "MASTER")} disabled={!freeVideoWorkflowInfo?.canSubmit}><Save size={14}/> Capture current checkpoint</button><button className="toolbar-btn" onClick={exportContinuityPack} disabled={!continuitySnapshots.length}><Download size={14}/> Export continuity pack</button><label className="toolbar-btn continuity-import"><Upload size={13}/> Import pack<input type="file" accept="application/json,.json" onChange={event => importContinuityPack(event.target.files?.[0])}/></label></div>
                          {continuityStatus && <p className="director-status">{continuityStatus}</p>}
                          {continuitySnapshots.length > 0 && <div className="continuity-snapshot-list"><b>Saved checkpoints ({continuitySnapshots.length})</b>{continuitySnapshots.map(snapshot => <article className="continuity-snapshot" key={snapshot.id}><div><strong>{snapshot.label}</strong><small>{snapshot.segmentId} · {new Date(snapshot.createdAt).toLocaleString()} · {snapshot.characterMap?.length || 0} characters · {snapshot.propMap?.length || 0} props</small>{snapshot.notes && <small>{snapshot.notes}</small>}</div><button className="toolbar-btn" onClick={() => compareContinuityCheckpoint(snapshot)} disabled={!freeVideoWorkflowInfo?.canSubmit}>Compare settings</button></article>)}</div>}
                          {continuityDrift.length > 0 && <div className="continuity-drift"><b>Generation setting differences</b>{continuityDrift.map(item => <div key={item.key}><strong>{item.key}</strong><small>Saved: {JSON.stringify(item.previous)} · Current: {JSON.stringify(item.current)}</small></div>)}</div>}
                          <p className="video-output-disclaimer">Checkpoint contents: character and prop maps, Story Bible, reference-image metadata, approved master prompt, and FreeVideoGenerate settings excluding the prompt field. The pack does not contain image binaries, generated videos, or a restorable ComfyUI workflow; use the full project JSON export for image assets. Snapshots are saved with this project in this browser.</p>
                        </div>
                        <p className="video-output-disclaimer">Workflow boundary: FreeVideo renders the submitted workflow, but the app does not trim or splice the result into the original timeline. Inspect each output, edit it into your timeline, and run a fresh output audit. The generated clip may need manual trimming to match the correction time range.</p>
                      </div>}
                    </div>}
                    <details className="one-shot-history"><summary>Sampled frame timestamps ({videoOutputAudit.sampledFrames.length})</summary><p>{videoOutputAudit.sampledFrames.map(item => `${item.frame}: ${item.timestamp_seconds.toFixed(1)}s`).join(" · ")}</p></details>
                  </div>}
                </div>
              </div>
              <section className="prompt-layer-panel">
                <div className="video-output-heading"><WandSparkles size={16}/><div><b>Global realism & consistency rules</b><small>These positive and negative rules are inherited by every individual scene prompt.</small></div></div>
                <label className="field spaced"><span>Global positive prompt · what every scene must achieve</span><textarea value={globalPositivePrompt} onChange={event => setGlobalPositivePrompt(event.target.value)} rows={5}/></label>
                <label className="field spaced"><span>Global negative prompt · what every scene must avoid</span><textarea value={globalNegativePrompt} onChange={event => setGlobalNegativePrompt(event.target.value)} rows={5}/></label>
              </section>
              <div className="scene-list">{scenes.map((scene, index) => <button key={scene.id} className={`scene-tab ${scene.id === activeSceneId ? "active" : ""}`} onClick={() => { setActiveSceneId(scene.id); setSceneRepairPreview(null); }}><span className="scene-number">{String(index + 1).padStart(2, "0")}</span><span><b>{scene.title || `Scene ${index + 1}`}</b><small>{scene.location || "Location not set"} · {scene.duration || 0}s</small></span><span className={`scene-prompt-state ${scene.prompt ? "ready" : ""}`}>{scene.prompt ? "Prompt ready" : "Not generated"}</span></button>)}</div>
              {activeScene && <div className="scene-editor">
                <div className="scene-editor-head"><h3>Scene {scenes.findIndex(scene => scene.id === activeScene.id) + 1} details</h3><button className="remove-link" onClick={() => removeScene(activeScene.id)}><Trash2 size={13}/> Remove scene</button></div>
                <label className="field"><span>Scene title</span><input value={activeScene.title} onChange={e => updateScene(activeScene.id, "title", e.target.value)} /></label>
                <label className="field spaced"><span>Scene description & action</span><textarea value={activeScene.description} onChange={e => updateScene(activeScene.id, "description", e.target.value)} placeholder="What happens in this scene? Include the emotional beat and ending state." /></label>
                <div className="settings-grid scene-settings"><label className="field"><span>Location</span><input value={activeScene.location} onChange={e => updateScene(activeScene.id, "location", e.target.value)} placeholder="Palace reception hall"/></label><label className="field"><span>Time progression</span><input value={activeScene.time} onChange={e => updateScene(activeScene.id, "time", e.target.value)} placeholder="Day · interior"/></label><label className="field"><span>Scene duration (seconds)</span><input type="number" min="1" max="600" value={activeScene.duration} onChange={e => updateScene(activeScene.id, "duration", Math.max(1, Number(e.target.value) || 1))}/></label></div>
                <label className="field spaced"><span>Costume & character state continuity</span><textarea value={activeScene.costumes} onChange={e => updateScene(activeScene.id, "costumes", e.target.value)} placeholder="Wardrobe, injuries, appearance, emotional/physical state…"/></label>
                <label className="field spaced"><span>Props & ownership continuity</span><textarea value={activeScene.props} onChange={e => updateScene(activeScene.id, "props", e.target.value)} placeholder="Who carries each prop? What changes or remains the same?"/></label>
                <label className="field spaced"><span>Transition to next scene</span><textarea value={activeScene.transition} onChange={e => updateScene(activeScene.id, "transition", e.target.value)} placeholder="Hard cut, match cut, dissolve, time jump, carry-over action…"/></label>
                <label className="field spaced"><span>Scene positive prompt · specific realism and visual details</span><textarea value={activeScene.positivePrompt || ""} onChange={e => updateScene(activeScene.id, "positivePrompt", e.target.value)} placeholder="e.g. Lin Chen keeps the same dark robe; his right hand stops Zhao's fist with precise, controlled contact; natural skin texture and believable weight transfer." /></label>
                <label className="field spaced"><span>Scene negative prompt · scene-specific defects to avoid</span><textarea value={activeScene.negativePrompt || ""} onChange={e => updateScene(activeScene.id, "negativePrompt", e.target.value)} placeholder="e.g. No extra fingers, no duplicated jade pendant, no sudden costume change, no exaggerated supernatural glow." /></label>
                <div className="scene-generate-row"><button className="director-button" onClick={generateActiveScenePrompt} disabled={sceneGenerating || !localStatus.ok}><WandSparkles size={15}/>{sceneGenerating ? "Generating scene prompt…" : "Generate this scene's prompt"}</button><span>Uses shared Story Bible + cast + prop continuity.</span></div>
                {activeScene.prompt && <><div className="scene-repair-actions"><button className="toolbar-btn" onClick={repairActiveScenePrompt} disabled={sceneRepairing || !localStatus.ok}><WandSparkles size={14}/>{sceneRepairing ? "Analyzing continuity…" : "AI repair scene continuity"}</button><span>Creates a reviewable draft; does not overwrite your prompt.</span></div><label className="field spaced"><span>Generated scene prompt · editable</span><textarea className="scene-prompt-output" value={activeScene.prompt} onChange={e => updateScene(activeScene.id, "prompt", e.target.value)}/></label><button className="toolbar-btn" onClick={() => navigator.clipboard.writeText(activeScene.prompt)}><Copy size={14}/> Copy scene prompt</button></>}
                {sceneRepairPreview?.sceneId === activeScene.id && <div className="scene-repair-preview"><div className="scene-repair-preview-head"><b>Proposed continuity repair</b><div><button className="toolbar-btn" onClick={() => { updateScene(activeScene.id, "prompt", sceneRepairPreview.repairedPrompt); setSceneRepairPreview(null); setSceneStatus("Repaired prompt accepted. Run the full continuity audit before production."); }}><Check size={13}/> Accept repair</button><button className="toolbar-btn" onClick={() => setSceneRepairPreview(null)}>Discard</button></div></div>{sceneRepairPreview.changes?.length > 0 && <><b>Changes proposed</b><ul>{sceneRepairPreview.changes.map((item,i)=><li key={i}>{item}</li>)}</ul></>}{sceneRepairPreview.unresolved?.length > 0 && <><b>Unresolved uncertainties</b><ul>{sceneRepairPreview.unresolved.map((item,i)=><li key={i}>{item}</li>)}</ul></>}<textarea className="scene-prompt-output" value={sceneRepairPreview.repairedPrompt} onChange={e=>setSceneRepairPreview(old=>({...old,repairedPrompt:e.target.value}))}/></div>}
              </div>}
              {sceneStatus && <p className="director-status">{sceneStatus}</p>}
              <p className="story-bible-note">Scene order is the film timeline. Each scene stores its own prompt and production notes. The Story Bible and global cast/prop maps are shared project-wide.</p>
            </div>

            <div className="section-card revision-card">
              <div className="section-title"><span className="step">AI</span><div><h2>AI Film Continuity Auditor & Iterative Director</h2><p>Audit character, wardrobe, props, geography, chronology, transitions and Story Bible canon. Then revise the plan with plain language.</p></div></div>
              <div className="continuity-audit-controls">
                <div className="audit-control-heading"><div><b>Audit timeline window</b><p>Inspect continuity from 0 seconds through the selected endpoint.</p></div><output>{auditEndSeconds}s <span>/ 200s</span></output></div>
                <input aria-label="Continuity audit end time in seconds" className="audit-range" type="range" min="0" max="200" step="1" value={auditEndSeconds} onChange={e => { setAuditEndSeconds(Number(e.target.value)); setConsistencyReview(null); }} />
                <div className="audit-range-labels"><span>0s</span><span>100s</span><span>200s</span></div>
              </div>
              <textarea className="revision-input" value={revisionInstruction} onChange={e => setRevisionInstruction(e.target.value)} placeholder={'Examples: “Make shot 3 a close-up.” “Keep the attendant two steps behind the main character in every shot.” “Slow down the opening and give the establishing shot more time.”'} />
              <div className="revision-actions"><button className="director-button" onClick={applyDirectorRevision} disabled={revising || reviewingPlan || directing || generating || !localStatus.ok || !revisionInstruction.trim()}><WandSparkles size={16}/>{revising ? "Revising locally…" : "Apply director revision"}</button><button className="toolbar-btn" onClick={reviewProductionPlan} disabled={reviewingPlan || revising || directing || generating || !localStatus.ok}><Check size={14}/>{reviewingPlan ? "Checking consistency…" : "Run continuity audit"}</button>{revisionUndo && <button className="toolbar-btn" onClick={() => { restoreRevisionState(revisionUndo); setRevisionUndo(null); setRevisionStatus("Previous production plan restored."); setGenerated(""); setConsistencyReview(null); }}>Undo last revision</button>}</div>
              {revisionStatus && <p className="director-status">{revisionStatus}</p>}
              {consistencyReview && <div className="consistency-report"><div className="consistency-report-head"><b>AI Film Continuity Audit Report</b><span className={`consistency-status ${consistencyReview.overall === "Consistent" ? "good" : consistencyReview.overall === "Conflicts found" ? "bad" : "caution"}`}>{consistencyReview.overall}</span></div>{consistencyReview.issues?.length ? consistencyReview.issues.map((issue,index)=><div className={`consistency-issue ${issue.severity}`} key={`${issue.title}-${index}`}><div><b>{issue.title}</b><small>{issue.category} · {issue.affected || "Plan-wide"}</small></div><p>{issue.detail}</p>{issue.suggestion && <p className="consistency-suggestion"><strong>Suggested fix:</strong> {issue.suggestion}</p>}</div>) : <p className="consistency-clear">No actionable contradictions were detected in the supplied plan.</p>}<p className="consistency-footnote">{`Audit scope: 0–${consistencyReview.auditEndSeconds ?? auditEndSeconds}s. AI findings are advisory; verify important details against your Story Bible and reference images.`}</p></div>}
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
                        <div className="thumb reference-detail" key={r.uid}><img src={r.url} alt={r.name}/><div className="thumb-meta"><b>{findId(r)} · {r.name}</b><label className="field"><span>Reference controls</span><select value={r.referenceRole} onChange={e=>updateReference(r.uid,"referenceRole",e.target.value)}>{roleOptions.map(option=><option key={option}>{option}</option>)}</select></label><label className="field"><span>Authority</span><select value={r.authority || "Supporting reference"} onChange={e=>updateReference(r.uid,"authority",e.target.value)}>{authorityOptions.map(option=><option key={option}>{option}</option>)}</select></label><label className="field"><span>Applies to / scope</span><input value={r.appliesTo || ""} onChange={e=>updateReference(r.uid,"appliesTo",e.target.value)} placeholder="e.g. central aisle, screen-left guests, jade box design"/></label><label className="field"><span>Relationship / usage notes</span><textarea className="mini-textarea" value={r.usageNotes} onChange={e=>updateReference(r.uid,"usageNotes",e.target.value)} placeholder="e.g. ENV-01 is the only architecture reference; preserve its aisle and furniture layout." /></label></div><button aria-label="Remove reference" onClick={() => removeReference(r.uid)}><X size={13}/></button></div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="hint"><span className="info-dot">i</span> Each image receives a stable <code>&lt;PictureN&gt;</code> token when uploaded. Set one primary authority per visual domain where possible, and use scope to divide responsibilities. Removing an image does not renumber the remaining images during the current project session. Re-adding or reloading images creates a new session of image uploads.</p>
              <div className="continuity-panel">
                <h3>Reference continuity locks</h3>
                <Toggle label="Lock environment architecture and layout" detail="Treat designated environment references as authoritative for structure, furniture, aisle, and spatial arrangement." checked={lockEnvironment} onChange={setLockEnvironment}/>
                <Toggle label="Lock character identity and wardrobe" detail="Keep faces, hair, clothing, accessories, and character appearance consistent." checked={lockWardrobe} onChange={setLockWardrobe}/>
                <label className="field spaced"><span>Prop ownership and continuity rules</span><textarea className="mini-textarea" value={propContinuity} onChange={e=>setPropContinuity(e.target.value)} placeholder="State who owns, carries, holds, or uses each important prop."/></label>
              </div>
              <div className="relationship-builder">
                <div className="builder-heading"><h3>Character relationship map</h3><button className="subtle-action" onClick={() => setCharacterMap(old => [...old, { id: Date.now(), name: "New character", referenceId: "", role: "Supporting character", continuity: "Preserve identity and wardrobe across all appearances." }])}><Plus size={13}/> Add character</button></div>
                <p className="builder-help">Connect each named story character to the image that defines their appearance.</p>
                {characterMap.map((c) => <div className="relation-row" key={c.id}>
                  <label className="field"><span>Character name</span><input value={c.name} onChange={e=>setCharacterMap(old=>old.map(x=>x.id===c.id?{...x,name:e.target.value}:x))}/></label>
                  <label className="field"><span>Story role</span><input value={c.role} onChange={e=>setCharacterMap(old=>old.map(x=>x.id===c.id?{...x,role:e.target.value}:x))}/></label>
                  <label className="field"><span>Identity reference</span><select value={c.referenceId} onChange={e=>setCharacterMap(old=>old.map(x=>x.id===c.id?{...x,referenceId:e.target.value}:x))}><option value="">Choose image token…</option>{allImages.map(im=><option key={im.uid} value={im.id}>{im.id} · {im.name}</option>)}</select></label>
                  <label className="field"><span>Continuity requirements</span><textarea className="mini-textarea" value={c.continuity} onChange={e=>setCharacterMap(old=>old.map(x=>x.id===c.id?{...x,continuity:e.target.value}:x))}/></label><label className="field"><span>Default scene zone</span><select value={c.homeZone || "Center"} onChange={e=>setCharacterMap(old=>old.map(x=>x.id===c.id?{...x,homeZone:e.target.value}:x))}>{spatialZones.map(z=><option key={z}>{z}</option>)}</select></label><label className="field"><span>Default facing</span><input value={c.facing || ""} onChange={e=>setCharacterMap(old=>old.map(x=>x.id===c.id?{...x,facing:e.target.value}:x))} placeholder="e.g. toward dais"/></label>
                  <button className="remove-shot" title="Remove character" onClick={()=>setCharacterMap(old=>old.filter(x=>x.id!==c.id))}><Trash2 size={14}/></button>
                </div>)}
                <div className="builder-heading prop-heading"><h3>Prop ownership map</h3><button className="subtle-action" onClick={() => setPropMap(old => [...old, { id: Date.now(), name: "New prop", owner: "", referenceId: "", handling: "Keep this object with its named owner. Do not duplicate, swap, or make it disappear." }])}><Plus size={13}/> Add prop</button></div>
                <p className="builder-help">Assign every important object to one owner and define how it is handled.</p>
                {propMap.map((prop) => <div className="relation-row" key={prop.id}>
                  <label className="field"><span>Prop name</span><input value={prop.name} onChange={e=>setPropMap(old=>old.map(x=>x.id===prop.id?{...x,name:e.target.value}:x))}/></label>
                  <label className="field"><span>Owner / handler</span><select value={prop.owner} onChange={e=>setPropMap(old=>old.map(x=>x.id===prop.id?{...x,owner:e.target.value}:x))}><option value="">Unassigned</option>{characterMap.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}</select></label>
                  <label className="field"><span>Prop reference</span><select value={prop.referenceId} onChange={e=>setPropMap(old=>old.map(x=>x.id===prop.id?{...x,referenceId:e.target.value}:x))}><option value="">Choose image token…</option>{allImages.map(im=><option key={im.uid} value={im.id}>{im.id} · {im.name}</option>)}</select></label>
                  <label className="field"><span>Handling and continuity</span><textarea className="mini-textarea" value={prop.handling} onChange={e=>setPropMap(old=>old.map(x=>x.id===prop.id?{...x,handling:e.target.value}:x))}/></label>
                  <button className="remove-shot" title="Remove prop" onClick={()=>setPropMap(old=>old.filter(x=>x.id!==prop.id))}><Trash2 size={14}/></button>
                </div>)}
              </div>
            </div>

            <div className="section-card spatial-card">
              <div className="section-title"><span className="step">MAP</span><div><h2>Scene geography & choreography map</h2><p>Establish the room orientation and default character zones. Override positions shot by shot in the continuity ledger.</p></div></div>
              <label className="field"><span>Room / camera orientation</span><textarea className="mini-textarea" value={spatialMap.orientation} onChange={e=>setSpatialMap(v=>({...v,orientation:e.target.value}))} placeholder="e.g. Camera looks toward the dais; entrance is at the rear; central aisle runs front-to-back."/></label>
              <label className="field spaced"><span>Fixed geography anchors</span><textarea className="mini-textarea" value={spatialMap.anchor} onChange={e=>setSpatialMap(v=>({...v,anchor:e.target.value}))} placeholder="Describe aisle, dais, doors, pillars, guest seating, and fixed furniture."/></label>
              <label className="check-line"><input type="checkbox" checked={spatialMap.preserveBackground !== false} onChange={e=>setSpatialMap(v=>({...v,preserveBackground:e.target.checked}))}/> Preserve background guest seating and positions when camera angle changes</label>
              <div className="spatial-grid" aria-label="Nine-zone room orientation map">{["Rear-left","Rear-center","Rear-right","Mid-left","Center","Mid-right","Front-left","Front-center","Front-right"].map(z=><div className={`spatial-cell ${z.includes("center")||z==="Center"?"axis-cell":""}`} key={z}><b>{z}</b><small>{characterMap.filter(c=>c.homeZone===z).map(c=>c.name).join(", ") || "—"}</small></div>)}</div>
              <p className="builder-help">The diagram is a planning aid, not a measured floor plan. Use the named anchors and per-shot overrides for exact blocking.</p>
            </div>

            <div className="section-card">
              <div className="section-title"><span className="step">05</span><div><h2>Summary & style opening</h2><p>Set the high-level intent and visual language before the shot details.</p></div></div>
              <label className="field"><span>Scene summary</span><textarea className="mini-textarea" value={summaryText} onChange={e=>setSummaryText(e.target.value)} placeholder="One or two sentences describing the overall scene…"/></label>
              <label className="field spaced"><span>Style opening</span><textarea className="mini-textarea" value={styleOpening} onChange={e=>setStyleOpening(e.target.value)} placeholder="Describe the visual style, period, lighting, texture, and mood…"/></label>
            </div>

            <div className="section-card">
              <div className="section-title"><span className="step">06</span><div><h2>Shot director</h2><p>Direct each shot independently: action, camera, screen direction, blocking, transitions, and optional dialogue.</p></div></div>
              <div className={`workflow-gate ${shotSequenceLocked ? "is-locked" : "is-unlocked"}`}><div className="workflow-gate-copy"><b>{shotSequenceLocked ? "Approved shot sequence · locked" : "Approval required before production"}</b><p>{workflowStatus}</p><small>Approval requires a successful Auto Analyze & Repair result above 95/100 for the exact current shot data. Editing shots, scenes, source text, references, or continuity records invalidates eligibility and any existing lock.</small></div><div className="workflow-gate-actions">{shotSequenceLocked ? <button className="toolbar-btn" onClick={unlockShotSequence}>Unlock for editing</button> : <button className="director-button" onClick={approveShotSequence} disabled={!shotIntelligence || Number(shotIntelligence.overallScore) <= 95 || shotIntelligenceFingerprint !== currentShotFingerprint || autoRepairQualifiedFingerprint !== currentShotFingerprint}><Check size={15}/> Approve & lock shot sequence</button>}</div></div>
              <div className="timeline-list">{timeline.map((shot,index)=><div className="shot-row" key={shot.id}><div className="shot-index">{String(index+1).padStart(2,"0")}</div><div className="shot-fields"><div className="shot-time"><label className="field"><span>Start (s)</span><input type="number" min="0" max={duration} step="0.1" value={shot.start} onChange={e=>updateTimeline(shot.id,"start",Number(e.target.value))}/></label><label className="field"><span>End (s)</span><input type="number" min="0" max={duration} step="0.1" value={shot.end} onChange={e=>updateTimeline(shot.id,"end",Number(e.target.value))}/></label></div><textarea className="mini-textarea" value={shot.action} onChange={e=>updateTimeline(shot.id,"action",e.target.value)} /><label className="field"><span>Scene / continuity assignment (optional)</span><textarea className="mini-textarea" value={shot.sceneAssignment || ""} onChange={e=>updateTimeline(shot.id,"sceneAssignment",e.target.value)} placeholder="e.g. ENV-01 controls the hall layout; keep Character A on the left; attendant retains the jade box." /></label><div className="shot-director-grid"><label className="field"><span>Camera angle</span><select value={shot.cameraAngle || "Eye-level"} onChange={e=>updateTimeline(shot.id,"cameraAngle",e.target.value)}>{["Eye-level","High angle","Low angle","Bird's-eye view","Dutch angle","Over-the-shoulder","POV","Custom / specify in notes"].map(v=><option key={v}>{v}</option>)}</select></label><label className="field"><span>Framing / shot size</span><select value={shot.framing || "Choose for the action"} onChange={e=>updateTimeline(shot.id,"framing",e.target.value)}>{["Choose for the action","Extreme wide shot","Wide establishing shot","Full shot","Medium-wide shot","Medium shot","Medium close-up","Close-up","Extreme close-up","Over-the-shoulder","Two-shot"].map(v=><option key={v}>{v}</option>)}</select></label><label className="field"><span>Camera movement</span><select value={shot.cameraMove || "Static"} onChange={e=>updateTimeline(shot.id,"cameraMove",e.target.value)}>{["Static","Slow push-in","Slow pull-back","Dolly in","Dolly out","Tracking left","Tracking right","Follow / tracking","Pan left","Pan right","Tilt up","Tilt down","Handheld subtle","Crane / jib","Custom / specify in notes"].map(v=><option key={v}>{v}</option>)}</select></label><label className="field"><span>Transition</span><select value={shot.transition || "Cut"} onChange={e=>updateTimeline(shot.id,"transition",e.target.value)}>{["Cut","Match cut","Dissolve","Fade in","Fade out","Continuous take","Whip pan","Hold on final frame"].map(v=><option key={v}>{v}</option>)}</select></label><label className="field"><span>Screen direction / axis</span><textarea className="mini-textarea" value={shot.screenDirection || "Maintain established screen direction"} onChange={e=>updateTimeline(shot.id,"screenDirection",e.target.value)} placeholder="e.g. Character travels left to right; preserve 180-degree axis." /></label><label className="field"><span>Blocking / movement paths</span><textarea className="mini-textarea" value={shot.blocking || ""} onChange={e=>updateTimeline(shot.id,"blocking",e.target.value)} placeholder="Specify positions, entrances, exits, spacing, gaze, and movement paths." /></label><label className="field full-span"><span>Dialogue / timed speech (optional)</span><textarea className="mini-textarea" value={shot.dialogue || ""} onChange={e=>updateTimeline(shot.id,"dialogue",e.target.value)} placeholder="Only enter exact dialogue if needed. Include speaker and approximate timing; leave blank for no dialogue." /></label></div><div className="coverage-panel"><div className="ledger-heading"><b><Camera size={13}/> Cinematic coverage plan</b><small>Define shot purpose, camera side, visible cast, focus, and reverse-shot pairing.</small></div><div className="shot-director-grid"><label className="field"><span>Coverage role</span><select value={shot.coverageRole || ""} onChange={e=>updateTimeline(shot.id,"coverageRole",e.target.value)}><option value="">Not assigned</option>{coverageRoles.map(v=><option key={v}>{v}</option>)}</select></label><label className="field"><span>Camera side of 180° axis</span><select value={shot.cameraAxisSide || ""} onChange={e=>updateTimeline(shot.id,"cameraAxisSide",e.target.value)}><option value="">Not assigned</option>{cameraAxisSides.map(v=><option key={v}>{v}</option>)}</select></label><label className="field"><span>Visible characters</span><input value={shot.visibleCharacters || ""} onChange={e=>updateTimeline(shot.id,"visibleCharacters",e.target.value)} placeholder="e.g. Aristocratic man, attendant"/></label><label className="field"><span>Primary focus subject</span><input value={shot.focusSubject || ""} onChange={e=>updateTimeline(shot.id,"focusSubject",e.target.value)} placeholder="e.g. Aristocratic man"/></label><label className="field"><span>Eyeline target</span><input value={shot.eyelineTarget || ""} onChange={e=>updateTimeline(shot.id,"eyelineTarget",e.target.value)} placeholder="e.g. The seated host at frame left"/></label><label className="field"><span>Reverse-shot partner</span><select value={shot.reversePairId || ""} onChange={e=>updateTimeline(shot.id,"reversePairId",e.target.value)}><option value="">No paired reverse shot</option>{timeline.filter(other=>other.id!==shot.id).map(other=><option key={other.id} value={String(other.id)}>Shot {timeline.indexOf(other)+1} · {other.coverageRole || other.framing || "Shot"}</option>)}</select></label></div></div><div className="shot-ledger"><div className="ledger-heading"><b>Shot-by-shot continuity ledger</b><small>Track who is visible and who holds each object in this shot.</small></div>{characterMap.length>0&&<div className="ledger-group"><strong>Characters</strong>{characterMap.map(c=>{const state=shot.characterStates?.[String(c.id)]||{};return <div className="ledger-row" key={c.id}><b>{c.name||"Unnamed character"}</b><label><span>Visibility</span><select value={state.status||""} onChange={e=>updateShotCharacter(shot.id,c.id,"status",e.target.value)}><option value="">Not specified</option>{["Present","Entering","Exiting","Off-screen"].map(v=><option key={v}>{v}</option>)}</select></label><label><span>Position / eyeline</span><input value={state.position||""} onChange={e=>updateShotCharacter(shot.id,c.id,"position",e.target.value)} placeholder="e.g. left of aisle, facing right"/><select value={state.zone||""} onChange={e=>updateShotCharacter(shot.id,c.id,"zone",e.target.value)}><option value="">Use default: {c.homeZone || "Center"}</option>{spatialZones.map(z=><option key={z}>{z}</option>)}</select></label></div>})}</div>}{propMap.length>0&&<div className="ledger-group"><strong>Props</strong>{propMap.map(prop=>{const state=shot.propStates?.[String(prop.id)]||{};return <div className="ledger-row" key={prop.id}><b>{prop.name||"Unnamed prop"}</b><label><span>Holder / state</span><select value={state.holder||""} onChange={e=>updateShotProp(shot.id,prop.id,"holder",e.target.value)}><option value="">Not specified</option>{characterMap.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}<option value="Set down / stationary">Set down / stationary</option><option value="Off-screen">Off-screen</option></select></label><label><span>Location / handling</span><input value={state.location||""} onChange={e=>updateShotProp(shot.id,prop.id,"location",e.target.value)} placeholder="e.g. held with both hands at waist height"/></label></div>})}</div>}</div><div className="storyboard-editor"><div className="storyboard-heading"><b>Visual storyboard panel</b><small>Editable planning sketch; updates from shot framing and continuity positions.</small></div><div className="storyboard-preview"><StoryboardFrame shot={shot} index={index} characterMap={characterMap}/></div><div className="shot-director-grid"><label className="field"><span>Storyboard reference image</span><select value={shot.storyboardReferenceId || ""} onChange={e=>updateTimeline(shot.id,"storyboardReferenceId",e.target.value)}><option value="">No linked reference</option>{allImages.map(im=><option key={im.uid || im.id} value={im.id}>{im.id} · {im.name}</option>)}</select></label><label className="field"><span>Storyboard notes</span><textarea className="mini-textarea" value={shot.storyboardNotes || ""} onChange={e=>updateTimeline(shot.id,"storyboardNotes",e.target.value)} placeholder="Composition, foreground/background layers, key visual beat…"/></label></div></div></div><button className="remove-shot" title="Remove shot" onClick={()=>setTimeline(old=>old.filter(x=>x.id!==shot.id))}><Trash2 size={14}/></button></div>)}</div>
              <div className="coverage-toolbar"><button className="subtle-action" onClick={autoPlanCoverage}><WandSparkles size={14}/> Auto-plan camera coverage</button><span>Fills only empty coverage fields; review and adjust the suggestions.</span></div>
              <button className="subtle-action" onClick={addShot}><Plus size={14}/> Add shot</button>
              <div className="storyboard-sequence"><div className="storyboard-sequence-head"><div><h3>Storyboard sequence</h3><p>Chronological visual overview of every planned shot.</p></div><div className="production-export-actions"><button className="subtle-action" onClick={exportStoryboard}><Download size={14}/> Export HTML</button><button className="subtle-action" onClick={exportStoryboardPng}><ImagePlus size={14}/> Export PNG contact sheet</button><button className="subtle-action" onClick={exportProductionDossier}><Package size={14}/> Export production dossier</button><button className="subtle-action" onClick={exportShotListCsv}><ListOrdered size={14}/> Export shot-list CSV</button></div></div><div className="storyboard-grid">{[...timeline].sort((a,b)=>Number(a.start)-Number(b.start)).map((shot,i)=>{const linked=allImages.find(im=>im.id===shot.storyboardReferenceId);return <article className="storyboard-card" key={shot.id}><div className="storyboard-card-meta"><b>SHOT {String(i+1).padStart(2,'0')}</b><span>{shot.start}s–{shot.end}s</span></div><StoryboardFrame shot={shot} index={i} characterMap={characterMap} compact/><strong>{shot.coverageRole||shot.framing||'Unassigned coverage'}</strong><p>{shot.action}</p>{linked&&<div className="storyboard-linked-ref"><span>{linked.id} · {linked.name}</span>{linked.url&&<img className="storyboard-card-reference" src={linked.url} alt={`Visual reference ${linked.id}: ${linked.name}`}/>}</div>}</article>})}</div></div>
              <div className="shot-intelligence-panel">
                <div className="shot-intelligence-head">
                  <div><span className="eyebrow">V2.9 · LOCAL AI REVIEW</span><h3><Sparkles size={15}/> Shot Intelligence</h3><p>Automatically analyze and repair the unlocked shot draft for up to eight cycles. The score is rule-weighted and includes documented structural checks; AI opinion is shown separately. Approval requires a score above 95, no remaining structural checks, and no medium/high findings. You always make the final approval decision.</p></div>
                  <div className="shot-intelligence-actions"><button className="director-button" onClick={runAutonomousShotOptimization} disabled={autoRepairBusy || shotIntelligenceBusy || shotRepairBusy || !timeline.length || shotSequenceLocked}><WandSparkles size={14}/>{autoRepairBusy ? "Optimizing…" : "Auto Analyze & Repair"}</button><button className="subtle-action" onClick={runShotIntelligence} disabled={autoRepairBusy || shotIntelligenceBusy || shotRepairBusy || !timeline.length}><RefreshCw size={14}/>{shotIntelligenceBusy ? "Reviewing…" : "Analyze only"}</button></div>
                </div>
                {autoRepairStatus && <p className="shot-intelligence-status">{autoRepairStatus}</p>}
                {autoRepairHistory.length > 0 && <div className="shot-intel-block"><b>Optimization history</b><ol>{autoRepairHistory.map((item,index)=><li key={`${item.cycle}-${index}`}>{item.action}{item.score !== null && item.score !== undefined ? ` · ${item.score}/100 · ${item.findings} finding(s)` : ""}</li>)}</ol></div>}
                {shotIntelligenceStatus && <p className="shot-intelligence-status">{shotIntelligenceStatus}</p>}
                {shotRepairStatus && <p className="shot-intelligence-status">{shotRepairStatus}</p>}
                {shotRepairProposal && <div className="shot-repair-proposal"><div className="shot-repair-proposal-head"><b>Proposed shot repairs</b><span>{shotRepairProposal.repairs?.length || 0} affected shots</span></div><p>{shotRepairProposal.summary}</p>{shotRepairProposal.repairs?.length ? shotRepairProposal.repairs.map((repair, index) => { const current = timeline.find(shot => String(shot.id) === String(repair.id)); return <article className="shot-repair-item" key={`${repair.id}-${index}`}><b>Shot {repair.shotNumber}</b><p>{repair.reason}</p>{Object.entries(repair.changes || {}).map(([field, value]) => <div className="shot-repair-diff" key={field}><span>{field}</span><small>{String(current?.[field] ?? "(empty)")}</small><strong>→</strong><small>{String(value)}</small></div>)}</article>; }) : <p>No safe changes were proposed. Your shot sequence remains unchanged.</p>}{shotRepairProposal.unresolved?.length > 0 && <div className="shot-repair-unresolved"><b>Needs your attention</b><ul>{shotRepairProposal.unresolved.map((item,index)=><li key={index}>{item}</li>)}</ul></div>}{shotRepairProposal.repairs?.length > 0 && <div className="shot-repair-actions"><button className="director-button" onClick={applyShotRepairProposal}>Accept and apply repairs</button><button className="subtle-action" onClick={() => { setShotRepairProposal(null); setShotRepairStatus("Repair proposal dismissed. Your shots were not changed."); }}>Dismiss proposal</button></div>}</div>}
                {shotIntelligence && <div className="shot-intelligence-results">
                  <div className="shot-score"><strong>{shotIntelligence.overallScore}<small>/100</small></strong><div><b>Deterministic structural-readiness score</b><p>{shotIntelligence.summary}</p><small>AI opinion: {shotIntelligence.aiScore ?? "Not available"}/100 · {shotIntelligence.findings?.length || 0} advisory finding(s) · {shotIntelligence.approvalEligible ? "Structural approval criteria satisfied" : "Structural corrections required"}</small></div></div>
                  {shotIntelligence.readinessChecks?.length > 0 && <div className="shot-intel-block"><b>Readiness checks still failing</b><ul>{shotIntelligence.readinessChecks.map((check,i)=><li key={i}>{check.label} · −{check.penalty} points</li>)}</ul></div>}
                  {shotIntelligence.strengths?.length > 0 && <div className="shot-intel-block"><b>What is working</b><ul>{shotIntelligence.strengths.map((item,i)=><li key={i}>{item}</li>)}</ul></div>}
                  <div className="shot-intel-grid"><div className="shot-intel-block"><b>Pacing assessment</b><p>{shotIntelligence.pacing?.assessment || "Not provided."}</p>{(shotIntelligence.pacing?.gaps || []).map((x,i)=><small key={`g${i}`}>Gap: {x}</small>)}{(shotIntelligence.pacing?.overlaps || []).map((x,i)=><small key={`o${i}`}>Overlap: {x}</small>)}</div><div className="shot-intel-block"><b>Coverage gaps</b>{shotIntelligence.coverageGaps?.length ? <ul>{shotIntelligence.coverageGaps.map((x,i)=><li key={i}>{x}</li>)}</ul> : <p>No major coverage gaps identified.</p>}</div></div>
                  <div className="shot-intel-findings"><b>Findings ({shotIntelligence.findings?.length || 0})</b>{shotIntelligence.findings?.length ? shotIntelligence.findings.map((item,i)=><article className={`shot-intel-finding ${item.severity}`} key={`${item.shotNumber}-${i}`}><div><span>{item.severity.toUpperCase()}</span><b>{item.title}</b><small>{item.shotNumber ? `Shot ${String(item.shotNumber).padStart(2,"0")}` : "Sequence-wide"} · {item.category}</small></div><p>{item.evidence}</p><p className="shot-intel-recommendation">Recommendation: {item.recommendation}</p></article>) : <p className="shot-intel-clear">No material issues were returned. Still review the sequence before production.</p>}</div>
                  {shotIntelligence.nextActions?.length > 0 && <div className="shot-intel-block"><b>Suggested next actions</b><ol>{shotIntelligence.nextActions.map((x,i)=><li key={i}>{x}</li>)}</ol></div>}
                  <p className="shot-intel-footnote">Local model assessment is a planning aid, not an objective quality measurement. Verify every recommendation against the script and reference images.</p>
                </div>}
              </div>
            </div>

            <div className="section-card quality-card">
              <div className="section-title"><span className="step">QC</span><div><h2>Continuity & prompt quality inspector</h2><p>Rule-based checks for timing, references, character/prop assignments, and adjacent-shot continuity. Review warnings before generating.</p></div></div>
              <div className="quality-summary"><b>{qualityReport.filter(x=>x.level === "error").length} errors</b><span>{qualityReport.filter(x=>x.level === "warning").length} warnings</span><span>{qualityReport.length} checks</span></div>
              <div className="quality-issues">{qualityReport.map((issue,index)=><div className={`quality-issue ${issue.level}`} key={`${issue.title}-${index}`}><span className="quality-mark">{issue.level === "error" ? "!" : issue.level === "success" ? "✓" : "•"}</span><div><b>{issue.title}</b><p>{issue.detail}</p></div></div>)}</div>
              <p className="quality-footnote">The inspector catches common structural conflicts; it cannot verify visual truth or guarantee how a video model interprets a prompt.</p>
            </div>

            <div className="section-card">
              <div className="section-title"><span className="step">07</span><div><h2>Audio & music</h2><p>Describe the soundscape and score independently from visual action.</p></div></div>
              <label className="field"><span>Audio direction</span><select value={audioMode} onChange={e=>setAudioMode(e.target.value)}><option>Diegetic ambience and synchronized sound effects</option><option>Dialogue, ambience, and synchronized sound effects</option><option>Music-led cinematic soundscape</option><option>Silent video / no audio direction</option><option>Custom audio direction</option></select></label>
              <label className="field spaced"><span>Environmental sound and effects</span><textarea className="mini-textarea" value={soundscape} onChange={e=>setSoundscape(e.target.value)} placeholder="Footsteps, room tone, cloth movement, crowd reactions…"/></label>
              <label className="field spaced"><span>Music direction</span><textarea className="mini-textarea" value={music} onChange={e=>setMusic(e.target.value)} placeholder="Instrumentation, mood, pacing, intensity, and mix…"/></label>
            </div>

            <div className="section-card">
              <div className="section-title"><span className="step">09</span><div><h2>Direction & consistency</h2><p>Choose how the scene should be directed.</p></div></div>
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

            <div className="summary-card">
              <h3><WandSparkles size={15}/> Reference conflict check</h3>
              {referenceConflicts.length ? referenceConflicts.map((item,i)=><div className="conflict-item" key={i}><b>{item.title}</b><p>{item.detail}</p></div>) : <p className="model-hint">No obvious reference-authority conflicts detected. This checks wording and role assignments only; review the references yourself.</p>}
            </div>
            <div className="summary-card">
              <h3><ListOrdered size={15}/> Prompt sections to request</h3>
              <p className="model-hint">Choose which sections the local model should include. The model may still combine related content.</p>
              <div className="section-toggles">{[["references","Picture reference guide"],["characters","Character identities and continuity"],["environment","Environment and layout locks"],["shots","Chronological shot timeline"],["camera","Camera, blocking and transitions"],["audio","Audio and music direction"],["negative","Negative instructions"]].map(([key,label])=><label key={key}><input type="checkbox" checked={promptSections[key]} onChange={e=>setPromptSections(old=>({...old,[key]:e.target.checked}))}/>{label}</label>)}</div>
            </div>
            <button className="generate" onClick={buildPrompt} disabled={generating}><Sparkles size={18}/> {generating ? "Generating locally…" : "Generate MiniMax H3 prompt"}</button>
          </section>

          <aside className="output-column">
            <div className="output-card">
              <div className="output-head"><div><span className="eyebrow">YOUR LOCAL AI RESULT</span><h2>Generated prompt</h2><small className="model-hint">{generatedPromptMode === "draft" ? "DRAFT · NON-TIMELINE PROMPT — NOT AN APPROVED PRODUCTION HANDOFF" : generatedPromptMode === "edited" ? "USER-EDITED PROMPT — REVIEW BEFORE HANDOFF" : generatedPromptFingerprint && generatedPromptFingerprint === currentShotFingerprint && shotSequenceLocked ? "APPROVED TIMELINE OUTPUT · CURRENT SHOT LOCK VALID" : "TIMELINE OUTPUT · APPROVAL STALE — REGENERATE BEFORE HANDOFF"}</small></div><span className="output-icon"><WandSparkles size={18}/></span></div>
              {generated ? (
                <>
                  <textarea className="prompt-editor" value={generated} onChange={e=>{setGenerated(e.target.value);setGeneratedPromptMode("edited");}} aria-label="Edit generated prompt" />
                  <div className="output-actions"><button className="copy-button" onClick={copyPrompt}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? "Copied" : "Copy prompt"}</button><button className="icon-button" title="Regenerate" onClick={buildPrompt}><RefreshCw size={16}/></button></div>
                  <div className="section-copy"><b>Copy a section</b>{promptBlocks.map((block,i)=><button className="toolbar-btn" key={i} onClick={()=>navigator.clipboard.writeText(block.content)}>{block.title}</button>)}</div>
                  <div className="compare-panel"><b>Compare with an earlier version</b><select value={compareHistoryId} onChange={e=>setCompareHistoryId(e.target.value)}><option value="">Choose a saved version…</option>{promptHistory.map(item=><option key={item.id} value={item.id}>{item.projectName} · {new Date(item.createdAt).toLocaleString()}</option>)}</select>{comparedPrompt && <div className="compare-grid"><div><small>Earlier version</small><pre>{comparedPrompt}</pre></div><div><small>Current edited version</small><pre>{generated}</pre></div></div>}</div>
                </>
              ) : (
                <div className="empty-output"><div className="empty-icon"><Sparkles size={24}/></div><b>Your prompt will appear here</b><p>Enter your scenario, add any optional reference images, choose your video settings, then generate.</p></div>
              )}
            </div>
            <div className="summary-card history-card"><h3><Clock3 size={15}/> Prompt history <span className="history-count">{promptHistory.length}</span></h3>{promptHistory.length ? promptHistory.slice(0,8).map(item=><div className="history-item" key={item.id}><div><b>{item.projectName || "Untitled project"}</b><small>{new Date(item.createdAt).toLocaleString()} · {item.model}</small></div><button className="toolbar-btn" onClick={()=>{setGenerated(item.prompt);setGeneratedPromptMode(item.mode || "draft");setGeneratedPromptFingerprint(item.fingerprint || "");}}>Restore</button></div>) : <p className="model-hint">Generated prompt versions will appear here.</p>}</div>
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