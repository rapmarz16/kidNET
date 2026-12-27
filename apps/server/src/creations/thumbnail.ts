import { crc32 } from 'node:zlib';
import { ApiError } from '../errors.js';

export const MAX_THUMBNAIL_BYTES = 1024 * 1024;
const MAX_PNG_SIDE = 4096;

export type ThumbnailFormat = 'png' | 'svg';

export interface Thumbnail {
  format: ThumbnailFormat;
  bytes: Buffer;
}

const invalid = (why: string) => new ApiError(400, 'invalid_thumbnail', `The preview picture ${why}`);

/** Decodes a `data:` URL preview. Throws unless it really is a small PNG or a script-free SVG. */
export function parseThumbnail(dataUrl: string): Thumbnail {
  const [, mime, base64] = /^data:(image\/png|image\/svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl) ?? [];
  if (!mime || !base64) throw invalid('must be a base64 PNG or SVG data URL');
  if ((base64.length / 4) * 3 > MAX_THUMBNAIL_BYTES + 2) {
    throw new ApiError(413, 'payload_too_large', 'The preview picture is too big');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.toString('base64') !== base64) throw invalid('is not valid base64');
  if (bytes.length > MAX_THUMBNAIL_BYTES) {
    throw new ApiError(413, 'payload_too_large', 'The preview picture is too big');
  }
  const format = mime === 'image/png' ? 'png' : 'svg';
  const problem = format === 'png' ? pngProblem(bytes) : svgProblem(bytes);
  if (problem) throw invalid(problem);
  return { format, bytes };
}

const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

/** Walks every chunk, so nothing can be hidden in a broken file or after its end. */
function pngProblem(bytes: Buffer): string | null {
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'is not a PNG';
  let offset = 8;
  let hasPixels = false;
  for (let index = 0; offset + 12 <= bytes.length; index++) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) return 'is cut short';
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    if (crc32(bytes.subarray(offset + 4, end - 4)) !== bytes.readUInt32BE(end - 4)) return 'is damaged';
    if ((index === 0) !== (type === 'IHDR')) return 'is not a valid PNG';
    if (type === 'IHDR') {
      if (length !== 13) return 'is not a valid PNG';
      const width = bytes.readUInt32BE(offset + 8);
      const height = bytes.readUInt32BE(offset + 12);
      if (width < 1 || height < 1) return 'is not a valid PNG';
      if (width > MAX_PNG_SIDE || height > MAX_PNG_SIDE) return 'has too many pixels';
    }
    if (type === 'IDAT') hasPixels = true;
    if (type === 'IEND') return hasPixels && end === bytes.length ? null : 'is not a valid PNG';
    offset = end;
  }
  return 'is cut short';
}

const SVG_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'title', 'desc', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'path', 'text', 'tspan', 'linearGradient', 'radialGradient', 'stop',
]);
const SVG_ATTRIBUTES = new Set([
  'xmlns', 'version', 'viewBox', 'preserveAspectRatio', 'width', 'height', 'id', 'class', 'role',
  'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'dx', 'dy', 'd', 'points',
  'pathLength', 'transform', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width',
  'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset',
  'stroke-miterlimit', 'opacity', 'color', 'offset', 'stop-color', 'stop-opacity', 'gradientUnits',
  'gradientTransform', 'spreadMethod', 'font-family', 'font-size', 'font-weight', 'font-style',
  'text-anchor', 'dominant-baseline', 'letter-spacing', 'aria-label', 'aria-hidden',
]);
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * Accepts only plain shapes and text. Everything not on the lists is refused, including styles,
 * links, comments, doctypes and entities, so there is no markup left that a browser could run or load.
 */
function svgProblem(bytes: Buffer): string | null {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return 'is not valid UTF-8';
  }
  text = text.replace(/^<\?xml version="1\.0"(?: encoding="(?:utf-8|UTF-8)")?\?>/, '').trim();
  const token = /([^<>&]+|&(?:amp|lt|gt|quot|apos);)|<(\/?)([A-Za-z]+)((?:\s+[\w:-]+="[^"<>&]*")*)\s*(\/?)>/y;
  const open: string[] = [];
  let isFinished = false;
  while (token.lastIndex < text.length) {
    const match = token.exec(text);
    if (!match || isFinished) return 'has SVG markup that is not allowed';
    const [, plain, isClosing, name, attributes, isEmpty] = match;
    if (plain !== undefined) {
      if (open.length === 0) return 'is not an SVG';
      continue;
    }
    if (!SVG_ELEMENTS.has(name!)) return `has a <${name}> element, which is not allowed`;
    if (open.length === 0 && (isClosing || name !== 'svg')) return 'is not an SVG';
    if (isClosing) {
      if (attributes || isEmpty || open.pop() !== name) return 'is not a well-formed SVG';
    } else {
      const seen = new Set<string>();
      for (const [, attribute, value] of attributes!.matchAll(/([\w:-]+)="([^"]*)"/g)) {
        if (!SVG_ATTRIBUTES.has(attribute!) || seen.has(attribute!)) {
          return `has a "${attribute}" attribute, which is not allowed`;
        }
        seen.add(attribute!);
        if (attribute === 'xmlns' ? value !== SVG_NAMESPACE : !isPlainValue(value!)) {
          return `has a "${attribute}" value that is not allowed`;
        }
      }
      if (open.length === 0 && !seen.has('xmlns')) return 'is not an SVG';
      if (!isEmpty) open.push(name!);
    }
    isFinished = open.length === 0;
  }
  return isFinished ? null : 'is not a well-formed SVG';
}

/** Allows `url(#id)` for gradients, and no other way of pointing at something. */
function isPlainValue(value: string): boolean {
  return !/[\\:]|url\s*\(|\/\//i.test(value.replace(/^url\(#[\w-]+\)$/, ''));
}
