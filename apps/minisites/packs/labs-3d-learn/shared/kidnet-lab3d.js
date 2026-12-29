/**
 * The frame around every 3D lab: the KidNet bar, the live session, discovery missions, fact cards,
 * view controls and sound. A lab calls `startLab` once and fills in the rest.
 */
import { LabAudio } from './audio3d.js';
import { api, button, drawing, el, icon } from './dom.js';
import { Stage, prefersCalm } from './engine3d.js';

export * from './dom.js';

const WING_NAMES = { explore: 'Explore', learn: 'Learn', play: 'Play', create: 'Create' };
const REST_COPY = {
  paused: ['KidNet is paused', 'Ask a grown-up when it starts again.'],
  locked_schedule: ['KidNet is asleep', 'See you when it wakes up!'],
  locked_quota: ['That’s all for now', 'Your time is up. See you next time!'],
  signed_out: ['You’re signed out', 'Sign in again to carry on.'],
};
const WIND_DOWN_COPY = {
  '10m': ['10 minutes left. Time to finish what you’re doing.', 'A little while left. Time to finish what you’re doing.'],
  '5m': ['5 minutes left. Start wrapping up.', 'Nearly time to stop. Start wrapping up.'],
  '1m': ['1 minute left. Say goodbye for now!', 'Just a moment left. Say goodbye for now!'],
  grace_2m: ['Time is up. See you next time!', 'Time is up. See you next time!'],
};
const ACTIVITY_THROTTLE_MS = 5000;
const RECONNECT_MS = 2000;
const POLL_MS = 15_000;
const SESSION_ENDED = 4401;

// --- The live session -----------------------------------------------------------------

function connectSession({ wing, slug, onMessage, onEnded }) {
  let socket;
  let heartbeat;
  let itemId = null;
  let isActive = true;
  let lastActivity = -Infinity;
  const send = (message) => {
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  };
  const beat = () => {
    if (itemId !== null && send({ type: 'heartbeat', wing, itemId, active: isActive })) isActive = false;
  };
  const connect = () => {
    if (socket && socket.readyState <= WebSocket.OPEN) return;
    try {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws/session`);
    } catch {
      return; // Polling below still brings time warnings.
    }
    socket.addEventListener('message', ({ data }) => {
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      if (message.type === 'welcome') {
        clearInterval(heartbeat);
        heartbeat = setInterval(beat, message.heartbeatIntervalMs);
        beat();
      }
      onMessage(message);
    });
    socket.addEventListener('close', ({ code }) => {
      clearInterval(heartbeat);
      if (code === SESSION_ENDED) onEnded();
      else setTimeout(connect, RECONNECT_MS);
    });
  };
  const onActivity = (event) => {
    if (event.type === 'pointermove' && event.buttons === 0) return;
    isActive = true;
    const now = performance.now();
    if (now - lastActivity >= ACTIVITY_THROTTLE_MS && send({ type: 'activity' })) lastActivity = now;
  };
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
    addEventListener(type, onActivity, { passive: true, capture: true });
  }
  let polled = '';
  setInterval(async () => {
    if (socket?.readyState === WebSocket.OPEN) return;
    try {
      const { status, windDown } = await api('/api/session/me');
      if (polled === `${status} ${windDown}`) return;
      polled = `${status} ${windDown}`;
      onMessage({ type: 'state_change', status });
      if (windDown) onMessage({ type: 'wind_down', level: windDown });
    } catch (error) {
      if (error.status === 401) onEnded();
    }
  }, POLL_MS);
  connect();
  // The heartbeat needs the item's id, which only the catalog knows.
  api(`/api/catalog?wing=${wing}`)
    .then(({ items }) => items.find((item) => item.slug === slug)?.id ?? slug)
    .catch(() => slug)
    .then((id) => {
      itemId = id;
      beat();
    });
  return { connect };
}

// --- Reading aloud ----------------------------------------------------------------------

/** Only a voice that lives on the device will do: some browsers send text to a server for others. */
function localVoice() {
  const voices = globalThis.speechSynthesis?.getVoices() ?? [];
  return voices.find((voice) => voice.localService && voice.lang.toLowerCase().startsWith('en')) ?? null;
}

function readAloud(text) {
  const voice = localVoice();
  if (!voice) return;
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  speech.voice = voice;
  speech.rate = 0.92;
  speechSynthesis.speak(speech);
}

// --- Missions ---------------------------------------------------------------------------

/**
 * A list of small challenges. Each mission has:
 * - `ask`: what to do, and `hints`: from gentle to nearly the answer
 * - `on`: event names with a function of the event's value. It returns `true` when the mission is
 *   done, or a sentence of gentle feedback when it was a good try
 * - `choices` and `answer`: for a question with buttons instead
 * - `done`: what the child just found out, and `setUp`: optional, runs when it starts
 */
class Missions {
  constructor(lab, list) {
    this.lab = lab;
    this.list = list;
    this.index = 0;
    this.won = new Set();
    this.element = el('section', { class: 'mission', 'aria-label': 'Discovery missions' });
    this.show();
  }

  get current() {
    return this.isDone ? null : this.list[this.index] ?? null;
  }

  show() {
    const mission = this.list[this.index];
    this.isDone = false;
    this.tries = 0;
    this.hintsShown = 0;
    this.feedback = el('p', { class: 'mission-feedback', role: 'status' });
    if (!mission) {
      this.isDone = true;
      this.element.classList.add('is-won');
      this.element.replaceChildren(
        el('div', { class: 'mission-stars' }, this.#stars()),
        el('h2', {}, 'You did every mission!'),
        el('p', {}, 'Amazing exploring. Keep playing, or do the missions again.'),
        button('Start again', () => {
          this.index = 0;
          this.won.clear();
          this.show();
        }, { class: 'chip primary' }),
      );
      return;
    }
    this.element.classList.remove('is-won');
    this.hintButton = button('Hint', () => this.hint(), { icon: 'hint', class: 'chip' });
    this.hintButton.hidden = !mission.hints?.length;
    this.element.replaceChildren(
      el('div', { class: 'mission-head' }, el('span', {}, `Mission ${this.index + 1} of ${this.list.length}`), el('div', { class: 'mission-stars' }, this.#stars())),
      el('h2', {}, mission.ask),
      ...(mission.choices
        ? [el('div', { class: 'mission-choices' }, mission.choices.map((text, i) => button(text, (event) => this.#answer(i, event.currentTarget))))]
        : []),
      this.feedback,
      el('div', { class: 'chips' }, this.hintButton, button('Skip', () => this.next(), { class: 'chip quiet' }), this.#speaker(mission.ask)),
    );
    mission.setUp?.();
  }

  #stars() {
    return this.list.map((_, i) => el('i', { class: this.won.has(i) ? 'is-won' : i === this.index ? 'is-now' : '' }, icon('star')));
  }

  #speaker(text) {
    return localVoice() && button('', () => readAloud(text), { icon: 'speak', class: 'chip quiet', 'aria-label': 'Read it to me' });
  }

  hint() {
    const { hints = [] } = this.current ?? {};
    if (hints.length === 0) return;
    const i = Math.min(this.hintsShown++, hints.length - 1);
    this.feedback.className = 'mission-feedback is-hint';
    this.feedback.replaceChildren(typeof hints[i] === 'function' ? hints[i]() : hints[i]);
    this.hintButton.classList.remove('is-calling');
    this.lab.audio.play('hint');
    if (this.hintsShown < hints.length) this.hintButton.querySelector('span').textContent = 'Another hint';
  }

  #answer(i, pressed) {
    if (this.isDone) return;
    const mission = this.current;
    if (i === mission.answer) {
      pressed.classList.add('is-right');
      this.win(mission);
    } else {
      pressed.disabled = true;
      this.#tryAgain(mission.wrong?.[i] ?? 'Not quite. Have another look!');
    }
  }

  #tryAgain(text) {
    this.feedback.className = 'mission-feedback is-close';
    this.feedback.replaceChildren(text);
    this.lab.audio.play('tryAgain');
    if (++this.tries >= 2) this.hintButton.classList.add('is-calling');
  }

  /** Labs call this whenever the child does something a mission could be about. */
  signal(name, value) {
    const mission = this.current;
    const result = mission?.on?.[name]?.(value);
    if (result === true) this.win(mission);
    else if (typeof result === 'string') this.#tryAgain(result);
    return result === true;
  }

  win(mission) {
    this.isDone = true;
    this.won.add(this.index);
    this.lab.audio.play(this.won.size === this.list.length ? 'fanfare' : 'success');
    this.lab.celebrate();
    const next = button(this.index + 1 < this.list.length ? 'Next mission' : 'Finish', () => this.next(), { class: 'chip primary' });
    this.element.classList.add('is-won');
    this.element.replaceChildren(
      el('div', { class: 'mission-head' }, el('span', {}, 'You did it!'), el('div', { class: 'mission-stars' }, this.#stars())),
      el('h2', {}, mission.ask),
      el('p', { class: 'mission-feedback is-good', role: 'status' }, mission.done),
      el('div', { class: 'chips' }, next, this.#speaker(mission.done)),
    );
  }

  next() {
    this.index++;
    this.show();
  }
}

// --- The lab ------------------------------------------------------------------------------

/**
 * Builds the page and joins the live session.
 *
 * - `slug`, `wing`, `title`: from the manifest
 * - `look`: `night` or `day`, and `mood`: which background sound to play
 * - `stage`: options for the 3D stage
 * - `panel`: the lab's own controls, and `missions`: see `Missions`
 * - `onWindDown(level)`, `onStatus(status)`, `beforeLeave()`: optional, for labs that save work
 */
export function startLab({
  slug, wing, title, look = 'night', mood = 'calm', stage: stageOptions = {}, missions = null, bigTargets = false,
  onWindDown = null, onStatus = null, beforeLeave = null, helpText = 'Drag to turn · Pinch or scroll to zoom · Tap to explore',
}) {
  let hideDigits = false;
  document.body.dataset.look = look;
  document.body.classList.add('lab-body');
  document.body.classList.toggle('has-big-targets', bigTargets);
  const audio = new LabAudio(mood);

  const leave = (event) => {
    if (!beforeLeave || event.button !== 0 || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    const path = event.currentTarget.getAttribute('href');
    void Promise.resolve(beforeLeave()).then((mayLeave) => {
      if (mayLeave !== false) location.assign(path);
    });
  };
  const wingName = `Back to ${WING_NAMES[wing]} Wing`;
  const muteButton = button('', () => {
    audio.setMuted(!audio.isMuted);
    showMute();
  }, { class: 'kn-link kn-mute' });
  const showMute = () => {
    muteButton.replaceChildren(icon(audio.isMuted ? 'muted' : 'sound'));
    muteButton.setAttribute('aria-label', audio.isMuted ? 'Turn sound on' : 'Turn sound off');
    muteButton.setAttribute('aria-pressed', String(audio.isMuted));
  };
  showMute();
  const time = el('span', { class: 'kn-time', hidden: true });
  const banner = el('div', { class: 'kn-banner', role: 'status' });
  const view = el('section', { class: 'lab-view', 'aria-label': `${title}, 3D view` });
  const missionSlot = el('div', { class: 'lab-mission-slot' });
  const panel = el('aside', { class: 'lab-panel', 'aria-label': 'Controls' }, missionSlot);
  document.getElementById('loading')?.remove();
  document.body.prepend(
    el('header', { class: 'kn-bar' },
      el('nav', { 'aria-label': 'KidNet' },
        el('a', { class: 'kn-link', href: '/', 'aria-label': 'Home', onclick: leave }, icon('home'), el('span', {}, 'Home')),
        el('a', { class: 'kn-link', href: `/wing/${wing}`, 'aria-label': wingName, onclick: leave }, icon('back'), el('span', {}, wingName))),
      el('h1', { class: 'kn-title' }, title),
      time,
      muteButton),
    banner,
    el('main', { class: 'lab' }, view, panel),
  );

  const stage = new Stage(view, { label: `${title}. Use the arrow keys to turn and plus or minus to zoom.`, ...stageOptions });

  // --- View controls ---------------------------------------------------------------------

  const spinSpeed = stage.camera.spin;
  if (prefersCalm()) stage.camera.spin = 0;
  const spinButton = button('', () => {
    stage.camera.spin = stage.camera.spin ? 0 : spinSpeed || 0.25;
    spinButton.setAttribute('aria-pressed', String(stage.camera.spin !== 0));
  }, { icon: 'spin', 'aria-label': 'Turn by itself', 'aria-pressed': String(stage.camera.spin !== 0), title: 'Turn by itself' });
  const tools = el('div', { class: 'lab-tools', role: 'toolbar', 'aria-label': 'View' },
    button('', () => stage.camera.zoom(1.3), { icon: 'plus', 'aria-label': 'Zoom in', title: 'Zoom in' }),
    button('', () => stage.camera.zoom(1 / 1.3), { icon: 'minus', 'aria-label': 'Zoom out', title: 'Zoom out' }),
    button('', () => {
      stage.camera.goHome();
      audio.play('whoosh');
      api3d.onReset?.();
    }, { icon: 'reset', 'aria-label': 'Reset the view', title: 'Reset the view' }),
    stage.camera.mode === 'orbit' && spinButton,
  );
  const help = el('p', { class: 'lab-help' }, helpText);
  view.append(tools, help);
  view.addEventListener('pointerdown', () => help.classList.add('is-gone'), { once: true });

  // --- Cards and messages -------------------------------------------------------------------

  const card = el('div', { class: 'lab-card', role: 'status', hidden: true });
  view.append(card);
  let toastTimer;
  const toastBox = el('div', { class: 'lab-toast', role: 'status' });
  view.append(toastBox);

  /** Moves the middle of the view out from under an open card. */
  const makeRoom = () => {
    const { width, height } = view.getBoundingClientRect();
    const isWide = width > 640;
    const isOpen = !card.hidden && stage.camera.mode === 'orbit';
    stage.camera.wantedShift = !isOpen ? [0, 0] : isWide ? [Math.min(0.5, 362 / width), 0] : [0, -Math.min(0.5, card.offsetHeight / height)];
  };
  new ResizeObserver(makeRoom).observe(view);

  const api3d = {
    stage,
    audio,
    panel,
    view,
    tools,
    missions: null,
    /** Runs when the child asks for the starting view. */
    onReset: null,

    /** Shows a fact card over the view. `facts` are `[name, value]` pairs. */
    showCard({ title: heading, text, badge, color, facts = [], more, actions = [] }) {
      const spoken = `${heading}. ${text}${more ? ` Did you know? ${more}` : ''}`;
      card.replaceChildren(...[
        el('div', { class: 'lab-card-head' },
          (badge || color) && el('span', { class: `lab-card-badge ${badge ? '' : 'is-ball'}`, style: color ? `background:${color}` : null, 'aria-hidden': 'true' }, badge),
          el('h2', {}, heading),
          localVoice() && button('', () => readAloud(spoken), { icon: 'speak', class: 'chip round', 'aria-label': 'Read it to me' }),
          button('', () => api3d.hideCard(), { icon: 'close', class: 'chip round', 'aria-label': 'Close' })),
        el('p', {}, text),
        facts.length > 0 && el('dl', {}, facts.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value)))),
        more && el('p', { class: 'lab-card-more' }, el('strong', {}, 'Did you know? '), more),
        actions.length > 0 && el('div', { class: 'chips' }, actions),
      ].filter(Boolean));
      card.hidden = false;
      card.classList.remove('is-new');
      void card.offsetWidth;
      card.classList.add('is-new');
      makeRoom();
    },
    hideCard() {
      card.hidden = true;
      makeRoom();
      globalThis.speechSynthesis?.cancel();
      api3d.onCardClosed?.();
    },
    onCardClosed: null,

    toast(text) {
      toastBox.replaceChildren(el('span', {}, text));
      toastBox.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastBox.classList.remove('is-visible'), 4500);
    },

    /** A titled group of controls in the panel. */
    section(heading, ...content) {
      const section = el('section', { class: 'lab-section' }, heading && el('h2', {}, heading), content);
      panel.append(section);
      return section;
    },

    signal: (name, value) => api3d.missions?.signal(name, value) ?? false,

    celebrate() {
      if (prefersCalm()) return;
      const burst = el('div', { class: 'lab-confetti', 'aria-hidden': 'true' });
      for (let i = 0; i < 36; i++) {
        const angle = Math.random() * Math.PI * 2;
        const reach = 90 + Math.random() * 230;
        const piece = el('i');
        piece.style.cssText = `--x:${Math.cos(angle) * reach}px;--y:${Math.sin(angle) * reach - 90}px;--r:${Math.random() * 900 - 450}deg;`
          + `background:hsl(${Math.floor(Math.random() * 360)} 90% 62%);animation-delay:${Math.random() * 0.12}s`;
        burst.append(piece);
      }
      view.append(burst);
      setTimeout(() => burst.remove(), 1900);
    },
  };

  // --- Resting ------------------------------------------------------------------------------

  const showRest = (status, note) => {
    document.getElementById('kn-rest')?.remove();
    const copy = REST_COPY[status];
    document.body.classList.toggle('kn-resting', Boolean(copy));
    stage.isPaused = Boolean(copy);
    audio.rest(Boolean(copy));
    for (const child of document.body.children) child.inert = Boolean(copy);
    if (!copy) return;
    globalThis.speechSynthesis?.cancel();
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    const home = el('a', { class: 'chip primary', href: '/' }, 'Go to KidNet Home');
    document.body.append(
      el('div', { id: 'kn-rest', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'kn-rest-title' },
        drawing('<circle cx="60" cy="40" r="26" fill="#ffe9a8"/><circle cx="71" cy="32" r="23" fill="#14203c"/>'
          + '<path d="M18 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM100 54l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#fff4cf"/>', '0 0 120 80'),
        el('h2', { id: 'kn-rest-title' }, copy[0]),
        el('p', {}, copy[1]),
        note && el('p', {}, note),
        home),
    );
    home.focus();
  };
  api3d.showRest = showRest;

  const showTime = ({ remainingTotal, wingRemaining }) => {
    const limits = [remainingTotal, wingRemaining?.[wing]].filter((seconds) => typeof seconds === 'number');
    time.hidden = limits.length === 0 || hideDigits;
    if (!time.hidden) time.replaceChildren(icon('time'), `${Math.ceil(Math.min(...limits) / 60)} min`, el('span', {}, ' left'));
  };
  let lastTick = null;
  api3d.setBanner = (text) => banner.replaceChildren(text);
  api3d.session = connectSession({
    wing,
    slug,
    onEnded: () => {
      if (onStatus) onStatus('signed_out');
      else location.assign('/');
    },
    onMessage: (message) => {
      if (message.type === 'quota_tick') showTime((lastTick = message));
      if (message.type === 'wind_down') {
        const copy = WIND_DOWN_COPY[message.level];
        banner.replaceChildren(copy ? copy[hideDigits ? 1 : 0] : '');
        onWindDown?.(message.level);
      }
      if (message.type === 'state_change') {
        banner.replaceChildren();
        if (onStatus) onStatus(message.status);
        else showRest(message.status);
      }
    },
  });
  api('/api/session/me')
    .then(({ accessibility }) => {
      hideDigits = accessibility.hideTimerDigits;
      document.body.classList.toggle('kn-dyslexia', accessibility.dyslexiaFont);
      if (lastTick) showTime(lastTick);
    })
    .catch(() => {});

  /** Call once the lab is ready, because the first mission may set the scene up. */
  api3d.begin = () => {
    if (missions) {
      api3d.missions = new Missions(api3d, missions);
      missionSlot.append(api3d.missions.element);
    }
    document.body.dataset.ready = 'true';
  };
  return api3d;
}
