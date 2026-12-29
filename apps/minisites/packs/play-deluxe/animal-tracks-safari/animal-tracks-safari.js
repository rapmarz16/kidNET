import { game, art, at, gradient, rect, oval, path, label, sprite, audio } from '../shared/game2d.js';

const places = ['Pine forest', 'Savanna', 'Arctic tundra', 'Coastal marsh'];
const animals = [
  [
    'Fox',
    'I hunt mice among the pines. My four toes leave little claw tips.',
    'Look for a bushy tail and red fur.',
  ],
  ['Deer', 'I nibble woodland leaves. My hoof makes two pointed halves.', 'I grow branching antlers.'],
  ['Lion', 'I stalk the grasslands. My round paws usually hide my claws.', 'Listen for my roar.'],
  [
    'Elephant',
    'I cross the savanna in a herd. My wide, round foot has a padded sole.',
    'I drink with a long trunk.',
  ],
  ['Polar bear', 'I hunt seals on ice. My large paws have five toes.', 'My thick white fur keeps me warm.'],
  [
    'Arctic hare',
    'I hop over snow. Two long hind feet land ahead of two short ones.',
    'My ears stand up tall.',
  ],
  [
    'Frog',
    'I leap beside ponds in the marsh. My back feet have five long, webbed toes.',
    'I start life as a tadpole.',
  ],
  [
    'Heron',
    'I wade through shallow water. Three thin toes spread forward and one points back.',
    'I catch fish with my long beak.',
  ],
];
const pics = animals.map((_, i) => art('animal' + i)),
  scenes = ['forest', 'scene', 'ice', 'coast'].map(art);
let target,
  choices,
  journal = false;
const found = new Set();
function footprint(id) {
  const ink = '#744227';
  if (id === 1) for (const d of [-1, 1]) at(d * 26, 0, d * -0.23, 1, () => oval(0, 0, 23, 64, ink));
  else if (id === 5)
    for (const d of [-1, 1]) {
      oval(d * 37, -35, 19, 44, ink);
      oval(d * 16, 43, 13, 19, ink);
    }
  else if (id >= 6) {
    const n = id === 6 ? 5 : 3;
    for (let j = 0; j < n; j++)
      at(0, 24, (j - (n - 1) / 2) * 0.6, 1, () => {
        path([0, 0, 0, -95], null, ink, 10);
        if (n === 5) {
          oval(0, -95, 9, 10, ink);
          if (j < 4) path([0, 0, 0, -70, 40, -58], ink);
        }
      });
    if (n === 3) path([0, 24, -14, 68], null, ink, 10);
  } else {
    const n = id === 4 ? 5 : 4;
    oval(0, 19, id === 3 ? 76 : 50, id === 3 ? 65 : 43, ink);
    for (let j = 0; j < n; j++)
      at(0, 10, (j - (n - 1) / 2) * 0.57, 1, () => {
        oval(0, -67, 15, id === 3 ? 13 : 22, ink);
        if (id === 0 || id === 4) path([-6, -95, 0, -111, 6, -95], ink);
      });
  }
}
function save(g) {
  if (!g.live.profile) return;
  try {
    localStorage.setItem('safari-' + g.live.profile, JSON.stringify([...found]));
  } catch {
    return;
  }
}
function pick(g, i) {
  if (journal) return;
  if (i !== target) {
    g.say(animals[target][2]);
    audio.note(56);
    return;
  }
  found.add(i);
  g.live.ready.then(() => save(g));
  g.win(animals[i][0] + ' found!  ·  ' + found.size + ' of 8 in your journal.', found.size * 100);
}
game({
  levels: animals.map((_, i) => places[i >> 1] + ' · Track ' + ((i % 2) + 1)),
  how: 'Whose track is this? Tap the animal that left it.',
  hints: () => [animals[target][2], 'Look for the ' + animals[target][0].toLowerCase() + '.'],
  start(g, i) {
    journal = false;
    target = i;
    choices = [i ^ 1, (i + 3) % 8];
    choices.splice((i + 1) % 3, 0, i);
    g.live.ready.then(() => {
      try {
        if (g.live.profile)
          for (const id of JSON.parse(localStorage.getItem('safari-' + g.live.profile) || '[]'))
            found.add(id);
      } catch {
        return;
      }
    });
    g.say(animals[i][1]);
    choices.forEach((id) => g.add(animals[id][0], () => pick(g, id)));
    const book = g.add(
      'Field journal',
      () => {
        journal = !journal;
        book.textContent = journal ? 'Back to tracks' : 'Field journal';
      },
      '',
      true,
    );
    g.add('♫ Hear clue', () => {
      const synth = window.speechSynthesis,
        voice = synth?.getVoices().find((v) => v.localService && v.lang.startsWith('en'));
      if (!voice || audio.muted()) {
        g.say(animals[i][1] + ' ' + animals[i][2]);
        return;
      }
      const speech = new SpeechSynthesisUtterance(animals[i][1]);
      speech.voice = voice;
      speech.rate = 0.82;
      synth.cancel();
      synth.speak(speech);
    });
  },
  down(g, x, y) {
    if (y >= 346 && y <= 562 && Math.abs(x - 480) < 420) pick(g, choices[Math.floor((x - 60) / 280)]);
  },
  draw(g, t) {
    sprite(scenes[target >> 1], 480, 300, 960, 600);
    if (journal) {
      rect(26, 24, 908, 550, 35, '#fff0cb', '#915735', 8);
      label('FIELD JOURNAL   ·   ' + found.size + ' / 8', 480, 73, 28, '#4a3428');
      animals.forEach(([name], i) => {
        const x = 147 + (i % 4) * 222,
          y = 191 + (i >> 2) * 219;
        if (found.has(i)) sprite(pics[i], x, y, 175, 175);
        else at(x, y, 0, 0.47, () => footprint(i));
        label(found.has(i) ? name : '?', x, y + 90, 25, '#483325');
      });
      return;
    }
    rect(321, 39, 312, 268, 95, '#86482b55');
    oval(480, 157, 154, 143, gradient(16, 280, '#ffeaba', '#da994d'), '#fff2ca', 8);
    at(480, 165, -0.15, 1.06, () => footprint(target));
    for (const d of [-1, 1]) at(480 + d * 237, 185, -0.43 * d, 0.46, () => footprint(target));
    choices.forEach((id, i) => {
      const x = 200 + i * 280;
      rect(x - 121, 347, 242, 214, 34, '#7c4726aa');
      rect(x - 121, 337, 242, 214, 34, '#fff8dfef', '#fffbd7', 4);
      sprite(pics[id], x, 421 + 4 * Math.sin(t * 2 + i), 174, 174);
      label(animals[id][0], x, 517, 30, '#3b3529');
    });
  },
});
