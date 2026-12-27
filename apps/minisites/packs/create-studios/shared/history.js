const LIMIT = 100;
const MERGE_MS = 1500;

/** Undo and redo over project states. States are never edited in place, so keeping them is cheap. */
export class History {
  #past = [];
  #future = [];
  #mergeKey = null;
  #changedAt = 0;

  constructor(state) {
    this.state = state;
  }

  get canUndo() {
    return this.#past.length > 0;
  }

  get canRedo() {
    return this.#future.length > 0;
  }

  /** Quick changes with the same `mergeKey`, such as typing one sentence, undo as one step. */
  push(state, mergeKey = null, now = Date.now()) {
    const isSameStep = mergeKey !== null && mergeKey === this.#mergeKey && now - this.#changedAt < MERGE_MS;
    if (!isSameStep) {
      this.#past.push(this.state);
      if (this.#past.length > LIMIT) this.#past.shift();
    }
    this.#mergeKey = mergeKey;
    this.#changedAt = now;
    this.#future = [];
    this.state = state;
  }

  undo() {
    if (!this.canUndo) return false;
    this.#future.push(this.state);
    this.state = this.#past.pop();
    this.#mergeKey = null;
    return true;
  }

  redo() {
    if (!this.canRedo) return false;
    this.#past.push(this.state);
    this.state = this.#future.pop();
    this.#mergeKey = null;
    return true;
  }
}
