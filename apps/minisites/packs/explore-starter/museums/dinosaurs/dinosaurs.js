import { byId, drawing, el, openDialog, pressOnly, startExplore } from '../../shared/kidnet-explore.js';
import { quiz, specimenCard } from '../../shared/museum.js';

// --- Animals -------------------------------------------------------------------------

/** Body plans on a 160 × 100 stage, facing right. Each takes its own colours. */
const BODY = {
  theropod: (main, dark, extra = '') =>
    `<path d="M4 50q30 8 54-2 16-12 34-10 10-2 16-14 6-10 20-8 20 2 24 10-2 8-14 8l-14 2q-4 14-18 22-12 8-26 6-30 8-76-14z" fill="${main}"/>${extra}` +
    `<path d="M66 60l4 16-8 12h12l8-13-4-15zM84 60l8 12-2 16h11l2-19-7-11z" fill="${dark}"/><path d="M106 52l8 8-3 5" fill="none" stroke="${dark}" stroke-width="4" stroke-linecap="round"/>` +
    '<circle cx="130" cy="23" r="2.5" fill="#1d1208"/><path d="M134 31l16-3" stroke="#fffaf0" stroke-width="2" stroke-dasharray="2 2"/>',
  sauropod: (main, dark) =>
    `<path d="M4 62q26 2 44-10 20-14 46-8 14-2 22-22l6-14q6-8 18-4 6 4 2 8l-12 2q-8 30-20 46-12 14-46 12-34 0-60-10z" fill="${main}"/>` +
    `<path d="M46 62h13v28H46zM64 66h11v24H64zM84 66h11v24H84zM98 58h12v32H98z" fill="${dark}"/><circle cx="133" cy="8" r="1.8" fill="#1d1208"/>`,
  stegosaur: (main, dark) =>
    `<path d="M38 44l-4-18 14 8 4-20 14 12 8-18 12 16 14-10 4 20 12-2-4 16z" fill="${dark}"/>` +
    `<path d="M4 58q24-2 38-16 34-20 68 6 14 8 26 8 8 2 6 8-8 6-24 4-10 8-26 8H52Q26 72 4 58z" fill="${main}"/><path d="M8 56L2 44M14 56l-2-13" stroke="${dark}" stroke-width="3" stroke-linecap="round"/>` +
    `<path d="M46 66h14v24H46zM98 68h11v22H98z" fill="${dark}"/><circle cx="130" cy="59" r="1.8" fill="#1d1208"/>`,
  ceratopsian: (main, dark) =>
    `<path d="M6 60q14-2 24-12 30-20 66-6l12 6-2 26q-30 10-62 4Q18 76 6 60z" fill="${main}"/><path d="M36 66h14v24H36zM56 70h11v20H56zM84 70h12v20H84z" fill="${dark}"/>` +
    `<path d="M98 20q18-10 26 8l2 30-20 8q-14-20-8-46z" fill="${dark}"/><path d="M106 36q22-4 34 16l10 12-8 6q-18 4-32-4-10-14-4-30z" fill="${main}"/>` +
    '<path d="M120 38l22-20-10 26zM126 42l28-10-20 18zM142 54l6-10 2 14z" fill="#fffaf0"/><circle cx="124" cy="50" r="2.2" fill="#1d1208"/>',
  ankylosaur: (main, dark) =>
    `<circle cx="10" cy="54" r="9" fill="${dark}"/><path d="M12 52q18 0 28-8 34-18 72 0 18 0 26 12 2 10-10 12-14 2-22 0-34 8-64 0Q22 64 12 58z" fill="${main}"/>` +
    `<path d="M40 42l3-10 7 7 5-11 8 9 6-11 8 10 7-10 7 11 8-8 4 12" fill="${dark}"/><path d="M44 66h13v20H44zM92 66h13v20H92z" fill="${dark}"/><circle cx="126" cy="54" r="2" fill="#1d1208"/>`,
  bird: (main, dark) =>
    `<path d="M4 66l46-14 6 12-46 16zM8 58l40-10v8z" fill="${dark}"/><path d="M44 54q18-20 44-14 10-18 24-14 8 2 18 8l-18 6q-6 28-30 28-26 2-38-14z" fill="${main}"/>` +
    `<path d="M56 48Q50 14 84 6q-4 12 4 18-10 2-6 12-10 0-8 12z" fill="${dark}"/><path d="M76 66l-4 22M88 64l2 24" stroke="${dark}" stroke-width="4" stroke-linecap="round"/><circle cx="112" cy="32" r="2" fill="#1d1208"/>`,
};

const SAIL = '<path d="M52 50Q58 8 78 6q22 4 24 36z" fill="#c4500f"/>';

const PERIODS = {
  triassic: {
    name: 'Triassic',
    span: '252 to 201 million years ago',
    story:
      'Nearly all the land is joined in one giant continent called Pangaea. Much of it is hot and dry. The first dinosaurs appear, and most of them are small.',
    sky: ['#fbd9a8', '#d98c5a', '#b5623a'],
    dinos: [
      {
        name: 'Eoraptor', meaning: '“Dawn thief”', art: BODY.theropod('#b5793f', '#7d4c20'),
        facts: [['Lived', '231 million years ago'], ['Length', '1 metre'], ['Ate', 'Small animals and plants'], ['Found in', 'Argentina']],
        story: 'One of the earliest dinosaurs we know. It was about as heavy as a pet cat or a small dog and ran on two legs.',
        wow: 'It had different kinds of teeth, so it could probably eat both meat and plants.',
      },
      {
        name: 'Coelophysis', meaning: '“Hollow form”', art: BODY.theropod('#8a9a4a', '#5a672a'),
        facts: [['Lived', 'About 205 million years ago'], ['Length', '3 metres'], ['Ate', 'Small animals'], ['Found in', 'United States']],
        story: 'A slim, quick hunter with hollow bones that kept it light, just like the bones of birds today.',
        wow: 'Hundreds of them were found together at one place in New Mexico called Ghost Ranch.',
      },
      {
        name: 'Plateosaurus', meaning: '“Broad lizard”', art: BODY.sauropod('#7d9c8a', '#4d6b5b'),
        facts: [['Lived', 'About 210 million years ago'], ['Length', 'Up to 10 metres'], ['Ate', 'Plants'], ['Found in', 'Germany, Switzerland']],
        story: 'One of the first really big plant-eaters. Unlike the giants that came later, it walked on two legs.',
        wow: 'So many have been found in Germany that it has a nickname: the Swabian dragon.',
      },
    ],
  },
  jurassic: {
    name: 'Jurassic',
    span: '201 to 145 million years ago',
    story:
      'Pangaea is splitting apart and seas flow in between. The air is warm and damp, and forests of conifers, ferns and cycads feed the biggest plant-eaters so far.',
    sky: ['#cfe8d5', '#79b98a', '#3f7d57'],
    dinos: [
      {
        name: 'Stegosaurus', meaning: '“Roof lizard”', art: BODY.stegosaur('#7c9c54', '#c06a2c'),
        facts: [['Lived', '150 million years ago'], ['Length', 'Up to 9 metres'], ['Ate', 'Low plants'], ['Found in', 'United States, Portugal']],
        story: 'The plates on its back were too thin to be good armour. They may have been for showing off, or for warming up and cooling down.',
        wow: 'Its brain was tiny for such a big body, but the spikes on its tail were as long as your arm.',
      },
      {
        name: 'Brachiosaurus', meaning: '“Arm lizard”', art: BODY.sauropod('#6f8fb0', '#45617f'),
        facts: [['Lived', '154 to 150 million years ago'], ['Length', 'About 22 metres'], ['Ate', 'Leaves from tall trees'], ['Found in', 'United States']],
        story: 'Its front legs were longer than its back legs, so its body sloped upward like a giraffe’s.',
        wow: 'It could have looked in through a window on the third floor.',
      },
      {
        name: 'Allosaurus', meaning: '“Different lizard”', art: BODY.theropod('#b0553a', '#77301c'),
        facts: [['Lived', '155 to 145 million years ago'], ['Length', 'About 9 metres'], ['Ate', 'Other dinosaurs'], ['Found in', 'United States, Portugal']],
        story: 'The top hunter of its time in North America, with a small crest above each eye.',
        wow: 'One skeleton, nicknamed Big Al, shows many injuries that had healed. It was a tough life!',
      },
      {
        name: 'Archaeopteryx', meaning: '“Ancient wing”', art: BODY.bird('#51607a', '#2c374c'),
        facts: [['Lived', '150 million years ago'], ['Size', 'Like a raven'], ['Ate', 'Insects and small animals'], ['Found in', 'Germany']],
        story: 'It had feathers and wings like a bird, but teeth, claws and a long bony tail like other dinosaurs.',
        wow: 'Its feathers left prints in the stone so fine that you can see every line.',
      },
    ],
  },
  cretaceous: {
    name: 'Cretaceous',
    span: '145 to 66 million years ago',
    story:
      'The continents drift toward the places they are in now, and the first flowers bloom. It ends when a huge asteroid hits what is now Mexico. Most dinosaurs die out, but one group is still with us: birds.',
    sky: ['#cfe1f5', '#8fb2a0', '#4f7d74'],
    dinos: [
      {
        name: 'Tyrannosaurus', meaning: '“Tyrant lizard”', art: BODY.theropod('#8a6a3c', '#5a4220'),
        facts: [['Lived', '68 to 66 million years ago'], ['Length', 'Up to 12 metres'], ['Ate', 'Other dinosaurs'], ['Found in', 'United States, Canada']],
        story: 'It had one of the strongest bites of any land animal ever, and an excellent sense of smell.',
        wow: 'Its biggest teeth were about 30 centimetres long, counting the root. Measure that with a ruler!',
      },
      {
        name: 'Triceratops', meaning: '“Three-horned face”', art: BODY.ceratopsian('#a87b4f', '#74502c'),
        facts: [['Lived', '68 to 66 million years ago'], ['Length', 'About 9 metres'], ['Ate', 'Tough, low plants'], ['Found in', 'United States, Canada']],
        story: 'Two long horns, one short one and a wide bony frill. Healed scratches show that they wrestled each other.',
        wow: 'Its mouth held hundreds of teeth, stacked up and ready to replace the worn ones.',
      },
      {
        name: 'Velociraptor', meaning: '“Swift thief”', art: BODY.theropod('#a5834a', '#6d4a8a'),
        facts: [['Lived', '75 to 71 million years ago'], ['Length', 'About 2 metres'], ['Ate', 'Small animals'], ['Found in', 'Mongolia, China']],
        story: 'Smaller than in the movies: only about as tall as a turkey. A curved claw on each foot helped it hold its prey.',
        wow: 'Little bumps on its arm bones show where feathers were attached.',
      },
      {
        name: 'Spinosaurus', meaning: '“Spine lizard”', art: BODY.theropod('#5e8a86', '#345b58', SAIL),
        facts: [['Lived', 'About 95 million years ago'], ['Length', 'About 14 metres'], ['Ate', 'Mostly fish'], ['Found in', 'Egypt, Morocco']],
        story: 'A giant with jaws like a crocodile’s and a sail taller than a grown-up. Scientists still discuss how well it could swim.',
        wow: 'The first skeleton was destroyed in a war in 1944. New bones were found many years later.',
      },
      {
        name: 'Ankylosaurus', meaning: '“Fused lizard”', art: BODY.ankylosaur('#8b8f5c', '#5d5a34'),
        facts: [['Lived', '68 to 66 million years ago'], ['Length', 'About 7 metres'], ['Ate', 'Low plants'], ['Found in', 'United States, Canada']],
        story: 'Its back was covered in bony plates, and its tail ended in a heavy club.',
        wow: 'Its relatives even had bony eyelids.',
      },
    ],
  },
};

function scene([sky, far, near]) {
  const fern = (x, y, size) =>
    `<path d="M${x} ${y}v-${size}M${x} ${y - size}q-${size / 2}-4-${size / 1.4} ${size / 3}M${x} ${y - size}q${size / 2}-4 ${size / 1.4} ${size / 3}M${x} ${y - size}q-${size / 3}-${size / 3}-${size / 1.6}-2M${x} ${y - size}q${size / 3}-${size / 3} ${size / 1.6}-2" fill="none" stroke="${near}" stroke-width="5" stroke-linecap="round"/>`;
  return drawing(
    `<rect width="900" height="150" fill="${sky}"/><circle cx="740" cy="42" r="24" fill="#fff4cf"/>` +
      `<path d="M0 120l130-64 70 30 90-58 40 10 120 74v30H0z" fill="${far}"/><path d="M360 140q160-90 300-46t240-16v72H360z" fill="${far}"/>` +
      `${fern(90, 140, 60)}${fern(560, 138, 74)}${fern(820, 142, 52)}${fern(380, 142, 44)}<path d="M0 134q220-22 450-4t450-6v26H0z" fill="${near}"/>`,
    '0 0 900 150',
  );
}

const tabs = Object.entries(PERIODS).map(([key, { name, span }]) =>
  el(
    'button',
    { type: 'button', class: 'period-tab', 'data-period': key, onclick: () => showPeriod(key) },
    el('strong', {}, name),
    span,
  ),
);

function showPeriod(key) {
  const { story, sky, dinos } = PERIODS[key];
  pressOnly(tabs, tabs.find((tab) => tab.dataset.period === key));
  byId('period').replaceChildren(
    el('div', { class: 'scene' }, scene(sky)),
    el('p', {}, story),
    el(
      'div',
      { class: 'herd' },
      ...dinos.map((dino) =>
        el(
          'button',
          {
            type: 'button',
            class: 'dino',
            onclick: () => openDialog(`Specimen from the ${PERIODS[key].name}`, specimenCard({ ...dino, term: dino.name })),
          },
          drawing(dino.art, '0 0 160 100'),
          dino.name,
        ),
      ),
    ),
  );
}

// --- Skeleton ------------------------------------------------------------------------

const ribs = Array.from({ length: 9 }, (_, i) => {
  const x = 296 + i * 17;
  const depth = 62 + Math.sin((i / 8) * Math.PI) * 30;
  return `<path d="M${x} ${132 - i * 2}q-${16 - i} ${depth / 2} ${6 + i} ${depth}"/>`;
}).join('');
const spine = Array.from({ length: 30 }, (_, i) => {
  const t = i / 29;
  const x = 24 + t * 446;
  const y = 170 - Math.sin(t * 1.9) * 44 - (t > 0.86 ? (t - 0.86) * 190 : 0);
  const size = 4 + Math.sin(Math.min(1, t * 1.5) * 1.57) * 7;
  return `<rect x="${(x - size / 1.6).toFixed(1)}" y="${(y - size).toFixed(1)}" width="${(size * 1.3).toFixed(1)}" height="${(size * 1.9).toFixed(1)}" rx="3"/>`;
}).join('');

const SKELETON =
  `<path d="M0 372h640" stroke="#6b5138" stroke-width="8"/><g fill="none" stroke="#e9dcc0" stroke-width="7" stroke-linecap="round">${ribs}</g>` +
  // Far leg, then hips, then near leg.
  '<g fill="none" stroke="#bfae8c" stroke-linecap="round" stroke-linejoin="round"><path d="M262 158l52 66-34 62" stroke-width="17"/><path d="M280 286l22 70h34" stroke-width="12"/></g>' +
  `<g fill="#f6ecd6">${spine}</g>` +
  '<path d="M214 128q32-22 66 0 10 18-12 26l-8 44-14-2 2-40q-34-4-34-28z" fill="#f6ecd6" stroke="#3a2a1c" stroke-width="2.5"/>' +
  '<g fill="none" stroke="#f6ecd6" stroke-linecap="round" stroke-linejoin="round"><path d="M246 160l24 72-58 52" stroke-width="20"/><path d="M212 284l14 72" stroke-width="14"/><path d="M226 358h44M226 358l34-12M226 358l-20 4" stroke-width="9"/></g>' +
  '<g fill="none" stroke="#f6ecd6" stroke-linecap="round" stroke-linejoin="round"><path d="M430 148l-2 34 20 16" stroke-width="10"/><path d="M448 198l10 14M448 198l16 6" stroke-width="6"/></g>' +
  '<path d="M452 88q6-42 58-48 52-2 92 26 20 14 12 32-34 12-84 10-20 14-52 8-22-6-26-28z" fill="#f6ecd6" stroke="#3a2a1c" stroke-width="2.5"/>' +
  '<path d="M464 112q24 26 72 30 40 2 66-14l-6-12q-30 8-62 4-34-2-56-22z" fill="#e9dcc0" stroke="#3a2a1c" stroke-width="2.5"/>' +
  '<ellipse cx="506" cy="70" rx="14" ry="17" fill="#3a2a1c"/><ellipse cx="552" cy="76" rx="16" ry="12" fill="#3a2a1c"/><ellipse cx="594" cy="78" rx="7" ry="5" fill="#3a2a1c"/><ellipse cx="478" cy="82" rx="7" ry="13" fill="#3a2a1c"/>' +
  '<path d="M524 107l5 17 6-17 5 19 6-19 5 18 6-18 5 17 6-18 5 15 6-16 5 13 5-14" fill="#fffaf0" stroke="#3a2a1c" stroke-width="1.5" stroke-linejoin="round"/>';

const HOTSPOTS = [
  { at: [506, 70], name: 'Eye sockets', text: 'Its eyes faced forward, like yours. Two eyes looking the same way help an animal judge how far off things are.' },
  { at: [560, 112], name: 'Teeth', text: 'Thick and strong, more like bananas than knives. They could crush bone. When one broke, a new one grew in.' },
  { at: [456, 206], name: 'Little arms', text: 'Each arm was only about one metre long, with two fingers. They were strong for their size, but nobody is sure what they were for.' },
  { at: [352, 180], name: 'Ribs', text: 'The ribs guarded its heart and lungs. Tyrannosaurus also had air sacs, as birds do, which made it lighter.' },
  { at: [246, 140], name: 'Hips', text: 'Two legs carried everything, so the hips had to be huge. The strongest muscles were joined on here.' },
  { at: [232, 352], name: 'Feet', text: 'It walked on its toes. Its three big toes pointed forward, just like those of a chicken.' },
  { at: [90, 142], name: 'Tail', text: 'About 40 bones long and heavy. It stuck out straight behind to balance the enormous head.' },
];

function buildSkeleton() {
  const svg = drawing(SKELETON, '0 0 640 392');
  svg.removeAttribute('aria-hidden');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', 'Skeleton of a Tyrannosaurus');
  const dots = HOTSPOTS.map((spot) => {
    const choose = () => {
      for (const dot of dots) dot.classList.toggle('is-chosen', dot === node);
      byId('bone-card').replaceChildren(el('h3', {}, spot.name), el('p', {}, spot.text));
    };
    const [cx, cy] = spot.at;
    const node = el(
      'g',
      {
        class: 'hotspot',
        role: 'button',
        tabindex: '0',
        'aria-label': spot.name,
        onclick: choose,
        onkeydown: (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          choose();
        },
      },
      el('circle', { class: 'hit', cx, cy, r: 30 }),
      el('circle', { class: 'dot', cx, cy, r: 11 }),
    );
    return node;
  });
  svg.append(...dots);
  byId('skeleton').append(svg);
  dots[0].dispatchEvent(new MouseEvent('click'));
}

// --- Dig site ------------------------------------------------------------------------

const QUESTIONS = [
  { ask: 'Which dinosaurs came first?', choices: ['Cretaceous ones', 'Triassic ones', 'Jurassic ones'], answer: 'Triassic ones', because: 'The Triassic came before the Jurassic and the Cretaceous.' },
  { ask: 'Which animals living today are dinosaurs?', choices: ['Birds', 'Lizards', 'Crocodiles'], answer: 'Birds', because: 'Birds are the one group of dinosaurs that did not die out.' },
  { ask: 'What was all the land called when it was joined together?', choices: ['Atlantis', 'Pangaea', 'Antarctica'], answer: 'Pangaea', because: 'The name comes from Greek words for “all the Earth”.' },
  { ask: 'What did Brachiosaurus eat?', choices: ['Fish', 'Other dinosaurs', 'Leaves'], answer: 'Leaves', because: 'Its long neck reached the tops of tall trees.' },
  { ask: 'How do we know that Velociraptor had feathers?', choices: ['Bumps on its bones', 'Old photographs', 'Cave paintings'], answer: 'Bumps on its bones', because: 'Birds have the same bumps where big feathers are attached.' },
  { ask: 'What is a person who studies fossils called?', choices: ['An astronomer', 'A palaeontologist', 'A geographer'], answer: 'A palaeontologist', because: 'And now you have dug one up yourself: it is a Triceratops!' },
];

const FOSSIL =
  '<rect width="360" height="240" fill="#b98445"/><path d="M0 60q90 20 180 0t180 6M0 150q100-20 190 4t170-8" fill="none" stroke="#a87338" stroke-width="6"/>' +
  '<g transform="translate(20 20) scale(2)" ><g fill="#fffaf0" stroke="#7a4a22" stroke-width="1.5" stroke-linejoin="round"><path d="M44 18Q70 2 92 16l10 34-10 24-34 10-20-22q-6-26 6-44z"/><path d="M60 40q34-14 58 8l28 22-6 14-26 4q-34 4-48-12-10-18-6-36z"/><path d="M78 40L108 4l-12 42zM92 44l44-24-28 32zM126 58l14-16v24z"/></g><ellipse cx="88" cy="58" rx="8" ry="6" fill="#7a4a22"/><ellipse cx="126" cy="72" rx="5" ry="3" fill="#7a4a22"/><path d="M106 84l10-6 12 6" fill="none" stroke="#7a4a22" stroke-width="2"/></g>';

function buildPit() {
  const svg = drawing(FOSSIL, '0 0 360 240', 'A sandy pit with a fossil inside');
  const sand = Array.from({ length: QUESTIONS.length }, (_, i) =>
    el('rect', { class: 'sand', x: (i % 3) * 120, y: Math.floor(i / 3) * 120, width: 121, height: 121, fill: i % 2 ? '#e3bd7c' : '#dcb26c' }),
  );
  svg.append(...sand);
  byId('pit').append(svg);
  quiz(byId('quiz'), QUESTIONS, {
    finished: 'You uncovered a Triceratops skull! Real palaeontologists use soft brushes too.',
    onCorrect: (index) => {
      if (index < 0) for (const tile of sand) tile.classList.remove('is-brushed');
      else sand[index].classList.add('is-brushed');
    },
  });
}

byId('timeline').append(...tabs);
showPeriod('triassic');
buildSkeleton();
buildPit();
void startExplore({ slug: 'pocket-museum-dinosaurs', title: 'Dino Bone Hall' });
