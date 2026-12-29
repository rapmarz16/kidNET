/**
 * Crisp 100% offline SVG vector flag generator for World Atlas Pro.
 * Renders authentic recognizable SVG flags (3:2 aspect, viewBox 0 0 60 40) with zero external assets.
 */

const h = (colors) => {
  const step = 40 / colors.length;
  return colors.map((c, i) => `<rect y="${(i * step).toFixed(2)}" width="60" height="${(step + 0.2).toFixed(2)}" fill="${c}"/>`).join('');
};
const hRatio = (bands) => {
  let y = 0;
  return bands.map(([c, frac]) => {
    const ht = frac * 40;
    const out = `<rect y="${y.toFixed(2)}" width="60" height="${(ht + 0.2).toFixed(2)}" fill="${c}"/>`;
    y += ht;
    return out;
  }).join('');
};
const v = (colors) => {
  const step = 60 / colors.length;
  return colors.map((c, i) => `<rect x="${(i * step).toFixed(2)}" width="${(step + 0.2).toFixed(2)}" height="40" fill="${c}"/>`).join('');
};
const nordic = (bg, outer, inner) =>
  `<rect width="60" height="40" fill="${bg}"/>` +
  (outer ? `<rect x="16" width="10" height="40" fill="${outer}"/><rect y="15" width="60" height="10" fill="${outer}"/>` : '') +
  `<rect x="18" width="6" height="40" fill="${inner}"/><rect y="17" width="60" height="6" fill="${inner}"/>`;
const star = (cx, cy, r, fill) => {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.4;
    pts.push(`${(cx + Math.cos(a) * rad).toFixed(1)},${(cy + Math.sin(a) * rad).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
};
const crescent = (cx, cy, r, bg, fg = '#fff') =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fg}"/><circle cx="${cx + r * 0.3}" cy="${cy}" r="${(r * 0.82).toFixed(1)}" fill="${bg}"/>`;
const unionJack = (w = 60, hgt = 40) => {
  const sx = w / 60;
  const sy = hgt / 40;
  return `<g transform="scale(${sx} ${sy})">` +
    `<rect width="60" height="40" fill="#012169"/>` +
    `<path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="8"/>` +
    `<path d="M0 0L60 40M60 0L0 40" stroke="#C8102E" stroke-width="4"/>` +
    `<path d="M30 0V40M0 20H60" stroke="#fff" stroke-width="12"/>` +
    `<path d="M30 0V40M0 20H60" stroke="#C8102E" stroke-width="7"/>` +
    `</g>`;
};
const triangleHoist = (stripes, triColor, emblem = '') =>
  `${h(stripes)}<polygon points="0,0 26,20 0,40" fill="${triColor}"/>${emblem}`;

/** Exact bespoke flags keyed by ISO-2 code. */
const EXACT = {
  US: () => {
    let s = '<rect width="60" height="40" fill="#fff"/>';
    for (let i = 0; i < 13; i += 2) s += `<rect y="${(i * 40 / 13).toFixed(2)}" width="60" height="${(40 / 13 + 0.1).toFixed(2)}" fill="#B22234"/>`;
    s += '<rect width="26" height="21.6" fill="#3C3B6E"/>';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 6; c++) {
        if ((r + c) % 2 === 0) s += `<circle cx="${(3 + c * 4).toFixed(1)}" cy="${(2.8 + r * 4).toFixed(1)}" r="1" fill="#fff"/>`;
      }
    }
    return s;
  },
  CN: () => `<rect width="60" height="40" fill="#DE2910"/>${star(10, 10, 5, '#FFDE00')}${star(18, 5, 1.8, '#FFDE00')}${star(21, 9, 1.8, '#FFDE00')}${star(21, 14, 1.8, '#FFDE00')}${star(18, 18, 1.8, '#FFDE00')}`,
  IN: () => `${h(['#FF9933', '#FFFFFF', '#138808'])}<circle cx="30" cy="20" r="5" fill="none" stroke="#000080" stroke-width="1.3"/><circle cx="30" cy="20" r="1.4" fill="#000080"/>`,
  GB: () => unionJack(),
  FR: () => v(['#002395', '#FFFFFF', '#ED2939']),
  DE: () => h(['#111111', '#DD0000', '#FFCE00']),
  IT: () => v(['#009246', '#FFFFFF', '#CE2B37']),
  ES: () => `${hRatio([['#AA151B', 0.25], ['#F1BF00', 0.5], ['#AA151B', 0.25]])}<rect x="14" y="15" width="7" height="10" rx="2" fill="#AA151B" stroke="#854d0e" stroke-width="0.9"/>`,
  JP: () => '<rect width="60" height="40" fill="#FFFFFF"/><circle cx="30" cy="20" r="11" fill="#BC002D"/>',
  KR: () => '<rect width="60" height="40" fill="#FFFFFF"/><path d="M21 20a9 9 0 0 1 18 0a4.5 4.5 0 0 1-9 0a4.5 4.5 0 0 0-9 0z" fill="#CD2E3A"/><path d="M39 20a9 9 0 0 1-18 0a4.5 4.5 0 0 1 9 0a4.5 4.5 0 0 0 9 0z" fill="#0047A0"/><g stroke="#111" stroke-width="1.8"><path d="M10 9l6-4M11.5 11.2l6-4M13 13.4l6-4M44 26.6l6 4M42.5 28.8l6 4M41 31l6 4"/></g>',
  KP: () => `${hRatio([['#024FA2', 0.17], ['#fff', 0.04], ['#ED1C27', 0.58], ['#fff', 0.04], ['#024FA2', 0.17]])}<circle cx="21" cy="20" r="7" fill="#fff"/>${star(21, 20, 5.5, '#ED1C27')}`,
  CA: () => `<rect width="60" height="40" fill="#fff"/><rect width="15" height="40" fill="#D80621"/><rect x="45" width="15" height="40" fill="#D80621"/><path d="M30 8l2.5 6 4.5-1.5-1.8 5 4.3 1.5-2.5 3 2.5 2-7.5 1 .5 6h-5l.5-6-7.5-1 2.5-2-2.5-3 4.3-1.5-1.8-5 4.5 1.5z" fill="#D80621"/>`,
  MX: () => `${v(['#006847', '#FFFFFF', '#CE1126'])}<circle cx="30" cy="20" r="4.5" fill="#7c4a1d"/><circle cx="30" cy="22" r="2.5" fill="#006847"/>`,
  BR: () => '<rect width="60" height="40" fill="#009C3B"/><polygon points="30,4 54,20 30,36 6,20" fill="#FFDF00"/><circle cx="30" cy="20" r="8.5" fill="#002776"/><path d="M22 18.5q8-3 16.5 2.5" fill="none" stroke="#fff" stroke-width="1.7"/>',
  AR: () => `${h(['#74ACDF', '#FFFFFF', '#74ACDF'])}<circle cx="30" cy="20" r="4.2" fill="#F6B40E" stroke="#85340A" stroke-width="0.6"/>`,
  CL: () => `<rect width="60" height="20" fill="#fff"/><rect y="20" width="60" height="20" fill="#D52B1E"/><rect width="20" height="20" fill="#0039A6"/>${star(10, 10, 5, '#fff')}`,
  CO: () => hRatio([['#FCD116', 0.5], ['#003893', 0.25], ['#CE1126', 0.25]]),
  EC: () => `${hRatio([['#FFD100', 0.5], ['#034EA2', 0.25], ['#ED1C24', 0.25]])}<circle cx="30" cy="20" r="4" fill="#8B5A2B" stroke="#FFD100" stroke-width="1"/>`,
  VE: () => `${h(['#FFCC00', '#00247D', '#CF142B'])}<path d="M21 22q9-6 18 0" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="1.8 2.2"/>`,
  PE: () => v(['#D91023', '#FFFFFF', '#D91023']),
  BO: () => h(['#D52B1E', '#F9E300', '#007934']),
  PY: () => `${h(['#D52B1E', '#FFFFFF', '#0038A8'])}<circle cx="30" cy="20" r="3.5" fill="#F9E300" stroke="#0038A8" stroke-width="0.8"/>`,
  UY: () => {
    let s = '<rect width="60" height="40" fill="#fff"/>';
    for (let i = 1; i < 9; i += 2) s += `<rect y="${(i * 40 / 9).toFixed(2)}" width="60" height="${(40 / 9).toFixed(2)}" fill="#0038A8"/>`;
    return s + '<rect width="22" height="22" fill="#fff"/><circle cx="11" cy="11" r="5" fill="#FCD116" stroke="#7c4a1d" stroke-width="0.8"/>';
  },
  RU: () => h(['#FFFFFF', '#0039A6', '#D52B1E']),
  UA: () => h(['#0057B7', '#FFD700']),
  PL: () => h(['#FFFFFF', '#DC143C']),
  NL: () => h(['#AE1C28', '#FFFFFF', '#21468B']),
  BE: () => v(['#111111', '#FAE042', '#ED2939']),
  IE: () => v(['#169B62', '#FFFFFF', '#FF883E']),
  PT: () => '<rect width="24" height="40" fill="#006600"/><rect x="24" width="36" height="40" fill="#FF0000"/><circle cx="24" cy="20" r="7" fill="#FFCC00"/><rect x="21" y="16" width="6" height="8" rx="2" fill="#D52B1E"/>',
  CH: () => '<rect width="60" height="40" fill="#D52B1E"/><rect x="26" y="8" width="8" height="24" fill="#fff"/><rect x="18" y="16" width="24" height="8" fill="#fff"/>',
  AT: () => h(['#ED2939', '#FFFFFF', '#ED2939']),
  CZ: () => triangleHoist(['#FFFFFF', '#D7141A'], '#11457E'),
  SK: () => `${h(['#FFFFFF', '#0B4EA2', '#EE1C25'])}<rect x="14" y="13" width="9" height="13" rx="3" fill="#EE1C25" stroke="#fff" stroke-width="1"/>`,
  HU: () => h(['#CD2A3E', '#FFFFFF', '#436F4D']),
  RO: () => v(['#002B7F', '#FCD116', '#CE1126']),
  BG: () => h(['#FFFFFF', '#00966E', '#D62612']),
  GR: () => {
    let s = '<rect width="60" height="40" fill="#0D5EAF"/>';
    for (let i = 1; i < 9; i += 2) s += `<rect y="${(i * 40 / 9).toFixed(2)}" width="60" height="${(40 / 9).toFixed(2)}" fill="#fff"/>`;
    return s + '<rect width="22" height="22.2" fill="#0D5EAF"/><rect x="8.8" width="4.4" height="22.2" fill="#fff"/><rect y="8.9" width="22" height="4.4" fill="#fff"/>';
  },
  SE: () => nordic('#006AA7', null, '#FECC00'),
  NO: () => nordic('#BA0C2F', '#FFFFFF', '#00205B'),
  DK: () => nordic('#C8102E', null, '#FFFFFF'),
  FI: () => nordic('#FFFFFF', null, '#003580'),
  IS: () => nordic('#02529C', '#FFFFFF', '#DC1E35'),
  TR: () => `<rect width="60" height="40" fill="#E30A17"/>${crescent(25, 20, 9.5, '#E30A17')}${star(37, 20, 4.2, '#fff')}`,
  IL: () => '<rect width="60" height="40" fill="#fff"/><rect y="4" width="60" height="5" fill="#0038B8"/><rect y="31" width="60" height="5" fill="#0038B8"/><polygon points="30,12 37,24 23,24" fill="none" stroke="#0038B8" stroke-width="1.6"/><polygon points="30,28 37,16 23,16" fill="none" stroke="#0038B8" stroke-width="1.6"/>',
  SA: () => '<rect width="60" height="40" fill="#006C35"/><path d="M16 17h28M19 21h22" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M18 28h24" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
  AE: () => `<rect width="16" height="40" fill="#FF0000"/><rect x="16" width="44" height="13.4" fill="#00732F"/><rect x="16" y="13.3" width="44" height="13.4" fill="#fff"/><rect x="16" y="26.6" width="44" height="13.4" fill="#111"/>`,
  QA: () => '<rect width="60" height="40" fill="#8A1538"/><polygon points="0,0 18,0 22,4 18,8 22,12 18,16 22,20 18,24 22,28 18,32 22,36 18,40 0,40" fill="#fff"/>',
  EG: () => `${h(['#CE1126', '#FFFFFF', '#111111'])}<circle cx="30" cy="20" r="3.5" fill="#C09300"/>`,
  ZA: () => '<rect width="60" height="20" fill="#E03C31"/><rect y="20" width="60" height="20" fill="#001489"/><path d="M0 0L24 20L0 40M24 20H60" fill="none" stroke="#fff" stroke-width="10"/><path d="M0 0L24 20L0 40M24 20H60" fill="none" stroke="#007749" stroke-width="6"/><polygon points="0,6 16,20 0,34" fill="#111" stroke="#FFB81C" stroke-width="2"/>',
  NG: () => v(['#008751', '#FFFFFF', '#008751']),
  KE: () => `${hRatio([['#111', 0.28], ['#fff', 0.05], ['#BB0000', 0.34], ['#fff', 0.05], ['#006600', 0.28]])}<ellipse cx="30" cy="20" rx="4.5" ry="9" fill="#BB0000" stroke="#fff" stroke-width="1"/>`,
  ET: () => `${h(['#078930', '#FCDD09', '#DA121A'])}<circle cx="30" cy="20" r="7.2" fill="#0F47AF"/>${star(30, 20, 5.2, '#FCDD09')}`,
  MA: () => `<rect width="60" height="40" fill="#C1272D"/>${star(30, 20, 7, '#006233')}`,
  DZ: () => `<rect width="30" height="40" fill="#006233"/><rect x="30" width="30" height="40" fill="#fff"/>${crescent(30, 20, 8, '#fff', '#D21034')}${star(34, 20, 3.2, '#D21034')}`,
  GH: () => `${h(['#CF0921', '#FCD20F', '#006B3F'])}${star(30, 20, 5, '#111')}`,
  AU: () => `<rect width="60" height="40" fill="#00008B"/>${unionJack(30, 20)}${star(15, 30, 4.2, '#fff')}${star(46, 12, 2.2, '#fff')}${star(40, 20, 2.2, '#fff')}${star(52, 18, 2.2, '#fff')}${star(46, 30, 2.5, '#fff')}`,
  NZ: () => `<rect width="60" height="40" fill="#00247D"/>${unionJack(30, 20)}${star(46, 10, 2.4, '#CC142B')}${star(41, 18, 2.2, '#CC142B')}${star(52, 17, 2.2, '#CC142B')}${star(46, 30, 2.6, '#CC142B')}`,
  PK: () => `<rect width="60" height="40" fill="#01411C"/><rect width="15" height="40" fill="#fff"/>${crescent(37, 20, 9, '#01411C')}${star(43, 15, 3.5, '#fff')}`,
  BD: () => '<rect width="60" height="40" fill="#006A4E"/><circle cx="27" cy="20" r="10.5" fill="#F42A41"/>',
  VN: () => `<rect width="60" height="40" fill="#DA251D"/>${star(30, 20, 9.5, '#FFFF00')}`,
  TH: () => hRatio([['#A51931', 0.167], ['#fff', 0.167], ['#2D2A4A', 0.333], ['#fff', 0.167], ['#A51931', 0.167]]),
  ID: () => h(['#FF0000', '#FFFFFF']),
  MY: () => {
    let s = '<rect width="60" height="40" fill="#fff"/>';
    for (let i = 0; i < 14; i += 2) s += `<rect y="${(i * 40 / 14).toFixed(2)}" width="60" height="${(40 / 14 + 0.1).toFixed(2)}" fill="#CC0001"/>`;
    return s + `<rect width="30" height="22.8" fill="#010066"/>${crescent(12, 11.4, 6.2, '#010066', '#FFCC00')}${star(19.5, 11.4, 4, '#FFCC00')}`;
  },
  PH: () => `<rect width="60" height="20" fill="#0038A8"/><rect y="20" width="60" height="20" fill="#CE1126"/><polygon points="0,0 26,20 0,40" fill="#fff"/><circle cx="10" cy="20" r="4.5" fill="#FCD116"/>`,
  SG: () => `<rect width="60" height="20" fill="#EF3340"/><rect y="20" width="60" height="20" fill="#fff"/>${crescent(13, 10, 6.2, '#EF3340')}${star(19, 7, 1.5, '#fff')}${star(22, 10, 1.5, '#fff')}${star(19, 13, 1.5, '#fff')}`,
  TW: () => `<rect width="60" height="40" fill="#FE0000"/><rect width="30" height="20" fill="#000095"/><circle cx="15" cy="10" r="5" fill="#fff"/>`,
  IR: () => `${h(['#239F40', '#FFFFFF', '#DA0000'])}<circle cx="30" cy="20" r="4" fill="#DA0000"/>`,
  IQ: () => `${h(['#CE1126', '#FFFFFF', '#111111'])}<path d="M22 20h16" stroke="#007A3D" stroke-width="2.5" stroke-linecap="round"/>`,
  CU: () => {
    let s = h(['#002A8F', '#fff', '#002A8F', '#fff', '#002A8F']);
    return `${s}<polygon points="0,0 26,20 0,40" fill="#CF142B"/>${star(9, 20, 5, '#fff')}`;
  },
  JM: () => '<rect width="60" height="40" fill="#009B3A"/><polygon points="0,0 25,20 0,40" fill="#111"/><polygon points="60,0 35,20 60,40" fill="#111"/><path d="M0 0L60 40M60 0L0 40" stroke="#FED100" stroke-width="6"/>',
  NP: () => '<rect width="60" height="40" fill="#eef4f5"/><polygon points="14,3 44,18 25,18 46,37 14,37" fill="#DC143C" stroke="#003893" stroke-width="2.6"/><circle cx="23" cy="29" r="3.5" fill="#fff"/><circle cx="22" cy="13" r="2.6" fill="#fff"/>',
  GL: () => '<rect width="60" height="20" fill="#fff"/><rect y="20" width="60" height="20" fill="#D00C33"/><path d="M14 20a10 10 0 0 1 20 0z" fill="#D00C33"/><path d="M14 20a10 10 0 0 0 20 0z" fill="#fff"/>',
  AQ: () => '<rect width="60" height="40" fill="#3A75C4"/><path d="M22 14l9-4 9 3 4 9-6 8-12 1-8-6 2-8z" fill="#fff"/>',
  HR: () => `${h(['#FF0000', '#FFFFFF', '#171796'])}<rect x="25" y="14" width="10" height="12" rx="2" fill="#FF0000" stroke="#fff" stroke-width="1"/>`,
  RS: () => h(['#C6363C', '#0C4076', '#FFFFFF']),
  SI: () => h(['#FFFFFF', '#005CE6', '#ED1C24']),
  BA: () => '<rect width="60" height="40" fill="#002395"/><polygon points="18,0 44,0 44,40" fill="#FECB00"/>',
  LU: () => h(['#EF3340', '#FFFFFF', '#00A3E0']),
  KZ: () => '<rect width="60" height="40" fill="#00AFCA"/><circle cx="30" cy="20" r="7" fill="#FEC50C"/>',
  MN: () => `<rect width="20" height="40" fill="#DA2032"/><rect x="20" width="20" height="40" fill="#0066B3"/><rect x="40" width="20" height="40" fill="#DA2032"/><circle cx="10" cy="20" r="4" fill="#FFD900"/>`,
  CR: () => hRatio([['#002B7F', 0.17], ['#fff', 0.17], ['#CE1126', 0.32], ['#fff', 0.17], ['#002B7F', 0.17]]),
  PA: () => `<rect width="30" height="20" fill="#fff"/><rect x="30" width="30" height="20" fill="#D21034"/><rect y="20" width="30" height="20" fill="#005293"/><rect x="30" y="20" width="30" height="20" fill="#fff"/>${star(15, 10, 4.2, '#005293')}${star(45, 30, 4.2, '#D21034')}`,
  KH: () => `${hRatio([['#032EA1', 0.25], ['#E00025', 0.5], ['#032EA1', 0.25]])}<path d="M22 26v-7l3-4 2 3 3-5 3 5 2-3 3 4v7z" fill="#fff"/>`,
  MM: () => `${h(['#FECB00', '#34B233', '#EA2839'])}${star(30, 20, 8.5, '#fff')}`,
  LK: () => '<rect width="60" height="40" fill="#FFBE29"/><rect x="3" y="3" width="11" height="34" fill="#00534E"/><rect x="14" y="3" width="11" height="34" fill="#EB7400"/><rect x="28" y="3" width="29" height="34" fill="#8D153A"/><circle cx="42" cy="20" r="6" fill="#FFBE29"/>',
  JO: () => triangleHoist(['#111', '#fff', '#007A3D'], '#CE1126', star(9, 20, 3.2, '#fff')),
  PS: () => triangleHoist(['#111', '#fff', '#007A3D'], '#CE1126'),
  KW: () => `${h(['#007A3D', '#fff', '#CE1126'])}<polygon points="0,0 16,13 16,27 0,40" fill="#111"/>`,
  LB: () => `${hRatio([['#EE161F', 0.25], ['#fff', 0.5], ['#EE161F', 0.25]])}<polygon points="30,12 37,25 23,25" fill="#00A651"/>`,
  SY: () => `${h(['#007A3D', '#fff', '#111'])}${star(20, 20, 3.4, '#CE1126')}${star(30, 20, 3.4, '#CE1126')}${star(40, 20, 3.4, '#CE1126')}`,
  YE: () => h(['#CE1126', '#FFFFFF', '#111111']),
  OM: () => '<rect width="18" height="40" fill="#DB161B"/><rect x="18" width="42" height="13.4" fill="#fff"/><rect x="18" y="13.3" width="42" height="13.4" fill="#DB161B"/><rect x="18" y="26.6" width="42" height="13.4" fill="#008000"/>',
  TN: () => `<rect width="60" height="40" fill="#E70013"/><circle cx="30" cy="20" r="10" fill="#fff"/>${crescent(30, 20, 6.8, '#fff', '#E70013')}${star(33, 20, 3, '#E70013')}`,
  LY: () => `${hRatio([['#E70013', 0.25], ['#111', 0.5], ['#239E46', 0.25]])}${crescent(28, 20, 5.5, '#111')}${star(34, 20, 2.5, '#fff')}`,
  SD: () => triangleHoist(['#D21034', '#fff', '#111'], '#007229'),
  SS: () => triangleHoist(['#111', '#fff', '#DA121A', '#fff', '#078930'], '#0F47AF', star(9, 20, 4.2, '#FCDD09')),
  TZ: () => '<rect width="60" height="40" fill="#1EB53A"/><polygon points="60,0 60,40 0,40" fill="#00A3DD"/><path d="M0 40L60 0" stroke="#FCD116" stroke-width="13"/><path d="M0 40L60 0" stroke="#111" stroke-width="8.5"/>',
  UG: () => `${h(['#111', '#FCDC04', '#D90000', '#111', '#FCDC04', '#D90000'])}<circle cx="30" cy="20" r="6" fill="#fff"/>`,
  CD: () => `<rect width="60" height="40" fill="#007FFF"/><path d="M0 36L60 4" stroke="#F7D618" stroke-width="11"/><path d="M0 36L60 4" stroke="#CE1021" stroke-width="7"/>${star(11, 10, 5.5, '#F7D618')}`,
  AO: () => `${h(['#CC092F', '#111111'])}<circle cx="30" cy="20" r="6" fill="none" stroke="#FFCB00" stroke-width="2"/>`,
  NA: () => `<rect width="60" height="40" fill="#003580"/><polygon points="60,0 60,40 0,40" fill="#009543"/><path d="M0 40L60 0" stroke="#fff" stroke-width="12"/><path d="M0 40L60 0" stroke="#D21034" stroke-width="8"/><circle cx="12" cy="11" r="5" fill="#FFCE00"/>`,
  BW: () => hRatio([['#75AADB', 0.37], ['#fff', 0.05], ['#111', 0.16], ['#fff', 0.05], ['#75AADB', 0.37]]),
  SN: () => `${v(['#00853F', '#FDEF42', '#E31B23'])}${star(30, 20, 5, '#00853F')}`,
  CM: () => `${v(['#007A5E', '#CE1126', '#FCD116'])}${star(30, 20, 5, '#FCD116')}`,
  CI: () => v(['#F77F00', '#FFFFFF', '#009E60']),
  MG: () => '<rect width="20" height="40" fill="#fff"/><rect x="20" width="40" height="20" fill="#FC3D32"/><rect x="20" y="20" width="40" height="20" fill="#007E3A"/>',
  RW: () => `${hRatio([['#20603D', 0.25], ['#FAD201', 0.25], ['#00A1DE', 0.5]])}<circle cx="48" cy="10" r="4" fill="#E5BE01"/>`,
  ZM: () => '<rect width="60" height="40" fill="#198A00"/><rect x="42" y="18" width="6" height="22" fill="#DE2010"/><rect x="48" y="18" width="6" height="22" fill="#111"/><rect x="54" y="18" width="6" height="22" fill="#EF7D00"/>',
  ZW: () => triangleHoist(['#006400', '#FFD200', '#D40000', '#111', '#D40000', '#FFD200', '#006400'], '#fff', star(9, 20, 4.5, '#D40000')),
  PG: () => `<rect width="60" height="40" fill="#111"/><polygon points="0,0 60,0 60,40" fill="#CE1126"/><circle cx="43" cy="13" r="5" fill="#FCD116"/>${star(15, 22, 2, '#fff')}${star(19, 28, 2, '#fff')}${star(11, 29, 2, '#fff')}`,
  FJ: () => `<rect width="60" height="40" fill="#68BFE5"/>${unionJack(28, 20)}<rect x="40" y="13" width="11" height="15" rx="3" fill="#fff" stroke="#C8102E" stroke-width="1.5"/>`,
  CY: () => '<rect width="60" height="40" fill="#fff"/><path d="M21 24l6-9 11-2 4 3-7 8-9 3z" fill="#D57800"/>',
  BY: () => '<rect width="60" height="27" fill="#C8313E"/><rect y="27" width="60" height="13" fill="#4AA657"/><rect width="8" height="40" fill="#fff"/><rect width="5" height="40" fill="#C8313E"/>',
  LT: () => h(['#FDB913', '#006A44', '#C1272D']),
  LV: () => hRatio([['#9E3039', 0.4], ['#fff', 0.2], ['#9E3039', 0.4]]),
  EE: () => h(['#0072CE', '#111111', '#FFFFFF']),
  GE: () => '<rect width="60" height="40" fill="#fff"/><rect x="26" width="8" height="40" fill="#FF0000"/><rect y="16" width="60" height="8" fill="#FF0000"/><circle cx="13" cy="8" r="2.5" fill="#FF0000"/><circle cx="47" cy="8" r="2.5" fill="#FF0000"/><circle cx="13" cy="32" r="2.5" fill="#FF0000"/><circle cx="47" cy="32" r="2.5" fill="#FF0000"/>',
  AM: () => h(['#D90012', '#0033A0', '#F2A800']),
  AZ: () => `${h(['#00B5E2', '#EF3340', '#509E2F'])}${crescent(28, 20, 4.5, '#EF3340')}${star(33, 20, 2, '#fff')}`,
  UZ: () => h(['#1EB53A', '#FFFFFF', '#0099B5'].reverse()),
  AF: () => h(['#111111', '#D32011', '#007A36']),
  AL: () => '<rect width="60" height="40" fill="#E41E20"/><circle cx="30" cy="20" r="7" fill="#111"/>',
  MK: () => '<rect width="60" height="40" fill="#D20000"/><path d="M0 0L60 40M60 0L0 40M30 0V40M0 20H60" stroke="#FFE600" stroke-width="4"/><circle cx="30" cy="20" r="7.5" fill="#FFE600" stroke="#D20000" stroke-width="2"/>',
  ME: () => '<rect width="60" height="40" fill="#C40308" stroke="#D4AF37" stroke-width="4"/><circle cx="30" cy="20" r="6" fill="#D4AF37"/>',
  XK: () => '<rect width="60" height="40" fill="#244AA5"/><polygon points="30,13 38,21 30,30 22,21" fill="#D0A650"/>',
  DO: () => '<rect width="30" height="20" fill="#002D62"/><rect x="30" width="30" height="20" fill="#CE1126"/><rect y="20" width="30" height="20" fill="#CE1126"/><rect x="30" y="20" width="30" height="20" fill="#002D62"/><rect x="26" width="8" height="40" fill="#fff"/><rect y="16" width="60" height="8" fill="#fff"/>',
  HT: () => '<rect width="60" height="20" fill="#00209F"/><rect y="20" width="60" height="20" fill="#D21034"/><rect x="24" y="15" width="12" height="10" fill="#fff"/>',
  GT: () => v(['#4997D0', '#FFFFFF', '#4997D0']),
  HN: () => `${h(['#00BCE4', '#FFFFFF', '#00BCE4'])}${star(30, 20, 2.5, '#00BCE4')}`,
  SV: () => h(['#0F47AF', '#FFFFFF', '#0F47AF']),
  NI: () => h(['#0067C6', '#FFFFFF', '#0067C6']),
  BZ: () => '<rect width="60" height="40" fill="#171696"/><rect width="60" height="4" fill="#D90F19"/><rect y="36" width="60" height="4" fill="#D90F19"/><circle cx="30" cy="20" r="9" fill="#fff"/>',
  BS: () => triangleHoist(['#00778B', '#FFC72C', '#00778B'], '#111'),
  TT: () => '<rect width="60" height="40" fill="#CE1126"/><path d="M4 0L56 40" stroke="#fff" stroke-width="11"/><path d="M4 0L56 40" stroke="#111" stroke-width="7"/>',
  GY: () => '<rect width="60" height="40" fill="#009E49"/><polygon points="0,0 56,20 0,40" fill="#FCD116" stroke="#fff" stroke-width="2"/><polygon points="0,2 26,20 0,38" fill="#CE1126" stroke="#111" stroke-width="2"/>',
  SR: () => `${hRatio([['#377E3F', 0.2], ['#fff', 0.1], ['#B40A2D', 0.4], ['#fff', 0.1], ['#377E3F', 0.2]])}${star(30, 20, 6, '#ECC81D')}`,
  PR: () => `${h(['#EE0000', '#fff', '#EE0000', '#fff', '#EE0000'])}<polygon points="0,0 26,20 0,40" fill="#0050F0"/>${star(9, 20, 5, '#fff')}`,
  LA: () => `${hRatio([['#CE1126', 0.25], ['#002868', 0.5], ['#CE1126', 0.25]])}<circle cx="30" cy="20" r="7" fill="#fff"/>`,
  BT: () => '<rect width="60" height="40" fill="#FF4E12"/><polygon points="0,0 60,0 0,40" fill="#FFD520"/><circle cx="30" cy="20" r="6" fill="#fff"/>',
  BN: () => '<rect width="60" height="40" fill="#F7E017"/><path d="M0 8L60 28" stroke="#fff" stroke-width="6"/><path d="M0 14L60 34" stroke="#111" stroke-width="6"/>',
  TL: () => '<rect width="60" height="40" fill="#DA291C"/><polygon points="0,0 32,20 0,40" fill="#FFC72C"/><polygon points="0,0 21,20 0,40" fill="#111"/>' + star(8, 20, 4.5, '#fff'),
  KG: () => '<rect width="60" height="40" fill="#E8112D"/><circle cx="30" cy="20" r="8" fill="#FFEF00"/>',
  TJ: () => hRatio([['#CC0000', 0.28], ['#fff', 0.44], ['#006600', 0.28]]),
  TM: () => '<rect width="60" height="40" fill="#00843D"/><rect x="8" width="9" height="40" fill="#D22630"/>',
  ML: () => v(['#14B53A', '#FCD116', '#CE1126']),
  GN: () => v(['#CE1126', '#FCD116', '#009460']),
  TD: () => v(['#002664', '#FECB00', '#C60C30']),
  NE: () => `${h(['#E05206', '#FFFFFF', '#0DB02B'])}<circle cx="30" cy="20" r="4.5" fill="#E05206"/>`,
  BF: () => `${h(['#EF2B2D', '#009E49'])}${star(30, 20, 5.5, '#FCD116')}`,
  BJ: () => '<rect width="24" height="40" fill="#008751"/><rect x="24" width="36" height="20" fill="#FCD116"/><rect x="24" y="20" width="36" height="20" fill="#E8112D"/>',
  TG: () => `${h(['#006A4E', '#FFCE00', '#006A4E', '#FFCE00', '#006A4E'])}<rect width="24" height="24" fill="#D21034"/>${star(12, 12, 5.5, '#fff')}`,
  SL: () => h(['#1EB53A', '#FFFFFF', '#0072C6']),
  LR: () => {
    let s = '<rect width="60" height="40" fill="#fff"/>';
    for (let i = 0; i < 11; i += 2) s += `<rect y="${(i * 40 / 11).toFixed(2)}" width="60" height="${(40 / 11 + 0.1).toFixed(2)}" fill="#BF0A30"/>`;
    return `${s}<rect width="22" height="18.5" fill="#002868"/>${star(11, 9.2, 5.5, '#fff')}`;
  },
  GM: () => hRatio([['#CE1126', 0.33], ['#fff', 0.06], ['#0C1C8C', 0.22], ['#fff', 0.06], ['#3A7728', 0.33]]),
  GW: () => `<rect width="20" height="40" fill="#CE1126"/><rect x="20" width="40" height="20" fill="#FCD116"/><rect x="20" y="20" width="40" height="20" fill="#009E49"/>${star(10, 20, 5, '#111')}`,
  MR: () => `${hRatio([['#D01C1F', 0.18], ['#006233', 0.64], ['#D01C1F', 0.18]])}<circle cx="30" cy="21" r="7" fill="#FFC400"/><circle cx="30" cy="18" r="6.5" fill="#006233"/>${star(30, 15, 2.8, '#FFC400')}`,
  GA: () => h(['#009E60', '#FCD116', '#3A75C4']),
  CG: () => '<rect width="60" height="40" fill="#009543"/><polygon points="60,0 60,40 16,40" fill="#DC241F"/><path d="M12 40L48 0" stroke="#FBDE4A" stroke-width="14"/>',
  CF: () => `${h(['#003082', '#fff', '#289728', '#FFCE00'])}<rect x="26" width="8" height="40" fill="#D21034"/>${star(10, 5, 3, '#FFCE00')}`,
  GQ: () => triangleHoist(['#3E9A00', '#fff', '#E32118'], '#0073CE'),
  SO: () => `<rect width="60" height="40" fill="#4189DD"/>${star(30, 20, 9, '#fff')}`,
  DJ: () => triangleHoist(['#6AB2E7', '#12AD2B'], '#fff', star(9, 20, 4.5, '#D7141A')),
  ER: () => '<rect width="60" height="20" fill="#12AD2B"/><rect y="20" width="60" height="20" fill="#4189DD"/><polygon points="0,0 56,20 0,40" fill="#EA0437"/><circle cx="14" cy="20" r="5" fill="#FFC726"/>',
  BI: () => '<rect width="60" height="40" fill="#1EB53A"/><polygon points="0,0 30,20 60,0" fill="#CE1126"/><polygon points="0,40 30,20 60,40" fill="#CE1126"/><path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="5"/><circle cx="30" cy="20" r="8" fill="#fff"/>',
  MW: () => `${h(['#111111', '#CE1126', '#339E35'])}<path d="M21 13a9 9 0 0 1 18 0z" fill="#CE1126"/>`,
  MZ: () => triangleHoist(['#007168', '#fff', '#111', '#fff', '#FCE100'], '#D21034', star(9, 20, 4.5, '#FCE100')),
  LS: () => `${h(['#00209F', '#FFFFFF', '#009543'])}<circle cx="30" cy="20" r="4" fill="#111"/>`,
  SZ: () => `${hRatio([['#3E5EB9', 0.2], ['#FFD900', 0.06], ['#B10C0C', 0.48], ['#FFD900', 0.06], ['#3E5EB9', 0.2]])}<ellipse cx="30" cy="20" rx="8" ry="4.5" fill="#fff" stroke="#111" stroke-width="1"/>`,
  MD: () => `${v(['#0046AE', '#FFD200', '#CC092F'])}<circle cx="30" cy="20" r="3.5" fill="#8B5A2B"/>`,
  SB: () => '<rect width="60" height="40" fill="#0051BA"/><polygon points="60,0 60,40 0,40" fill="#215B33"/><path d="M0 40L60 0" stroke="#FCD116" stroke-width="6"/>',
  VU: () => '<rect width="60" height="20" fill="#D21034"/><rect y="20" width="60" height="20" fill="#009543"/><path d="M0 0L24 20L0 40M24 20H60" fill="none" stroke="#111" stroke-width="8"/><path d="M0 0L24 20L0 40M24 20H60" fill="none" stroke="#FDCE12" stroke-width="3"/>',
  EH: () => triangleHoist(['#111', '#fff', '#007A3D'], '#C4111B'),
  FK: () => `<rect width="60" height="40" fill="#012169"/>${unionJack(28, 20)}<rect x="40" y="13" width="11" height="14" rx="3" fill="#68BFE5" stroke="#fff" stroke-width="1"/>`,
  NC: () => `${h(['#0035AD', '#ED4135', '#009543'])}<circle cx="22" cy="20" r="9" fill="#FAE600" stroke="#111" stroke-width="1.2"/>`,
  TF: () => `<rect width="60" height="40" fill="#002395"/><rect width="8" height="16" fill="#002395"/><rect x="8" width="8" height="16" fill="#fff"/><rect x="16" width="8" height="16" fill="#ED2939"/>`,
};

const FALLBACK_PALETTE = [
  ['#1d4ed8', '#facc15', '#15803d'],
  ['#dc2626', '#ffffff', '#1d4ed8'],
  ['#0f766e', '#fde047', '#dc2626'],
  ['#4338ca', '#ffffff', '#059669'],
];

/** Returns raw inner SVG markup for a 60x40 national flag. */
export function flagMarkup(iso2) {
  const code = String(iso2 || '').toUpperCase();
  if (EXACT[code]) return EXACT[code]();
  const idx = ((code.charCodeAt(0) || 65) + (code.charCodeAt(1) || 65)) % FALLBACK_PALETTE.length;
  return h(FALLBACK_PALETTE[idx]);
}

/** Builds a crisp SVG DOM element for a country's flag. */
export function flagElement(iso2, label = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 60 40');
  svg.setAttribute('class', 'flag-svg');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  svg.innerHTML = flagMarkup(iso2);
  return svg;
}
