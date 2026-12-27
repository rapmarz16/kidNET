/** Small HTML helpers for pages and fragments that the server writes itself. */

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Safe in text and in quoted attributes. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char]!);
}

/** Like `escapeHtml`, but pure ASCII, so it reads the same in a page of any encoding. */
export function escapeAscii(text: string): string {
  return escapeHtml(text).replace(/[^\x20-\x7e]/gu, (char) => `&#${char.codePointAt(0)!};`);
}

const NAMED: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  colon: ':', sol: '/', bsol: '\\', tab: '\t', newline: '\n',
};

/** Decodes numeric references and the few named ones that matter for URLs and plain text. */
export function decodeEntities(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,7}));?/gi, (whole, hex, digits, name) => {
    if (name) return NAMED[String(name).toLowerCase()] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(digits);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

export interface TagAttribute {
  /** Lower case. */
  name: string;
  /** The value as written, still encoded. */
  value: string;
  /** Position of the value in the source, without its quotes. */
  start: number;
  end: number;
}

export interface Tag {
  /** Lower case. */
  name: string;
  isClosing: boolean;
  /** True when the tag ended with `/>` outside an attribute value. */
  selfClosing: boolean;
  attributes: TagAttribute[];
  start: number;
  /** Position just after the closing `>`. */
  end: number;
}

/** Their contents are text, so a `<` inside them does not start a tag. */
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes']);

const isSpace = (char: string | undefined) => char !== undefined && /[\t\n\f\r ]/.test(char);

/** Reads the tag at `start` the way browsers do, or returns `null` when it never ends. */
function readTag(html: string, start: number, isClosing: boolean): Tag | null {
  let i = start + (isClosing ? 2 : 1);
  const nameStart = i;
  while (i < html.length && !isSpace(html[i]) && html[i] !== '/' && html[i] !== '>') i++;
  const tag: Tag = {
    name: html.slice(nameStart, i).toLowerCase(),
    isClosing,
    selfClosing: false,
    attributes: [],
    start,
    end: 0,
  };
  let lastSlash = false;
  while (i < html.length) {
    while (isSpace(html[i]) || html[i] === '/') {
      if (html[i] === '/') lastSlash = true;
      i++;
    }
    if (html[i] === '>') return { ...tag, selfClosing: !isClosing && lastSlash, end: i + 1 };
    lastSlash = false;
    const attributeStart = i;
    // An equals sign at the very start belongs to the name.
    i++;
    while (i < html.length && !isSpace(html[i]) && !'/>='.includes(html[i]!)) i++;
    const name = html.slice(attributeStart, i).toLowerCase();
    let next = i;
    while (isSpace(html[next])) next++;
    if (html[next] !== '=') continue;
    i = next + 1;
    while (isSpace(html[i])) i++;
    const quote = html[i];
    let end: number;
    if (quote === '"' || quote === "'") {
      i++;
      end = html.indexOf(quote, i);
      if (end === -1) return null;
    } else {
      end = i;
      while (end < html.length && !isSpace(html[end]) && html[end] !== '>') end++;
    }
    tag.attributes.push({ name, value: html.slice(i, end), start: i, end });
    i = quote === '"' || quote === "'" ? end + 1 : end;
  }
  return null;
}

/** Every tag outside comments, scripts and other raw text, in order. */
export function* tagsOf(html: string): Generator<Tag> {
  let i = 0;
  while ((i = html.indexOf('<', i)) !== -1) {
    if (html.startsWith('<!--', i)) {
      // `<!-->` and `<!--->` are complete comments.
      const close = /^<!--(?:-?>)/.test(html.slice(i, i + 6)) ? html.indexOf('>', i) : closeOfComment(html, i + 4);
      if (close === -1) return;
      i = close + 1;
      continue;
    }
    if (html[i + 1] === '!' || html[i + 1] === '?') {
      const close = html.indexOf('>', i);
      if (close === -1) return;
      i = close + 1;
      continue;
    }
    const isClosing = html[i + 1] === '/';
    if (!/[a-z]/i.test(html[i + (isClosing ? 2 : 1)] ?? '')) {
      i++;
      continue;
    }
    const tag = readTag(html, i, isClosing);
    if (!tag) return;
    yield tag;
    i = tag.end;
    if (!isClosing && RAW_TEXT.has(tag.name)) {
      const close = new RegExp(`</${tag.name}[\\s/>]`, 'gi');
      close.lastIndex = i;
      const match = close.exec(html);
      if (!match) return;
      i = match.index;
    }
  }
}

function closeOfComment(html: string, from: number): number {
  const close = /--!?>/g;
  close.lastIndex = from;
  return close.exec(html) ? close.lastIndex - 1 : -1;
}
