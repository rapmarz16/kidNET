import { mute, unlock, pauseAudio } from './audio.js';
export const node = (tag, text = '', cls = '') => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
};
export function button(parent, text, action, cls = '') {
  const el = node('button', text, cls);
  el.onclick = action;
  parent.append(el);
  return el;
}
const wing = document.documentElement.dataset.wing;
const installed = location.pathname.startsWith('/apps/');
const slug = installed ? decodeURIComponent(location.pathname.split('/')[2] ?? '') : location.pathname.split('/').at(-2);
const scores = '/api/arcade/scores/' + slug;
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
export function session(main, best) {
  const header = node('header'),
    banner = node('div', '', 'banner'),
    lock = node('section', '', 'lock');
  const link = (href, text) => Object.assign(node('a', text), { href });
  header.append(
    link('/', '⌂ Home'),
    link('/wing/' + wing, '‹ Back to ' + (wing === 'play' ? 'Play' : 'Explore') + ' Wing'),
  );
  const sound = button(header, '♫ Sound', () => {
    sound.textContent = mute() ? 'Muted' : '♫ Sound';
  });
  const pause = button(header, 'Ⅱ Pause', () => {
    manual = !manual;
    sync();
  });
  banner.role = 'status';
  document.body.append(header, banner, main, lock);
  let manual = false,
    reason = '',
    itemId = null,
    active = true,
    last = -Infinity,
    hideDigits = false,
    profile = null;
  const resting = () => manual || !!reason;
  function sync() {
    pauseAudio(resting());
    pause.disabled = !!reason;
    pause.textContent = manual ? 'Resume' : 'Ⅱ Pause';
    main.inert = resting();
    lock.replaceChildren();
    if (!resting()) return;
    lock.append(node('h2', reason || 'Game paused'));
    if (reason) lock.append(link('/', 'Go home'));
    else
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
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      manual = true;
      sync();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') pause.click();
  });
  let socket,
    timer,
    delay = 1000;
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
          : { '1m': 'Last minute', '5m': 'Five minutes left', '10m': 'Ten minutes left' }[msg.level];
        button(banner, 'OK', () => banner.replaceChildren());
      }
      if (msg.type === 'state_change') {
        reason =
          msg.status === 'active'
            ? ''
            : {
                paused: 'KidNet is paused',
                locked_quota: 'Time’s up for today',
                locked_schedule: 'KidNet is asleep',
              }[msg.status] || 'Time for a break';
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
  for (const event of ['pointerdown', 'keydown', 'pointermove'])
    window.addEventListener(
      event,
      () => {
        if (event !== 'pointermove') unlock();
        if (resting()) return;
        active = true;
        if (performance.now() - last > 5000) {
          send({ type: 'activity' });
          last = performance.now();
        }
      },
      true,
    );
  let high = 0;
  function board(data) {
    if (!itemId) {
      itemId = data.itemId;
      heartbeat();
    }
    high = data.personalBest?.score ?? 0;
    best.replaceChildren(node('strong', 'Personal best  ·  ' + high));
    if (data.cozyMode !== false || !data.scores.length) return;
    const ranks = node('details');
    ranks.append(node('summary', 'Household scores'));
    for (const entry of data.scores)
      ranks.append(node('p', entry.rank + '. ' + entry.name + '  ·  ' + entry.score));
    best.append(ranks);
  }
  const ready = installed
    ? request('/api/session/me')
        .then(({ profile: p, accessibility: a }) => {
          profile = p.id;
          hideDigits = a.hideTimerDigits;
          if (a.dyslexiaFont) document.body.classList.add('readable');
        })
        .catch(() => {})
    : Promise.resolve();
  if (installed) {
    connect();
    if (wing === 'play')
      request(scores)
        .then((data) => {
          if (!itemId) board(data);
        })
        .catch(() => {});
    else
      request('/api/catalog?wing=explore')
        .then((data) => {
          itemId = data.items.find((item) => item.slug === slug)?.id ?? null;
          heartbeat();
        })
        .catch(() => {});
  }
  return {
    resting,
    ready,
    get profile() {
      return profile;
    },
    async submit(score, level) {
      if (installed && wing === 'play') {
        try {
          board(await request(scores, { score: Math.round(score), meta: { level } }));
        } catch {
          best.textContent = 'Couldn’t save this score.';
        }
      } else {
        high = Math.max(high, score);
        best.textContent = 'Personal best  ·  ' + high;
      }
    },
  };
}
