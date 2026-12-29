/**
 * Where the Earth's plates meet, simplified by hand. Each line is a list of longitude, latitude,
 * longitude, latitude... `kind` says what happens there.
 */
export const PLATE_EDGES = [
  { kind: 'apart', line: [-20, 72, -18, 66, -28, 60, -34, 53, -30, 45, -36, 35, -45, 25, -45, 14, -30, 2, -14, -2, -13, -15, -14, -30, -12, -42, -1, -54] },
  { kind: 'apart', line: [-1, -54, 20, -52, 40, -44, 58, -32, 68, -24, 70, -25, 84, -40, 102, -49, 125, -50, 145, -56, 162, -62] },
  { kind: 'apart', line: [70, -25, 66, -10, 66, 4, 58, 13, 48, 12, 43, 12] },
  { kind: 'apart', line: [43, 12, 38, 20, 35, 27] },
  { kind: 'apart', line: [162, -62, 180, -65, 200, -62, 225, -56, 242, -52, 248, -36, 247, -20, 255, -4, 256, 9, 254, 18, 250, 24, 246, 31] },
  { kind: 'slide', line: [246, 31, 240, 35, 236, 40] },
  { kind: 'together', line: [236, 40, 234, 46, 232, 51] },
  { kind: 'slide', line: [232, 51, 226, 56, 221, 59] },
  { kind: 'together', line: [221, 59, 210, 58, 200, 54, 185, 51, 172, 52, 163, 55, 156, 48, 148, 43, 143, 38, 142, 33, 143, 25, 147, 17, 143, 12] },
  { kind: 'together', line: [142, 33, 136, 32, 130, 28, 124, 23] },
  { kind: 'together', line: [127, 15, 127, 6, 130, 2, 140, -1, 150, -4, 157, -8, 166, -13, 172, -20] },
  { kind: 'together', line: [186, -15, 185, -24, 181, -34, 177, -40] },
  { kind: 'slide', line: [177, -40, 170, -44, 165, -49, 162, -62] },
  { kind: 'together', line: [92, 18, 92, 10, 96, 2, 102, -6, 110, -10, 120, -11, 130, -8] },
  { kind: 'together', line: [92, 18, 95, 27, 86, 28, 78, 31, 72, 35, 66, 29, 62, 25, 55, 27, 47, 33, 42, 38, 34, 35, 26, 34, 20, 38, 15, 38, 8, 37, -2, 35, -10, 36] },
  { kind: 'slide', line: [-10, 36, -20, 37, -30, 38] },
  { kind: 'together', line: [254, 18, 262, 15, 270, 12, 276, 8, 279, 2, 278, -5, 283, -14, 289, -20, 288, -30, 286, -40, 284, -47] },
  { kind: 'together', line: [285, 20, 292, 20, 299, 17, 301, 12] },
  { kind: 'slide', line: [270, 14, 278, 18, 285, 20] },
];

export const VOLCANOES = [
  { id: 'hawaii', name: 'Kīlauea, Hawaii', at: [-155, 19.4], text: 'Not every volcano sits on a plate edge. Hawaii is over a hot spot, where extra-hot rock rises from deep in the mantle.' },
  { id: 'iceland', name: 'Iceland', at: [-19, 64.4], text: 'Two plates pull apart here, and hot melted rock wells up to fill the gap. Iceland grows a couple of centimeters wider every year.' },
  { id: 'fuji', name: 'Mount Fuji, Japan', at: [138.7, 35.4], text: 'Ocean plates slide down under Japan and melt the rock above them. Fuji is part of the Ring of Fire.' },
  { id: 'andes', name: 'Cotopaxi, Ecuador', at: [-78.4, -0.7], text: 'The floor of the Pacific dives under South America, which pushes up the Andes and feeds their volcanoes.' },
  { id: 'krakatoa', name: 'Krakatoa, Indonesia', at: [105.4, -6.1], text: 'Its giant eruption in 1883 was heard almost 5,000 kilometers away.' },
  { id: 'etna', name: 'Mount Etna, Italy', at: [15, 37.7], text: 'Etna is one of the most active volcanoes in the world. People still grow oranges and grapes in its rich soil.' },
  { id: 'erebus', name: 'Mount Erebus, Antarctica', at: [167, -77.5], text: 'A volcano in the ice! It has a bubbling lake of lava, surrounded by the coldest place on Earth.' },
];
