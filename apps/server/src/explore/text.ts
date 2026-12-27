/** Control characters, and invisible ones that can reorder or hide the text around them. */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\x00-\x09\x0b-\x1f\x7f-\x9f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

/** One line of plain text. */
export function cleanLine(value: string): string {
  return value.replace(/\s+/g, ' ').replace(UNSAFE, '').normalize('NFC').trim();
}

/** Plain text that keeps its line breaks, with at most one blank line in a row. */
export function cleanText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(UNSAFE, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .normalize('NFC')
    .trim();
}
