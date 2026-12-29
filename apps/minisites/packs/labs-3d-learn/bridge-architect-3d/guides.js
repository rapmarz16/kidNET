/**
 * Bix the beaver's lessons. Each lesson is a list of steps, and the current one is simply the first that
 * is not done yet, so undoing a beam brings its step back. `beams` are drawn as a plan to follow and
 * finish the step once they are built; `only` keeps a small finger on just those dots; `point` puts the
 * hand on a button instead; and `until(state)` is for everything else.
 */
export const GUIDES = {
  hop: [
    { say: 'Hi, I’m Bix! Help me cross. Press the yellow dot and drag to the glowing dot.', beams: ['0,0|1,1'], only: true },
    { say: 'Great! Now go down to the other side.', beams: ['1,1|2,0'], only: true },
    { say: 'See the road wobble in the middle? Hang it from the top with one more beam.', beams: ['1,0|1,1'], only: true },
    { say: 'You made triangles, and triangles don’t wobble! The strength check is green. Press GO!', point: 'go' },
  ],
  creek: [
    { say: 'A longer bridge! Follow my dotted line: up, along, and down.', beams: ['0,0|1,1', '1,1|2,1', '2,1|3,1', '3,1|4,0'] },
    { say: 'Now add three posts to hold the road up.', beams: ['1,0|1,1', '2,0|2,1', '3,0|3,1'] },
    { say: 'It still wobbles! Squares can lean over. Cut each square into two triangles.', beams: ['1,1|2,0', '2,0|3,1'] },
    { say: 'Look at the check: nothing wobbles, and it is strong enough. Press GO!', point: 'go' },
  ],
  mill: [
    { say: 'Build this shape with wood first. Follow the dotted lines.', beams: 'example' },
    { say: 'Uh-oh, some beams turned red. They are too weak for this train! Choose steel.', point: 'steel', until: ({ check, tool }) => check.isSafe || tool === 'steel' },
    { say: 'Now draw over the red beams to swap them for steel.', isRepair: true, until: ({ check }) => check.isSafe },
    { say: 'No more red! Strong beams only where you need them. That saves money. GO!', point: 'go' },
  ],
  ropes: [
    { say: 'Cables are new! They pull, but never push. Choose the cable.', point: 'cable', until: ({ beams, tool }) => tool === 'cable' || Object.values(beams).includes('cable') },
    { say: 'Drag from the top of a tower to each dot on the road.', beams: 'example' },
    { say: 'The road hangs from the towers now. Send the tram!', point: 'go' },
  ],
};

/** The step to show now, with the beams that are still missing. `null` when the lesson is over. */
export function stepFor(level, state) {
  for (const step of GUIDES[level.id] ?? []) {
    const wanted = step.beams === 'example' ? Object.keys(level.example) : step.beams ?? [];
    const missing = wanted.filter((id) => !state.beams[id]);
    const isDone = step.beams ? missing.length === 0 : step.until?.(state) ?? false;
    if (!isDone) return { ...step, missing };
  }
  return null;
}
