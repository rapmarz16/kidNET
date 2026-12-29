import { copyFile, mkdir, mkdtemp, open, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, sep, extname } from 'node:path';
import { BYO_LICENSE, PERSONAL_NON_COMMERCIAL_LICENSES, slugSchema } from '@kidnet/shared';
import { z } from 'zod';
import { isPortablePath } from './files.js';
import { checkLicense, type LicenseOptions } from './license.js';
import { buildPack, verifyPack, type BuildResult } from './pack.js';

// Only local filenames and plain text cross into the viewer. In particular the
// sourceUrl in the curator's lock file is deliberately not a location field.
export const offlineText = z.string().trim().min(1).refine(
  (s) => !/(?:[a-z]+:\s*[/\\]|[/\\]{2})/i.test(s), 'external URLs are not allowed',
);
const photo = z.object({
  slug: slugSchema.optional(),
  id: slugSchema.optional(),
  title: offlineText,
  location: offlineText,
  country: offlineText,
  continent: offlineText,
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  projection: z.enum(['flat', 'equirectangular']),
  image: z.string().optional(),
  imagePath: z.string().optional(),
  author: offlineText,
  attribution: offlineText,
  licenseSpdx: offlineText,
  clues: z.array(offlineText).length(3),
  fact: offlineText,
  kiwixQuery: offlineText,
});

export interface GeoPhotoOptions extends LicenseOptions {
  outDir: string;
  slug?: string;
  title?: string;
}

async function localFile(root: string, file: string) {
  if (!isPortablePath(file)) throw new Error(`Unsafe local path: ${file}`);
  const resolved = await realpath(join(root, file));
  const rel = relative(root, resolved);
  if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep) || !(await stat(resolved)).isFile()) {
    throw new Error(`${file} must be a regular file inside the photo folder`);
  }
  return resolved;
}

async function checkPhoto(path: string, extension: string) {
  const handle = await open(path, 'r');
  try {
    const head = Buffer.alloc(12);
    await handle.read(head, 0, head.length, 0);
    const valid = extension === '.png' ? head.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      : extension === '.webp' ? head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8) === 'WEBP'
      : head.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
    if (!valid) throw new Error(`Image magic bytes do not match ${extension}: ${path}`);
  } finally {
    await handle.close();
  }
}

/** locations.json is an array (or {locations: [...]}) of lock entries with a relative image path. */
export async function buildGeoPhotoPack(folder: string, options: GeoPhotoOptions): Promise<BuildResult> {
  const root = await realpath(folder);
  const raw = JSON.parse(await readFile(await localFile(root, 'locations.json'), 'utf8'));
  const input = z.array(photo).min(1).parse(Array.isArray(raw) ? raw : raw?.locations);
  const seen = new Set<string>();
  const photos = input.map(({ image, imagePath, id, slug, ...fields }) => {
    const key = slugSchema.parse(slug ?? id);
    for (const name of new Set([key, id ?? key])) {
      if (seen.has(name)) throw new Error(`Duplicate location id or slug: ${name}`);
      seen.add(name);
    }
    const problem = checkLicense(fields.licenseSpdx, options);
    if (problem) throw new Error(`${key}: ${problem.message}`);
    if (fields.licenseSpdx === BYO_LICENSE) throw new Error('Photos require an explicit SPDX license');
    const file = image ?? imagePath;
    if (!file || (image && imagePath && image !== imagePath)) throw new Error(`${key}: specify one image path`);
    const extension = extname(file).toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) throw new Error(`Unsupported image: ${file}`);
    return { file, extension, data: { ...fields, slug: key, id: id ?? key, image: `images/${key}${extension}` } };
  });
  const locations = photos.map((p) => p.data);
  const licenses = [...new Set(locations.map((p) => p.licenseSpdx))];
  // Preserve the strictest license across mixed collections (never downgrade ShareAlike or NC to MIT).
  const LICENSE_PRECEDENCE = [
    ...PERSONAL_NON_COMMERCIAL_LICENSES,
    'AGPL-3.0',
    'GPL-3.0',
    'GPL-2.0',
    'EUPL-1.2',
    'CC-BY-SA-4.0',
    'CC-BY-SA-3.0',
    'CC-BY-4.0',
    'CC0-1.0',
  ];
  const licenseSpdx =
    LICENSE_PRECEDENCE.find((id) => licenses.includes(id)) ??
    (licenses.length === 1 ? licenses[0]! : 'MIT');
  const attribution = locations.map((p) => `${p.title} — ${p.author} (${p.licenseSpdx}). ${p.attribution}`).join('\n');
  return buildViewer({
    ...options, slug: options.slug ?? 'geo-photo-quest', title: options.title ?? 'Photo Quest',
    type: 'game_html5', summary: 'Find a place from a photo, drop a pin and discover its story.',
    licenseSpdx, license: `KidNet viewer (MIT). Photos credited individually: ${licenses.join(', ')}.`,
    attribution, body: geoBody, script: geoScript,
  }, async (dir) => {
    await mkdir(join(dir, 'images'));
    for (const { file, extension, data } of photos) {
      const dest = join(dir, data.image);
      await copyFile(await localFile(root, file), dest);
      await checkPhoto(dest, extension);
    }
    await writeFile(join(dir, 'locations.json'), JSON.stringify(locations));
  });
}

interface Viewer extends LicenseOptions {
  outDir: string;
  slug: string;
  title: string;
  type: 'game_html5' | 'atlas';
  summary: string;
  licenseSpdx: string;
  license: string;
  attribution: string;
  body: string;
  script: string;
}

/** Shared staging and KidNet chrome. Publish only after the actual archive verifies. */
export async function buildViewer(options: Viewer, populate: (dir: string) => Promise<void>): Promise<BuildResult> {
  const { outDir, type, summary, licenseSpdx, license, body, script } = options;
  const slug = slugSchema.parse(options.slug);
  const title = offlineText.pipe(z.string().max(48)).parse(options.title);
  const attribution = offlineText.parse(options.attribution);
  const pack = { slug, title, version: '1.0.0', license, attribution };
  const item = {
    slug, title, summary, type, licenseSpdx, license, attribution, genre: 'geography', wing: 'explore',
    executionModel: 'client_static', inputModes: ['touch', 'mouse'], minAge: 7, maxAge: 18,
    ageTiers: [2, 3, 4], accessLevelDefault: 'standard', tags: ['maps', 'geography'],
    entryPath: 'index.html', thumbnail: 'thumb.svg',
  };
  const scriptName = type === 'atlas' ? 'viewer.js' : 'app.js';
  const escaped = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped}</title><link rel="stylesheet" href="styles.css">
<script defer src="${scriptName}"></script></head><body>
<header><a href="/wing/explore">← Explore</a><h1>${escaped}</h1><span role="status" id="time"></span></header>
<main>${body}</main><p role="alert" id="error"></p></body></html>`;
  await mkdir(outDir, { recursive: true });
  const stage = await mkdtemp(join(outDir, '.offline-'));
  try {
    const dir = join(stage, 'app');
    await mkdir(dir);
    await populate(dir);
    const files = {
      'manifest.json': JSON.stringify({ schemaVersion: 1, pack, items: [item] }),
      'index.html': html, 'styles.css': styles, 'thumb.svg': thumbnail(type === 'atlas'),
      [scriptName]: `'use strict';\nconst slug = ${JSON.stringify(slug)};\n${commonScript}\n${script}`,
    };
    for (const [name, data] of Object.entries(files)) await writeFile(join(dir, name), data);
    const result = await buildPack(dir, stage, options);
    await verifyPack(result.file, options);
    const file = join(outDir, slug + '-1.0.0.kidpack');
    await rename(result.file, file);
    return { ...result, file };
  } finally {
    await rm(stage, { force: true, recursive: true, maxRetries: 3 });
  }
}

function thumbnail(atlas: boolean) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 300">
<defs><linearGradient id="dawn" x2="0" y2="1"><stop stop-color="#143868"/><stop offset="1" stop-color="#53c7ca"/></linearGradient></defs>
<rect width="480" height="300" rx="26" fill="url(#dawn)"/><circle cx="355" cy="86" r="51" fill="#ffd67e"/>
<path d="M0 230L135 62L222 170L280 119L480 244V300H0" fill="#16676b"/>
<path d="M80 130L135 62L182 120L141 104L127 122L116 107" fill="#ecfafc"/>
<path d="M0 205Q110 172 230 234T480 172V300H0" fill="#8dd3a5"/>
<path d="M0 272Q190 185 260 237T480 245" fill="none" stroke="#fff4cc" stroke-width="7" stroke-dasharray="15 12"/>
<g transform="translate(245 115)" stroke="#123653" stroke-width="7">
${atlas ? '<circle r="78" fill="#6bd9dc"/><ellipse rx="33" ry="78" fill="none"/><path d="M-78 0H78M-66-39H66M-66 39H66"/>'
    : '<path d="M0 118Q-69 33-69 0A69 69 0 1 1 69 0Q69 33 0 118" fill="#ff745d"/><circle r="29" fill="#fff2c4"/>'}
</g></svg>`;
}

const styles = `
* { box-sizing:border-box }
body { margin:0 auto; max-width:1320px; background:#f4f6ed; color:#143651; font:17px/1.45 system-ui,sans-serif; padding:1rem }
header,.tools { display:flex; align-items:center; gap:.65rem; flex-wrap:wrap; margin:.65rem 0 }
header { border-bottom:2px solid #cbdad5; padding-bottom:.7rem; margin-bottom:1rem }
h1,h2,p { margin:.3rem 0 } h1 { font-size:clamp(1.25rem,4vw,2rem); margin:auto }
h2 { font-size:1.2rem } a { color:#08615f; font-weight:bold }
section,article { background:white; border:1px solid #cbdad5; border-radius:20px; padding:1rem; min-width:0 }
article { background:#fff4cc; margin-top:.65rem } button,select { min-height:44px; max-width:100%; font:inherit; font-weight:650;
border:0; border-radius:12px; padding:.5rem .9rem; background:#dcefe9; color:#123653; cursor:pointer }
button:hover { background:#b8e1db } button.primary { background:#106862; color:white } button:disabled { opacity:.5; cursor:default }
canvas { display:block; width:100%; border-radius:13px; background:#143651; touch-action:none; cursor:grab }
canvas:active { cursor:grabbing } #map { cursor:crosshair }
.columns { display:grid; grid-template-columns:1.2fr 1fr; gap:1rem }
#error,#time { color:#a63217; font-weight:bold } small { display:block; overflow-wrap:anywhere }
@media(max-width:780px){ .columns {grid-template-columns:1fr} body,section {padding:.55rem} }
`;

const commonScript = String.raw`
const $ = id => document.getElementById(id);
const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
const fail = e => { $('error').textContent = e.message; };
function gestures(canvas, pan, zoom, tap) {
  let start, last;
  const point = e => {
    const rect = canvas.getBoundingClientRect();
    return [(e.clientX-rect.left)*canvas.width/rect.width, (e.clientY-rect.top)*canvas.height/rect.height];
  };
  canvas.onpointerdown = e => {
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    start = last = point(e);
  };
  canvas.onpointermove = e => {
    if (!last || !e.isPrimary) return;
    const p = point(e);
    if (start && Math.hypot(p[0]-start[0],p[1]-start[1]) < 5) return;
    start = null;
    pan(p[0]-last[0],p[1]-last[1]);
    last = p;
  };
  canvas.onpointerup = e => {
    if (!e.isPrimary) return;
    if (start && tap) tap(...point(e));
    last = start = null;
  };
  canvas.onpointercancel = () => { last = start = null; };
  canvas.onwheel = e => { e.preventDefault(); zoom(-Math.sign(e.deltaY)); };
}
function connect() {
  const url = new URL('/ws/session', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(url);
  let timer;
  const beat = () => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({type:'heartbeat',wing:'explore',itemId,active:active && !document.hidden}));
    }
    active = false;
  };
  socket.onmessage = e => {
    const message = JSON.parse(e.data);
    if (message.type === 'welcome') {
      clearInterval(timer);
      timer = setInterval(beat, message.heartbeatIntervalMs);
      beat();
    }
    if (message.type === 'wind_down') $('time').textContent =
      ({'10m':'Ten minutes left','5m':'Five minutes left','1m':'One minute left'})[message.level] || 'Time to finish up';
    if (message.type === 'state_change') {
      document.querySelector('main').hidden = message.status !== 'active';
      $('time').textContent = message.status === 'active' ? '' : 'Time for a break';
    }
  };
  socket.onclose = e => {
    clearInterval(timer);
    if (e.code === 4401) location.assign('/');
    else setTimeout(connect, 3000);
  };
}
let active = true, itemId = slug;
for (const name of ['pointerdown','keydown','wheel']) addEventListener(name, () => {active = true;}, {passive:true});
fetch('/api/catalog?wing=explore').then(r => r.json()).then(catalog => {
  itemId = catalog.items.find(item => item.slug === slug)?.id ?? slug;
}).catch(() => {});
if (typeof WebSocket !== 'undefined') connect();
`;

const geoBody = `
<div class="tools"><button id="mode">Explore All</button><select id="places" aria-label="Choose a landmark" hidden></select>
<strong id="round"></strong><button id="next" hidden>Next photo →</button></div>
<div class="columns"><section><canvas id="photo" width="840" height="520" aria-label="Mystery photo"></canvas>
<div class="tools"><button id="closer" aria-label="Zoom photo in">＋</button><button id="farther" aria-label="Zoom photo out">−</button>
<button id="reset">Reset photo</button><span id="hint"></span></div>
<div id="clues"><button id="clue">Show clue 1</button><ol id="list"></ol></div></section>
<section><h2 id="prompt">Where in the world?</h2><canvas id="map" width="960" height="480" aria-label="World map. Tap to drop a pin."></canvas>
<div class="tools"><button id="in" aria-label="Zoom map in">＋</button><button id="out" aria-label="Zoom map out">−</button>
<button id="world">World</button><button id="guess" class="primary" disabled>Check my pin</button></div>
<p id="score" role="status"></p><article id="answer" hidden><h2 id="name"></h2><p id="fact"></p>
<a id="link">Read more in Kiwix ↗</a><small id="credit"></small></article></section></div>`;

// Public domain Natural Earth 1:110m land outlines, simplified to ~0.62 degrees.
// Alternating longitude and latitude in tenths of a degree.
const coastlines = [
  [-596,-800,-602,-810,-663,-803],
  [-1592,-795,-1637,-786,-1612,-784],
  [-452,-780,-433,-800,-542,-806,-487,-780],
  [-1212,-735,-1187,-735,-1226,-737],
  [-1256,-735,-1240,-739,-1273,-735],
  [-990,-719,-962,-725,-1023,-719],
  [-685,-710,-688,-722,-711,-725,-750,-717,-721,-712,-717,-695,-703,-689],
  [-586,-642,-620,-648,-621,-662,-657,-680,-618,-707,-608,-737,-706,-766,-772,-767,-737,-779,-779,-784,-780,-792,-582,-832,-498,-817,-428,-821,-285,-803,-297,-793,-356,-795,-358,-783,-175,-751,-157,-745,-165,-739,-154,-731,-69,-709,-2,-716,77,-699,108,-708,134,-700,271,-705,339,-685,386,-698,545,-658,614,-680,689,-679,697,-692,678,-703,691,-707,679,-719,699,-723,739,-699,880,-662,897,-672,958,-674,997,-672,1028,-656,1062,-669,1136,-659,1198,-673,1348,-662,1351,-653,1375,-670,1455,-669,1488,-684,1543,-686,1616,-706,1712,-717,1693,-737,1661,-744,1636,-762,1647,-782,1670,-788,1618,-792,1598,-809,1694,-838,1800,-847,1800,-900,-1800,-900,-1800,-847,-1791,-841,-1700,-839,-1581,-854,-1431,-850,-1536,-837,-1529,-820,-1568,-811,-1506,-813,-1464,-803,-1553,-791,-1581,-780,-1584,-769,-1513,-774,-1461,-765,-1462,-754,-1352,-743,-1139,-737,-1076,-752,-1001,-749,-1025,-741,-1037,-726,-963,-736,-901,-733,-892,-726,-749,-739,-674,-725,-685,-697,-677,-673,-630,-646,-572,-635],
  [-677,-538,-650,-547,-692,-555,-747,-528,-711,-541,-693,-525],
  [-585,-511,-580,-519,-612,-518],
  [703,-497,687,-498,689,-486,705,-491],
  [1454,-408,1483,-409,1479,-432,1460,-435,1447,-412],
  [1730,-409,1742,-413,1731,-439,1715,-442,1693,-466,1667,-462],
  [1746,-362,1768,-379,1785,-377,1752,-417,1749,-399,1738,-395,1747,-374,1726,-345],
  [1784,-173,1786,-182,1774,-182],
  [1794,-168,1786,-166,1800,-161],
  [501,-136,504,-157,497,-157,471,-249,454,-256,440,-250,433,-221,444,-201,444,-162,477,-146,492,-120],
  [1436,-138,1454,-150,1464,-190,1488,-204,1531,-261,1529,-316,1500,-374,1463,-390,1450,-379,1436,-388,1406,-380,1396,-361,1381,-356,1382,-344,1368,-353,1378,-329,1360,-349,1343,-326,1313,-315,1261,-322,1237,-339,1199,-340,1180,-351,1150,-342,1157,-316,1133,-261,1142,-263,1134,-244,1141,-218,1142,-225,1167,-207,1209,-197,1257,-142,1271,-138,1296,-150,1306,-125,1326,-121,1324,-111,1365,-119,1355,-150,1402,-177,1425,-107],
  [1244,-101,1235,-102,1251,-87,1273,-84],
  [1179,-81,1191,-87,1167,-90],
  [1086,-68,1108,-65,1157,-84,1054,-69,1061,-59],
  [1347,-62,1342,-69,1345,-54],
  [1520,-55,1502,-63,1483,-57,1508,-55,1515,-42,1523,-43],
  [1305,-31,1308,-39,1279,-34],
  [1341,-12,1355,-34,1383,-17,1446,-39,1476,-61,1472,-74,1507,-106,1479,-101,1447,-76,1426,-93,1376,-84,1387,-73,1379,-54,1337,-35,1330,-41,1320,-28,1337,-22,1305,-9,1324,-4],
  [1252,14,1237,2,1202,2,1209,-14,1233,-6,1215,-19,1232,-53,1215,-46,1210,-26,1204,-55,1194,-54,1188,-28,1200,6],
  [1287,11,1281,-9,1279,22],
  [1058,-59,1026,-42,953,55,975,52,1038,1,1034,-7,1061,-31],
  [1179,18,1190,9,1178,8,1161,-40,1102,-29,1091,-5,1097,20,1130,31,1167,69,1192,54,1173,32],
  [1264,84,1254,56,1236,78,1219,72,1235,87,1255,90,1254,98],
  [812,62,799,68,801,98,818,75],
  [-609,101,-619,101,-611,109],
  [1240,103,1230,90,1224,97,1241,112],
  [1185,93,1172,84,1195,114],
  [1219,119,1231,116,1220,104],
  [1255,122,1258,110,1250,113,1248,101,1243,126],
  [1215,131,1213,122,1203,135],
  [1213,185,1222,185,1225,171,1217,143,1240,138,1241,125,1206,139,1210,145,1201,150,1199,164],
  [-769,179,-783,182,-762,179],
  [-726,199,-683,186,-714,176,-745,183,-723,187,-734,196],
  [1103,187,1087,185,1086,194,1108,201],
  [-1555,191,-1559,203,-1548,195],
  [-797,228,-742,203,-778,199,-771,204,-787,216,-818,226,-850,219,-823,232],
  [1212,228,1207,220,1201,236,1215,253],
  [-770,266,-772,259,-778,270],
  [1346,341,1342,332,1324,330,1329,341],
  [346,357,330,346,323,351],
  [155,382,151,366,124,376],
  [92,412,97,392,88,389,82,410],
  [1410,371,1403,351,1358,335,1351,346,1310,339,1320,331,1313,315,1302,314,1294,333,1326,354,1357,355,1367,373,1374,368,1394,382,1399,406,1414,414,1419,392],
  [96,422,92,414,85,423,94,430],
  [1439,442,1453,444,1455,433,1400,416,1420,456],
  [-637,466,-620,464,-644,467],
  [-1235,485,-1257,488,-1284,508,-1258,503],
  [-561,507,-568,498,-535,492,-531,467,-542,468,-542,478,-554,469,-593,476,-574,507,-554,516],
  [-1327,540,-1317,541,-1312,522,-1331,534],
  [1436,507,1447,490,1432,493,1426,479,1435,461,1427,467,1421,460,1422,542],
  [-68,523,-100,518,-92,529,-97,539,-67,552,-57,546],
  [127,556,121,548,109,558],
  [-1530,571,-1547,575,-1521,576],
  [-30,586,-41,576,-20,577,-31,560,17,527,14,513,-52,500,-34,514,-53,520,-42,523,-46,535,-29,540,-48,548,-50,558,-56,553,-61,568,-50,586],
  [-852,657,-801,637,-872,635],
  [-145,665,-136,651,-187,635,-228,640,-218,644,-240,649,-222,654,-243,656],
  [-759,671,-772,676,-751,680],
  [-1750,666,-1719,669,-1699,660,-1725,654,-1730,643,-1787,661,-1800,650,-1800,690],
  [-956,691,-998,694,-982,701],
  [1800,708,1787,711,1800,715],
  [-1787,709,-1800,715,-1776,713],
  [-905,695,-906,685,-892,693,-874,672,-855,699,-826,697,-813,692,-820,681,-813,676,-833,664,-858,666,-873,648,-932,620,-947,589,-932,588,-923,571,-823,551,-821,533,-799,512,-786,526,-798,547,-765,565,-785,588,-773,599,-781,623,-738,624,-696,611,-693,590,-676,582,-646,603,-614,570,-618,563,-573,546,-557,521,-600,502,-664,502,-711,468,-651,492,-642,487,-651,481,-645,462,-615,459,-605,470,-598,459,-654,435,-662,445,-644,453,-671,451,-707,430,-700,416,-737,409,-719,409,-740,408,-749,389,-755,395,-751,384,-759,372,-763,392,-770,382,-757,356,-813,314,-804,252,-817,259,-841,301,-892,303,-902,291,-938,297,-966,283,-979,224,-963,193,-944,181,-920,187,-908,193,-903,210,-871,215,-889,159,-834,153,-838,111,-814,88,-796,96,-768,86,-749,111,-718,124,-717,91,-714,110,-699,122,-682,106,-619,107,-624,99,-571,60,-540,58,-513,42,-500,17,-504,-1,-486,-2,-486,-12,-478,-6,-449,-16,-446,-27,-400,-29,-356,-51,-347,-73,-387,-131,-409,-219,-476,-249,-489,-287,-538,-344,-562,-349,-584,-339,-568,-369,-592,-387,-623,-388,-627,-410,-651,-411,-650,-421,-635,-426,-652,-435,-656,-450,-673,-456,-676,-463,-656,-472,-660,-481,-691,-507,-682,-523,-708,-529,-710,-538,-749,-523,-756,-487,-741,-469,-756,-466,-744,-441,-732,-445,-727,-424,-743,-432,-732,-393,-736,-372,-714,-324,-702,-198,-715,-174,-760,-146,-798,-72,-812,-61,-814,-47,-798,-27,-810,-22,-809,-11,-771,38,-782,83,-796,89,-809,72,-857,99,-875,133,-912,139,-947,162,-966,157,-1035,183,-1055,199,-1060,228,-1122,290,-1131,312,-1148,318,-1147,302,-1094,232,-1122,247,-1123,260,-1151,277,-1142,286,-1173,330,-1206,346,-1244,403,-1239,455,-1247,482,-1226,471,-1228,490,-1274,508,-1279,523,-1341,581,-1471,609,-1517,592,-1506,613,-1584,560,-1648,544,-1577,576,-1570,589,-1620,587,-1619,596,-1638,598,-1661,615,-1646,631,-1608,638,-1615,644,-1608,648,-1650,644,-1681,657,-1645,666,-1617,661,-1668,684,-1566,714,-1365,689,-1281,705,-1089,674,-1078,679,-1088,683,-1082,687,-1062,688,-1015,676,-977,686,-961,682,-961,673,-942,691,-965,701,-952,719,-915,702,-924,697],
  [-1142,731,-1147,727,-1099,730,-1082,717,-1084,731,-1065,731,-1045,710,-1011,696,-1027,695,-1024,688,-1133,685,-1173,700,-1124,704,-1179,705,-1184,709,-1161,713,-1194,716,-1179,727],
  [-1045,734,-1054,728,-1069,735],
  [-866,732,-858,725,-823,738,-807,721,-778,727,-722,716,-670,692,-688,687,-619,669,-639,650,-680,663,-647,634,-650,627,-688,637,-662,619,-748,647,-777,642,-786,646,-779,653,-740,655,-729,677,-790,702,-849,700,-899,712,-894,731,-858,738],
  [-1004,738,-974,738,-981,730,-965,726,-967,717,-993,714,-1025,725,-1004,727,-1015,734],
  [-932,728,-954,721,-960,734,-905,739],
  [-1205,714,-1231,709,-1259,719,-1239,737,-1249,743,-1155,735],
  [-936,750,-968,749,-949,756],
  [1451,756,1390,746,1370,753,1388,761],
  [-985,767,-977,763,-982,750,-1025,756,-1026,763],
  [-1082,762,-1057,755,-1122,744,-1139,747,-1118,752,-1177,752,-1154,765,-1091,755,-1105,764],
  [575,707,537,708,515,720,556,751,689,765,585,743,554,724],
  [-947,771,-892,756,-811,757,-798,749,-898,745,-971,768],
  [-1162,776,-1171,765,-1229,761],
  [1070,770,1141,758,1094,742,1232,730,1233,737,1270,736,1313,708,1323,718,1399,715,1391,724,1405,728,1495,722,1530,708,1590,709,1609,694,1678,696,1696,687,1708,690,1705,701,1757,699,1800,690,1800,650,1774,646,1792,623,1737,617,1703,599,1689,606,1635,599,1620,582,1632,576,1621,549,1568,510,1554,554,1559,568,1637,611,1645,626,1601,605,1593,618,1567,614,1542,598,1550,591,1422,590,1351,547,1382,538,1399,542,1414,522,1401,484,1382,463,1349,434,1323,433,1275,398,1295,368,1291,351,1265,344,1261,367,1269,369,1247,381,1253,396,1211,389,1222,404,1216,409,1180,392,1175,387,1189,374,1224,375,1192,349,1219,317,1217,282,1159,228,1108,214,1104,203,1085,217,1059,198,1093,134,1092,117,1052,86,1051,99,1001,134,992,92,1030,55,1042,13,1014,28,1001,65,983,78,988,114,972,169,954,157,942,160,943,182,914,228,870,215,865,202,803,159,799,104,775,80,735,160,726,214,705,209,664,254,574,257,565,271,547,265,515,279,501,301,480,300,508,248,516,258,518,240,540,241,564,264,568,242,598,223,577,189,553,172,435,126,426,168,346,281,349,295,339,276,324,299,355,231,369,220,375,186,433,124,427,117,446,104,511,120,510,106,477,42,403,-26,392,-47,388,-65,405,-108,408,-147,395,-167,348,-198,356,-237,326,-257,322,-288,282,-328,258,-339,196,-348,184,-341,182,-317,152,-271,143,-221,118,-181,137,-107,119,-50,88,-11,94,37,85,48,59,43,43,63,-20,47,-90,48,-124,73,-166,122,-176,147,-161,181,-170,219,-144,263,-96,299,-93,326,-59,358,-22,352,15,366,95,374,111,369,103,338,191,303,215,328,289,309,310,316,338,310,360,346,362,367,276,367,262,395,292,412,335,420,383,409,417,420,367,452,391,473,350,463,363,451,339,444,325,453,333,461,307,466,277,426,288,411,226,403,240,377,231,379,225,364,194,403,195,417,131,457,123,454,126,441,185,402,169,404,171,389,161,380,154,400,89,444,65,431,31,431,30,419,8,410,1,387,-21,367,-54,359,-65,369,-89,369,-94,430,-14,440,-12,460,-46,487,-16,486,-19,498,13,501,47,531,81,535,85,571,106,577,109,565,97,555,109,540,197,544,213,552,216,574,241,570,244,584,233,592,291,600,229,598,213,607,215,632,254,651,222,657,214,644,178,627,171,613,188,601,168,587,159,561,129,554,104,595,84,583,57,586,50,620,105,645,148,678,245,710,282,712,313,705,300,702,311,696,365,691,411,675,384,660,332,666,348,659,349,644,370,638,372,651,396,645,404,648,398,655,421,665,439,661,445,668,435,686,463,683,468,677,456,670,463,667,537,689,545,688,535,682,599,683,611,689,606,699,685,681,692,686,669,695,667,710,692,728,726,728,718,714,726,690,737,684,713,663,724,662,751,678,749,690,736,696,744,706,731,714,749,721,747,728,757,723,753,713,764,712,759,719,776,723,815,718,805,736,868,739,860,745,872,751,1008,764,1044,777],
  [247,779,207,777,229,785],
  [-1001,783,-1052,784,-1042,787,-1055,793],
  [1051,783,994,779,1021,793],
  [183,797,215,790,159,768,104,797],
  [254,804,274,801,230,794,174,803],
  [999,789,950,790,912,803,959,813,1002,798],
  [-870,797,-858,793,-908,782,-967,802,-924,813],
  [-685,831,-618,826,-712,798,-769,793,-754,785,-806,762,-895,765,-878,772,-883,779,-850,775,-880,784,-851,793,-869,803,-818,805,-876,805,-916,819],
  [-271,835,-208,827,-319,822,-221,817,-232,812,-158,819,-122,813,-200,802,-177,801,-197,788,-185,770,-217,766,-198,761,-196,752,-207,752,-194,743,-236,733,-223,722,-248,723,-218,707,-255,714,-252,708,-264,702,-223,701,-398,655,-428,627,-434,601,-483,609,-516,636,-540,672,-509,699,-547,696,-544,708,-514,706,-558,717,-547,726,-586,755,-685,761,-714,770,-668,774,-733,780,-657,794,-680,801,-627,818,-504,824,-445,817,-468,826],
];

const geoScript = `const land = ${JSON.stringify(coastlines)};\n` + String.raw`
const map = $('map'), photo = $('photo');
const ctx = map.getContext('2d'), view = photo.getContext('2d');
const rad = Math.PI/180;
let places, index = 0, place, pin, revealed, browsing = false, clues;
let scale, mx, my, progress, frame;
let image, pixels, zoom, px, py, photoFrame;

function paintPhoto() {
  if (!image || !image.naturalWidth) return;
  const w = photo.width, h = photo.height;
  if (!pixels) {
    const s = zoom * Math.min(w/image.width, h/image.height);
    const dx = Math.max(0, (s*image.width-w)/2), dy = Math.max(0, (s*image.height-h)/2);
    px = clamp(px,-dx,dx);
    py = clamp(py,-dy,dy);
    view.clearRect(0,0,w,h);
    view.drawImage(image, px+(w-image.width*s)/2, py+(h-image.height*s)/2, image.width*s, image.height*s);
    return;
  }
  // Rotate each perspective ray by pitch, then sample spherical longitude and latitude.
  const out = view.createImageData(w,h), focal = w*zoom/2;
  const cos = Math.cos(py), sin = Math.sin(py);
  const tw = pixels.width, th = pixels.height;
  for (let y=0; y<h; y++) {
    const up = h/2-y, vertical = up*cos + focal*sin, forward = focal*cos - up*sin;
    for (let x=0; x<w; x++) {
      const right = x-w/2;
      const longitude = Math.atan2(right, forward) + px;
      const latitude = Math.atan2(vertical, Math.sqrt(forward*forward+right*right));
      const u = ((Math.floor((longitude/(2*Math.PI)+.5)*tw)%tw)+tw)%tw;
      const v = clamp(Math.floor((.5-latitude/Math.PI)*th),0,th-1);
      const src = 4*(v*tw+u), dest = 4*(y*w+x);
      for (let c=0; c<4; c++) out.data[dest+c] = pixels.data[src+c];
    }
  }
  view.putImageData(out,0,0);
}
function zoomPhoto(step) {
  zoom = clamp(zoom*1.4**step,1,8);
  paintPhoto();
}
gestures(photo, (x,y) => {
  if (pixels) {
    px -= x*2/(photo.width*zoom);
    py = clamp(py+y*2/(photo.width*zoom),-Math.PI/2,Math.PI/2);
  } else { px += x; py += y; }
  cancelAnimationFrame(photoFrame);
  photoFrame = requestAnimationFrame(paintPhoto);
}, zoomPhoto);
$('closer').onclick = () => zoomPhoto(1);
$('farther').onclick = () => zoomPhoto(-1);
$('reset').onclick = () => { zoom=1; px=py=0; paintPhoto(); };

function loadPhoto() {
  const current = image = new Image();
  pixels = null;
  zoom=1;
  px=py=0;
  view.clearRect(0,0,photo.width,photo.height);
  const sphere = place.projection === 'equirectangular';
  $('hint').textContent = sphere ? '360° · Drag to look around' : 'Zoom in, then drag';
  current.onload = () => {
    if (image !== current) return;
    if (sphere) {
      const texture = document.createElement('canvas');
      texture.width = Math.min(current.width,4096);
      texture.height = Math.min(current.height,2048);
      const source = texture.getContext('2d');
      source.drawImage(current,0,0,texture.width,texture.height);
      pixels = source.getImageData(0,0,texture.width,texture.height);
    }
    paintPhoto();
  };
  current.onerror = () => { if (image===current) fail(new Error('Could not display this photo.')); };
  current.src = place.image;
}

// Haversine central angle. The forward geodesic uses the same angle to trace the shortest arc.
function angle(a,b) {
  const h = Math.sin((b.lat-a.lat)*rad/2)**2 +
    Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;
  return 2*Math.asin(Math.sqrt(clamp(h,0,1)));
}
function arc(a,b) {
  const lat = a.lat*rad, end = b.lat*rad, dl = (b.lon-a.lon)*rad;
  const bearing = Math.atan2(Math.sin(dl)*Math.cos(end),
    Math.cos(lat)*Math.sin(end)-Math.sin(lat)*Math.cos(end)*Math.cos(dl));
  const distance = angle(a,b);
  ctx.beginPath();
  let previous;
  for (let i=0; i<=128*progress; i++) {
    const d = distance*i/128;
    const phi = Math.asin(clamp(Math.sin(lat)*Math.cos(d)+Math.cos(lat)*Math.sin(d)*Math.cos(bearing),-1,1));
    const lon = a.lon + Math.atan2(Math.sin(bearing)*Math.sin(d)*Math.cos(lat),
      Math.cos(d)-Math.sin(lat)*Math.sin(phi))/rad;
    const x = (lon+540)%360-180;
    if (previous===undefined || Math.abs(x-previous)>180) ctx.moveTo(x,-phi/rad);
    else ctx.lineTo(x,-phi/rad);
    previous = x;
  }
  ctx.strokeStyle = '#803156';
  ctx.lineWidth = 4/scale;
  ctx.stroke();
}
function marker(p, color) {
  ctx.beginPath();
  ctx.arc(p.lon,-p.lat,10/scale,0,Math.PI*2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3/scale;
  ctx.stroke();
}
function paintMap() {
  const w = map.width, h = map.height;
  mx = clamp(mx,180*scale*-1+w/2,180*scale-w/2);
  my = clamp(my,90*scale*-1+h/2,90*scale-h/2);
  ctx.fillStyle = '#abe1ed';
  ctx.fillRect(0,0,w,h);
  ctx.save();
  ctx.translate(w/2+mx,h/2+my);
  ctx.scale(scale,scale);
  ctx.lineWidth = 1/scale;
  ctx.strokeStyle = '#89c6da';
  ctx.beginPath();
  for (let i=-180; i<=180; i+=30) {
    ctx.moveTo(i,-90); ctx.lineTo(i,90);
    if (Math.abs(i)<=90) { ctx.moveTo(-180,i); ctx.lineTo(180,i); }
  }
  ctx.stroke();
  ctx.fillStyle='#fcf2c7';
  ctx.strokeStyle='#53867b';
  for (const ring of land) {
    ctx.beginPath();
    for (let i=0; i<ring.length; i+=2) ctx.lineTo(ring[i]/10,-ring[i+1]/10);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (pin && revealed) arc(pin,place);
  if (pin) marker(pin,'#b43756');
  if (revealed) marker(place,'#066852');
  ctx.restore();
}
function world() { mx=my=0; scale=map.width/360; paintMap(); }
function zoomMap(step) {
  const next = clamp(scale*1.6**step,map.width/360,80);
  mx *= next/scale; my *= next/scale; scale = next;
  paintMap();
}
gestures(map,(x,y) => { mx+=x; my+=y; paintMap(); },zoomMap,(x,y) => {
  if (revealed) return;
  pin = {lon:clamp((x-map.width/2-mx)/scale,-180,180),lat:clamp((map.height/2+my-y)/scale,-90,90)};
  $('guess').disabled = false;
  $('score').textContent = pin.lat.toFixed(1)+'° latitude · '+pin.lon.toFixed(1)+'° longitude';
  paintMap();
});
$('in').onclick = () => zoomMap(1);
$('out').onclick = () => zoomMap(-1);
$('world').onclick = world;
function showAnswer() {
  revealed = true;
  $('guess').hidden = $('clues').hidden = true;
  $('answer').hidden = $('next').hidden = false;
  $('name').textContent = place.title+' · '+place.location+', '+place.country;
  $('fact').textContent = place.fact;
  $('credit').textContent = place.author+' · '+place.licenseSpdx+' · '+place.attribution;
  $('link').href = '/kiwix/search?pattern='+encodeURIComponent(place.kiwixQuery);
  $('prompt').textContent = place.continent;
  world();
}
$('guess').onclick = () => {
  if (!pin || revealed) return;
  const km = angle(place,pin)*6371.0088;
  const points = Math.round(5000*Math.exp(-km/1800));
  $('score').textContent = Math.round(km)+' km / '+Math.round(km*.621371)+' mi away · '+points+' / 5,000 points';
  progress = 0;
  showAnswer();
  const start = performance.now();
  function tick(now) {
    progress = clamp((now-start)/1050,0,1);
    paintMap();
    if (progress<1) frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
};
function startRound() {
  cancelAnimationFrame(frame);
  place = places[index];
  pin = null;
  revealed = false;
  clues = 0;
  $('places').selectedIndex = index;
  $('places').hidden = !browsing;
  $('mode').textContent = browsing ? 'Play again' : 'Explore All';
  $('round').textContent = 'Photo '+(index+1)+' of '+places.length;
  $('score').textContent = browsing ? '' : 'Drag to pan. Tap the map to drop your pin.';
  $('error').textContent = '';
  $('prompt').textContent = 'Where in the world?';
  $('answer').hidden = $('next').hidden = $('guess').disabled = true;
  $('clues').hidden = $('guess').hidden = $('clue').disabled = false;
  $('clue').textContent = 'Show clue 1';
  $('list').replaceChildren();
  loadPhoto();
  if (browsing) showAnswer();
  else world();
}
$('clue').onclick = () => {
  const li = document.createElement('li');
  li.textContent = place.clues[clues++];
  $('list').append(li);
  $('clue').disabled = clues===3;
  $('clue').textContent = clues===3 ? 'All clues shown' : 'Show clue '+(clues+1);
};
$('mode').onclick = () => { browsing = !browsing; startRound(); };
$('places').onchange = e => { index=e.target.selectedIndex; startRound(); };
$('next').onclick = () => { index=(index+1)%places.length; startRound(); };
fetch('./locations.json').then(r => { if (!r.ok) throw new Error('Could not load locations.'); return r.json(); }).then(data => {
  places = data;
  for (const item of places) $('places').add(new Option(item.title));
  startRound();
}).catch(fail);
`;
