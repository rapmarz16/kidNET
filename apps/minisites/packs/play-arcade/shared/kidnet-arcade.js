/** Room picker, waiting room and live connection for KidNet's LAN multiplayer games. */
import { api, appSlug, el, socketUrl, startSession } from './kidnet-session.js';

export { el } from './kidnet-session.js';

const ROOM_POLL_MS = 4000;
const RETRY_MS = 1200;
const MAX_RETRIES = 15;
const CODE = /^[A-Za-z0-9]{4,8}$/;
const COLORS = ['#d1495b', '#17568f', '#1d7a45', '#8a4fbf', '#b8430a', '#00798c', '#7a5c00', '#c2378a'];

/**
 * Runs one multiplayer game page.
 *
 * `createMatch(stage, link)` builds the game inside `stage` and returns `{ update(view, isFresh), patch?(state) }`.
 * `isFresh` marks a new match or a new connection. `link.move(move)` sends a move. `view` holds everything the server lets this child see.
 */
export function startArcade({ game, title, how, canAddBot = false, createMatch }) {
  const picker = el('section', { className: 'picker' });
  const lobby = el('section', { className: 'lobby', hidden: true });
  const stage = el('section', { className: 'stage', hidden: true });
  const toast = el('p', { className: 'toast', role: 'status', hidden: true });
  document.body.append(el('main', { className: 'arcade' }, picker, lobby, stage), toast);

  const session = startSession({ title });
  // The catalog id is what the family board shows. The page only knows its slug.
  api('GET', `/api/arcade/scores/${appSlug}`).then(({ itemId }) => session.setItem(itemId), () => {});

  let toastTimer;
  const say = (text) => {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 3500);
  };

  // --- Choosing a room -------------------------------------------------------------

  const roomList = el('ul', { className: 'rooms' });
  const codeInput = el('input', {
    type: 'text', maxLength: 8, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false,
    placeholder: 'ABCD', 'aria-label': 'Room code',
    onkeydown: (event) => event.key === 'Enter' && joinByCode(),
  });
  const joinByCode = () => {
    const code = codeInput.value.trim();
    if (CODE.test(code)) enter(code.toUpperCase());
    else say('A room code has 4 letters or numbers');
  };
  const newRoom = el('button', {
    type: 'button',
    className: 'primary big',
    onclick: async () => {
      newRoom.disabled = true;
      try {
        enter((await api('POST', '/api/arcade/rooms', { game })).room.roomId);
      } catch (error) {
        say(error.message);
      }
      newRoom.disabled = false;
    },
  }, 'Start a new room');
  picker.append(
    el('p', { className: 'how' }, how),
    newRoom,
    el('h2', {}, 'Rooms at home'),
    roomList,
    el('div', { className: 'row' }, el('span', {}, 'Have a code?'), codeInput, el('button', { type: 'button', onclick: joinByCode }, 'Join')),
  );

  let shownRooms = '';
  const refreshRooms = async () => {
    if (picker.hidden || document.hidden) return;
    let rooms;
    try {
      ({ rooms } = await api('GET', `/api/arcade/rooms?game=${game}`));
    } catch {
      return; // The next look may work, and the session shows its own messages.
    }
    // Rebuilding an unchanged list would take the focus away from its buttons.
    if (JSON.stringify(rooms) === shownRooms) return;
    shownRooms = JSON.stringify(rooms);
    roomList.replaceChildren(
      ...rooms.map((room) =>
        el('li', {},
          el('span', {}, el('strong', {}, `${room.hostName}'s room`), ` · ${room.playerCount} of ${room.maxPlayers} · ${room.roomId}`),
          room.status === 'open'
            ? el('button', { type: 'button', 'aria-label': `Join ${room.hostName}'s room`, onclick: () => enter(room.roomId) }, 'Join')
            : el('span', { className: 'muted' }, 'Playing now'),
        ),
      ),
      ...(rooms.length === 0 ? [el('li', { className: 'muted' }, 'No rooms yet. Start one, and others can join from their own device.')] : []),
    );
  };
  setInterval(refreshRooms, ROOM_POLL_MS);

  // --- The connection --------------------------------------------------------------

  let socket = null;
  let roomId = null;
  let retries = 0;
  let isFresh = false;
  let match = null;
  let matchNumber = 0;

  const send = (message) => {
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  };

  function enter(id) {
    roomId = id;
    retries = 0;
    // A reload comes back to the same room.
    history.replaceState(null, '', `#${id}`);
    connect();
  }

  function backToPicker(message) {
    roomId = null;
    match = null;
    history.replaceState(null, '', location.pathname);
    show(picker);
    shownRooms = '';
    refreshRooms();
    if (message) say(message);
  }

  function show(section) {
    for (const each of [picker, lobby, stage]) each.hidden = each !== section;
  }

  function connect() {
    const current = new WebSocket(socketUrl(`/ws/arcade/${roomId}`));
    socket = current;
    let refusal = null;
    isFresh = true;
    current.addEventListener('open', () => send({ type: 'join' }));
    current.addEventListener('message', ({ data }) => {
      if (socket !== current) return;
      const message = JSON.parse(data);
      if (message.type === 'error') {
        refusal = message.error;
        say(refusal.message);
        // Without a seat there is nothing to wait for here.
        if (refusal.code === 'room_full' || refusal.code === 'game_in_progress') leave(refusal.message);
      } else if (message.type === 'state') onState(message);
    });
    current.addEventListener('close', ({ code }) => {
      if (socket !== current) return;
      socket = null;
      if (code === 4401) {
        // Out of time, or signed out. The session socket knows which, and shows it.
        backToPicker(refusal?.message);
        api('GET', '/api/session/me').catch(() => session.signedOut());
      } else if (code === 4404 || code === 1000) backToPicker(refusal?.message ?? 'That room has closed');
      else if (++retries > MAX_RETRIES) backToPicker('The connection was lost');
      else {
        say('Reconnecting…');
        setTimeout(() => roomId && !socket && connect(), RETRY_MS);
      }
    });
  }

  function leave(message) {
    send({ type: 'leave' });
    const old = socket;
    socket = null;
    old?.close();
    backToPicker(message);
  }

  // --- Showing the room --------------------------------------------------------------

  function onState({ players, turnPlayerId, state }) {
    if (!('status' in state)) {
      match?.patch?.(state);
      return;
    }
    if (state.youId === null) return; // The answer to "join" is on its way.
    retries = 0;
    const colors = Object.fromEntries(players.map((player, index) => [player.id, COLORS[index % COLORS.length]]));
    const view = {
      ...state, players, turnPlayerId, colors,
      isYourTurn: turnPlayerId === state.youId,
      nameOf: (id) => (id === state.youId ? 'You' : (players.find((player) => player.id === id)?.name ?? 'Someone')),
    };
    if (state.status !== 'playing') renderLobby(view);
    if (state.status === 'lobby') {
      match = null;
      show(lobby);
      return;
    }
    if (!match) {
      stage.replaceChildren();
      match = createMatch(stage, { move: (move) => send({ type: 'move', move }) });
    }
    if (state.matchNumber !== matchNumber) isFresh = true;
    matchNumber = state.matchNumber;
    show(stage);
    // The final board stays in view above the "play again" panel.
    lobby.hidden = state.status !== 'finished';
    match.update(view, isFresh);
    isFresh = false;
  }

  function renderLobby(view) {
    const you = view.players.find((player) => player.id === view.youId);
    const isHost = view.hostId === view.youId;
    const waiting = view.players.filter((player) => !player.ready && player.id !== view.hostId);
    const missing = view.minPlayers - view.players.length;
    let hint = '';
    if (missing > 0) hint = `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}`;
    else if (!isHost && !you.ready) hint = 'Tell the others when you are ready';
    else if (waiting.length > 0) hint = `Waiting for ${waiting.map((player) => view.nameOf(player.id)).join(', ')}`;
    else if (!isHost) hint = `${view.nameOf(view.hostId)} can start the game`;

    const hadFocus = lobby.contains(document.activeElement);
    lobby.replaceChildren(
      ...(view.status === 'finished'
        ? [el('h2', { className: 'result', role: 'status' }, resultText(view))]
        : [
            el('p', {}, 'Room code'),
            el('p', { className: 'code' }, roomId),
            el('p', { className: 'how' }, how),
          ]),
      el('ul', { className: 'players' },
        ...view.players.map((player) =>
          el('li', { style: `border-color: ${view.colors[player.id]}` },
            el('span', {}, `${player.id === 'bot' ? '🤖 ' : ''}${view.nameOf(player.id)}${player.id === view.hostId ? ' (host)' : ''}`),
            el('span', {}, player.ready ? '✅ Ready' : player.id === view.hostId ? '⭐' : '… Not ready'),
          ),
        ),
      ),
      el('p', { className: 'muted', role: 'status' }, hint),
      el('div', { className: 'row' },
        isHost
          ? el('button', {
              type: 'button', className: 'primary big',
              disabled: missing > 0 || waiting.length > 0,
              onclick: () => send({ type: 'start' }),
            }, view.status === 'finished' ? 'Play again' : 'Start the game')
          : el('button', {
              type: 'button', className: you.ready ? 'big' : 'primary big',
              onclick: () => send({ type: 'ready', ready: !you.ready }),
            }, you.ready ? 'Not ready yet' : "I'm ready!"),
        canAddBot && isHost && missing > 0 &&
          el('button', { type: 'button', className: 'big', onclick: () => send({ type: 'move', move: { kind: 'add_bot' } }) }, '🤖 Play the robot'),
        el('button', { type: 'button', onclick: () => leave() }, 'Leave'),
      ),
    );
    if (hadFocus) lobby.querySelector('button:not(:disabled)')?.focus();
  }

  const resultText = (view) => {
    if (view.winnerId === null) return '🤝 Well played, everybody!';
    return view.winnerId === view.youId ? '🎉 You won!' : `🎉 ${view.nameOf(view.winnerId)} won. Good game!`;
  };

  const fromHash = location.hash.slice(1);
  if (CODE.test(fromHash)) enter(fromHash.toUpperCase());
  else refreshRooms();
}

/** Everyone's points, with a mark for whoever has finished this round. */
export function scoreStrip(view, doneIds = []) {
  return el('ul', { className: 'scores', 'aria-label': 'Points' },
    ...view.players.map((player) =>
      el('li', { style: `border-color: ${view.colors[player.id]}`, className: view.awayIds.includes(player.id) ? 'away' : '' },
        el('span', {}, `${doneIds.includes(player.id) ? '✅ ' : ''}${view.nameOf(player.id)}`),
        el('strong', {}, view.awayIds.includes(player.id) ? 'away…' : String(view.match.scores[player.id] ?? 0)),
      ),
    ),
  );
}

/** A bar that empties between two updates from the server. */
export function countdown() {
  const bar = el('div', { className: 'countdown-bar' });
  const node = el('div', { className: 'countdown', 'aria-hidden': 'true' }, bar);
  let key = null;
  let total = 1;
  return {
    node,
    set(nextKey, seconds) {
      if (nextKey !== key) [key, total] = [nextKey, Math.max(1, seconds)];
      bar.style.transition = 'none';
      bar.style.width = `${Math.min(100, (seconds / total) * 100)}%`;
      bar.getBoundingClientRect(); // Applies the starting width before the animation.
      bar.style.transition = `width ${seconds}s linear`;
      bar.style.width = '0%';
    },
  };
}
