export const tau = Math.PI * 2;
export const ink = '#193548',
  paper = '#fff6da',
  gold = '#ffce56',
  aqua = '#57e4c1',
  coral = '#ff926a';
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
export const near = (x, y, a, b, r) => Math.hypot(x - a, y - b) <= r;
export function spring(initial) {
  let x = initial,
    v = 0;
  return (target, dt) => {
    v += (target - x) * 160 * dt;
    v *= Math.exp(-15 * dt);
    x += v * dt;
    return x;
  };
}

// Coordinates stay in the same 960 by 440 design space at every screen density.
export function studio(canvas) {
  const c = canvas.getContext('2d');
  const resize = () => {
    const k = (canvas.clientWidth * devicePixelRatio) / 960;
    canvas.width = Math.round(960 * k);
    canvas.height = Math.round(440 * k);
    c.setTransform(canvas.width / 960, 0, 0, canvas.height / 440, 0, 0);
    c.lineCap = c.lineJoin = 'round';
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  const image = new Image();
  image.src = 'thumb.svg#stage';
  const particles = [];
  function fill(color, edge, width) {
    if (color) {
      c.fillStyle = color;
      c.fill();
    }
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = width;
      c.stroke();
    }
  }
  function rect(x, y, w, h, r, color, edge, width = 2) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    fill(color, edge, width);
  }
  function oval(x, y, w, h, color, edge, width = 2) {
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, tau);
    fill(color, edge, width);
  }
  function dot(x, y, r, color, edge, width) {
    oval(x, y, r, r, color, edge, width);
  }
  function path(points, color, edge, width = 3) {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    if (color) c.closePath();
    fill(color, edge, width);
  }
  function line(x, y, a, b, color, w = 3) {
    path([x, y, a, b], null, color, w);
  }
  function text(label, x, y, size = 28, color = ink, max = 940) {
    c.fillStyle = color;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold ' + size + 'px "Trebuchet MS", sans-serif';
    c.fillText(label, x, y, max);
  }
  function shade(y, h, ...colors) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function brass(y, h) {
    return shade(y, h, '#fff7ab', '#ffc04d', '#b26b36', '#ffdf7b');
  }
  function glass(x, y, w, h) {
    rect(x, y + 6, w, h, 20, '#0a1d3044');
    rect(x, y, w, h, 20, shade(y, h, '#284d63f7', '#142940fa'), '#ffffff65');
    line(x + 20, y + 4, x + w - 20, y + 4, '#ffffff35', 2);
  }
  function turn(x, y, angle, draw, scale = 1) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(scale, scale);
    draw();
    c.restore();
  }
  function flower(x, y, k = 1, color = paper) {
    turn(
      x,
      y,
      0,
      () => {
        for (let j = 0; j < 6; j++) turn(0, 0, (j * tau) / 6, () => oval(0, -13, 8, 12, color));
        dot(0, 0, 9, gold);
      },
      k,
    );
  }
  function eyes(x, y, k = 1) {
    turn(
      x,
      y,
      0,
      () => {
        for (const s of [-1, 1]) {
          dot(s * 20, 0, 7, ink);
          dot(s * 20 - 2, -2, 2, 'white');
          oval(s * 29, 12, 8, 5, '#ff9584');
        }
        c.beginPath();
        c.arc(0, 4, 10, 0.5, Math.PI - 0.5);
        fill(null, ink, 3);
      },
      k,
    );
  }
  function animal(kind, x, y, k = 1) {
    turn(
      x,
      y,
      0,
      () => {
        const rabbit = kind === 'rabbit',
          cat = kind === 'cat',
          fox = kind === 'fox',
          color = rabbit ? paper : cat ? gold : fox ? coral : '#c2845e';
        for (const side of [-1, 1])
          turn(32 * side, -33, side * 0.25, () => {
            if (rabbit) {
              oval(0, -22, 17, 55, paper);
              oval(0, -26, 8, 40, '#ffac9b');
            } else if (cat || fox) {
              path([-20, 0, 0, -47, 24, 0], color);
              path([-12, 0, 0, -29, 12, 0], '#e57655');
            } else {
              dot(0, -7, 23, color);
              dot(0, -7, 13, '#ffb195');
            }
          });
        oval(0, 0, 62, 52, color);
        if (!rabbit) oval(0, 17, 29, 22, paper);
        eyes(0, -4, 1.3);
        dot(0, 1, 5, ink);
      },
      k,
    );
  }
  function burst(x = 480, y = 175, n = 36) {
    for (let i = 0; i < n; i++)
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 520,
        vy: -Math.random() * 380,
        life: 1,
        color: [aqua, coral, paper, gold][i % 4],
      });
  }
  function finish(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 680 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
      else turn(p.x, p.y, p.life * 7, () => rect(-4, -7, 8, 14, 2, p.color), Math.sqrt(p.life));
    }
  }
  function begin() {
    if (image.naturalWidth) c.drawImage(image, 0, 0, 960, 440);
    else rect(0, 0, 960, 440, 0, ink);
  }
  return {
    c,
    rect,
    oval,
    dot,
    path,
    line,
    text,
    shade,
    brass,
    glass,
    turn,
    flower,
    eyes,
    animal,
    burst,
    begin,
    finish,
  };
}
