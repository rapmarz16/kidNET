import { ask, button, h, openDialog } from './dom.js';
import { History } from './history.js';
import { connectLive, fetchSession } from './live.js';

const AUTOSAVE_MS = 2_500;
/** During the last two minutes there is no time to wait for a pause in the drawing. */
const GRACE_AUTOSAVE_MS = 600;
const RETRY_MS = 5_000;
const SAVE_TIMEOUT_MS = 20_000;
const GRACE_MS = 120_000;
/** Comfortably below nginx's 4 MB `/api/creations` cap and the server's 2 MiB + 1 MiB body limit. */
const MAX_REQUEST_BYTES = 3_000_000;
const MAX_PICTURE_LENGTH = 400_000;

const WARNINGS = {
  '10m': 'It’s nearly time to stop — start wrapping up!',
  '5m': 'Just a little longer — good moment to finish off.',
  '1m': 'Almost time to say goodbye!',
};
const LOCKS = {
  paused: ['KidNet is paused', 'Ask a grown-up when it starts again.'],
  locked_quota: ['Time’s up for now', 'See you next time!'],
  locked_schedule: ['KidNet is asleep', 'See you when it wakes up!'],
};

class SaveError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(method, path, body) {
  const response = await fetch(`/api/creations${path}`, {
    method,
    credentials: 'same-origin',
    signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body }),
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok) {
    throw new SaveError(response.status, answer?.error?.code ?? 'http_error', answer?.error?.message ?? 'That did not work');
  }
  return answer;
}

const sizeOf = (value) => new Blob([JSON.stringify(value)]).size;
const idPath = (id) => `/${encodeURIComponent(id)}`;

/** The signed-in child's own creations. */
export const creations = {
  list: async () => (await request('GET', '')).creations,
  get: (id) => request('GET', idPath(id)),
};

/**
 * Keeps only creations this studio can open, preserving newest-first order. When `canOpen` is given,
 * entries whose `studioKind` is in `sharedKinds` have their project JSON inspected so studios sharing
 * a `studioKind` never show each other's incompatible work.
 */
export async function filterCompatibleCreations(
  list,
  readById,
  { kinds, sharedKinds = kinds, canOpen = null, concurrency = 4 },
) {
  const candidates = list.filter((creation) => kinds.includes(creation.studioKind));
  if (!canOpen) return candidates;
  const results = Array(candidates.length).fill(null);
  let cursor = 0;
  const worker = async () => {
    while (cursor < candidates.length) {
      const index = cursor++;
      const creation = candidates[index];
      if (!sharedKinds.includes(creation.studioKind)) {
        results[index] = creation;
        continue;
      }
      const full = await readById(creation.id).catch(() => null);
      if (full && canOpen(creation.studioKind, full.data)) results[index] = creation;
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, candidates.length) }, worker));
  return results.filter(Boolean);
}

/** What the sandbox around this page lets it do, such as `allow-downloads`. */
async function sandboxAllows(flag) {
  try {
    const { headers } = await fetch('../shared/studio.css', { method: 'HEAD', credentials: 'same-origin' });
    const sandbox = /(?:^|;)\s*sandbox([^;]*)/i.exec(headers.get('content-security-policy') ?? '');
    return !sandbox || sandbox[1].split(/\s+/).includes(flag);
  } catch {
    return false;
  }
}

export function download(url, fileName) {
  const link = h('a', { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
}

export const fileNameOf = (title, extension) =>
  `${title.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'creation'}.${extension}`;

/** Shows a finished picture. Downloads only get a button where the sandbox allows them. */
export async function showPicture(canvas, title) {
  const url = canvas.toDataURL('image/png');
  const canDownload = await sandboxAllows('allow-downloads');
  openDialog(
    'Your picture is ready',
    h('img', { class: 'export-picture', src: url, alt: title }),
    h('p', {}, 'Press and hold the picture, or right-click it, then choose “Save image”.'),
    canDownload && button('⬇', 'Download PNG', () => download(url, fileNameOf(title, 'png')), { class: 'primary' }),
  );
}

export const canPrint = () => sandboxAllows('allow-modals');
export const canDownload = () => sandboxAllows('allow-downloads');

/**
 * Runs one studio page: the top bar, undo, saving, "My work", pinning, time warnings and locks.
 *
 * `studio` describes the app:
 * - `slug`, `name`, and `kinds`, which maps each `studioKind` to its default title
 * - `blank(kind)`: a new project state. States must never be edited in place
 * - `restore(kind, data)`: a state from saved JSON, which may be old or damaged. May be async
 * - `show(state, kind)`: draws a whole state, after opening, undo or redo
 * - `isEmpty(state, kind)`: true while there is nothing worth saving
 * - `picture(state, kind, title)`: the preview, as a PNG or SVG data URL. May be async
 * - `exportWork(state, kind, title)`: optional; opens the finished work
 * - `quiet()`: optional; stops sound and animation
 *
 * Calls `show` once before returning, so everything it touches must already be in the page.
 */
export function startStudio(studio) {
  const kinds = Object.keys(studio.kinds);
  const lastOpen = new Map();
  let doc = newDoc(kinds[0]);
  let owner = null;
  let mustCheckOwner = false;
  let isSignedOut = false;
  let isLocked = false;
  let isGrace = false;
  let isOpening = false;
  let saving = null;
  let saveTimer;

  function newDoc(kind) {
    return {
      kind,
      id: null,
      title: studio.kinds[kind],
      isPinned: false,
      history: new History(studio.blank(kind)),
      revision: 0,
      savedRevision: 0,
    };
  }

  // --- The page around the studio -------------------------------------------------

  const status = h('span', { class: 'status', role: 'status' }, 'Ready');
  const titleInput = h('input', {
    class: 'title', 'aria-label': 'Name of your work', maxlength: 80, value: doc.title,
    oninput: () => {
      doc.title = titleInput.value;
      touch();
    },
  });
  const undoButton = button('↶', 'Undo', () => step('undo'));
  const redoButton = button('↷', 'Redo', () => step('redo'));
  const pinButton = button('📌', 'Pin to Fridge', () => togglePin());
  const leave = (event) => {
    event.preventDefault();
    void leaveTo(event.currentTarget.getAttribute('href'));
  };
  document.body.prepend(
    h('header', { class: 'topbar' },
      h('nav', { 'aria-label': 'KidNet' },
        h('a', { class: 'button', href: '/', onclick: leave }, h('span', { 'aria-hidden': 'true' }, '🏠 '), 'Home'),
        h('a', { class: 'button', href: '/wing/create', onclick: leave }, h('span', { 'aria-hidden': 'true' }, '🎨 '), 'Back to Create Wing'),
      ),
      h('h1', {}, studio.name),
      titleInput,
      status,
    ),
    h('div', { class: 'actions', role: 'toolbar', 'aria-label': 'Your work' },
      button('✨', 'New', () => startNew()),
      button('🗂', 'My work', () => openGallery()),
      undoButton,
      redoButton,
      button('💾', 'Save', () => saveNow()),
      studio.exportWork && button('🖼', 'Export', () => studio.exportWork(doc.history.state, doc.kind, titleOf(doc))),
      pinButton,
    ),
  );
  const toasts = h('div', { class: 'toasts', role: 'status' });
  const banner = h('aside', { class: 'grace', role: 'status', hidden: true });
  const curtain = h('div', { class: 'curtain', role: 'alertdialog', 'aria-modal': 'true', hidden: true });
  document.body.append(toasts, banner, curtain);

  const setStatus = (text, tone = '') => {
    status.textContent = text;
    status.dataset.tone = tone;
  };
  function toast(text) {
    const element = h('p', {}, text);
    toasts.append(element);
    setTimeout(() => element.remove(), 6_000);
  }
  const titleOf = ({ title, kind }) => title.trim() || studio.kinds[kind];

  function refreshControls() {
    undoButton.disabled = !doc.history.canUndo;
    redoButton.disabled = !doc.history.canRedo;
    pinButton.setAttribute('aria-pressed', String(doc.isPinned));
    pinButton.querySelector('.label').textContent = doc.isPinned ? 'On the Fridge' : 'Pin to Fridge';
  }

  // --- Changing and saving ----------------------------------------------------------

  const isDirty = () =>
    doc.revision !== doc.savedRevision && (doc.id !== null || !studio.isEmpty(doc.history.state, doc.kind));

  function touch() {
    doc.revision++;
    refreshControls();
    if (!isDirty()) return;
    setStatus('Not saved yet');
    scheduleSave(isGrace ? GRACE_AUTOSAVE_MS : AUTOSAVE_MS);
  }

  /** Changes keep an already planned save, so constant drawing cannot put it off forever. */
  function scheduleSave(delay) {
    saveTimer ??= setTimeout(() => void save(), delay);
  }

  function step(direction) {
    if (!doc.history[direction]()) return;
    studio.quiet?.();
    studio.show(doc.history.state, doc.kind);
    touch();
  }

  /**
   * Resolves to true once everything is safely on the server. Changes made during the save get one
   * more try here, and after that the autosave they planned.
   */
  async function save(isLastTry = false) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    if (saving) await saving;
    if (!isDirty()) return true;
    if (isSignedOut) return false;
    // Another caller may have started while this one waited.
    saving ??= persist(doc).finally(() => {
      saving = null;
    });
    const isSaved = await saving;
    return isSaved && (!isDirty() || (!isLastTry && save(true)));
  }

  async function persist(target) {
    const { revision, kind } = target;
    const { state } = target.history;
    const title = titleOf(target);
    setStatus('Saving…', 'busy');
    try {
      await checkOwner();
      const thumbnail = await previewOf(state, kind, title);
      const input = { title, data: state, ...(thumbnail && { thumbnail }) };
      if (sizeOf(input) > MAX_REQUEST_BYTES) delete input.thumbnail;
      if (sizeOf(input) > MAX_REQUEST_BYTES) throw new SaveError(413, 'payload_too_large', '');
      const createNew = () => request('POST', '', JSON.stringify({ studioKind: kind, ...input }));
      let saved;
      if (target.id === null) saved = await createNew();
      else {
        try {
          saved = await request('PUT', idPath(target.id), JSON.stringify(input));
        } catch (error) {
          if (error.status !== 404) throw error;
          // It was deleted on another device while still open here, so keep this copy as a new one.
          mustCheckOwner = true;
          await checkOwner();
          saved = await createNew();
        }
      }
      target.id = saved.id;
      target.isPinned = saved.isPinnedFridge;
      target.savedRevision = revision;
      if (target === doc) {
        rememberPlace();
        refreshControls();
        if (!isDirty()) setStatus('Saved ✓', 'good');
      }
      if (isGrace) showGrace();
      return true;
    } catch (error) {
      saveFailed(error);
      return false;
    }
  }

  function saveFailed(error) {
    if (error.status === 401) signedOut();
    else if (error.status === 413) {
      setStatus('Too big to save', 'bad');
      toast('This is too big to save. Undo a little, or start a new one.');
    } else if (error.status === 403) {
      // `onStatus` saves again as soon as KidNet opens.
      setStatus('Waiting to save', 'bad');
    } else {
      setStatus('Could not save — trying again', 'bad');
      if (error.status === 507) toast(error.message);
      scheduleSave(RETRY_MS);
    }
  }

  /** A preview is nice to have. A problem with it must never stop the work itself being saved. */
  async function previewOf(state, kind, title) {
    try {
      const picture = await studio.picture(state, kind, title);
      return picture.length <= MAX_PICTURE_LENGTH ? picture : undefined;
    } catch (error) {
      console.error(error);
      return undefined;
    }
  }

  /** On a shared tablet another child may have signed in since. Their account must not get this work. */
  async function checkOwner() {
    if (owner !== null && !mustCheckOwner) return;
    const { profile } = await fetchSession();
    owner ??= profile.id;
    if (profile.id !== owner) throw new SaveError(401, 'unauthenticated', '');
    mustCheckOwner = false;
  }

  async function saveNow() {
    if (studio.isEmpty(doc.history.state, doc.kind) && doc.id === null) toast('Make something first, then save it!');
    else if (await save()) setStatus('Saved ✓', 'good');
  }

  async function mayReplace() {
    if (await save()) return true;
    return ask('This isn’t saved yet. Leave it behind?', 'Leave it');
  }

  async function leaveTo(path) {
    studio.quiet?.();
    if (await mayReplace()) location.assign(path);
  }

  // --- Opening ------------------------------------------------------------------------

  function rememberPlace() {
    if (doc.id !== null) lastOpen.set(doc.kind, doc.id);
    const query = doc.id === null ? `?kind=${doc.kind}` : `?id=${encodeURIComponent(doc.id)}`;
    history.replaceState(null, '', query);
  }

  function present(next) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    studio.quiet?.();
    doc = next;
    titleInput.value = doc.title;
    studio.show(doc.history.state, doc.kind);
    rememberPlace();
    refreshControls();
    setStatus(doc.id === null ? 'Ready' : 'Saved ✓', doc.id === null ? '' : 'good');
  }

  async function open(id) {
    const creation = await request('GET', idPath(id));
    if (!kinds.includes(creation.studioKind) || (studio.canOpen && !studio.canOpen(creation.studioKind, creation.data))) {
      throw new SaveError(404, 'wrong_studio', 'That was made in another studio');
    }
    const state = await studio.restore(creation.studioKind, creation.data);
    present({
      ...newDoc(creation.studioKind),
      id: creation.id,
      title: creation.title,
      isPinned: creation.isPinnedFridge,
      history: new History(state),
    });
  }

  /** Runs one opening at a time, and only once the current work is safe. */
  async function replaceWith(action) {
    if (isOpening) return;
    isOpening = true;
    try {
      studio.quiet?.();
      if (await mayReplace()) await action();
    } catch (error) {
      if (error.status === 401) signedOut();
      else toast(error instanceof SaveError ? error.message : 'That could not be opened');
    } finally {
      isOpening = false;
      refreshControls();
    }
  }

  const startNew = () =>
    replaceWith(() => {
      lastOpen.delete(doc.kind);
      present(newDoc(doc.kind));
    });

  async function openGallery() {
    await save();
    const list = h('ul', { class: 'gallery' });
    const dialog = openDialog('My work', list);
    try {
      const mine = await filterCompatibleCreations(await creations.list(), creations.get, {
        kinds,
        sharedKinds: studio.sharedKinds,
        canOpen: studio.canOpen,
      });
      list.append(...mine.map((creation) => card(creation, dialog)));
      if (mine.length === 0) list.append(h('li', {}, 'Nothing here yet. Your first masterpiece will be!'));
    } catch (error) {
      list.append(h('li', {}, error instanceof SaveError ? error.message : 'Your work could not be loaded'));
    }
  }

  function card(creation, dialog) {
    const item = h('li', {},
      h('button', {
        type: 'button',
        class: 'card',
        onclick: () => {
          dialog.close();
          void replaceWith(() => open(creation.id));
        },
      },
      creation.thumbnailUrl
        ? h('img', { src: `${creation.thumbnailUrl}?v=${Date.parse(creation.updatedAt)}`, alt: '', loading: 'lazy' })
        : h('span', { class: 'no-picture', 'aria-hidden': 'true' }, '🎨'),
      h('strong', {}, creation.title)),
      button('🗑', 'Delete', async () => {
        if (!(await ask(`Delete “${creation.title}” forever?`, 'Delete it'))) return;
        try {
          await saving;
          await request('DELETE', idPath(creation.id));
          item.remove();
          if (lastOpen.get(creation.studioKind) === creation.id) lastOpen.delete(creation.studioKind);
          if (doc.id === creation.id) present(newDoc(doc.kind));
        } catch (error) {
          toast(error instanceof SaveError ? error.message : 'That could not be deleted');
        }
      }, { class: 'quiet', 'aria-label': `Delete ${creation.title}` }),
    );
    return item;
  }

  async function togglePin() {
    const target = doc;
    if (!(await save())) return toast('Save it first, then pin it.');
    if (target.id === null) return toast('Make something first, then pin it!');
    try {
      const { isPinnedFridge } = await request(target.isPinned ? 'DELETE' : 'POST', `${idPath(target.id)}/pin`);
      target.isPinned = isPinnedFridge;
      toast(isPinnedFridge ? 'It’s on The Family Fridge!' : 'Taken off The Family Fridge.');
      refreshControls();
    } catch (error) {
      toast(error instanceof SaveError ? error.message : 'That did not work');
    }
  }

  // --- Time limits ----------------------------------------------------------------------

  let graceEndsAt = 0;
  let graceTimer;
  let hideDigits = false;

  function showGrace() {
    const left = Math.max(0, Math.ceil((graceEndsAt - Date.now()) / 1000));
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const isSafe = !isDirty();
    banner.querySelector('.grace-text').textContent = isSafe ? 'Your work is saved. See you next time!' : 'Saving your work now…';
    banner.querySelector('.grace-clock').textContent = hideDigits ? '' : clock;
    banner.querySelector('progress').value = left;
  }

  function startGrace(clockOffsetMs) {
    // Save before anything else. The banner can wait.
    void save();
    if (isGrace) return;
    isGrace = true;
    graceEndsAt = Date.now() + GRACE_MS;
    toasts.replaceChildren();
    banner.replaceChildren(
      h('strong', {}, 'Time is up! Let’s save your masterpiece.'),
      h('span', { class: 'grace-text' }),
      h('span', { class: 'grace-clock', 'aria-hidden': 'true' }),
      h('progress', { max: GRACE_MS / 1000, 'aria-label': 'Time left to save' }),
      h('a', { class: 'button', href: '/', onclick: leave }, 'I’m finished'),
    );
    banner.hidden = false;
    showGrace();
    graceTimer = setInterval(showGrace, 1000);
    // This page may have been opened halfway through. The clock may also have just been corrected,
    // so never promise more than the two minutes.
    fetchSession()
      .then((session) => {
        if (session.graceEndsAt) graceEndsAt = Math.min(graceEndsAt, Date.parse(session.graceEndsAt) - clockOffsetMs);
        hideDigits = session.accessibility.hideTimerDigits;
      })
      .catch(() => {});
  }

  function endGrace() {
    isGrace = false;
    banner.hidden = true;
    clearInterval(graceTimer);
  }

  function lower(title, text) {
    studio.quiet?.();
    isLocked = true;
    for (const dialog of document.querySelectorAll('dialog')) dialog.close();
    curtain.replaceChildren(
      h('div', {},
        h('h2', {}, title),
        h('p', {}, text),
        h('p', {}, safety()),
        h('a', { class: 'button primary', href: '/' }, 'Go to KidNet Home'),
      ),
    );
    curtain.hidden = false;
    for (const element of document.body.children) if (element !== curtain) element.inert = true;
    curtain.querySelector('a').focus();
  }

  function safety() {
    if (!isDirty()) return 'Your work is saved.';
    return isSignedOut
      ? 'Your last few changes are not saved. If you can, sign in on another tab and come back to this one.'
      : 'Keep this page open, and your last few changes will be saved when you are back.';
  }

  function raise() {
    if (!isLocked) return;
    isLocked = false;
    curtain.hidden = true;
    for (const element of document.body.children) element.inert = false;
  }

  function signedOut() {
    isSignedOut = true;
    mustCheckOwner = true;
    lower('You’re signed out', 'Sign in again to carry on creating.');
  }

  const live = {
    onWindDown(level, clockOffsetMs) {
      if (level === 'grace_2m') return startGrace(clockOffsetMs);
      endGrace();
      toast(WARNINGS[level]);
      void save();
    },
    onStatus(next) {
      endGrace();
      if (next !== 'active') {
        const [title, text] = LOCKS[next] ?? LOCKS.paused;
        lower(title, text);
      } else if (!isSignedOut) {
        raise();
        if (isDirty()) void save();
      }
    },
    onQuotaTick({ remainingTotal, wingRemaining }) {
      if (isGrace && remainingTotal !== 0 && wingRemaining?.create !== 0) endGrace();
    },
    onSignedOut: signedOut,
  };
  const connection = connectLive(studio.slug, live);

  /** The same child may have signed in again on another tab. */
  async function comeBack() {
    if (!isSignedOut) return;
    try {
      await checkOwner();
    } catch {
      return;
    }
    isSignedOut = false;
    raise();
    void save();
    (await connection).connect();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return void comeBack();
    studio.quiet?.();
    void save();
  });
  addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || isLocked) return;
    const key = event.key.toLowerCase();
    const isTyping = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if (key === 's') void saveNow();
    else if (isTyping || document.querySelector('dialog')) return;
    else if (key === 'z') step(event.shiftKey ? 'redo' : 'undo');
    else if (key === 'y') step('redo');
    else return;
    event.preventDefault();
  });

  const api = {
    get state() {
      return doc.history.state;
    },
    get kind() {
      return doc.kind;
    },
    get title() {
      return titleOf(doc);
    },
    toast,
    /** Records a change made by the child. The studio has already drawn it. */
    change(state, mergeKey) {
      doc.history.push(state, mergeKey);
      touch();
    },
    /** Swaps to the studio's other kind of project, going back to the one last open there. */
    switchKind(kind) {
      if (kind === doc.kind) return Promise.resolve();
      return replaceWith(async () => {
        const id = lastOpen.get(kind);
        if (id === undefined) present(newDoc(kind));
        else await open(id);
      });
    },
  };

  // --- Starting -----------------------------------------------------------------------------

  async function begin(id) {
    try {
      const session = await fetchSession();
      owner ??= session.profile.id;
      hideDigits = session.accessibility.hideTimerDigits;
      document.documentElement.classList.toggle('easy-read', session.accessibility.dyslexiaFont);
      // Drawing may already have begun, and must not be swapped for the older work.
      if (id && doc.revision === 0) await open(id);
    } catch (error) {
      if (error.status === 401) signedOut();
      else if (id) toast('That could not be opened, so here is a new one.');
    }
  }

  const query = new URLSearchParams(location.search);
  present(newDoc(kinds.includes(query.get('kind')) ? query.get('kind') : kinds[0]));
  void begin(query.get('id'));
  return api;
}
