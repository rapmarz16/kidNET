import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, aqua, coral, near } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

const gates = {
  AND: (a, b) => a & b,
  OR: (a, b) => a | b,
  NOT: (a) => 1 - a,
  XOR: (a, b) => a ^ b,
  NAND: (a, b) => 1 - (a & b),
};
// Inputs are ordered most significant bit first. Outputs are checked for every row.
const puzzles = [
  ['Turn the LED on only when both inputs are on', 2, (a, b) => [a & b], 'Connect A and B to AND.'],
  ['Light up for either or both inputs', 2, (a, b) => [a | b], 'Use OR.'],
  ['Invert switch A', 1, (a) => [1 - a], 'NOT needs only one wire.'],
  ['Detect different bits', 2, (a, b) => [a ^ b], 'Use XOR.'],
  ['Turn off only when both inputs are on', 2, (a, b) => [1 - (a & b)], 'Try NAND.'],
  ['Light up only when both switches are off', 2, (a, b) => [1 - (a | b)], 'Feed OR into NOT.'],
  ['Detect matching bits', 2, (a, b) => [+(a === b)], 'Invert the output of XOR.'],
  ['Light up if A and B agree, or C is on', 3, (a, b, c) => [+(a === b) | c], 'Invert XOR, then OR with C.'],
  ['Half-adder • Y is sum, Z is carry', 2, (a, b) => [a ^ b, a & b], 'Connect XOR to Y and AND to Z.'],
  [
    'Two-bit comparator • Y is 1 when AB equals CD',
    4,
    (a, b, c, d) => [+(a === c && b === d)],
    'XOR A with C and B with D. OR the differences, then invert.',
  ],
];
let inputs, nodes, outputs, selected, results, source, kind, destination;
const name = (i) => (i < inputs.length ? 'ABCD'[i] : 'G' + (i - inputs.length + 1));
const position = (i) =>
  i < inputs.length
    ? [69, 91 + i * 92]
    : [239 + Math.floor((i - inputs.length) / 4) * 179, 88 + ((i - inputs.length) % 4) * 94];
function evaluate(bits) {
  const v = bits.slice();
  for (const { op, a, b } of nodes) v.push(gates[op](v[a], v[b]));
  return v;
}
function table(u) {
  const n = inputs.length;
  results = Array.from({ length: 2 ** n }, (_, j) => {
    const bits = inputs.map((_, i) => (j >> (n - i - 1)) & 1),
      values = evaluate(bits);
    const actual = outputs.map((i) => values[i]),
      target = u.free ? actual : puzzles[u.level][2](...bits);
    return { bits, actual, target, ok: actual.join('') === target.join('') };
  });
}
function choose(u, i) {
  selected = i;
  source.selectedIndex = i;
  u.say(name(i) + ' ready. Tap a later gate’s input or an LED.');
}
function connect(u, j, port) {
  if (j === -1) outputs[port] = selected;
  else {
    if (selected >= inputs.length + j)
      return u.say('Choose a switch or an earlier gate to keep the signal moving forward.');
    nodes[j][port ? 'b' : 'a'] = selected;
  }
  table(u);
  tone(540, 0.12);
  u.say('Wire connected. Try the switches or run all rows.');
}
function ports() {
  destination.replaceChildren(new Option('Connect to…'));
  nodes.forEach(({ op }, j) => {
    const label = name(inputs.length + j);
    destination.add(new Option(label + ' upper pin', j + 'a'));
    if (op !== 'NOT') destination.add(new Option(label + ' lower pin', j + 'b'));
  });
}
function add(u) {
  if (nodes.length === 8) return u.say('Eight gates fit here. Undo the last one to make room.');
  const op = kind.value;
  nodes.push({ op, a: selected, b: inputs.length > 1 ? 1 : 0 });
  const i = inputs.length + nodes.length - 1;
  source.add(new Option(name(i)));
  choose(u, i);
  table(u);
  ports();
}
function test(u) {
  table(u);
  if (u.free) return u.say('The table shows your circuit for every input.');
  const row = results.find((r) => !r.ok);
  if (row) {
    inputs = row.bits.slice();
    u.say(
      'For ' +
        inputs.join('') +
        ' aim for ' +
        row.target.join('') +
        '. You have ' +
        row.actual.join('') +
        '.',
    );
  } else u.win('All ' + results.length + ' input rows match!');
}
academy({
  count: puzzles.length,
  start(u) {
    const [title, n, , hint] = puzzles[u.level];
    inputs = Array(u.free ? 4 : n).fill(0);
    nodes = [];
    outputs = u.free || u.level === 8 ? [0, 0] : [0];
    selected = 0;
    u.task(
      u.free ? 'Build a logic network' : title,
      [
        'New gates start with the selected wire and B if available.',
        'Select a source. Tap the pin on the left of a later gate or an LED.',
        hint,
      ],
      'Add a gate, then tap Y to wire its output. Tap switches to toggle.',
    );
    if (matchMedia('(max-width: 650px)').matches) {
      inputs.forEach((_, i) =>
        u.button('Flip ' + name(i), () => {
          inputs[i] ^= 1;
          choose(u, i);
        }),
      );
    }
    source = u.select(
      'Wire source',
      inputs.map((_, i) => name(i)),
      (i) => choose(u, i),
    );
    kind = u.select('Gate', Object.keys(gates), () => {});
    u.button('+ Gate', () => add(u));
    destination = u.select('Destination pin', ['Connect to…'], (i, v) => {
      if (i) connect(u, parseInt(v), v.endsWith('b') ? 1 : 0);
      destination.selectedIndex = 0;
    });
    u.button('Undo gate', () => {
      if (!nodes.length) return;
      nodes.pop();
      source.remove(source.length - 1);
      choose(u, 0);
      outputs = outputs.map((i) => (i >= source.length ? 0 : i));
      table(u);
      ports();
    });
    outputs.forEach((_, j) => u.button('Wire ' + 'YZ'[j], () => connect(u, -1, j)));
    u.button('Test all', () => test(u), 'primary');
    table(u);
  },
  press(u, x, y) {
    inputs.forEach((_, i) => {
      if (near(x, y, ...position(i), 43)) {
        inputs[i] ^= 1;
        choose(u, i);
        tone(330 + inputs[i] * 210);
      }
    });
    nodes.forEach(({ op }, j) => {
      const i = inputs.length + j,
        [cx, cy] = position(i);
      if (Math.abs(y - cy) > 42 || Math.abs(x - cx) > 82) return;
      if (x < cx - 27) connect(u, j, op === 'NOT' ? 0 : +(y > cy));
      else choose(u, i);
    });
    outputs.forEach((_, j) => {
      if (near(x, y, 591, 147 + 153 * j, 55)) connect(u, -1, j);
    });
  },
  draw({ d, free }, t) {
    const { dot, rect, text, path } = d,
      v = evaluate(inputs);
    function wire(i, x, y) {
      const [a, b] = position(i),
        start = a + (i < inputs.length ? 36 : 62),
        color = v[i] ? aqua : '#83a1ba';
      const mid = (start + x) / 2;
      path([start, b, mid, b, mid, y, x, y], null, color, 4);
      if (v[i]) dot(start + (mid - start) * (t % 1), b, 4, paper);
    }
    nodes.forEach(({ op, a, b }, j) => {
      const [x, y] = position(j + inputs.length);
      wire(a, x - 65, y - (op === 'NOT' ? 0 : 21));
      if (op !== 'NOT') wire(b, x - 65, y + 21);
    });
    outputs.forEach((i, j) => wire(i, 560, 147 + 153 * j));
    if (!nodes.length) {
      d.glass(152, 266, 366, 108);
      text('Add a gate', 335, 303, 26, gold);
      text('Wire its output to an LED', 335, 340, 21, paper);
    }
    inputs.forEach((bit, i) => {
      const [x, y] = position(i);
      rect(x - 42, y - 33, 84, 66, 27, bit ? aqua : ink, selected === i ? gold : paper, 3);
      text(name(i) + ' ' + bit, x, y, 25, bit ? ink : paper);
    });
    nodes.forEach(({ op, a, b }, j) => {
      const i = j + inputs.length,
        [x, y] = position(i);
      rect(x - 65, y - 39, 130, 78, 17, ink, i === selected ? gold : paper, 3);
      text(name(i) + ' · ' + v[i], x + 10, y - 16, 18, gold);
      text(op, x + 10, y + 12, 22, paper);
      for (const [k, n] of (op === 'NOT' ? [a] : [a, b]).entries()) {
        const py = y + (op === 'NOT' ? 0 : k * 42 - 21);
        dot(x - 58, py, 18, v[n] ? aqua : paper);
        text(name(n), x - 58, py, 15);
      }
      dot(x + 65, y, 9, v[i] ? aqua : paper);
    });
    outputs.forEach((i, j) => {
      const y = 147 + 153 * j;
      if (v[i]) dot(591, y, 47, '#82ffd93f');
      dot(591, y, 32, v[i] ? aqua : ink, paper, 3);
      text('YZ'[j] + v[i], 591, y, 23, v[i] ? ink : paper);
      text(name(i), 591, y + 53, 18, paper);
    });
    d.glass(657, 19, 289, 404);
    text(free ? 'IN            OUT' : 'IN       GOAL     OUT', 801, 48, 20, paper);
    const dy = Math.min(43, 335 / results.length);
    results.forEach(({ bits, target, actual, ok }, i) => {
      const y = 80 + i * dy;
      if (bits.join('') === inputs.join('')) rect(668, y - dy / 2, 267, dy, 5, '#ffffff25');
      text(bits.join(''), 715, y, 18, paper);
      if (!free) text(target.join(''), 808, y, 18, gold);
      text(actual.join(''), 893, y, 18, ok ? aqua : coral);
    });
  },
});
