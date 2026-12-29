/**
 * Atoms, bonds and shapes. Plain mathematics with no drawing in it.
 *
 * A molecule is `{ atoms: [{ el, at, lone, open }], bonds: [{ a, b, order }] }`. `lone` and `open` are
 * directions: pairs of electrons that push neighbors away, and places where another atom could go.
 */
import { add, addScaled, cross, dot, length, normalize, randomFrom, scale, sub } from '../shared/math3d.js';

export const ELEMENTS = {
  H: { name: 'Hydrogen', bonds: 1, lone: 0, size: 0.31, reach: 1.1, pull: 2.2, color: '#f4f6fa', mass: 1.008 },
  C: { name: 'Carbon', bonds: 4, lone: 0, size: 0.76, reach: 1.7, pull: 2.55, color: '#4a505e', mass: 12.011 },
  N: { name: 'Nitrogen', bonds: 3, lone: 1, size: 0.71, reach: 1.55, pull: 3.04, color: '#4470f0', mass: 14.007 },
  O: { name: 'Oxygen', bonds: 2, lone: 2, size: 0.66, reach: 1.52, pull: 3.44, color: '#ee3f35', mass: 15.999 },
  Cl: { name: 'Chlorine', bonds: 1, lone: 3, size: 1.02, reach: 1.75, pull: 3.16, color: '#43cf52', mass: 35.45 },
};

export const neighborsOf = ({ bonds }, i) =>
  bonds.flatMap((bond) => (bond.a === i ? [{ at: bond.b, bond }] : bond.b === i ? [{ at: bond.a, bond }] : []));
export const usedBonds = (molecule, i) => neighborsOf(molecule, i).reduce((sum, { bond }) => sum + bond.order, 0);
export const freeBonds = (molecule, i) => ELEMENTS[molecule.atoms[i].el].bonds - usedBonds(molecule, i);

const bondLength = (molecule, { a, b, order }) =>
  (ELEMENTS[molecule.atoms[a].el].size + ELEMENTS[molecule.atoms[b].el].size) * [0, 1, 0.87, 0.78][order];

const random = randomFrom(41);
const anywhere = () => normalize([random() - 0.5, random() - 0.5, random() - 0.5]);

/** Nitrogen next to a double bond shares its spare pair, and so lies flat. */
function isFlatNitrogen(molecule, i) {
  if (molecule.atoms[i].el !== 'N') return false;
  const near = neighborsOf(molecule, i);
  return near.length === 3 && near.every(({ bond }) => bond.order === 1)
    && near.some(({ at }) => neighborsOf(molecule, at).some(({ bond }) => bond.order === 2));
}

/** Gives every atom the right number of electron pairs and open places. Call after each change. */
export function tidy(molecule) {
  molecule.atoms.forEach((atom, i) => {
    const wantedLone = isFlatNitrogen(molecule, i) ? 0 : ELEMENTS[atom.el].lone;
    const resize = (list = [], count) => {
      while (list.length < count) list.push(anywhere());
      list.length = count;
      return list;
    };
    atom.lone = resize(atom.lone, wantedLone);
    atom.open = resize(atom.open, Math.max(0, freeBonds(molecule, i)));
  });
  return molecule;
}

/**
 * One small step towards a relaxed shape. Bonds act like springs, and everything around an atom pushes
 * everything else apart, which is the real reason that molecules have the shapes they do.
 */
export function relaxStep(molecule, strength = 1) {
  const { atoms, bonds } = molecule;
  const push = atoms.map(() => [0, 0, 0]);
  const shove = (i, force) => (push[i] = add(push[i], force));
  for (const bond of bonds) {
    const along = sub(atoms[bond.b].at, atoms[bond.a].at);
    const size = length(along) || 0.01;
    const force = scale(along, ((size - bondLength(molecule, bond)) / size) * 0.42);
    shove(bond.a, force);
    shove(bond.b, scale(force, -1));
  }
  atoms.forEach((atom, i) => {
    const arms = [
      ...neighborsOf(molecule, i).map(({ at, bond }) => ({ to: normalize(sub(atoms[at].at, atom.at)), at, weight: bond.order > 1 ? 1.06 : 1 })),
      ...atom.lone.map((to, k) => ({ to, list: atom.lone, k, weight: 1.24 })),
      ...atom.open.map((to, k) => ({ to, list: atom.open, k, weight: 1 })),
    ];
    const turns = arms.map(() => [0, 0, 0]);
    for (let a = 0; a < arms.length; a++) {
      for (let b = a + 1; b < arms.length; b++) {
        const apart = sub(arms[a].to, arms[b].to);
        const size = Math.max(length(apart), 0.08);
        const force = scale(apart, (arms[a].weight * arms[b].weight) / size ** 4);
        turns[a] = add(turns[a], force);
        turns[b] = sub(turns[b], force);
      }
    }
    arms.forEach(({ to, at, list, k }, a) => {
      // Only the part of the push that swings the arm counts.
      const swing = addScaled(turns[a], to, -dot(turns[a], to));
      if (at === undefined) list[k] = normalize(addScaled(to, swing, 0.12));
      else {
        const force = scale(swing, 0.075);
        shove(at, force);
        shove(i, scale(force, -1));
      }
    });
  });
  // Atoms that are not joined, and not joined to the same atom, keep out of each other's way.
  for (let a = 0; a < atoms.length; a++) {
    const near = new Set([a]);
    for (const { at } of neighborsOf(molecule, a)) {
      near.add(at);
      for (const next of neighborsOf(molecule, at)) near.add(next.at);
    }
    for (let b = a + 1; b < atoms.length; b++) {
      if (near.has(b)) continue;
      const apart = sub(atoms[b].at, atoms[a].at);
      const size = length(apart) || 0.01;
      const wanted = (ELEMENTS[atoms[a].el].reach + ELEMENTS[atoms[b].el].reach) * 0.82;
      if (size >= wanted) continue;
      const force = scale(apart, ((wanted - size) / size) * 0.05);
      shove(a, scale(force, -1));
      shove(b, force);
    }
  }
  // Both ends of a double bond lie in one plane.
  for (const { a, b, order } of bonds) {
    if (order !== 2) continue;
    const arms = (i, other) => neighborsOf(molecule, i).filter(({ at }) => at !== other).map(({ at }) => at);
    const [left, right] = [arms(a, b), arms(b, a)];
    if (left.length === 0 || right.length === 0) continue;
    const plane = normalize(cross(sub(atoms[left[0]].at, atoms[a].at), sub(atoms[b].at, atoms[a].at)));
    for (const i of right) {
      const force = scale(plane, -dot(sub(atoms[i].at, atoms[b].at), plane) * 0.12);
      shove(i, force);
      shove(b, scale(force, -1));
    }
  }
  let most = 0;
  atoms.forEach((atom, i) => {
    const size = length(push[i]);
    most = Math.max(most, size);
    atom.at = addScaled(atom.at, push[i], Math.min(1, 0.22 / (size || 1)) * strength);
  });
  const middle = scale(atoms.reduce((sum, { at }) => add(sum, at), [0, 0, 0]), 1 / Math.max(1, atoms.length));
  for (const atom of atoms) atom.at = sub(atom.at, middle);
  return most;
}

export function relax(molecule, steps = 400) {
  for (let i = 0; i < steps; i++) relaxStep(molecule);
  return molecule;
}

// --- Building ---------------------------------------------------------------------------------

export const empty = () => ({ atoms: [], bonds: [] });
export const copy = ({ atoms, bonds }) => ({
  atoms: atoms.map(({ el, at, lone = [], open = [] }) => ({ el, at: [...at], lone: lone.map((d) => [...d]), open: open.map((d) => [...d]) })),
  bonds: bonds.map((bond) => ({ ...bond })),
});

/** Adds an atom next to atom `to`, in one of its open places. Returns its number, or -1. */
export function attach(molecule, el, to = -1, open = 0) {
  const { atoms, bonds } = molecule;
  if (to < 0) {
    if (atoms.length > 0) return -1;
    atoms.push({ el, at: [0, 0, 0] });
  } else {
    if (freeBonds(molecule, to) < 1) return -1;
    const direction = atoms[to].open[open] ?? anywhere();
    atoms[to].open.splice(open, 1);
    const reach = ELEMENTS[atoms[to].el].size + ELEMENTS[el].size;
    atoms.push({ el, at: addScaled(atoms[to].at, direction, reach) });
    bonds.push({ a: to, b: atoms.length - 1, order: 1 });
  }
  tidy(molecule);
  return atoms.length - 1;
}

/** Joins two atoms, or strengthens their bond. Returns whether it worked. */
export function join(molecule, a, b) {
  if (a === b || freeBonds(molecule, a) < 1 || freeBonds(molecule, b) < 1) return false;
  const known = molecule.bonds.find((bond) => (bond.a === a && bond.b === b) || (bond.a === b && bond.b === a));
  if (known?.order === 3) return false;
  if (known) known.order++;
  else molecule.bonds.push({ a, b, order: 1 });
  tidy(molecule);
  return true;
}

/** Single to double to triple and back again, as far as both atoms allow. */
export function cycleBond(molecule, bond) {
  const canGrow = bond.order < 3 && freeBonds(molecule, bond.a) > 0 && freeBonds(molecule, bond.b) > 0;
  const before = bond.order;
  bond.order = canGrow ? bond.order + 1 : 1;
  tidy(molecule);
  return bond.order !== before;
}

/** Takes an atom away, and everything that is then no longer joined to the biggest piece. */
export function remove(molecule, i) {
  const drop = new Set([i]);
  const rest = molecule.atoms.map((_, k) => k).filter((k) => k !== i);
  const pieces = [];
  const seen = new Set([i]);
  for (const start of rest) {
    if (seen.has(start)) continue;
    const piece = [start];
    seen.add(start);
    for (const at of piece) {
      for (const { at: next } of neighborsOf(molecule, at)) {
        if (seen.has(next)) continue;
        seen.add(next);
        piece.push(next);
      }
    }
    pieces.push(piece);
  }
  pieces.sort((a, b) => b.length - a.length);
  for (const piece of pieces.slice(1)) for (const k of piece) drop.add(k);
  const numbers = new Map();
  const atoms = molecule.atoms.filter((_, k) => !drop.has(k) && numbers.set(k, numbers.size));
  const bonds = molecule.bonds.filter(({ a, b }) => numbers.has(a) && numbers.has(b))
    .map((bond) => ({ ...bond, a: numbers.get(bond.a), b: numbers.get(bond.b) }));
  Object.assign(molecule, { atoms, bonds });
  return tidy(molecule);
}

export function fillWithHydrogen(molecule) {
  const count = molecule.atoms.length;
  for (let i = 0; i < count; i++) while (freeBonds(molecule, i) > 0) attach(molecule, 'H', i);
  return molecule;
}

export const isComplete = (molecule) => molecule.atoms.length > 1 && molecule.atoms.every((_, i) => freeBonds(molecule, i) === 0);

/**
 * Reads a short line notation: letters are atoms, `=` and `#` are double and triple bonds, brackets are
 * side branches and matching digits close a ring. `CCO` is ethanol without its hydrogens. With
 * `isPlaced` off, all the atoms are left in the same place, which is quicker.
 */
export function parse(line, isPlaced = true) {
  const molecule = empty();
  const stack = [];
  const rings = new Map();
  let last = -1;
  let order = 1;
  for (const [token] of line.matchAll(/Cl|[CNOH]|[=#()]|\d/g)) {
    if (token === '=' || token === '#') order = token === '=' ? 2 : 3;
    else if (token === '(') stack.push(last);
    else if (token === ')') last = stack.pop();
    else if (/\d/.test(token)) {
      if (rings.has(token)) {
        const { from, order: opened } = rings.get(token);
        molecule.bonds.push({ a: from, b: last, order: Math.max(order, opened) });
        rings.delete(token);
      } else rings.set(token, { from: last, order });
      order = 1;
    } else {
      molecule.atoms.push({ el: token, at: [0, 0, 0] });
      const here = molecule.atoms.length - 1;
      if (last >= 0) molecule.bonds.push({ a: last, b: here, order });
      last = here;
      order = 1;
    }
  }
  tidy(molecule);
  return isPlaced ? arrange(molecule) : molecule;
}

/** Finds sensible places for all the atoms, starting from nothing. */
export function arrange(molecule) {
  const { atoms, bonds } = molecule;
  // First untangles the whole drawing: everything pushes, and only bonds pull. Nearly flat, so rings open.
  atoms.forEach((atom, i) => {
    const angle = i * 2.4;
    atom.at = [Math.cos(angle) * (1 + i * 0.35), Math.sin(angle) * (1 + i * 0.35), (random() - 0.5) * 0.4];
  });
  for (let step = 0; step < 500 && atoms.length > 2; step++) {
    const push = atoms.map(() => [0, 0, 0]);
    for (let a = 0; a < atoms.length; a++) {
      for (let b = a + 1; b < atoms.length; b++) {
        const apart = sub(atoms[b].at, atoms[a].at);
        const size = Math.max(length(apart), 0.2);
        const force = scale(apart, 0.55 / size ** 3);
        push[a] = sub(push[a], force);
        push[b] = add(push[b], force);
      }
    }
    for (const { a, b } of bonds) {
      const along = sub(atoms[b].at, atoms[a].at);
      const force = scale(along, (length(along) - 1.4) * 0.22);
      push[a] = add(push[a], force);
      push[b] = sub(push[b], force);
    }
    atoms.forEach((atom, i) => {
      atom.at = addScaled(atom.at, push[i], Math.min(1, 0.4 / (length(push[i]) || 1)));
      atom.at[2] *= 0.97;
    });
  }
  return relax(molecule, 260);
}

// --- Names and facts -----------------------------------------------------------------------------------

/** The same text for the same molecule, however it was put together. */
export function fingerprint(molecule) {
  let labels = molecule.atoms.map(({ el }) => el);
  const rounds = Math.min(12, molecule.atoms.length);
  for (let round = 0; round < rounds; round++) {
    const next = labels.map((label, i) => `${label}(${neighborsOf(molecule, i).map(({ at, bond }) => bond.order + labels[at]).sort().join()})`);
    // Shortens the labels, or they would double every time.
    const names = [...new Set(next)].sort();
    labels = next.map((label) => `${label.match(/^[A-Z][a-z]?/)[0]}${names.indexOf(label)}`);
  }
  const pairs = molecule.bonds.map(({ a, b, order }) => [labels[a], labels[b]].sort().join('~') + order).sort();
  return `${[...labels].sort().join()}|${pairs.join()}`;
}

export function formulaOf({ atoms }) {
  const counts = {};
  for (const { el } of atoms) counts[el] = (counts[el] ?? 0) + 1;
  const order = counts.C ? ['C', 'H', 'Cl', 'N', 'O'] : ['H', 'Cl', 'N', 'O'];
  return order.filter((el) => counts[el]).map((el) => [el, counts[el]]);
}

export const massOf = ({ atoms }) => atoms.reduce((sum, { el }) => sum + ELEMENTS[el].mass, 0);

/** Which way the electrons are pulled overall, as a vector, and whether that makes the molecule polar. */
export function polarityOf(molecule) {
  let sum = [0, 0, 0];
  for (const { a, b, order } of molecule.bonds) {
    const [from, to] = [molecule.atoms[a], molecule.atoms[b]];
    const pull = ELEMENTS[to.el].pull - ELEMENTS[from.el].pull;
    sum = addScaled(sum, normalize(sub(to.at, from.at)), pull * (order > 1 ? 1.4 : 1));
  }
  return { arrow: sum, isPolar: length(sum) > 0.42 };
}

/** The shape around an atom, by counting what surrounds it. */
export function shapeAround(molecule, i) {
  const near = neighborsOf(molecule, i).length;
  const spare = molecule.atoms[i].lone.length;
  const name = {
    '2,0': 'straight line', '2,1': 'bent', '2,2': 'bent', '3,0': 'flat triangle', '3,1': 'low pyramid', '4,0': 'tetrahedron',
  }[`${near},${spare}`];
  return name ?? (near === 1 ? 'end of a line' : 'on its own');
}

export function angleBetween(molecule, a, center, b) {
  const [p, q] = [a, b].map((i) => normalize(sub(molecule.atoms[i].at, molecule.atoms[center].at)));
  return (Math.acos(Math.max(-1, Math.min(1, dot(p, q)))) * 180) / Math.PI;
}

/** Molecules the studio can name. `line` leaves the hydrogens out. */
export const KNOWN = [
  { id: 'hydrogen', name: 'Hydrogen gas', line: 'HH', text: 'The lightest gas of all. Stars like the Sun are mostly hydrogen.' },
  { id: 'oxygen', name: 'Oxygen gas', line: 'O=O', text: 'The part of the air that your body needs. The two atoms share a double bond.' },
  { id: 'nitrogen', name: 'Nitrogen gas', line: 'N#N', text: 'Most of the air you breathe. Its triple bond is one of the strongest there is.' },
  { id: 'chlorine', name: 'Chlorine gas', line: 'ClCl', text: 'A yellow-green gas. Tiny amounts of chlorine compounds keep swimming pools clean.' },
  { id: 'hydrogen-chloride', name: 'Hydrogen chloride', line: 'Cl', text: 'Dissolved in water it makes hydrochloric acid, which your stomach uses to digest food.' },
  { id: 'water', name: 'Water', line: 'O', text: 'Two hydrogens and one oxygen, bent like a boomerang. That bend is why ice floats and why drops are round.' },
  { id: 'hydrogen-peroxide', name: 'Hydrogen peroxide', line: 'OO', text: 'Like water with an extra oxygen. Weak solutions are used to bleach things.' },
  { id: 'carbon-dioxide', name: 'Carbon dioxide', line: 'O=C=O', text: 'You breathe it out, and plants take it in to make sugar. It also makes the bubbles in fizzy drinks.' },
  { id: 'methane', name: 'Methane', line: 'C', text: 'The main part of natural gas. It is a perfect tetrahedron.' },
  { id: 'ammonia', name: 'Ammonia', line: 'N', text: 'A sharp-smelling gas that is used to make fertilizer for growing crops.' },
  { id: 'hydrogen-cyanide', name: 'Hydrogen cyanide', line: 'C#N', text: 'A small straight molecule. Astronomers find it in comets and in clouds between the stars.' },
  { id: 'formaldehyde', name: 'Formaldehyde', line: 'C=O', text: 'A flat triangle, and one of the first carbon molecules found in outer space.' },
  { id: 'methanol', name: 'Methanol', line: 'CO', text: 'The simplest alcohol. It is used as a fuel, and it is poisonous to drink.' },
  { id: 'ethane', name: 'Ethane', line: 'CC', text: 'The second biggest part of natural gas. Saturn’s moon Titan has lakes with ethane in them.' },
  { id: 'ethene', name: 'Ethene', line: 'C=C', text: 'A completely flat molecule. Ripe bananas give it off, and it makes other fruit ripen too.' },
  { id: 'ethyne', name: 'Ethyne', line: 'C#C', text: 'Also called acetylene. Its flame is hot enough to weld steel.' },
  { id: 'ethanol', name: 'Ethanol', line: 'CCO', text: 'The alcohol in hand sanitizer. Yeast makes it, and cars can run on it.' },
  { id: 'propane', name: 'Propane', line: 'CCC', text: 'The gas in many camping stoves.' },
  { id: 'butane', name: 'Butane', line: 'CCCC', text: 'The fuel in lighters. Squeeze it and it turns into a liquid.' },
  { id: 'acetic-acid', name: 'Ethanoic acid', line: 'CC(=O)O', text: 'The acid that makes vinegar taste sour.' },
  { id: 'acetone', name: 'Propanone', line: 'CC(=O)C', text: 'Also called acetone. It dissolves nail varnish.' },
  { id: 'chloroform', name: 'Trichloromethane', line: 'C(Cl)(Cl)Cl', text: 'Also called chloroform. Doctors used it to put people to sleep in the 1800s.' },
  { id: 'glycine', name: 'Glycine', line: 'NCC(=O)O', text: 'The smallest amino acid, one of the building blocks of every protein in your body.' },
  { id: 'benzene', name: 'Benzene', line: 'C1=CC=CC=C1', text: 'A flat ring of six carbons. Its shape is said to have come to a chemist in a dream about a snake.' },
  { id: 'glucose', name: 'Glucose', line: 'OCC1OC(O)C(O)C(O)C1O', text: 'The sugar that fuels your cells. Plants make it from sunlight, water and carbon dioxide.' },
  { id: 'caffeine', name: 'Caffeine', line: 'CN1C=NC2=C1C(=O)N(C)C(=O)N2C', text: 'Found in coffee, tea and cocoa. Plants make it to put insects off eating them.' },
];

let prints = null;
/** The entry of `KNOWN` that this molecule is, or `null`. */
export function identify(molecule) {
  if (!isComplete(molecule)) return null;
  prints ??= new Map(KNOWN.map((known) => [fingerprint(fillWithHydrogen(parse(known.line, false))), known]));
  return prints.get(fingerprint(molecule)) ?? null;
}
