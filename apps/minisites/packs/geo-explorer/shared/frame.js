/** The KidNet bar around both activities, with the live session, time warnings, resting and saving. */
import { GeoAudio } from './audio.js';
import { api, button, drawing, el, icon } from './dom.js';

const WING_NAMES = { explore: 'Explore', play: 'Play' };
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

// --- The live session ----------------------------------------------------------------------

function connectSession({ wing, slug, onMessage, onEnded }) {
  let socket;
  let heartbeat;
  let itemId = null;
  let isActive = true;
  let lastActivity = -Infinity;
  const address = new URL('/ws/session', location.href);
  address.protocol = address.protocol.replace('http', 'ws');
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
      socket = new WebSocket(address);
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
}

// --- Saving on this device ---------------------------------------------------------------------

/** What one child saved. Brothers and sisters who share a tablet each have their own. */
function storeFor(profileId) {
  const keyOf = (name) => `kidnet-geo:${profileId}:${name}`;
  return {
    get(name, fallback = null) {
      try {
        return JSON.parse(localStorage.getItem(keyOf(name))) ?? fallback;
      } catch {
        return fallback;
      }
    },
    set(name, value) {
      try {
        if (value === null) localStorage.removeItem(keyOf(name));
        else localStorage.setItem(keyOf(name), JSON.stringify(value));
        return true;
      } catch {
        return false; // The activity still works. It only forgets.
      }
    },
  };
}

// --- Reading aloud ----------------------------------------------------------------------------------

/** Only a voice that lives on the device will do: some browsers send text to a server for others. */
function localVoice() {
  const voices = globalThis.speechSynthesis?.getVoices() ?? [];
  return voices.find((voice) => voice.localService && voice.lang.toLowerCase().startsWith('en')) ?? null;
}
globalThis.speechSynthesis?.getVoices(); // Some browsers only start loading voices when asked.

/** A button that reads a text aloud, or nothing when the device has no voice of its own. */
export function speaker(text) {
  if (!localVoice()) return null;
  return button('', () => {
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.voice = localVoice();
    speech.rate = 0.92;
    speechSynthesis.speak(speech);
  }, { class: 'chip round quiet', icon: 'sound', 'aria-label': 'Read it to me' });
}
export const hush = () => globalThis.speechSynthesis?.cancel();

// --- The frame ---------------------------------------------------------------------------------------

/**
 * Builds the bar, joins the session and resolves when it knows who is playing.
 *
 * - `onWindDown(level)` runs when time is nearly up
 * - `onRest(isResting, status)` runs when KidNet pauses, sleeps or wakes. Save there, and stop clocks
 * - `restNote` is a line for the resting screen, such as “Your game is saved.”
 */
export async function startFrame({ slug, wing, title, onWindDown = null, onRest = null, restNote = '' }) {
  const audio = new GeoAudio();
  let hideDigits = false;
  let lastTick = null;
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
  const tools = el('div', { class: 'kn-tools' });
  const banner = el('div', { class: 'kn-banner', role: 'status' });
  const main = el('main', { class: 'geo-main' });
  const toastBox = el('div', { class: 'geo-toast', role: 'status' });
  document.getElementById('loading')?.remove();
  document.body.prepend(
    el('header', { class: 'kn-bar' },
      el('nav', { 'aria-label': 'KidNet' },
        el('a', { class: 'kn-link', href: '/', 'aria-label': 'Home' }, icon('home'), el('span', {}, 'Home')),
        el('a', { class: 'kn-link', href: `/wing/${wing}`, 'aria-label': wingName }, icon('back'), el('span', {}, wingName))),
      el('h1', { class: 'kn-title' }, title),
      time, tools, muteButton),
    banner, main, toastBox,
  );

  let toastTimer;
  const frame = {
    audio, main, tools, banner,
    isResting: false,
    get hidesDigits() {
      return hideDigits;
    },
    toast(text) {
      toastBox.replaceChildren(el('span', {}, text));
      toastBox.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastBox.classList.remove('is-visible'), 4500);
    },
    hideToast() {
      toastBox.classList.remove('is-visible');
    },
  };

  const showRest = (status) => {
    const copy = REST_COPY[status];
    const isResting = Boolean(copy);
    if (!isResting && !frame.isResting) return;
    document.getElementById('kn-rest')?.remove();
    frame.isResting = isResting;
    audio.rest(isResting);
    for (const child of document.body.children) child.inert = isResting;
    onRest?.(isResting, status);
    if (!isResting) return;
    hush();
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    const home = el('a', { class: 'chip primary', href: '/' }, 'Go to KidNet Home');
    document.body.append(
      el('div', { id: 'kn-rest', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'kn-rest-title' },
        drawing('<circle cx="60" cy="40" r="26" fill="#ffe9a8"/><circle cx="71" cy="32" r="23" fill="#103543"/>'
          + '<path d="M18 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM100 54l1.500 4 4 1.500-4 1.500-1.500 4-1.500-4-4-1.500 4-1.500z" fill="#fff4cf"/>', '0 0 120 80'),
        el('h2', { id: 'kn-rest-title' }, copy[0]),
        el('p', {}, copy[1]),
        restNote && el('p', {}, restNote),
        home),
    );
    home.focus();
  };

  const showTime = ({ remainingTotal, wingRemaining }) => {
    const limits = [remainingTotal, wingRemaining?.[wing]].filter((seconds) => typeof seconds === 'number');
    time.hidden = limits.length === 0 || hideDigits;
    if (!time.hidden) time.replaceChildren(icon('time'), `${Math.ceil(Math.min(...limits) / 60)} min`, el('span', {}, ' left'));
  };

  let hasChimes = true;
  const me = api('/api/session/me').catch(() => null);
  const onMessage = (message) => {
    if (message.type === 'quota_tick') showTime((lastTick = message));
    if (message.type === 'wind_down') {
      const copy = WIND_DOWN_COPY[message.level];
      banner.replaceChildren(copy ? copy[hideDigits ? 1 : 0] : '');
      if (copy && hasChimes) audio.play('windDown');
      if (copy) onWindDown?.(message.level);
    }
    if (message.type === 'state_change') {
      if (message.status !== 'active') banner.replaceChildren();
      showRest(message.status);
    }
  };
  connectSession({
    wing, slug, onMessage,
    onEnded: () => {
      if (onRest) showRest('signed_out');
      else location.assign('/');
    },
  });

  const session = await me;
  if (session) {
    const { accessibility = {} } = session;
    hideDigits = Boolean(accessibility.hideTimerDigits);
    hasChimes = accessibility.chimesEnabled !== false;
    document.body.classList.toggle('kn-dyslexia', Boolean(accessibility.dyslexiaFont));
    if (lastTick) showTime(lastTick);
    if (session.status) showRest(session.status);
    if (session.windDown) onMessage({ type: 'wind_down', level: session.windDown });
  }
  frame.store = storeFor(session?.profile?.id ?? 'guest');
  frame.ageTier = session?.profile?.ageTier ?? 2;
  return frame;
}

// --- The library ------------------------------------------------------------------------------------------

/** A link that looks a place up in the offline encyclopedia. */
export function lookUp(term, frame, label = 'Read more in the library') {
  return el('a', {
    class: 'chip geo-lookup',
    'aria-label': label,
    href: `/kiwix/search?pattern=${encodeURIComponent(term)}`,
    onclick: (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      void openLibrary(event.currentTarget.getAttribute('href'), frame);
    },
  }, icon('book'), el('span', {}, label));
}

async function openLibrary(path, frame) {
  try {
    // The search page opens even with no books behind it, so first ask what this child can read.
    const library = await api('/api/catalog?runtime=zim_archive');
    if (library.total > 0) {
      location.assign(path);
      return;
    }
  } catch {
    // The same answer as a library that is not there.
  }
  frame.toast('The library is not open right now. There is still plenty to explore here!');
}
