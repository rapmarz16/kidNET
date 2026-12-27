/** Original drawings on a 160 × 100 stage. `x` is a percentage of the zone's width, `y` of its height. */
export const ZONES = [
  {
    id: 'sunlight', name: 'Sunlight Zone', top: 0, bottom: 200,
    sign: 'Bright and busy. Plants and seaweed can only grow where there is sunlight, so most sea life lives up here.',
    creatures: [
      {
        name: 'Clownfish', depth: 'Down to 15 m', x: 22, y: 34, term: 'clownfish',
        art: '<path d="M30 50q40-36 88 0-48 36-88 0z" fill="#f2802e" stroke="#7a3408" stroke-width="2.5"/><path d="M34 50L8 32q8 18 0 36z" fill="#f2802e" stroke="#7a3408" stroke-width="2.5" stroke-linejoin="round"/><path d="M58 33q-6 17 0 34l9 3q-6-20 0-40zM88 30q-6 20 0 41l10-6q-5-15 0-30z" fill="#fff"/><path d="M66 30q14-14 28-1" fill="#f2802e" stroke="#7a3408" stroke-width="2.5"/><circle cx="107" cy="47" r="3.5" fill="#1d1208"/>',
        facts: [['Length', 'About 10 cm'], ['Eats', 'Tiny animals and algae']],
        story: 'It lives among the stinging arms of a sea anemone. A coat of slime protects it from the stings.',
        wow: 'All clownfish hatch as males. The biggest one in a group becomes the female.',
      },
      {
        name: 'Green sea turtle', depth: 'Mostly above 50 m', x: 55, y: 48, term: 'green sea turtle',
        art: '<path d="M98 34q18-22 38-24-4 20-24 34zM54 62Q38 84 20 86q4-18 20-30z" fill="#5d9c6c" stroke="#1f4a2c" stroke-width="2.5"/><ellipse cx="78" cy="52" rx="42" ry="27" fill="#6b7a3a" stroke="#2c3814" stroke-width="3"/><path d="M60 34l18 10 20-8M78 44v18M56 66l22-4 22 8M42 50l14 2M102 52h14" stroke="#2c3814" stroke-width="2.5" fill="none"/><path d="M118 48q22-12 30 2 0 14-28 12z" fill="#5d9c6c" stroke="#1f4a2c" stroke-width="2.5"/><circle cx="138" cy="49" r="2.8" fill="#12240f"/>',
        facts: [['Length', 'Up to 1.2 m'], ['Eats', 'Sea grass and seaweed']],
        story: 'Females swim enormous distances to lay their eggs on the same beach where they hatched.',
        wow: 'The beach’s temperature decides whether an egg becomes a girl or a boy.',
      },
      {
        name: 'Bottlenose dolphin', depth: 'Mostly above 50 m', x: 80, y: 26, term: 'bottlenose dolphin',
        art: '<path d="M8 70q8-10 20-12 28-30 72-26 20 2 30 14l20 6q2 6-6 8l-18 2q-26 16-60 10-18-4-34-8-6 10-18 12 0-6-6-6z" fill="#7f9fb5" stroke="#33506a" stroke-width="2.5" stroke-linejoin="round"/><path d="M66 37q0-18-16-24 26-2 34 20zM84 68l-8 22 20-20z" fill="#5d7f98" stroke="#33506a" stroke-width="2.5" stroke-linejoin="round"/><path d="M70 72q30 4 56-10" stroke="#dfeaf0" stroke-width="5" fill="none"/><circle cx="122" cy="47" r="2.8" fill="#12202c"/>',
        facts: [['Length', '2 to 4 m'], ['Eats', 'Fish and squid']],
        story: 'It breathes air like you do. It finds fish by clicking and listening for the echo.',
        wow: 'Each dolphin has its own whistle, which works a bit like a name.',
      },
      {
        name: 'Moon jelly', depth: 'Near the surface', x: 38, y: 70, term: 'moon jellyfish',
        art: '<path d="M42 48q0-36 38-36t38 36q-38 12-76 0z" fill="#f4e6fb" stroke="#8d6aa8" stroke-width="2.5" opacity=".92"/><g fill="none" stroke="#c78fd6" stroke-width="4"><circle cx="70" cy="32" r="7"/><circle cx="90" cy="32" r="7"/></g><path d="M52 52q-6 18 2 36M66 54q6 18-2 38M82 54q-6 20 4 40M96 53q8 18-2 36M108 51q4 16 0 28" stroke="#f4e6fb" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
        facts: [['Width', 'Up to 40 cm'], ['Eats', 'Plankton']],
        story: 'It has no brain, no heart and no bones, and it is about 95% water.',
        wow: 'Jellies were drifting in the sea long before the first dinosaur.',
      },
    ],
  },
  {
    id: 'twilight', name: 'Twilight Zone', top: 200, bottom: 1000,
    sign: 'Only a dim blue glow gets this far. Many animals hide here by day and swim up to feed at night.',
    creatures: [
      {
        name: 'Lanternfish', depth: '300 to 1,200 m by day', x: 24, y: 40, term: 'lanternfish',
        art: '<path d="M26 50q42-34 100-2-50 36-100 2z" fill="#6f8fb8" stroke="#1c324f" stroke-width="2.5"/><path d="M30 50L8 34v32z" fill="#6f8fb8" stroke="#1c324f" stroke-width="2.5" stroke-linejoin="round"/><circle cx="110" cy="44" r="9" fill="#fff" stroke="#1c324f" stroke-width="2"/><circle cx="111" cy="44" r="5" fill="#0c1826"/><g fill="#d6fbff"><circle cx="50" cy="60" r="3.5"/><circle cx="62" cy="64" r="3.5"/><circle cx="75" cy="66" r="3.5"/><circle cx="88" cy="64" r="3.5"/><circle cx="100" cy="60" r="3.5"/></g>',
        facts: [['Length', '2 to 15 cm'], ['Eats', 'Plankton']],
        story: 'Rows of tiny lights on its belly hide its shadow from hunters below.',
        wow: 'There are so many that their nightly swim upward looks like a rising sea floor on sonar.',
      },
      {
        name: 'Giant squid', depth: '300 to 1,000 m', x: 66, y: 30, term: 'giant squid',
        art: '<path d="M6 40q16-20 30-14l50 8q14 8 14 16t-14 16l-50 8Q22 80 6 60l14-10z" fill="#c4553d" stroke="#5e1d10" stroke-width="2.5" stroke-linejoin="round"/><circle cx="92" cy="50" r="9" fill="#fff" stroke="#5e1d10" stroke-width="2"/><circle cx="93" cy="50" r="5" fill="#1d0b06"/><path d="M99 42q24-22 52-14M100 46q26-12 48-2M101 50q24 2 40 8M100 55q22 10 48 12M98 59q20 22 54 22" stroke="#c4553d" stroke-width="5" fill="none" stroke-linecap="round"/>',
        facts: [['Length', 'Up to about 12 m'], ['Eats', 'Fish and other squid']],
        story: 'For centuries it was only known from sailors’ tales and bodies washed ashore. It was first filmed alive in the deep in 2012.',
        wow: 'Its eyes are about as big as footballs.',
      },
      {
        name: 'Vampire squid', depth: '600 to 1,200 m', x: 40, y: 68, term: 'vampire squid',
        art: '<path d="M54 34q0-24 26-24t26 24l16 24-14 0-4 26-12-16-12 22-12-22-12 16-4-26H38z" fill="#7a2434" stroke="#350c15" stroke-width="2.5" stroke-linejoin="round"/><path d="M56 20q-18-8-20 6 10 6 20 4zM104 20q18-8 20 6-10 6-20 4z" fill="#a23a4c" stroke="#350c15" stroke-width="2.5"/><circle cx="70" cy="38" r="7" fill="#9fd8f5"/><circle cx="90" cy="38" r="7" fill="#9fd8f5"/><circle cx="70" cy="38" r="3" fill="#0c1826"/><circle cx="90" cy="38" r="3" fill="#0c1826"/>',
        facts: [['Length', 'About 30 cm'], ['Eats', 'Drifting scraps']],
        story: 'It sounds scary, but it never bites anyone. It catches falling crumbs of food with two long, sticky threads.',
        wow: 'When frightened, it turns itself inside out like an umbrella.',
      },
    ],
  },
  {
    id: 'midnight', name: 'Midnight Zone', top: 1000, bottom: 4000,
    sign: 'No sunlight at all. The only lights are made by living things. Food drifts down slowly from above, like snow.',
    place: 'The wreck of the Titanic lies at about 3,800 m.',
    creatures: [
      {
        name: 'Anglerfish', depth: '1,000 to 4,000 m', x: 26, y: 36, term: 'anglerfish',
        art: '<path d="M30 56q6-40 58-34 40 4 42 30-4 38-52 36-42-2-48-32z" fill="#5a4a78" stroke="#1c142c" stroke-width="2.5"/><path d="M32 54L8 38l6 18-6 20z" fill="#5a4a78" stroke="#1c142c" stroke-width="2.5" stroke-linejoin="round"/><path d="M92 58q22-10 38-6-4 26-40 26z" fill="#1c142c"/><path d="M96 58l4 9 5-11 5 11 5-13 5 12 6-14M94 77l5-8 6 8 5-9 6 7 4-9" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M92 24q14-22 38-10" fill="none" stroke="#5a4a78" stroke-width="4"/><circle cx="134" cy="16" r="16" fill="#fff4b0" opacity=".3"/><circle cx="134" cy="16" r="8" fill="#fff4b0"/><circle cx="106" cy="40" r="4" fill="#fff"/><circle cx="107" cy="40" r="2" fill="#000"/>',
        facts: [['Length', 'Females up to about 18 cm'], ['Eats', 'Anything that comes close']],
        story: 'This is a humpback anglerfish. The female dangles a glowing lure in front of her mouth and waits.',
        wow: 'The light is made by tiny bacteria that live inside the lure.',
      },
      {
        name: 'Sperm whale', depth: 'Dives below 1,000 m', x: 70, y: 28, term: 'sperm whale',
        art: '<path d="M4 34q4 16 18 18 30-26 74-28 44-2 52 14 4 26-6 32-40 10-78 2-30-6-44-14-14 6-22 0 8-8 6-24z" fill="#6d7b88" stroke="#26313b" stroke-width="2.5" stroke-linejoin="round"/><path d="M98 72q22 6 46 0l-4 7q-24 6-42-7z" fill="#aab6bf" stroke="#26313b" stroke-width="2"/><path d="M80 70l-6 18 18-14z" fill="#55626e" stroke="#26313b" stroke-width="2"/><circle cx="98" cy="60" r="2.5" fill="#0d1216"/><path d="M112 32v28M122 31v24M132 32v18" stroke="#55626e" stroke-width="2"/>',
        facts: [['Length', 'Up to 18 m'], ['Eats', 'Mostly squid']],
        story: 'It visits from the surface, holds its breath for about an hour and hunts squid in the dark using clicks.',
        wow: 'It has the largest brain of any animal on Earth.',
      },
      {
        name: 'Gulper eel', depth: '500 to 3,000 m', x: 40, y: 66, term: 'gulper eel',
        art: '<path d="M152 74q-20 16-40-4t-40 0-34-10" fill="none" stroke="#3a3f55" stroke-width="7" stroke-linecap="round"/><path d="M46 44Q8 22 4 34q-2 30 22 42 22 6 30-14z" fill="#3a3f55" stroke="#0e111c" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 38q20 4 36 12-8 18-20 16Q10 58 8 38z" fill="#8c4a5c"/><circle cx="26" cy="34" r="2.5" fill="#fff"/><circle cx="153" cy="73" r="5" fill="#ff9fc0"/>',
        facts: [['Length', 'About 75 cm'], ['Eats', 'Small shrimp-like animals']],
        story: 'It is nearly all mouth. Its loose jaws open like a net to scoop up food along with the water.',
        wow: 'The tip of its long tail glows pink.',
      },
    ],
  },
  {
    id: 'abyss', name: 'Abyss', top: 4000, bottom: 6000,
    sign: 'A cold, quiet plain of soft mud. Animals here move slowly and save their energy.',
    creatures: [
      {
        name: 'Dumbo octopus', depth: '1,000 to 7,000 m', x: 27, y: 42, term: 'dumbo octopus',
        art: '<path d="M46 44q0-32 34-32t34 32q18 22 8 38-10 6-14-8-4 16-16 14-6-2-6-12-2 14-12 12-8-2-6-14-8 14-18 8-14-14-4-38z" fill="#f0a878" stroke="#8a4a22" stroke-width="2.5" stroke-linejoin="round"/><path d="M50 30Q22 6 16 24q2 18 32 18zM110 30q28-24 34-6-2 18-32 18z" fill="#f7c4a0" stroke="#8a4a22" stroke-width="2.5"/><circle cx="68" cy="42" r="5" fill="#1d1208"/><circle cx="92" cy="42" r="5" fill="#1d1208"/>',
        facts: [['Length', 'About 20 to 30 cm'], ['Eats', 'Worms and small shellfish']],
        story: 'It flaps the two fins on its head to hover above the sea floor.',
        wow: 'It is the deepest-living octopus we know.',
      },
      {
        name: 'Sea pig', depth: '1,200 to 5,000 m', x: 68, y: 58, term: 'sea cucumber',
        art: '<ellipse cx="78" cy="50" rx="52" ry="24" fill="#f3b7c4" stroke="#9c4f63" stroke-width="2.5"/><path d="M50 28q-8-18-22-18M72 26q0-14-10-20M98 28q8-14 2-20" stroke="#f3b7c4" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M42 68v20M58 72v20M76 74v18M94 72v20M112 66v20" stroke="#f3b7c4" stroke-width="9" stroke-linecap="round"/><path d="M124 58q14-2 18 6M124 64q8 4 10 12" stroke="#d98a9c" stroke-width="4" fill="none" stroke-linecap="round"/>',
        facts: [['Length', 'Up to 15 cm'], ['Eats', 'Scraps in the mud']],
        story: 'It is not a pig but a kind of sea cucumber. It walks on puffy tube feet, pumped up with water.',
        wow: 'Hundreds may gather around one good meal, all facing the same way.',
      },
    ],
  },
  {
    id: 'hadal', name: 'Hadal Trench', top: 6000, bottom: 10935,
    sign: 'Long, narrow canyons in the sea floor. The deepest is the Mariana Trench in the Pacific Ocean.',
    place: 'You made it! Challenger Deep, about 10,935 m. Mount Everest would fit inside with 2 km to spare.',
    creatures: [
      {
        name: 'Mariana snailfish', depth: '6,000 to 8,000 m', x: 30, y: 34, term: 'snailfish',
        art: '<path d="M8 52q40-10 62-18 40-12 66 8 12 14-4 26-30 14-62 0-30-10-62-10z" fill="#f6d9e0" stroke="#a5788a" stroke-width="2.5" stroke-linejoin="round"/><path d="M60 38q22-14 40-10M56 62q12 10 30 12" stroke="#a5788a" stroke-width="2.5" fill="none"/><path d="M96 66q-6 14-20 14 4-12 10-16z" fill="#fbeaf0" stroke="#a5788a" stroke-width="2"/><circle cx="122" cy="46" r="3" fill="#1d1208"/><path d="M126 58q6 0 10-4" stroke="#a5788a" stroke-width="2.5" fill="none"/>',
        facts: [['Length', 'Up to about 29 cm'], ['Eats', 'Small shrimp-like animals']],
        story: 'This soft, see-through fish is the top hunter in its trench. It has no scales, and its bones are thin and bendy.',
        wow: 'A relative was filmed at 8,336 m, deeper than any other fish so far.',
      },
      {
        name: 'Giant amphipod', depth: 'Down to the trench floor', x: 68, y: 50, term: 'amphipod',
        art: '<path d="M22 66q-2-40 48-46 50-2 66 26-4 10-16 8-10-14-30-12-32 0-44 32-14 8-24-8z" fill="#f4e4c4" stroke="#8a6a34" stroke-width="2.5" stroke-linejoin="round"/><path d="M44 32l10 18M62 23l6 20M82 20l2 20M102 24l-4 18M120 34l-10 12" stroke="#8a6a34" stroke-width="2.5"/><path d="M60 46l-6 24M74 42l-2 28M88 42l4 28M102 46l10 22M134 44q12-6 20-18M136 48q12 0 18-4" stroke="#8a6a34" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="126" cy="42" r="3" fill="#7a1f1f"/>',
        facts: [['Length', 'Some up to 30 cm'], ['Eats', 'Whatever sinks down']],
        story: 'A cousin of the little sandhoppers on the beach. It smells food from far away and arrives in a crowd.',
        wow: 'One kind that lives in Challenger Deep coats its body in a layer of aluminium gel.',
      },
    ],
  },
];

export const SUBMARINE =
  '<ellipse cx="82" cy="58" rx="58" ry="30" fill="#f2a93b" stroke="#7a4508" stroke-width="3"/><rect x="64" y="16" width="34" height="18" rx="6" fill="#d9822b" stroke="#7a4508" stroke-width="3"/><path d="M80 16V4h14" fill="none" stroke="#7a4508" stroke-width="5" stroke-linecap="round"/><circle cx="104" cy="55" r="16" fill="#dff3f8" stroke="#7a4508" stroke-width="4"/><circle cx="62" cy="55" r="9" fill="#dff3f8" stroke="#7a4508" stroke-width="3"/><path d="M26 48L8 34v48l18-14z" fill="#d9822b" stroke="#7a4508" stroke-width="3" stroke-linejoin="round"/><circle cx="104" cy="54" r="7" fill="#e8b48c"/><path d="M97 52a7 7 0 0 1 14 0z" fill="#5a3410"/><circle cx="102" cy="55" r="1.3" fill="#1d1208"/><circle cx="107" cy="55" r="1.3" fill="#1d1208"/>';
