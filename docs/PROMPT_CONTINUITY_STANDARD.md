# Prompt Continuity Standard — v2.9.5

## Authority order

1. User-authored scenario and scene descriptions define the story and physical location.
2. The approved shot timeline defines shot count, order, timing, and authored coverage.
3. Story Bible and character/prop maps provide supporting canon, unless they conflict with an explicitly authored scene.
4. Global spatial-map defaults are subordinate to each scene's explicit location.

## Environment continuity

Prompt generation creates a separate environment lock for each authored scene. When a global geography map conflicts with the active scene's explicit location, the conflicting map is not passed through as authoritative geography. Conflicting scene-summary or style-opening set descriptions are also suppressed for that scene.

## Story-action continuity

The complete authored scene description is sent to the prompt model and appended to the final generated prompt as a mandatory story-action lock. The timeline remains the approved shot structure: the model must preserve its shot count, order, and time ranges, and incorporate remaining described outcomes into existing shots where feasible. It must not invent new events. If a beat cannot fit, the prompt must identify that limitation rather than silently implying the beat occurred.

## Scope and limitations

This is deterministic prompt-context protection plus explicit prompt instructions. The downstream video model may still interpret prompts imperfectly. The local Ollama generation and target video model must be tested with real scenes before claiming visual continuity is guaranteed.
