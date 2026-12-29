import { studio } from './craft2d.js';
import { mute, pauseAudio, tone } from './audio.js';

function session(main, notice) {
  if (!location.pathname.startsWith('/apps/')) return;
  let timer,
    active = true,
    sent = -Infinity,
    itemId = null,
    delay = 1000,
    socket;
  const slug = location.pathname.split('/')[2];
  const send = (msg) => {
    if (socket.readyState === 1) socket.send(JSON.stringify(msg));
  };
  function beat() {
    send({ type: 'heartbeat', wing: 'learn', active: active && !document.hidden, itemId });
    active = false;
  }
  function status(reason) {
    main.inert = reason !== 'active';
    notice.classList.toggle('pause', main.inert);
    notice.textContent = main.inert
      ? ({
          paused: 'KidNet is paused. Your work will wait here.',
          signed_out: 'Go home to sign in again.',
          locked_schedule: 'KidNet is resting.',
        }[reason] ?? 'Time for a break. Well done today!')
      : '';
    pauseAudio(main.inert);
  }
  function connect() {
    const endpoint = new URL('/ws/session', location.href);
    endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(endpoint);
    socket.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.type === 'welcome') {
        delay = 1000;
        clearInterval(timer);
        timer = setInterval(beat, msg.heartbeatIntervalMs);
        beat();
      }
      if (msg.type === 'state_change') status(msg.status);
      if (msg.type === 'wind_down' && !main.inert)
        notice.textContent = msg.level === '1m' ? 'Last turn!' : 'Time to start finishing up.';
    };
    socket.onclose = ({ code }) => {
      clearInterval(timer);
      if (code === 4401) return status('signed_out');
      setTimeout(connect, delay);
      delay = Math.min(15000, delay * 2);
    };
  }
  connect();
  fetch('/api/catalog?wing=learn')
    .then((r) => r.json())
    .then(({ items }) => {
      itemId = items.find((item) => item.slug === slug)?.id ?? null;
      if (itemId && socket.readyState === 1) beat();
    })
    .catch(() => {});
  for (const type of ['pointerdown', 'keydown', 'pointermove'])
    addEventListener(
      type,
      () => {
        active = true;
        if (performance.now() - sent > 5000) {
          send({ type: 'activity' });
          sent = performance.now();
        }
      },
      { passive: true, capture: true },
    );
}

export function academy(lab) {
  document.body.innerHTML = `
 <header><nav><a href="/">⌂ Home</a><a href="/wing/learn">‹ Back to Learn Wing</a><b>✦ KidNet Learning Academy</b><button id="sound">Sound on</button></nav><div id="notice" role="alert"></div></header>
 <main>
  <section><h1></h1><output id="stars"></output><button id="mode"></button></section>
  <article>
   <section class="prompt"><strong id="step"></strong><h2></h2><button id="hint">Hint</button></section>
   <div class="scene"><canvas width="960" height="440"></canvas></div>
   <section id="tools"></section>
   <section class="notes"><button id="reset">↻ Reset</button><output role="status" id="feedback"></output><button id="next">Next ›</button></section>
  </article>
 </main>`;
  const $ = (s) => document.querySelector(s),
    canvas = $('canvas'),
    main = $('main'),
    tools = $('#tools');
  $('h1').textContent = document.title;
  canvas.setAttribute('aria-label', document.title + ' interactive illustration');
  $('#sound').onclick = (e) => {
    e.currentTarget.textContent = mute() ? 'Sound off' : 'Sound on';
  };
  session(main, $('#notice'));
  let level = 0,
    free = false,
    hints = [],
    hint = 0,
    won = false,
    streak = 0;
  const stars = new Set();
  const d = studio(canvas);
  const say = (msg) => {
    $('#feedback').textContent = msg;
  };
  function progress() {
    $('#stars').textContent =
      '★ ' + stars.size + ' / ' + lab.count + (streak > 1 ? '  ·  ' + streak + ' in a row' : '');
  }
  function button(label, fn, style = '') {
    const el = document.createElement('button');
    el.textContent = label;
    el.className = style;
    el.onclick = () => {
      tone(430, 0.09);
      fn(el);
    };
    tools.append(el);
    return el;
  }
  function select(name, options, fn, index = 0) {
    const el = document.createElement('select');
    el.setAttribute('aria-label', name);
    options.forEach((v) => el.add(new Option(v)));
    el.selectedIndex = index;
    el.onchange = () => fn(el.selectedIndex, el.value);
    tools.append(el);
    return el;
  }
  function range(name, min, max, value, fn, step = 1) {
    const label = document.createElement('label'),
      input = document.createElement('input'),
      output = document.createElement('output');
    input.type = 'range';
    Object.assign(input, { min, max, step, value });
    output.textContent = value;
    input.oninput = () => {
      output.textContent = input.value;
      fn(Number(input.value));
    };
    label.append(name, input, output);
    tools.append(label);
    return input;
  }
  const u = {
    d,
    tools,
    say,
    button,
    select,
    range,
    get level() {
      return level;
    },
    get free() {
      return free;
    },
    get won() {
      return won;
    },
    task(title, steps, initial) {
      $('h2').textContent = title;
      hints = steps;
      hint = 0;
      say(initial ?? steps[0]);
    },
    win(msg) {
      say(msg);
      if (won || free) return;
      won = true;
      stars.add(level);
      streak++;
      progress();
      $('#next').className = 'primary';
      d.burst();
      tone(620, 0.35);
      tone(930, 0.5, 'sine', 0.12);
    },
  };
  function reset() {
    tools.replaceChildren();
    won = false;
    hint = 0;
    $('#next').className = '';
    $('#mode').textContent = free ? 'Guided mode' : 'Sandbox';
    $('#step').textContent = free ? 'Free play' : level + 1 + ' / ' + lab.count;
    $('#next').textContent = free ? 'Change ›' : level + 1 === lab.count ? 'Again ›' : 'Next ›';
    progress();
    lab.start(u);
  }
  $('#next').onclick = () => {
    if (!won && !free) streak = 0;
    level = (level + 1) % lab.count;
    reset();
  };
  $('#mode').onclick = () => {
    free = !free;
    reset();
  };
  $('#reset').onclick = reset;
  $('#hint').onclick = () => say(hints[Math.min(hint++, hints.length - 1)]);
  let dragging = false;
  function pointer(type, event) {
    if (main.inert) return;
    const r = canvas.getBoundingClientRect();
    lab[type]?.(u, (960 * (event.clientX - r.left)) / r.width, (440 * (event.clientY - r.top)) / r.height);
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    dragging = true;
    pointer('press', e);
  };
  canvas.onpointermove = (e) => {
    if (dragging && e.isPrimary) pointer('move', e);
  };
  canvas.onpointerup = (e) => {
    if (dragging && e.isPrimary) {
      dragging = false;
      pointer('release', e);
    }
  };
  canvas.onpointercancel = () => {
    dragging = false;
  };
  addEventListener('keydown', (e) => {
    if (
      !main.inert &&
      !e.repeat &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey &&
      !e.target.matches('input,select,textarea')
    )
      lab.key?.(u, e.key, e);
  });
  reset();
  let last = 0,
    time = 0;
  function draw(now) {
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    if (!main.inert && !document.hidden) {
      time += dt;
      d.begin();
      lab.draw(u, time, dt);
      d.finish(dt);
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
