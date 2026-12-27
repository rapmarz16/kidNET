import type { ReactNode } from 'react';
import type { AvatarKey } from '../lib/avatars.js';

const INK = '#22303b';

function Eyes({ y = 34, gap = 9, color = INK }: { y?: number; gap?: number; color?: string }) {
  return (
    <g fill={color}>
      <circle cx={32 - gap} cy={y} r="2.8" />
      <circle cx={32 + gap} cy={y} r="2.8" />
    </g>
  );
}

function Smile({ y = 43, color = INK }: { y?: number; color?: string }) {
  return <path d={`M27 ${y}q5 5 10 0`} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" />;
}

/** Original drawings on a 64 × 64 grid. */
const FACES: Record<AvatarKey, ReactNode> = {
  fox: (
    <>
      <path d="M12 12l13 9h14l13-9 1 24-21 20-21-20z" fill="#f28a4b" />
      <path d="M11 36l12-2 9 13 9-13 12 2-21 20z" fill="#fff6ea" />
      <Eyes y={33} />
      <path d="M28 46h8l-4 5z" fill={INK} />
    </>
  ),
  owl: (
    <>
      <path d="M14 14l9 5h18l9-5v24a18 18 0 0 1-36 0z" fill="#b99bd6" />
      <circle cx="24" cy="31" r="9" fill="#fffaf0" />
      <circle cx="40" cy="31" r="9" fill="#fffaf0" />
      <circle cx="25" cy="31" r="4" fill={INK} />
      <circle cx="39" cy="31" r="4" fill={INK} />
      <path d="M28 40h8l-4 7z" fill="#f2a93b" />
    </>
  ),
  frog: (
    <>
      <circle cx="21" cy="20" r="8" fill="#93cc78" />
      <circle cx="43" cy="20" r="8" fill="#93cc78" />
      <ellipse cx="32" cy="37" rx="22" ry="17" fill="#93cc78" />
      <circle cx="21" cy="20" r="3.6" fill={INK} />
      <circle cx="43" cy="20" r="3.6" fill={INK} />
      <path d="M19 39q13 11 26 0" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="38" r="3" fill="#f4a7a0" />
      <circle cx="48" cy="38" r="3" fill="#f4a7a0" />
    </>
  ),
  whale: (
    <>
      <path d="M9 38c0-12 11-18 23-18 14 0 21 8 21 17 0 10-9 15-22 15S9 47 9 38z" fill="#8fc3ee" />
      <path d="M10 42c4 8 12 10 21 10 11 0 20-4 22-13-14 8-31 8-43 3z" fill="#eaf5fd" />
      <circle cx="21" cy="35" r="2.8" fill={INK} />
      <path d="M32 19v-5m0 0q-6-6-9-1m9 1q6-6 9-1" fill="none" stroke="#dff0fc" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  cat: (
    <>
      <path d="M13 12l11 8h16l11-8v26a19 17 0 0 1-38 0z" fill="#ffd27a" />
      <path d="M29 20h6v7h-6z" fill="#e8a93a" />
      <Eyes />
      <path d="M30 40h4l-2 3z" fill="#c4566b" />
      <path d="M27 45q2.5 2 5-1 2.5 3 5 1M10 38l9 2M10 45l9-1M54 38l-9 2M54 45l-9-1" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  bunny: (
    <>
      <ellipse cx="23" cy="17" rx="6" ry="13" fill="#fdeef4" />
      <ellipse cx="41" cy="17" rx="6" ry="13" fill="#fdeef4" />
      <ellipse cx="23" cy="18" rx="2.6" ry="8" fill="#f2a9c4" />
      <ellipse cx="41" cy="18" rx="2.6" ry="8" fill="#f2a9c4" />
      <circle cx="32" cy="38" r="17" fill="#fdeef4" />
      <Eyes y={36} gap={8} />
      <path d="M29.5 41h5l-2.5 3z" fill="#d9668f" />
      <path d="M29 47h3v4h-3zM32.5 47h3v4h-3z" fill="#ffffff" stroke="#d8c3cd" />
    </>
  ),
  bear: (
    <>
      <circle cx="17" cy="19" r="7" fill="#c69468" />
      <circle cx="47" cy="19" r="7" fill="#c69468" />
      <circle cx="32" cy="35" r="20" fill="#c69468" />
      <ellipse cx="32" cy="42" rx="9.5" ry="7.5" fill="#f3dfc7" />
      <Eyes y={31} />
      <ellipse cx="32" cy="39" rx="3.5" ry="2.5" fill={INK} />
      <Smile y={44} />
    </>
  ),
  bee: (
    <>
      <path d="M24 18q-3-9-9-8M40 18q3-9 9-8" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="32" cy="36" r="19" fill="#ffd64d" />
      <path d="M17 24.5a19 19 0 0 1 30 0zM15 45h34a19 19 0 0 1-9 8H24a19 19 0 0 1-9-8z" fill={INK} />
      <Eyes y={33} />
      <Smile y={38} />
    </>
  ),
  robot: (
    <>
      <path d="M32 18v-7" stroke="#dbe8ee" strokeWidth="3" />
      <circle cx="32" cy="10" r="3.5" fill="#ffb14a" />
      <rect x="13" y="18" width="38" height="34" rx="8" fill="#dbe8ee" />
      <rect x="18" y="25" width="28" height="12" rx="6" fill={INK} />
      <circle cx="26" cy="31" r="3" fill="#7fe0d0" />
      <circle cx="38" cy="31" r="3" fill="#7fe0d0" />
      <path d="M24 44h16" stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="1 4" />
    </>
  ),
  dino: (
    <>
      <path d="M18 18l5-8 4 7 5-8 5 8 4-7 5 8z" fill="#ffcf5c" />
      <path d="M12 35c0-11 8-19 20-19s20 8 20 19-8 17-20 17-20-6-20-17z" fill="#7fd1bf" />
      <Eyes y={31} gap={11} />
      <path d="M20 41q12 8 24 0" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M25 43.5l2 4 2-3zM35 44.5l2 3 2-4z" fill="#ffffff" />
    </>
  ),
  bat: (
    <>
      <path d="M32 26C24 16 12 16 5 24c5 1 6 5 6 9 4-3 8-2 10 2zM32 26c8-10 20-10 27-2-5 1-6 5-6 9-4-3-8-2-10 2z" fill="#8d8bd0" />
      <path d="M20 14l8 7h8l8-7v24a12 13 0 0 1-24 0z" fill="#b3b1ea" />
      <Eyes y={32} gap={6} />
      <Smile y={39} />
      <path d="M28.5 41l1.5 3.5 1.5-2.7z" fill="#ffffff" />
    </>
  ),
  panda: (
    <>
      <circle cx="16" cy="19" r="7" fill={INK} />
      <circle cx="48" cy="19" r="7" fill={INK} />
      <circle cx="32" cy="35" r="20" fill="#fbfdfe" />
      <ellipse cx="23" cy="33" rx="5.5" ry="7" fill={INK} transform="rotate(20 23 33)" />
      <ellipse cx="41" cy="33" rx="5.5" ry="7" fill={INK} transform="rotate(-20 41 33)" />
      <Eyes y={33} color="#ffffff" />
      <ellipse cx="32" cy="42" rx="3.5" ry="2.5" fill={INK} />
      <Smile y={46} />
    </>
  ),
};

interface AvatarProps {
  avatarKey: string;
  color: string;
  size?: number;
  /** Used for the initial when the picture is not one of ours. */
  name?: string;
}

/** Decorative: always shown next to the child's name. */
export function Avatar({ avatarKey, color, size = 64, name = '?' }: AvatarProps) {
  const face = Object.hasOwn(FACES, avatarKey) ? FACES[avatarKey as AvatarKey] : null;
  return (
    <svg className="avatar" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <rect width="64" height="64" rx="20" fill={color} />
      {face ?? (
        <text x="32" y="33" textAnchor="middle" dominantBaseline="central" fontSize="30" fontWeight="700" fill="#ffffff">
          {name.trim().charAt(0).toUpperCase()}
        </text>
      )}
    </svg>
  );
}
