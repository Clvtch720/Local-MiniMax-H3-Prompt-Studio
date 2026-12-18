# Video Correction Planner Standard — v2.23.0

## Purpose
Convert observed findings from the sampled-frame visual audit into editable, time-bounded correction prompts. The original scenario remains the story authority; the approved master prompt remains the visual continuity authority; the audit findings are the only defect inputs.

## Rules
- Require an original scenario, approved master prompt, verified findings, and valid video duration.
- Accept 1–40 findings and cap the plan at 20 correction segments.
- Every finding must be represented exactly once in a segment or a manual-review item.
- Clamp proposed time ranges to the video duration and reject invalid/empty ranges.
- Findings without reliable timestamps must not receive invented timecodes; send them to manual review.
- Each segment prompt must address only the identified defect and preserve established character, costume, prop, location, lighting, color, style, screen direction, and camera-axis continuity where applicable.
- Prompts are proposals for external generation. The application does not render, splice, or replace clips.
- After external correction and editing, upload the revised video and run a new sampled-frame audit.

## Limitations
A timestamp from sparse sampled frames is an approximate correction anchor, not a verified defect boundary. Users must inspect the full video and adjust ranges for their editor and generator. A segment regeneration may still alter adjacent frames or continuity. Audio, dialogue, lip-sync, and unsampled events remain outside the visual audit's scope.
