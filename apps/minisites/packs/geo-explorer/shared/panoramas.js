/** Paints or loads the 360° pictures, one at a time, and remembers the last few. */
import { loadPhoto } from './pano3d.js';
import { paintScene } from './scene-painter.js';

const KEEP = 3;

export class Panoramas {
  constructor() {
    this.ready = new Map();
    this.job = null;
  }

  #remember(key, picture) {
    this.ready.delete(key);
    this.ready.set(key, picture);
    // A large picture takes up to 32 MB, so only a few stay.
    while (this.ready.size > KEEP) this.ready.delete(this.ready.keys().next().value);
    return picture;
  }

  async #make(place, width, signal, onProgress) {
    if (place.photoUrl) {
      try {
        return await loadPhoto(place.photoUrl, { north: place.photoNorth ?? 0 });
      } catch {
        // A photo that is missing or broken: the painting is always there.
      }
    }
    return paintScene(place.id, { width, signal, onProgress });
  }

  /** The best picture that is ready now, if there is one. */
  peek(place) {
    return this.ready.get(`${place.id} 4096`) ?? this.ready.get(`${place.id} 2048`) ?? null;
  }

  /**
   * Makes a picture. A new call stops the one before it, unless both want the same picture. Resolves with
   * `null` when something newer took over.
   */
  async paint(place, width, { onProgress = () => {} } = {}) {
    const key = `${place.id} ${width}`;
    if (this.ready.has(key)) return this.#remember(key, this.ready.get(key));
    if (this.job?.key === key) {
      this.job.listeners.push(onProgress);
      return this.job.promise;
    }
    this.job?.control.abort();
    const control = new AbortController();
    const listeners = [onProgress];
    const promise = this.#make(place, width, control.signal, (share) => listeners.forEach((listen) => listen(share)))
      .then((picture) => (control.signal.aborted ? null : this.#remember(key, picture)))
      .catch((error) => {
        if (control.signal.aborted) return null;
        throw error;
      })
      .finally(() => {
        if (this.job?.control === control) this.job = null;
      });
    this.job = { key, control, promise, listeners };
    return promise;
  }

  stop() {
    this.job?.control.abort();
    this.job = null;
  }
}
