import { open, readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import type { PackFile } from './files.js';
import type { Issue } from './issues.js';

const MARKUP = new Set(['.html', '.htm', '.xhtml', '.svg']);
const SCRIPTS = new Set(['.js', '.mjs', '.cjs']);

const EXECUTABLE_EXTENSIONS = new Set([
  '.sh', '.bash', '.exe', '.bat', '.cmd', '.ps1', '.com', '.scr', '.msi', '.vbs',
  '.dll', '.so', '.dylib', '.jar', '.apk', '.deb', '.rpm',
]);
const EXECUTABLE_MAGIC: ReadonlyArray<readonly [string, string]> = [
  ['7f454c46', 'ELF binary'],
  ['4d5a', 'Windows executable'],
  ['feedface', 'Mach-O binary'],
  ['feedfacf', 'Mach-O binary'],
  ['cefaedfe', 'Mach-O binary'],
  ['cffaedfe', 'Mach-O binary'],
  ['cafebabe', 'Mach-O or Java binary'],
];

const VALUE = String.raw`\\?(?:"([^"]*)|'([^']*)|` + '`([^`]*)';
/** Attributes and DOM properties that load or open something. */
const LINK_ATTRIBUTE = new RegExp(
  String.raw`(?<![\w-]|xmlns:)(?:data-)?(?:src|href|srcset|poster|data|action|formaction|ping|background|manifest)\s*=\s*(?:${VALUE}|([^\s"'<>\`]+)))`,
  'gi',
);
const REFRESH = /\bcontent\s*=\s*["']?[\d.\s]*[;,]\s*url\s*=\s*["']?([^"'>]*)/gi;
const CSS_URL = /\burl\(\s*(?:\\?["'])?([^"')]*)/gi;
const CSS_IMPORT = /@import\s+\\?["']([^"']*)/gi;
const SRCDOC_ATTRIBUTE = /(?<![\w-])srcdoc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
/** Calls that fetch their first string argument, optionally after an HTTP method. */
const REQUEST_CALL = new RegExp(
  String.raw`\b(?:fetch|import|importScripts|require|WebSocket|EventSource|Worker|SharedWorker|Request|sendBeacon|open|getJSON|getScript|ajax|axios|get|post|load)\s*\(\s*(?:["'][A-Za-z]{3,7}["']\s*,\s*)?${VALUE})`,
  'g',
);
const MODULE_IMPORT = /\b(?:from|import)\s*["']([^"'\n]*)/g;
const LOCATION = /\blocation\s*=\s*["'`]([^"'`]*)/g;
const BARE_URL = /\bhttps?:(?:\\?\/){2}[^\s"'`<>\\)]+/gi;
/** Standard XML namespaces and doctype URIs are identifiers, never fetched over the network. */
const W3C_NAME =
  /^http:\/\/www\.w3\.org\/(?:1998\/Math\/MathML|1999\/(?:xhtml|xlink)|2000\/(?:svg|xmlns\/?)|XML\/1998\/namespace|TR\/(?:xhtml1|html4|SVG)[\w./-]*\.dtd)$/i;

/** Decodes HTML entities inside markup attributes (such as `srcdoc` or inline `style`). */
function decodeMarkupEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]{1,6});?/gi, (_, hex: string) => codePoint(parseInt(hex, 16)))
    .replace(/&#(\d{1,7});?/g, (_, digits: string) => codePoint(Number(digits)))
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&colon;/gi, ':')
    .replace(/&sol;/gi, '/')
    .replace(/&(?:tab|newline);/gi, '')
    .replace(/&amp;/gi, '&');
}

/** Undoes the ways a URL can be spelled that browsers still accept. */
function normalizeUrl(value: string): string {
  return (
    decodeMarkupEntities(value)
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x20]+/g, '')
      .replace(/^["']+|["']+$/g, '')
      .replace(/\\\//g, '/')
      .replace(/\\/g, '/')
  );
}

function codePoint(code: number): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}

const isExternal = (url: string) => /^(?:(?:https?|wss?|ftps?):|\/{2,}[^/])/i.test(url);

/** Finds references to other hosts in one HTML, CSS, JS or SVG file. */
export function scanText(path: string, text: string): Issue[] {
  const issues: Issue[] = [];
  const reported = new Set<string>();
  scanInto(path, text, reported, issues, null);
  return issues;
}

function scanInto(
  path: string,
  text: string,
  reported: Set<string>,
  issues: Issue[],
  fixedLine: number | null,
): void {
  const extension = fixedLine === null ? extname(path).toLowerCase() : '.html';

  const report = (severity: Issue['severity'], raw: string, index: number, message: string) => {
    const url = normalizeUrl(raw);
    if (reported.has(url)) return;
    reported.add(url);
    const shown = url.length > 120 ? `${url.slice(0, 120)}...` : url;
    const line = fixedLine ?? text.slice(0, index).split('\n').length;
    issues.push({ severity, code: 'external-url', path, line, message: `${message}: ${shown}` });
  };

  let scanSource = text;
  if (fixedLine === null && MARKUP.has(extension)) {
    // Scan decoded srcdoc markup separately and blank it out so outer patterns do not double-match escaped attributes.
    scanSource = text.replace(SRCDOC_ATTRIBUTE, (whole, dbl: string | undefined, sgl: string | undefined, offset: number) => {
      const inner = decodeMarkupEntities(dbl ?? sgl ?? '');
      const line = text.slice(0, offset).split('\n').length;
      scanInto(path, inner, reported, issues, line);
      return whole.replace(/[^\n]/g, ' ');
    });
  }

  const patterns = [LINK_ATTRIBUTE, REFRESH, CSS_URL, CSS_IMPORT];
  if (MARKUP.has(extension) || SCRIPTS.has(extension)) {
    patterns.push(REQUEST_CALL, MODULE_IMPORT, LOCATION);
  }
  for (const pattern of patterns) {
    for (const match of scanSource.matchAll(pattern)) {
      const isQuoted = pattern !== LINK_ATTRIBUTE || match[4] === undefined;
      // Unquoted values only exist in markup. In a script this would be a comment or a regex.
      if (!isQuoted && !MARKUP.has(extension)) continue;
      const value = match.slice(1).find((group) => group !== undefined) ?? '';
      // Only srcset holds several URLs, but no other URL contains a comma and then a scheme.
      for (const candidate of value.split(/,(?=\s*(?:https?:|\/\/))/i)) {
        if (isExternal(normalizeUrl(candidate))) {
          report('error', candidate, match.index, 'loads or links to another site');
        }
      }
    }
  }
  for (const match of scanSource.matchAll(BARE_URL)) {
    const url = normalizeUrl(match[0]);
    if (W3C_NAME.test(url) || [...reported].some((known) => known.startsWith(url))) continue;
    // Usually a license header or an error message, and CSP blocks it if it is not.
    report('warning', match[0], match.index, 'mentions another site');
  }
}

/** Why a file may not be packed, judging by its name and first bytes. */
export function checkExecutable(path: string, head: Buffer): string | null {
  const extension = extname(path).toLowerCase();
  if (EXECUTABLE_EXTENSIONS.has(extension)) return `${extension} files are not allowed`;
  const hex = head.toString('hex');
  const magic = EXECUTABLE_MAGIC.find(([prefix]) => hex.startsWith(prefix));
  if (magic) return `contains a ${magic[1]}`;
  // npm packages often leave a Node shebang in files that browsers load.
  if (hex.startsWith('2321') && !SCRIPTS.has(extension)) return 'is an executable script';
  return null;
}

export async function scanFile(file: PackFile): Promise<Issue[]> {
  const handle = await open(file.absolute, 'r');
  let head: Buffer;
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(4), 0, 4, 0);
    head = buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
  const executable = checkExecutable(file.path, head);
  if (executable) {
    return [{ severity: 'error', code: 'executable', path: file.path, message: executable }];
  }
  const extension = extname(file.path).toLowerCase();
  if (!MARKUP.has(extension) && !SCRIPTS.has(extension) && extension !== '.css') return [];
  const encoding = head[0] === 0xff && head[1] === 0xfe ? 'utf16le' : 'utf8';
  return scanText(file.path, await readFile(file.absolute, encoding));
}
