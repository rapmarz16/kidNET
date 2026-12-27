const ACTIVITY_MS = 5_000;
const RECONNECT_MS = 2_000;
const POLL_MS = 15_000;
/** The server closes the connection with this code when the child is signed out. */
const SESSION_ENDED = 4401;

export async function fetchSession() {
  const response = await fetch('/api/session/me', { credentials: 'same-origin' });
  if (!response.ok) throw Object.assign(new Error('No session'), { status: response.status });
  return response.json();
}

async function findItemId(slug) {
  try {
    const response = await fetch('/api/catalog?wing=create', { credentials: 'same-origin' });
    if (!response.ok) return null;
    return (await response.json()).items.find((item) => item.slug === slug)?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Keeps `/ws/session` open: says that the child is in the Create Wing, and passes on time warnings
 * and locks. `handlers` are `onWindDown(level, clockOffsetMs)`, `onStatus(status)` and `onSignedOut()`.
 * Resolves to an object whose `connect()` starts again after a sign-out.
 */
export async function connectLive(slug, handlers) {
  let itemId = null;
  let socket = null;
  let isActive = true;
  let activitySentAt = 0;
  let heartbeat;
  let clockOffsetMs = 0;

  const send = (message) => {
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  };
  const beat = () => {
    if (send({ type: 'heartbeat', wing: 'create', itemId, active: isActive })) isActive = false;
  };

  const receive = (message) => {
    if (message.clock) clockOffsetMs = Date.parse(message.clock.clockIso) - Date.now();
    if (message.type === 'welcome') {
      clearInterval(heartbeat);
      heartbeat = setInterval(beat, message.heartbeatIntervalMs);
      beat();
    } else if (message.type === 'wind_down') handlers.onWindDown(message.level, clockOffsetMs);
    else if (message.type === 'state_change') handlers.onStatus(message.status);
    else if (message.type === 'quota_tick') handlers.onQuotaTick?.(message);
  };

  const connect = () => {
    if (socket && socket.readyState <= WebSocket.OPEN) return;
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      socket = new WebSocket(`${scheme}//${location.host}/ws/session`);
    } catch {
      return; // Some older browsers refuse this address here. Polling below still brings warnings.
    }
    socket.addEventListener('message', ({ data }) => {
      try {
        receive(JSON.parse(data));
      } catch (error) {
        console.error(error);
      }
    });
    socket.addEventListener('close', ({ code }) => {
      clearInterval(heartbeat);
      if (code === SESSION_ENDED) handlers.onSignedOut();
      else setTimeout(connect, RECONNECT_MS);
    });
  };

  const onInteraction = () => {
    isActive = true;
    const now = Date.now();
    if (now - activitySentAt >= ACTIVITY_MS && send({ type: 'activity' })) activitySentAt = now;
  };
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
    // A mouse drifting over the page is not somebody using it.
    addEventListener(type, (event) => {
      if (type !== 'pointermove' || event.buttons > 0) onInteraction();
    }, { passive: true, capture: true });
  }

  let polled = '';
  setInterval(async () => {
    if (socket?.readyState === WebSocket.OPEN) return;
    try {
      const { status, windDown } = await fetchSession();
      if (polled === `${status} ${windDown}`) return;
      polled = `${status} ${windDown}`;
      handlers.onStatus(status);
      if (windDown) handlers.onWindDown(windDown, clockOffsetMs);
    } catch (error) {
      if (error.status === 401) handlers.onSignedOut();
    }
  }, POLL_MS);

  // Known before the first heartbeat, so that heartbeat never clears what the server already recorded.
  itemId = await findItemId(slug);
  connect();
  return { connect };
}
