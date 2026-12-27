import { svgImage } from './dom.js';

const eyes = (x1, x2, y, r = 4) => `<circle cx="${x1}" cy="${y}" r="${r}" fill="#1d2b36"/><circle cx="${x2}" cy="${y}" r="${r}" fill="#1d2b36"/>`;
const smile = (x, y, w = 14) => `<path d="M${x - w / 2} ${y}q${w / 2} ${w * 0.6} ${w} 0" fill="none" stroke="#1d2b36" stroke-width="3" stroke-linecap="round"/>`;

/** Original artwork, drawn for KidNet in a 100 by 100 box. */
export const STICKERS = {
  robot: ['Robot', `<path d="M50 6v12" stroke="#5b6b78" stroke-width="4"/><circle cx="50" cy="7" r="5" fill="#d62f3a"/><rect x="24" y="18" width="52" height="36" rx="9" fill="#4fb3f2"/><rect x="31" y="26" width="38" height="20" rx="8" fill="#fff"/>${eyes(42, 58, 34)}${smile(50, 40, 10)}<rect x="30" y="58" width="40" height="27" rx="6" fill="#2456c4"/><circle cx="42" cy="71" r="4" fill="#ffc928"/><circle cx="56" cy="71" r="4" fill="#7fc13d"/><path d="M29 63L15 74M71 63l14 11M41 85v10M59 85v10" stroke="#5b6b78" stroke-width="6" stroke-linecap="round"/>`],
  fox: ['Fox', `<path d="M70 82c22 4 25-15 17-27-2 12-11 14-19 15z" fill="#f27a1a"/><path d="M34 57h32l7 35H27z" fill="#f27a1a"/><path d="M43 62h14l3 30H40z" fill="#fff"/><path d="M20 10l19 13h22l19-13-3 32-27 22-27-22z" fill="#f27a1a"/><path d="M24 40l19 4 7 20-22-17zM76 40l-19 4-7 20 22-17z" fill="#fff"/>${eyes(39, 61, 38)}<circle cx="50" cy="59" r="5" fill="#1d2b36"/>`],
  cat: ['Cat', `<path d="M72 84c20 0 22-20 12-27" fill="none" stroke="#7a8791" stroke-width="7" stroke-linecap="round"/><ellipse cx="50" cy="75" rx="24" ry="19" fill="#7a8791"/><path d="M24 12l16 11h20l16-11v28a26 23 0 0 1-52 0z" fill="#98a5ae"/>${eyes(40, 60, 38)}<path d="M46 45h8l-4 5z" fill="#e85aa8"/>${smile(50, 51, 12)}<path d="M29 45H12M29 50l-15 5M71 45h17M71 50l15 5" stroke="#5b6b78" stroke-width="2"/><path d="M41 92v-9M59 92v-9" stroke="#5b6b78" stroke-width="3"/>`],
  owl: ['Owl', `<path d="M23 14l16 8h22l16-8v44c0 40-54 40-54 0z" fill="#8a4b22"/><ellipse cx="50" cy="67" rx="17" ry="20" fill="#f7c9a3"/><circle cx="38" cy="39" r="13" fill="#fff"/><circle cx="62" cy="39" r="13" fill="#fff"/>${eyes(39, 61, 39, 6)}<path d="M45 48h10l-5 9z" fill="#ffc928"/><path d="M23 50c-9 12-5 25 4 30zM77 50c9 12 5 25-4 30z" fill="#6b3816"/><path d="M41 91v5M59 91v5" stroke="#f27a1a" stroke-width="5" stroke-linecap="round"/>`],
  dino: ['Dinosaur', `<path d="M20 40l-6-9 11 2 1-11 9 9 6-9 3 12z" fill="#f27a1a"/><path d="M50 14h29a11 11 0 0 1 11 11v8a7 7 0 0 1-7 7H68v26c0 14-9 18-20 18H8c14-5 11-44 42-46z" fill="#7fc13d"/><circle cx="71" cy="24" r="4" fill="#1d2b36"/><path d="M74 34h15" stroke="#1d2b36" stroke-width="3" stroke-linecap="round"/><path d="M34 80v13M57 80v13" stroke="#1f8a4c" stroke-width="10" stroke-linecap="round"/><path d="M66 52l11 5" stroke="#1f8a4c" stroke-width="6" stroke-linecap="round"/>`],
  girl: ['Explorer', `<path d="M27 38c-6 20-3 27-7 32h60c-4-5-1-12-7-32z" fill="#3b2413"/><path d="M35 62h30l9 32H26z" fill="#23b5b0"/><circle cx="50" cy="39" r="22" fill="#a9683c"/><path d="M27 36c0-35 46-35 46 0-14 0-21-5-26-11-3 6-10 11-20 11z" fill="#3b2413"/>${eyes(42, 58, 42)}${smile(50, 49)}<path d="M37 70L20 82M63 70l17 12" stroke="#a9683c" stroke-width="7" stroke-linecap="round"/>`],
  hero: ['Hero', `<path d="M34 58L12 93h76L66 58z" fill="#d62f3a"/><path d="M35 59h30l4 35H31z" fill="#2456c4"/><path d="M50 65l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#ffc928"/><circle cx="50" cy="35" r="22" fill="#f7c9a3"/><path d="M28 33c-3-33 47-33 44 0-9-11-31-13-44 0z" fill="#8a4b22"/><path d="M29 32h42v5c-8 11-16 7-21 2-5 5-13 9-21-2z" fill="#d62f3a"/><circle cx="41" cy="37" r="4" fill="#fff"/><circle cx="59" cy="37" r="4" fill="#fff"/>${smile(50, 48)}`],
  ghost: ['Ghost', `<path d="M20 90V44c0-46 60-46 60 0v46l-12-9-9 9-9-9-9 9-9-9z" fill="#f4f1ff" stroke="#7443bd" stroke-width="4" stroke-linejoin="round"/>${eyes(40, 60, 42, 5)}<ellipse cx="50" cy="57" rx="6" ry="8" fill="#7443bd"/><circle cx="31" cy="52" r="4" fill="#f5b6d8"/><circle cx="69" cy="52" r="4" fill="#f5b6d8"/>`],
  rocket: ['Rocket', `<path d="M40 76h20l-10 21z" fill="#ffc928"/><path d="M31 50L15 75l17-4zM69 50l16 25-17-4z" fill="#d62f3a"/><path d="M50 4c25 21 24 47 14 72H36C26 51 25 25 50 4z" fill="#e9eff2" stroke="#7a8791" stroke-width="2"/><path d="M50 4c10 8 16 17 18 26H32c2-9 8-18 18-26z" fill="#d62f3a"/><circle cx="50" cy="45" r="10" fill="#4fb3f2" stroke="#2456c4" stroke-width="4"/>`],
  house: ['House', `<path d="M68 14h10v24H68z" fill="#8a4b22"/><path d="M18 46h64v46H18z" fill="#ffe1a8"/><path d="M8 50L50 12l42 38z" fill="#d62f3a"/><path d="M42 64h17v28H42z" fill="#8a4b22"/><circle cx="55" cy="79" r="2" fill="#ffc928"/><path d="M24 58h13v13H24zM64 58h13v13H64z" fill="#4fb3f2" stroke="#fff" stroke-width="3"/>`],
  tree: ['Tree', `<path d="M43 58h14l4 36H39z" fill="#8a4b22"/><circle cx="31" cy="46" r="20" fill="#1f8a4c"/><circle cx="69" cy="46" r="20" fill="#1f8a4c"/><circle cx="50" cy="29" r="24" fill="#2fa35c"/><circle cx="50" cy="52" r="18" fill="#2fa35c"/><circle cx="37" cy="36" r="4" fill="#d62f3a"/><circle cx="62" cy="31" r="4" fill="#d62f3a"/><circle cx="56" cy="54" r="4" fill="#d62f3a"/>`],
  flower: ['Flower', `<path d="M50 50v45" stroke="#1f8a4c" stroke-width="6"/><path d="M50 82c4-15 20-17 28-14-4 13-16 18-28 14z" fill="#7fc13d"/><g fill="#e85aa8"><circle cx="50" cy="17" r="13"/><circle cx="69" cy="31" r="13"/><circle cx="62" cy="53" r="13"/><circle cx="38" cy="53" r="13"/><circle cx="31" cy="31" r="13"/></g><circle cx="50" cy="37" r="12" fill="#ffc928"/>`],
  star: ['Star', '<path d="M50 6l13 29 31 3-23 21 7 31-28-16-28 16 7-31L6 38l31-3z" fill="#ffc928" stroke="#f27a1a" stroke-width="4" stroke-linejoin="round"/>'],
  heart: ['Heart', '<path d="M50 90C8 58 4 40 12 25c9-16 30-15 38 3 8-18 29-19 38-3 8 15 4 33-38 65z" fill="#d62f3a"/><path d="M23 35c1-8 7-11 13-10" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>'],
  sun: ['Sun', `<path d="M50 3v14M50 83v14M3 50h14M83 50h14M17 17l10 10M73 73l10 10M17 83l10-10M73 27l10-10" stroke="#f27a1a" stroke-width="7" stroke-linecap="round"/><circle cx="50" cy="50" r="26" fill="#ffc928"/>${eyes(41, 59, 46)}${smile(50, 54, 18)}`],
  cloud: ['Cloud', '<path d="M26 76a19 19 0 0 1-2-38 25 25 0 0 1 47-8 23 23 0 0 1 5 46z" fill="#fff" stroke="#4fb3f2" stroke-width="4"/>'],
  bolt: ['Zap', '<path d="M60 4L20 56h25l-9 40 45-56H55z" fill="#ffc928" stroke="#f27a1a" stroke-width="4" stroke-linejoin="round"/>'],
  boom: ['Boom', '<path d="M50 3l9 19 18-14-3 22 23-3-15 19 15 13-21 4 7 23-21-9-9 20-12-19-20 13 4-22-22-1 16-16L3 36l22-3-6-22 21 11z" fill="#f27a1a"/><path d="M50 24l6 12 12-6-3 13 13 3-10 8 6 11-14-1-5 13-8-11-13 7 2-14-13-3 11-8-6-12 14 2z" fill="#ffc928"/>'],
};

export const isSticker = (key) => typeof key === 'string' && Object.hasOwn(STICKERS, key);

export function stickerSvg(key) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200">${STICKERS[key][1]}</svg>`;
}

/** Every sticker as an image, ready to be drawn on a canvas without waiting. */
export async function loadStamps() {
  const entries = await Promise.all(Object.keys(STICKERS).map(async (key) => [key, await svgImage(stickerSvg(key))]));
  return new Map(entries);
}
