import type { ItemType, Wing } from '@kidnet/shared';

export const WING_COPY: Record<Wing, { title: string; summary: string }> = {
  explore: { title: 'Explore', summary: 'Pocket museums, an atlas and the family fridge' },
  learn: { title: 'Learn', summary: 'Encyclopedias, science labs and stories' },
  play: { title: 'Play', summary: 'Puzzles, arcade classics and games to share' },
  create: { title: 'Create', summary: 'Paint, animate, make comics and beats' },
};

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  html5_app: 'Web app',
  game_html5: 'HTML5 game',
  scratch_sb3: 'Scratch',
  ruffle_swf: 'Flash (Ruffle)',
  sugarizer_app: 'Sugarizer',
  blockly_game: 'Blockly',
  wasm_puzzle: 'WASM puzzle',
  tic80_cart: 'TIC-80',
  wasm4_cart: 'WASM-4',
  jclic_activity: 'JClic',
  h5p_activity: 'H5P',
  zim_archive: 'Encyclopedia',
  story_book: 'Story book',
  museum: 'Museum',
  minisite: 'Mini-site',
  atlas: 'Atlas',
  studio_app: 'Studio',
};
