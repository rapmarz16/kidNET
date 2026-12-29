/**
 * What happens after something breaks. Joints become loose points that fall, and every beam that is
 * still whole keeps its two joints the same distance apart. Touches nothing on the page.
 */

const GRAVITY = 9.8;
const ROUNDS = 24;
/** A beam that is stretched this much while falling snaps too. */
const SNAP = 1.05;
const FRICTION = 0.4;

export class Collapse {
  /** `broken` holds the names of the beams that gave way, and `cars` where the train is and how fast. */
  constructor(bridge, { broken = [], cars = [], speed = 0, floor }) {
    this.floor = floor;
    this.width = bridge.level.panels * bridge.level.step;
    this.points = bridge.joints.map(({ x, y, fixed }) => ({ x, y, px: x, py: y, holdsX: fixed.includes('x'), holdsY: fixed.includes('y') }));
    this.links = bridge.members.map(({ id, kind, a, b, length }) => ({ id, a, b, length, isCable: kind === 'cable', isBroken: broken.includes(id) }));
    // Broken beams let go of both ends and fall by themselves.
    this.loose = this.links.filter(({ isBroken }) => isBroken).map((link) => this.#letGo(link));
    this.cars = cars.map(({ middle, ...car }) => ({ ...car, x: middle, y: 0, angle: 0, vx: speed, vy: 0, spin: 0, isFalling: false, hasLanded: false }));
  }

  #letGo({ id, a, b, length }) {
    const [p, q] = [this.points[a], this.points[b]];
    return { id, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, angle: Math.atan2(q.y - p.y, q.x - p.x), length, vy: 0, spin: (id.length % 2 ? 1 : -1) * 1.7 };
  }

  /** The height of the road at `x` now, or `null` where there is none any more. */
  roadAt(x) {
    if (x <= 0 || x >= this.width) return 0;
    for (const { id, a, b, isBroken } of this.links) {
      if (isBroken || !/^\d+,0\|\d+,0$/.test(id)) continue;
      const [p, q] = [this.points[a], this.points[b]];
      const [left, right] = p.x < q.x ? [p, q] : [q, p];
      if (x >= left.x && x <= right.x) return left.y + ((right.y - left.y) * (x - left.x)) / (right.x - left.x || 1);
    }
    return null;
  }

  step(seconds) {
    const { points, links, floor } = this;
    for (const point of points) {
      if (point.holdsX) continue;
      // A sliding end that has been dragged off its stone block falls as well.
      if (point.holdsY && point.x < this.width - 0.5) point.holdsY = false;
      const [vx, vy] = [(point.x - point.px) * 0.996, (point.y - point.py) * 0.996];
      [point.px, point.py] = [point.x, point.y];
      point.x += vx;
      if (!point.holdsY) point.y += vy - GRAVITY * seconds * seconds;
      if (point.y < floor) {
        point.y = floor;
        point.px = point.x - vx * FRICTION;
      }
    }
    for (let round = 0; round < ROUNDS; round++) {
      for (const link of links) {
        if (link.isBroken) continue;
        const [p, q] = [points[link.a], points[link.b]];
        const [dx, dy] = [q.x - p.x, q.y - p.y];
        const now = Math.hypot(dx, dy) || 1e-6;
        // A slack cable does not push back.
        if (link.isCable && now <= link.length) continue;
        const movers = (p.holdsX ? 0 : 1) + (q.holdsX ? 0 : 1);
        if (movers === 0) continue;
        const push = (now - link.length) / now / movers;
        if (!p.holdsX) p.x += dx * push;
        if (!p.holdsY) p.y += dy * push;
        if (!q.holdsX) q.x -= dx * push;
        if (!q.holdsY) q.y -= dy * push;
      }
    }
    for (const link of links) {
      if (link.isBroken) continue;
      const [p, q] = [points[link.a], points[link.b]];
      if (Math.hypot(q.x - p.x, q.y - p.y) < link.length * SNAP) continue;
      link.isBroken = true;
      this.loose.push(this.#letGo(link));
    }
    for (const piece of this.loose) {
      if (piece.y <= floor + 0.1) {
        piece.y = floor + 0.1;
        piece.spin = 0;
        piece.angle -= Math.sin(piece.angle * 2) * seconds * 3;
        continue;
      }
      piece.vy -= GRAVITY * seconds;
      piece.y += piece.vy * seconds;
      piece.angle += piece.spin * seconds;
    }
    this.#moveCars(seconds);
  }

  #moveCars(seconds) {
    for (const car of this.cars) {
      if (car.hasLanded) continue;
      const road = this.roadAt(car.x);
      if (!car.isFalling && road !== null && road > -0.5) {
        // Still on firm ground: brake before the edge, or roll away on the far side.
        const isSafe = car.x < 0 || car.x > this.width;
        car.vx *= Math.exp(-seconds * (isSafe ? (car.x < 0 ? 4 : 0.6) : 0.2));
        car.x += car.vx * seconds;
        car.y = isSafe ? 0 : road;
        continue;
      }
      car.isFalling = true;
      car.spin += (car.spin < 0.9 ? 0.9 : 0) * seconds;
      car.vy -= GRAVITY * seconds;
      car.x = Math.min(this.width - 1.6, Math.max(1.6, car.x + car.vx * seconds * 0.7));
      car.y += car.vy * seconds;
      car.angle -= car.spin * seconds;
      if (car.y > this.floor + 0.2) continue;
      car.y = this.floor + 0.2;
      car.hasLanded = true;
    }
  }
}
