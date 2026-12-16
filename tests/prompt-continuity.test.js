import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPromptContinuityContext } from '../src/prompt-continuity.js';

test('bedroom scene overrides stale reception-hall geography', () => {
  const context = buildPromptContinuityContext({
    scenario: 'Alex sits in his bedroom. An envelope slides under the door. He opens it and discovers an invitation to the royal palace.',
    scenes: [{ title: 'The Mysterious Letter', location: "Alex's bedroom", description: 'Alex sits alone in his bedroom. Someone knocks. An envelope slides under the door. Alex opens it and discovers an invitation to the royal palace.' }],
    timeline: [{ action: 'Alex sits on the bed.' }, { action: 'Someone knocks.' }, { action: 'An envelope slides under the door.' }, { action: 'Alex picks up and opens the envelope.' }],
    spatialMap: { orientation: 'Camera faces the dais; entrance is behind camera', anchor: 'Central aisle leads to a raised dais', preserveBackground: true },
    summaryText: 'A formal arrival interrupts the quiet reception hall.',
    styleOpening: 'A cinematic reception hall with a raised dais.'
  });
  assert.equal(context.global_spatial_map_conflicts_with_scene_location, true);
  assert.equal(context.canonical_environment.location, "Alex's bedroom");
  assert.equal(context.scene_summary_conflicts_with_scene_location, true);
  assert.equal(context.style_opening_conflicts_with_scene_location, true);
  assert.match(context.canonical_environment.fixed_spatial_anchors, /bedroom door/);
  assert.match(context.authored_scene_actions_that_must_not_be_lost[0], /invitation to the royal palace/);
});

test('consistent geography is retained when it agrees with authored location', () => {
  const context = buildPromptContinuityContext({
    scenario: 'A nobleman enters the reception hall.',
    scenes: [{ location: 'Traditional Chinese reception hall', description: 'The nobleman enters.' }],
    spatialMap: { orientation: 'Camera faces the dais', anchor: 'Central aisle leads to raised dais' }
  });
  assert.equal(context.global_spatial_map_conflicts_with_scene_location, false);
  assert.equal(context.canonical_environment.location, 'Traditional Chinese reception hall');
});


test('multi-scene projects keep a separate environment lock for each scene', () => {
  const context = buildPromptContinuityContext({
    scenes: [
      { id: 's1', title: 'Bedroom', location: "Alex's bedroom", description: 'Alex opens a letter.' },
      { id: 's2', title: 'Palace', location: 'Royal palace reception hall', description: 'Alex arrives at the palace.' }
    ],
    timeline: [],
    spatialMap: {}
  });
  assert.equal(context.scene_environment_locks.length, 2);
  assert.equal(context.scene_environment_locks[0].location, "Alex's bedroom");
  assert.equal(context.scene_environment_locks[1].location, 'Royal palace reception hall');
});
