# Generated Video Output Verification Standard — v2.22.0

## Purpose
Compare an actual generated video against the original scenario and the approved one-shot master prompt using sampled visual frames.

## Sampling
- The browser reads a user-selected local video and samples up to 10 frames across its duration.
- Frames are resized to a maximum 640-pixel long edge and encoded as JPEG before local analysis.
- The original video file is not sent to Ollama; sampled frames are.
- Supported upload size is limited to 250 MB.

## Scoring rubric
| Category | Weight |
|---|---:|
| Story beat visibility | 25 |
| Character identity | 15 |
| Wardrobe and appearance | 10 |
| Prop continuity | 10 |
| Environment continuity | 10 |
| Action and physical continuity | 15 |
| Visual effects and power cues | 5 |
| Ending and final-state match | 10 |
| **Total** | **100** |

The server calculates points locally from the model's category statuses. Missing categories default to failure. A pass with issues is downgraded to partial. Findings apply additional deterministic penalties.

## Scope and limitations
This is a sampled-frame visual review, not full-video certification. It cannot verify dialogue text, pronunciation, audio, music, lip synchronization, exact movement between samples, or unsampled events. If a required event is not visible in the samples, the evaluator must report uncertainty rather than claim it did not occur. The user must inspect the full rendered video before production approval.

## Approval
A score of 100/100 means only that the supplied sampled frames passed all eight visual categories with no reported findings. It does not certify the complete video or guarantee MiniMax H3 behavior.
