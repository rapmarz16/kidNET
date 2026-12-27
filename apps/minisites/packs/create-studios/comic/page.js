import { escapeXml } from '../shared/dom.js';
import { STICKERS, isSticker } from '../shared/stickers.js';

export const PAGE = { width: 960, height: 720 };
const GAP = 16;
export const MAX_ITEMS = 24;
export const TONES = [
  ['#ffffff', 'Plain'], ['#cfe9fb', 'Day sky'], ['#28305e', 'Night'], ['#d5efc0', 'Meadow'],
  ['#ffe1a8', 'Desert'], ['#f7d0e0', 'Dream'], ['#ffb59c', 'Sunset'], ['#d9d3ee', 'Space fog'],
];
export const BUBBLES = { speech: 'Say', think: 'Think', shout: 'Shout' };
/** Rows of a page, as the number of panels in each. */
export const LAYOUTS = { 2: [2], 3: [1, 2], 4: [2, 2], 6: [3, 3] };

export const blankPanel = () => ({ tone: '#ffffff', caption: '', items: [] });
/** Always six panels, so that trying a smaller layout never throws a drawing away. */
export const blankComic = () => ({ layout: 4, panels: Array.from({ length: 6 }, blankPanel) });

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const number = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const text = (value, length) => (typeof value === 'string' ? value.slice(0, length) : '');

export function restoreComic(data) {
  if (!Array.isArray(data?.panels)) throw new Error('Not a comic');
  const items = (list) =>
    (Array.isArray(list) ? list : []).slice(0, MAX_ITEMS).flatMap((item) => {
      const place = { x: clamp(number(item?.x, 0.5), 0, 1), y: clamp(number(item?.y, 0.5), 0, 1), size: clamp(number(item?.size, 0.4), 0.1, 1.5) };
      if (item?.type === 'sticker' && isSticker(item.key)) return [{ type: 'sticker', key: item.key, flip: item.flip === true, ...place }];
      if (item?.type === 'bubble' && Object.hasOwn(BUBBLES, item.shape)) return [{ type: 'bubble', shape: item.shape, text: text(item.text, 120), ...place }];
      return [];
    });
  const panel = (saved) => ({
    tone: TONES.some(([tone]) => tone === saved?.tone) ? saved.tone : '#ffffff',
    caption: text(saved?.caption, 100),
    items: items(saved?.items),
  });
  return {
    layout: Object.hasOwn(LAYOUTS, data.layout) ? Number(data.layout) : 4,
    panels: Array.from({ length: 6 }, (_, i) => panel(data.panels[i])),
  };
}

export function panelBoxes(layout) {
  const rows = LAYOUTS[layout];
  const height = (PAGE.height - GAP * (rows.length + 1)) / rows.length;
  return rows.flatMap((count, row) => {
    const width = (PAGE.width - GAP * (count + 1)) / count;
    return Array.from({ length: count }, (_, column) => ({
      x: GAP + column * (width + GAP), y: GAP + row * (height + GAP), width, height,
    }));
  });
}

const measure = document.createElement('canvas').getContext('2d');
const FONT = "'Comic Sans MS', 'Comic Neue', 'Trebuchet MS', sans-serif";

function wrap(words, size, width) {
  measure.font = `700 ${size}px ${FONT}`;
  const fits = (line) => measure.measureText(line).width <= width;
  const lines = [];
  for (const paragraph of words.split('\n')) {
    let line = '';
    for (let word of paragraph.split(/\s+/)) {
      if (line !== '' && !fits(`${line} ${word}`)) {
        lines.push(line);
        line = '';
      }
      // A very long word is cut to fit.
      while (!fits(word)) {
        let length = [...word].length - 1;
        while (length > 1 && !fits([...word].slice(0, length).join(''))) length--;
        if (length < 1) break;
        lines.push([...word].slice(0, length).join(''));
        word = [...word].slice(length).join('');
      }
      line = line === '' ? word : `${line} ${word}`;
    }
    lines.push(line);
  }
  return lines;
}

const textLines = (lines, x, y, size) =>
  lines.map((line, i) => `<text x="${x}" y="${y + i * size * 1.2}" font-family="${FONT}" font-size="${size}" font-weight="700" text-anchor="middle" fill="#1d2b36">${escapeXml(line)}</text>`).join('');

function bubbleSvg({ shape, text: words, size }, x, y, panel) {
  const fontSize = clamp(size * 48, 12, 42);
  const lines = wrap(words || '…', fontSize, panel.width * 0.55);
  const halfWidth = Math.max(...lines.map((line) => measure.measureText(line).width)) / 2 + fontSize * 0.9;
  const halfHeight = (lines.length * fontSize * 1.2) / 2 + fontSize * 0.6;
  const words2 = textLines(lines, x, y - ((lines.length - 1) * fontSize * 1.2) / 2 + fontSize * 0.35, fontSize);
  const ink = 'fill="#ffffff" stroke="#1d2b36" stroke-width="3" stroke-linejoin="round"';
  if (shape === 'shout') {
    const points = Array.from({ length: 32 }, (_, i) => {
      const angle = (i / 32) * Math.PI * 2;
      const reach = i % 2 === 0 ? 1.5 : 1.18;
      return `${(x + Math.cos(angle) * halfWidth * reach).toFixed(1)},${(y + Math.sin(angle) * halfHeight * reach).toFixed(1)}`;
    });
    return `<polygon points="${points.join(' ')}" ${ink}/>${words2}`;
  }
  const box = `x="${x - halfWidth}" y="${y - halfHeight}" width="${halfWidth * 2}" height="${halfHeight * 2}" rx="${Math.min(halfHeight, fontSize * 1.2)}"`;
  const foot = y + halfHeight;
  if (shape === 'think') {
    return `<circle cx="${x - halfWidth * 0.45}" cy="${foot + 9}" r="8" ${ink}/><circle cx="${x - halfWidth * 0.6}" cy="${foot + 25}" r="5" ${ink}/><rect ${box} ${ink}/>${words2}`;
  }
  const left = x - halfWidth * 0.5;
  return `<rect ${box} ${ink}/><path d="M${left} ${foot - 2}l-8 26 28-26" ${ink}/><path d="M${left + 2} ${foot - 4}h16" stroke="#ffffff" stroke-width="6"/>${words2}`;
}

function itemSvg(item, panel) {
  const x = panel.x + item.x * panel.width;
  const y = panel.y + item.y * panel.height;
  if (item.type === 'bubble') return bubbleSvg(item, x, y, panel);
  const scale = (item.size * panel.height) / 100;
  // The clear square makes the gaps in a sticker easy to grab too.
  return `<g transform="translate(${x} ${y}) scale(${item.flip ? -scale : scale} ${scale}) translate(-50 -50)"><rect width="100" height="100" fill="#ffffff" fill-opacity="0"/>${STICKERS[item.key][1]}</g>`;
}

/** The whole page as SVG. `selected` marks a panel, and maybe an item in it, while editing. */
export function comicSvg({ layout, panels }, selected = null) {
  const parts = panelBoxes(layout).map((box, i) => {
    const { tone, caption, items } = panels[i];
    const area = `x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="6"`;
    const drawn = items.map((item, j) => {
      const isSelected = selected?.panel === i && selected.item === j;
      const ring = isSelected
        ? `<circle cx="${box.x + item.x * box.width}" cy="${box.y + item.y * box.height}" r="${Math.max(30, item.size * box.height * 0.6)}" fill="none" stroke="#7a2453" stroke-width="3" stroke-dasharray="8 6"/>`
        : '';
      return `<g data-item="${j}">${itemSvg(item, box)}</g>${ring}`;
    }).join('');
    let captionBox = '';
    if (caption) {
      const lines = wrap(caption, 18, box.width - 32).slice(0, 3);
      const height = lines.length * 21.6 + 14;
      captionBox = `<rect x="${box.x + 6}" y="${box.y + box.height - height - 6}" width="${box.width - 12}" height="${height}" fill="#fff6c9" stroke="#1d2b36" stroke-width="2"/>${textLines(lines, box.x + box.width / 2, box.y + box.height - height + 16, 18)}`;
    }
    const frame = selected?.panel === i ? 'stroke="#7a2453" stroke-width="7"' : 'stroke="#1d2b36" stroke-width="4"';
    return `<g data-panel="${i}"><clipPath id="panel-${i}"><rect ${area}/></clipPath><rect ${area} fill="${tone}"/><g clip-path="url(#panel-${i})">${drawn}${captionBox}</g><rect ${area} fill="none" ${frame}/></g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE.width} ${PAGE.height}" width="${PAGE.width}" height="${PAGE.height}"><rect width="100%" height="100%" fill="#ffffff"/>${parts.join('')}</svg>`;
}
