/** Original KidNet characters, drawn in `components/Avatar.tsx`. Keys are stored on profiles. */
export const AVATARS = [
  { key: 'fox', label: 'Fox', color: '#d9622b' },
  { key: 'owl', label: 'Owl', color: '#7a5c9e' },
  { key: 'frog', label: 'Frog', color: '#4d8c3f' },
  { key: 'whale', label: 'Whale', color: '#2f74b5' },
  { key: 'cat', label: 'Cat', color: '#c98a1b' },
  { key: 'bunny', label: 'Bunny', color: '#b8557f' },
  { key: 'bear', label: 'Bear', color: '#8a5a3a' },
  { key: 'bee', label: 'Bee', color: '#b58a00' },
  { key: 'robot', label: 'Robot', color: '#4a6b7c' },
  { key: 'dino', label: 'Dino', color: '#1f8a7a' },
  { key: 'bat', label: 'Bat', color: '#4b4a86' },
  { key: 'panda', label: 'Panda', color: '#4d606e' },
] as const;

export type AvatarKey = (typeof AVATARS)[number]['key'];

/** Pictures that can remind a child of their PIN. */
export const HINT_EMOJI = ['🌈', '🚀', '🐢', '🍓', '⚽', '🎸', '🌻', '🍕', '🦋', '⭐'] as const;
