// A small Chrome DevTools Protocol driver, so the smoke test needs nothing beyond Node and a browser.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const { env } = process;
const CANDIDATES = [
  env.KIDNET_E2E_BROWSER,
  ...[env['PROGRAMFILES(X86)'], env.PROGRAMFILES, env.LOCALAPPDATA]
    .filter(Boolean)
    .flatMap((base) => [
      join(base, 'Microsoft/Edge/Application/msedge.exe'),
      join(base, 'Google/Chrome/Application/chrome.exe'),
    ]),
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

const TIMEOUT_MS = 10_000;

/** Runs in the page. Finds visible elements by accessible text, and never by implementation detail. */
const PAGE_HELPERS = `window.e2e = {
  visible: (el) => el.checkVisibility() && el.getClientRects().length > 0,
  text: (el) => (el.getAttribute('aria-label') ?? el.innerText ?? '').replace(/\\s+/g, ' ').trim(),
  find(selector, text, within) {
    const scope = within ? [...document.querySelectorAll('[aria-label]')].find((el) => el.getAttribute('aria-label') === within) : document;
    return [...(scope?.querySelectorAll(selector) ?? [])].find((el) =>
      this.visible(el) && !el.disabled && (this.text(el) === text || this.text(el).startsWith(text + ' ')));
  },
  control(label, within) {
    const scope = within ? [...document.querySelectorAll('[aria-label]')].find((el) => el.getAttribute('aria-label') === within) : document;
    for (const el of scope?.querySelectorAll('label') ?? []) {
      const name = el.querySelector('.field-label') ?? el;
      if (this.visible(el) && name.innerText.trim() === label) return el.querySelector('input, select, textarea');
    }
    return [...(scope?.querySelectorAll('input, select, textarea') ?? [])].find((el) => el.getAttribute('aria-label') === label);
  },
  has: (text) => document.body.innerText.replace(/\\s+/g, ' ').includes(text),
};`;

export class Browser {
  #socket;
  #nextId = 0;
  #pending = new Map();
  #sessions = new Map();

  static async launch(profileDir) {
    const path = CANDIDATES.find((candidate) => candidate && existsSync(candidate));
    if (!path) throw new Error('No Edge or Chrome found. Set KIDNET_E2E_BROWSER to its path.');
    const child = spawn(path, [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--mute-audio',
      'about:blank',
    ], { stdio: 'ignore' });

    const browser = new Browser();
    browser.name = path;
    browser.child = child;
    const portFile = join(profileDir, 'DevToolsActivePort');
    for (let i = 0; !existsSync(portFile); i++) {
      if (i > 100) throw new Error('The browser did not start');
      await sleep(100);
    }
    await sleep(100);
    const [port, wsPath] = (await readFile(portFile, 'utf8')).trim().split('\n');
    browser.#socket = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
    await new Promise((resolve, reject) => {
      browser.#socket.onopen = resolve;
      browser.#socket.onerror = reject;
    });
    browser.#socket.onmessage = ({ data }) => browser.#receive(JSON.parse(data));
    return browser;
  }

  #receive({ id, sessionId, method, params, result, error }) {
    if (id === undefined) {
      this.#sessions.get(sessionId)?.(method, params);
      return;
    }
    const { resolve, reject, name } = this.#pending.get(id);
    this.#pending.delete(id);
    if (error) reject(new Error(`${name}: ${error.message}`));
    else resolve(result);
  }

  send(name, params = {}, sessionId) {
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject, name });
      this.#socket.send(JSON.stringify({ id, method: name, params, sessionId }));
    });
  }

  /** A separate device: its own cookies, storage, screen and MAC address. */
  async device(options) {
    const { browserContextId } = await this.send('Target.createBrowserContext');
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page((method, params) => this.send(method, params, sessionId), options);
    this.#sessions.set(sessionId, (method, params) => page.onEvent(method, params));
    await page.prepare();
    return page;
  }

  async close() {
    await this.send('Browser.close').catch(() => {});
    if (this.child.exitCode === null) await new Promise((resolve) => this.child.once('exit', resolve));
  }
}

class Page {
  /** Console errors, page exceptions and requests to any other host. */
  problems = [];
  requestCount = 0;

  constructor(send, options) {
    this.send = send;
    Object.assign(this, options);
  }

  async prepare() {
    const { width, height, mac, timezone } = this;
    await Promise.all(['Page', 'Runtime', 'Log', 'Network'].map((domain) => this.send(`${domain}.enable`)));
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await this.send('Emulation.setTimezoneOverride', { timezoneId: timezone });
    await this.send('Network.setExtraHTTPHeaders', { headers: { 'x-kidnet-sim-mac': mac } });
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: `${PAGE_HELPERS}
      window.notesPlayed = 0;
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) { window.notesPlayed++; return start.apply(this, args); };` });
  }

  onEvent(method, params) {
    const checkUrl = (url) => {
      this.requestCount++;
      const { protocol, host } = new URL(url);
      const isLocal = ['data:', 'blob:', 'about:'].includes(protocol) || host === new URL(this.origin).host;
      if (!isLocal) this.problems.push(`external request: ${url}`);
    };
    if (method === 'Network.requestWillBeSent') checkUrl(params.request.url);
    if (method === 'Network.webSocketCreated') checkUrl(params.url);
    if (method === 'Runtime.exceptionThrown') {
      const { exception, text } = params.exceptionDetails;
      this.problems.push(`exception: ${exception?.description ?? text}`);
    }
    if (method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(params.type)) {
      this.problems.push(`console.${params.type}: ${params.args.map((arg) => arg.value ?? arg.description).join(' ')}`);
    }
    if (method === 'Log.entryAdded' && ['error', 'warning'].includes(params.entry.level)) {
      const { source, text, url = '' } = params.entry;
      const status = /status of (\d+)/.exec(text)?.[1];
      // Browsers log every 4xx answer. Only the ones a step provokes on purpose are allowed.
      const isExpected =
        (source === 'network' && status && this.isExpectedFailure(Number(status), new URL(url).pathname)) ||
        Boolean(this.isExpectedLog?.(params.entry));
      if (!isExpected) this.problems.push(`${source} ${params.entry.level}: ${text} ${url}`);
    }
  }

  async evaluate(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  async waitFor(expression, description = expression) {
    const deadline = Date.now() + TIMEOUT_MS;
    for (;;) {
      // Navigation can destroy the page's context between two checks.
      const value = await this.evaluate(expression).catch(() => null);
      if (value) return value;
      if (Date.now() > deadline) {
        const text = await this.evaluate('location.pathname + "\\n" + document.body.innerText').catch(String);
        throw new Error(`[${this.label}] timed out waiting for ${description}\n--- page ---\n${text.slice(0, 1500)}`);
      }
      await sleep(40);
    }
  }

  async goto(path) {
    await this.evaluate('window.stale = true');
    await this.send('Page.navigate', { url: this.origin + path });
    await this.waitFor('!window.stale && document.readyState === "complete"', `${path} to load`);
  }

  see(text) {
    return this.waitFor(`e2e.has(${JSON.stringify(text)})`, `text "${text}"`);
  }

  gone(text) {
    return this.waitFor(`!e2e.has(${JSON.stringify(text)})`, `text "${text}" to go away`);
  }

  at(path) {
    return this.waitFor(`location.pathname === ${JSON.stringify(path)}`, `path ${path}`);
  }

  /** A real mouse click, so anything covering the target makes the step fail. */
  async #clickElement(js, description) {
    const point = await this.waitFor(
      `(async () => {
        const el = ${js};
        if (!el || el.disabled) return null;
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        // Data that arrives late can move the target between measuring it and pressing it.
        const before = el.getBoundingClientRect();
        await new Promise((done) => setTimeout(done, 50));
        const box = el.getBoundingClientRect();
        if (!el.isConnected || el.disabled || box.x !== before.x || box.y !== before.y) return null;
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        const top = document.elementFromPoint(x, y);
        return top && (el.contains(top) || top.contains(el)) ? { x, y } : null;
      })()`,
      description,
    );
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  }

  click(text, within) {
    const args = [text, within].map((arg) => JSON.stringify(arg) ?? 'undefined').join(', ');
    return this.#clickElement(`e2e.find('button, a, summary', ${args})`, `button "${text}"`);
  }

  #control(label, within) {
    return `e2e.control(${JSON.stringify(label)}, ${JSON.stringify(within) ?? 'undefined'})`;
  }

  check(label, within) {
    return this.#clickElement(this.#control(label, within), `checkbox "${label}"`);
  }

  async fill(label, value, within) {
    const js = this.#control(label, within);
    await this.#clickElement(js, `field "${label}"`);
    await this.evaluate(`${js}.select()`);
    await this.send('Input.insertText', { text: value });
  }

  async choose(label, optionText, within) {
    const js = this.#control(label, within);
    await this.waitFor(`!!${js}`, `list "${label}"`);
    await this.evaluate(`(() => {
      const select = ${js};
      const option = [...select.options].find((o) => o.text === ${JSON.stringify(optionText)});
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, option.value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  }

  async screenshot(path) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(path, Buffer.from(data, 'base64'));
  }
}
