/** The five courses, written as directions from the start: straight on, turn, ramp and so on. */

const WIDTH = 3.2;
const CORNER = 4.4;
export const THICK = 0.5;
/** Unit steps for north, east, south and west. */
const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/**
 * Lays the pieces of one course end to end. Every piece is a box: `pos` is its centre, `size` its
 * width, height and length, `way` the direction of travel and `tilt` its slope.
 */
class Course {
  pieces = [];
  stars = [];
  pads = [];
  corners = [];
  at = [0, 0, 0];
  way = 0;

  /** The spot `forward` from here, `side` to the right and `up`. */
  spot(forward, side = 0, up = 0) {
    const [dx, dz] = WAYS[this.way];
    return [this.at[0] + dx * forward - dz * side, this.at[1] + up, this.at[2] + dz * forward + dx * side];
  }

  put(fields) {
    this.pieces.push({ way: this.way, tilt: 0, kind: 'track', ...fields });
  }

  star(forward, side = 0, up = 0.75) {
    this.stars.push(this.spot(forward, side, up));
  }

  rails(length, width, sides, tilt = 0, rise = 0) {
    for (const side of sides) {
      const middle = this.spot(length / 2, side * (width / 2 - 0.12), rise / 2 + 0.2);
      this.put({ pos: middle, size: [0.24, 0.42, Math.hypot(length, rise)], tilt, kind: 'rail' });
    }
  }

  /** Straight track. `stars` are spread along it, weaving by `weave`. */
  go(length, { width = WIDTH, stars = 0, weave = 0, rails = [-1, 1], boost = false } = {}) {
    this.put({ pos: this.spot(length / 2, 0, -THICK / 2), size: [width, THICK, length] });
    this.rails(length, width, rails);
    for (let i = 0; i < stars; i++) this.star(((i + 0.5) / stars) * length, (i % 2 ? 1 : -1) * weave);
    if (boost) this.pads.push({ pos: this.spot(length / 2, 0, 0.02), way: this.way, size: [width * 0.62, 2.2] });
    this.at = this.spot(length);
    return this;
  }

  ramp(length, rise, { width = WIDTH, stars = 0, rails = [-1, 1] } = {}) {
    const tilt = Math.atan2(rise, length);
    const long = Math.hypot(length, rise);
    const sink = THICK / 2;
    this.put({
      pos: this.spot(length / 2 + Math.sin(tilt) * sink, 0, rise / 2 - Math.cos(tilt) * sink),
      size: [width, THICK, long + 0.06], tilt,
    });
    this.rails(length, width, rails, tilt, rise);
    for (let i = 0; i < stars; i++) {
      const part = (i + 0.5) / stars;
      this.star(part * length, 0, part * rise + 0.75);
    }
    this.at = this.spot(length, 0, rise);
    return this;
  }

  /** A square on a floating island, where the track turns. Falling later brings you back here. */
  turn(side) {
    this.put({ pos: this.spot(CORNER / 2, 0, -THICK / 2), size: [CORNER, THICK, CORNER], kind: 'corner' });
    this.corners.push({ pos: this.spot(CORNER / 2), way: (this.way + side + 4) % 4 });
    // Walls on the outside of the bend, so that nobody rolls straight on.
    this.put({ pos: this.spot(CORNER - 0.12, 0, 0.2), size: [CORNER, 0.42, 0.24], kind: 'rail' });
    this.put({ pos: this.spot(CORNER / 2, -side * (CORNER / 2 - 0.12), 0.2), size: [0.24, 0.42, CORNER], kind: 'rail' });
    this.at = this.spot(CORNER / 2, side * (CORNER / 2));
    this.way = (this.way + side + 4) % 4;
    return this;
  }

  /** Empty air. `arc` stars show the way across. */
  gap(length, { drop = 0, arc = 0 } = {}) {
    for (let i = 0; i < arc; i++) {
      const part = (i + 0.5) / arc;
      this.star(part * length, 0, 0.95 + Math.sin(part * Math.PI) * 0.75 - part * drop);
    }
    this.at = this.spot(length, 0, -drop);
    return this;
  }

  /** A bridge that sways from side to side. */
  sway(length, { reach = 1.6, pace = 0.9, width = WIDTH } = {}) {
    this.put({ pos: this.spot(length / 2, 0, -THICK / 2), size: [width, THICK, length - 0.3], kind: 'bridge', move: { side: reach, pace } });
    this.star(length / 2);
    this.at = this.spot(length);
    return this;
  }

  /** A raft that carries you across a gap. */
  ferry(length, { pace = 0.6 } = {}) {
    const raft = 3.4;
    this.put({ pos: this.spot(length / 2, 0, -THICK / 2), size: [WIDTH, THICK, raft], kind: 'bridge', move: { forward: (length - raft) / 2 - 0.15, pace } });
    this.star(length / 2, 0, 1);
    this.at = this.spot(length);
    return this;
  }

  /** A lift to a higher track. */
  lift(rise, { pace = 0.55 } = {}) {
    const long = 3.6;
    this.put({ pos: this.spot(long / 2, 0, rise / 2 - THICK / 2), size: [WIDTH, THICK, long - 0.2], kind: 'bridge', move: { up: rise / 2 + 0.03, pace } });
    this.star(long / 2, 0, rise + 0.9);
    this.at = this.spot(long, 0, rise);
    return this;
  }

  goal() {
    this.put({ pos: this.spot(CORNER / 2, 0, -THICK / 2), size: [CORNER, THICK, CORNER], kind: 'corner' });
    this.finish = { pos: this.spot(CORNER / 2), way: this.way };
    this.put({ pos: this.spot(CORNER - 0.12, 0, 0.2), size: [CORNER, 0.42, 0.24], kind: 'rail' });
    for (const side of [-1, 1]) this.put({ pos: this.spot(CORNER / 2, side * (CORNER / 2 - 0.12), 0.2), size: [0.24, 0.42, CORNER], kind: 'rail' });
    return this;
  }
}

const [LEFT, RIGHT] = [-1, 1];

export const COURSES = [
  {
    name: 'Sunny Start', par: 50, color: '#ffe9c9', trim: '#ff8f5a',
    sky: { top: '#2f8fe8', horizon: '#d2f0ff', ground: '#9fd6f2', clouds: 0.5 },
    lay: (track) => track.go(9, { stars: 2 }).turn(RIGHT).go(8, { stars: 2, weave: 0.7 }).ramp(6, -1.6, { stars: 1 })
      .go(4).turn(LEFT).go(9, { stars: 3, weave: 0.8 }).goal(),
  },
  {
    name: 'Breezy Bridges', par: 65, color: '#d9f3e2', trim: '#28a98c',
    sky: { top: '#1c86d1', horizon: '#c6f5ee', ground: '#8ed8d6', clouds: 0.56 },
    lay: (track) => track.go(7, { stars: 1 }).sway(7).go(4).turn(LEFT).go(9, { boost: true, stars: 2 }).ramp(7, 1.8, { stars: 1 })
      .turn(RIGHT).go(4).sway(8, { reach: 1.9 }).go(5, { stars: 2, weave: 0.8 }).ramp(6, -1.8).goal(),
  },
  {
    name: 'Ferry Hop', par: 85, color: '#ffe0ef', trim: '#d94f8f',
    sky: { top: '#4a7fe0', horizon: '#ffe3ef', ground: '#e3bfe0', sunColor: '#ffe9d2', clouds: 0.52, cloudColor: '#fff3f8' },
    lay: (track) => track.go(6, { stars: 1 }).ferry(10).go(4).turn(RIGHT).go(8, { stars: 3, weave: 0.9, rails: [-1] }).turn(LEFT)
      .ramp(7, -2, { stars: 1 }).go(3).sway(7, { reach: 2 }).go(4).turn(LEFT).go(4).ferry(11, { pace: 0.7 }).go(6, { stars: 2, rails: [] }).goal(),
  },
  {
    name: 'Rainbow Rise', par: 95, color: '#e4e0ff', trim: '#6b5bd6',
    sky: { top: '#3b4fc4', horizon: '#ffd9b8', ground: '#d99fb4', sunColor: '#ffd9a0', sunDirection: [0.5, 0.42, -0.6], clouds: 0.54, cloudColor: '#ffe9dc', sunLight: [2.7, 2.1, 1.55] },
    lay: (track) => track.go(6, { stars: 1 }).lift(2.6).go(5, { stars: 2, weave: 0.8, rails: [1] }).turn(RIGHT)
      .go(8, { boost: true }).ramp(4, 1, {}).gap(4.4, { drop: 1.3, arc: 3 }).go(7).turn(LEFT).go(3).lift(2.4, { pace: 0.6 }).go(4, { rails: [] })
      .sway(8, { reach: 2.1, pace: 1 }).go(4).turn(LEFT).ramp(10, -3, { stars: 3 }).go(4).goal(),
  },
  {
    name: 'Cloud Castle', par: 120, color: '#fff1c4', trim: '#e0a021',
    sky: { top: '#20246b', horizon: '#ff9f7d', ground: '#8b5a93', sunColor: '#ffc27a', sunDirection: [-0.4, 0.3, -0.75], clouds: 0.56, cloudColor: '#ffc9b0', stars: 0.6, sunLight: [2.6, 1.75, 1.2], skyLight: [0.62, 0.6, 1.02] },
    lay: (track) => track.go(6, { stars: 1, width: 2.6 }).sway(7, { reach: 2.2, pace: 1.1, width: 2.6 }).go(4, { rails: [] }).turn(RIGHT)
      .go(8, { boost: true }).ramp(4, 1).gap(4.4, { drop: 1.3, arc: 3 }).go(8, { rails: [-1, 1] }).turn(RIGHT).go(3).ferry(11, { pace: 0.75 })
      .go(6, { stars: 2, weave: 0.7, rails: [] }).turn(LEFT).go(3).lift(3).go(5, { width: 2.4, stars: 1, rails: [] }).turn(LEFT)
      .ramp(9, -2.6, { stars: 2, width: 2.6 }).go(4).sway(8, { reach: 2.3, pace: 1.2 }).go(4, { stars: 1 }).goal(),
  },
];

export function layCourse(index) {
  const track = new Course();
  COURSES[index].lay(track);
  return track;
}
export const yawOf = (way) => -way * (Math.PI / 2);
export const stepOf = (way) => WAYS[way];
