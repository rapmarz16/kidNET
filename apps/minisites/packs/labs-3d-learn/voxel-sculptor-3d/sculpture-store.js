import { ApiFailure, api } from '../shared/kidnet-lab3d.js';
import { History, blank, countOf, fromData, isSculpture, toData } from './voxels.js';

/**
 * Keeps sculptures in the child's own creations, next to their pictures from Pixel & Paint. Saves by
 * itself a moment after every change, and at once when time runs out.
 */

const PATH = '/api/creations';
const KIND = 'pixel';
const AUTOSAVE_MS = 2500;
/** During the last two minutes there is no time to wait for a pause in the building. */
const GRACE_AUTOSAVE_MS = 500;
const RETRY_MS = 5000;
const MAX_PICTURE_LENGTH = 700_000;
const AT_ONCE = 4;
export const DEFAULT_TITLE = 'My sculpture';

const pathOf = (id) => `${PATH}/${encodeURIComponent(id)}`;

export class SculptureStore {
  /**
   * - `picture()`: a PNG data URL for the preview
   * - `onStatus(text, tone)`: tells the child how saving is going
   * - `onChange()`: the title, undo or pin state changed
   * - `onSignedOut()`: the session ended, so nothing can be saved
   */
  constructor({ picture, onStatus, onChange, onSignedOut }) {
    Object.assign(this, { picture, onStatus, onChange, onSignedOut });
    this.isGrace = false;
    this.isSignedOut = false;
    this.owner = null;
    this.mustCheckOwner = false;
    this.saving = null;
    this.timer = null;
    this.doc = this.#newDoc();
  }

  #newDoc(cells = blank()) {
    return { id: null, title: DEFAULT_TITLE, isPinned: false, history: new History(cells), revision: 0, savedRevision: 0 };
  }

  get cells() {
    return this.doc.history.state;
  }

  get isDirty() {
    const { doc } = this;
    return doc.revision !== doc.savedRevision && (doc.id !== null || countOf(this.cells) > 0);
  }

  // --- Changing ------------------------------------------------------------------------

  push(cells) {
    this.doc.history.push(cells);
    this.touch();
  }

  step(direction) {
    if (!this.doc.history[direction]()) return false;
    this.touch();
    return true;
  }

  rename(title) {
    this.doc.title = title;
    this.touch();
  }

  touch() {
    this.doc.revision++;
    this.onChange();
    if (!this.isDirty) return;
    this.onStatus('Not saved yet');
    this.#plan(this.isGrace ? GRACE_AUTOSAVE_MS : AUTOSAVE_MS);
  }

  /** Changes keep an already planned save, so building without a break cannot put it off forever. */
  #plan(delay) {
    this.timer ??= setTimeout(() => void this.save(), delay);
  }

  startGrace() {
    this.isGrace = true;
    return this.save();
  }

  // --- Saving ---------------------------------------------------------------------------

  /** Resolves to true once everything is safely stored. */
  async save(isLastTry = false) {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.saving) await this.saving;
    if (!this.isDirty) return true;
    if (this.isSignedOut) return false;
    // Another caller may have started while this one waited.
    this.saving ??= this.#persist(this.doc).finally(() => {
      this.saving = null;
    });
    const isSaved = await this.saving;
    return isSaved && (!this.isDirty || (!isLastTry && this.save(true)));
  }

  async #persist(doc) {
    const { revision } = doc;
    const input = { title: doc.title.trim() || DEFAULT_TITLE, data: toData(doc.history.state) };
    this.onStatus('Saving…', 'busy');
    try {
      await this.checkOwner();
      const thumbnail = this.#preview();
      if (thumbnail) input.thumbnail = thumbnail;
      const create = () => api(PATH, { method: 'POST', body: { studioKind: KIND, ...input } });
      let saved;
      if (doc.id === null) saved = await create();
      else {
        try {
          saved = await api(pathOf(doc.id), { method: 'PUT', body: input });
        } catch (error) {
          if (error.status !== 404) throw error;
          // It was deleted on another device while still open here, so keep this copy as a new one.
          this.mustCheckOwner = true;
          await this.checkOwner();
          saved = await create();
        }
      }
      doc.id = saved.id;
      doc.isPinned = saved.isPinnedFridge;
      doc.savedRevision = revision;
      if (doc === this.doc) {
        this.#rememberPlace();
        this.onChange();
        if (!this.isDirty) this.onStatus('Saved', 'good');
      }
      return true;
    } catch (error) {
      this.#failed(error);
      return false;
    }
  }

  #failed(error) {
    if (error.status === 401) this.signedOut();
    // It is saved as soon as KidNet opens again.
    else if (error.status === 403) this.onStatus('Waiting to save', 'bad');
    else if (error.status === 413) this.onStatus('Too big to save', 'bad');
    else {
      this.onStatus(error.status === 507 ? error.message : 'Could not save. Trying again…', 'bad');
      this.#plan(RETRY_MS);
    }
  }

  /** A preview is nice to have. A problem with it must never stop the sculpture itself being saved. */
  #preview() {
    try {
      const picture = this.picture();
      return picture.length <= MAX_PICTURE_LENGTH ? picture : null;
    } catch {
      return null;
    }
  }

  // --- Who is signed in --------------------------------------------------------------------

  /** On a shared tablet another child may have signed in since. Their account must not get this work. */
  async checkOwner() {
    if (this.owner !== null && !this.mustCheckOwner) return;
    const { profile } = await api('/api/session/me');
    this.owner ??= profile.id;
    if (profile.id !== this.owner) throw new ApiFailure(401, 'unauthenticated', 'Someone else is signed in now.');
    this.mustCheckOwner = false;
  }

  signedOut() {
    this.isSignedOut = true;
    this.mustCheckOwner = true;
    this.onSignedOut();
  }

  /** The same child may have signed in again on another tab. Resolves to true if so. */
  async comeBack() {
    if (!this.isSignedOut) return false;
    try {
      await this.checkOwner();
    } catch {
      return false;
    }
    this.isSignedOut = false;
    void this.save();
    return true;
  }

  // --- Opening ---------------------------------------------------------------------------------

  #rememberPlace() {
    history.replaceState(null, '', this.doc.id === null ? location.pathname : `?id=${encodeURIComponent(this.doc.id)}`);
  }

  #present(doc) {
    clearTimeout(this.timer);
    this.timer = null;
    this.doc = doc;
    this.#rememberPlace();
    this.onChange();
    this.onStatus(doc.id === null ? '' : 'Saved', 'good');
  }

  /** Starts a new sculpture. A starter counts as empty until the child changes something. */
  startNew(cells) {
    this.#present(this.#newDoc(cells));
  }

  async open(id) {
    await this.checkOwner();
    const creation = await api(pathOf(id));
    if (creation.studioKind !== KIND || !isSculpture(creation.data)) {
      throw new ApiFailure(404, 'wrong_studio', 'That was made in another studio.');
    }
    const cells = fromData(creation.data);
    this.#present({ ...this.#newDoc(cells), id: creation.id, title: creation.title, isPinned: creation.isPinnedFridge });
  }

  /**
   * The child's sculptures, newest first. Pictures from other studios share the same kind, so each
   * one is looked at before it is offered. `onFound` gets them in newest-first order.
   */
  async list(onFound) {
    const { creations } = await api(`${PATH}?studioKind=${encodeURIComponent(KIND)}`);
    const waiting = creations.filter(({ studioKind }) => studioKind === KIND);
    const matched = Array(waiting.length).fill(null);
    let cursor = 0;
    const look = async () => {
      while (cursor < waiting.length) {
        const index = cursor++;
        const next = waiting[index];
        const { data } = await api(pathOf(next.id)).catch(() => ({}));
        if (isSculpture(data)) matched[index] = next;
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, waiting.length) }, look));
    const found = matched.filter(Boolean);
    for (const item of found) onFound?.(item);
    return found.length;
  }

  async remove(id) {
    await this.saving;
    await api(pathOf(id), { method: 'DELETE' });
    if (this.doc.id === id) this.startNew();
  }

  async togglePin() {
    const { doc } = this;
    if (!(await this.save()) || doc.id === null) return null;
    const { isPinnedFridge } = await api(`${pathOf(doc.id)}/pin`, { method: doc.isPinned ? 'DELETE' : 'POST' });
    doc.isPinned = isPinnedFridge;
    this.onChange();
    return isPinnedFridge;
  }
}
