import { mute, unlock, pauseAudio } from './audio.js';

export const node = (tag, text = '', cls = '') => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};

export function button(parent, text, action, cls = '') {
  const el = node('button', text, cls);
  el.type = 'button';
  el.onclick = action;
  parent.append(el);
  return el;
}

const wing = document.documentElement.dataset.wing || 'play';
const installed = location.pathname.startsWith('/apps/');
const slug = installed
  ? decodeURIComponent(location.pathname.split('/')[2] ?? '')
  : (location.pathname.split('/').at(-2) ?? 'game');
const scoresUrl = '/api/arcade/scores/' + encodeURIComponent(slug);

async function request(path, body) {
  const res = await fetch(
    path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  );
  if (!res.ok) throw new Error('Unavailable');
  return res.json();
}

export function mountSession(main, bestSlot) {
  const header = node('header', '', 'kn-header');
  const banner = node('div', '', 'kn-banner');
  const lock = node('section', '', 'kn-lock');
  const link = (href, text) => Object.assign(node('a', text, 'kn-link'), { href });

  header.append(
    link('/', '⌂ Home'),
    link('/wing/' + wing, '‹ Back to ' + (wing === 'play' ? 'Play' : 'Explore') + ' Wing'),
  );
  const soundBtn = button(header, '♫ Sound', () => {
    soundBtn.textContent = mute() ? '✕ Muted' : '♫ Sound';
  });
  const pauseBtn = button(header, 'Ⅱ Pause', () => {
    manual = !manual;
    sync();
  });

  banner.setAttribute('role', 'status');
  document.body.append(header, banner, main, lock);

  let manual = false;
  let reason = '';
  let itemId = null;
  let active = true;
  let lastActivity = -Infinity;
  let hideDigits = false;
  let profileId = 'local';
  let cozyMode = false;
  let high = 0;

  const resting = () => manual || !!reason;

  function sync() {
    pauseAudio(resting());
    pauseBtn.disabled = !!reason;
    pauseBtn.textContent = manual ? '▶ Resume' : 'Ⅱ Pause';
    main.inert = resting();
    lock.replaceChildren();
    if (!resting()) return;
    lock.append(node('h2', reason || 'Game paused'));
    if (reason) {
      lock.append(link('/', 'Go home'));
    } else {
      button(
        lock,
        'Keep playing',
        () => {
          manual = false;
          sync();
        },
        'primary',
      );
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      manual = true;
      sync();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.target?.matches?.('input,textarea,select')) {
      pauseBtn.click();
    }
  });

  let socket = null;
  let timer = null;
  let delay = 1000;

  const send = (msg) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  };
  function heartbeat() {
    send({ type: 'heartbeat', wing, itemId, active: active && !resting() });
    active = false;
  }
  function connect() {
    const url = new URL('/ws/session', location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(url);
    socket.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.type === 'welcome') {
        delay = 1000;
        clearInterval(timer);
        timer = setInterval(heartbeat, msg.heartbeatIntervalMs);
        heartbeat();
      }
      if (msg.type === 'wind_down') {
        banner.textContent = hideDigits
          ? 'Time to finish up'
          : ({ '1m': 'Last minute', '5m': 'Five minutes left', '10m': 'Ten minutes left' }[msg.level] ??
            'Time to finish up');
        button(banner, 'OK', () => banner.replaceChildren());
      }
      if (msg.type === 'state_change') {
        reason =
          msg.status === 'active'
            ? ''
            : ({
                paused: 'KidNet is paused',
                locked_quota: 'Time’s up for today',
                locked_schedule: 'KidNet is asleep',
              }[msg.status] ?? 'Time for a break');
        if (reason) banner.replaceChildren();
        sync();
      }
    };
    socket.onclose = ({ code }) => {
      clearInterval(timer);
      if (code === 4401) {
        reason = 'You are signed out';
        sync();
        return;
      }
      setTimeout(connect, delay);
      delay = Math.min(15000, delay * 2);
    };
  }

  for (const ev of ['pointerdown', 'keydown', 'pointermove']) {
    window.addEventListener(
      ev,
      () => {
        if (ev !== 'pointermove') unlock();
        if (resting()) return;
        active = true;
        if (performance.now() - lastActivity > 5000) {
          send({ type: 'activity' });
          lastActivity = performance.now();
        }
      },
      true,
    );
  }

  function renderBoard(data) {
    if (!itemId && data.itemId) {
      itemId = data.itemId;
      heartbeat();
    }
    cozyMode = Boolean(data.cozyMode);
    high = Math.max(high, data.personalBest?.score ?? 0);
    if (!bestSlot) return;
    bestSlot.replaceChildren(node('strong', 'Personal best · ' + high));
    if (cozyMode || !data.scores?.length) return;
    const ranks = node('details');
    ranks.append(node('summary', 'Household scores'));
    for (const entry of data.scores) {
      ranks.append(node('p', `${entry.rank}. ${entry.name} · ${entry.score}`));
    }
    bestSlot.append(ranks);
  }

  const ready = installed
    ? request('/api/session/me')
        .then(({ profile, accessibility }) => {
          profileId = profile?.id ?? 'local';
          hideDigits = Boolean(accessibility?.hideTimerDigits);
          if (accessibility?.dyslexiaFont) document.body.classList.add('readable');
        })
        .catch(() => {})
    : Promise.resolve();

  if (installed) {
    connect();
    request(scoresUrl)
      .then((data) => renderBoard(data))
      .catch(() => {});
  } else if (bestSlot) {
    bestSlot.replaceChildren(node('strong', 'Personal best · 0'));
  }

  return {
    resting,
    ready,
    get profile() {
      return profileId;
    },
    get cozyMode() {
      return cozyMode;
    },
    storageKey(suffix = 'save') {
      return `kidnet:${slug}:${profileId}:${suffix}`;
    },
    loadSave(fallback, suffix = 'save') {
      try {
        const raw = localStorage.getItem(`kidnet:${slug}:${profileId}:${suffix}`);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    },
    writeSave(value, suffix = 'save') {
      try {
        localStorage.setItem(`kidnet:${slug}:${profileId}:${suffix}`, JSON.stringify(value));
      } catch {
        // Ignore storage quota issues in private browsing.
      }
    },
    async submit(score, metaLabel) {
      const clean = Math.max(0, Math.round(score));
      if (installed && wing === 'play') {
        try {
          renderBoard(await request(scoresUrl, { score: clean, meta: { level: metaLabel } }));
          return;
        } catch {
          // Fall back to local display.
        }
      }
      high = Math.max(high, clean);
      if (bestSlot) bestSlot.replaceChildren(node('strong', 'Personal best · ' + high));
    },
  };
}
