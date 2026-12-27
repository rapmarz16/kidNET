import type { Wing } from '@kidnet/shared';

const WING_ART: Record<Wing, React.ReactNode> = {
  // Hills, a path and a flag.
  explore: (
    <>
      <circle cx="96" cy="22" r="11" fill="#ffd56b" />
      <path d="M0 62q30-34 62-8t58-10v36H0z" fill="#79b98a" />
      <path d="M0 74q40-26 76-6t44-6v18H0z" fill="#4c9468" />
      <path d="M44 80q4-14 16-18t10-14" fill="none" stroke="#f6e7bd" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 9" />
      <path d="M72 46V22" stroke="#6b4a2f" strokeWidth="3" strokeLinecap="round" />
      <path d="M73 22l17 6-17 7z" fill="#d9622b" />
    </>
  ),
  // An open book with a small planet above it.
  learn: (
    <>
      <circle cx="60" cy="20" r="10" fill="#f2a93b" />
      <ellipse cx="60" cy="20" rx="19" ry="5" fill="none" stroke="#2f5f96" strokeWidth="3" transform="rotate(-18 60 20)" />
      <path d="M60 72Q38 58 14 64V36q24-6 46 8z" fill="#ffffff" />
      <path d="M60 72q22-14 46-8V36q-24-6-46 8z" fill="#eaf2fb" />
      <path d="M60 44v28" stroke="#2f5f96" strokeWidth="3" />
      <path d="M24 45q14-2 26 5M24 54q14-2 26 5M96 45q-14-2-26 5M96 54q-14-2-26 5" fill="none" stroke="#8fb2d6" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  // A game pad and falling blocks.
  play: (
    <>
      <path d="M22 8h14v14H22zM36 8h14v14H36zM36 22h14v14H36z" fill="#3a8f86" />
      <path d="M82 6h14v14H82zM82 20h14v14H82zM96 20h14v14H96z" fill="#7a5c9e" />
      <rect x="20" y="42" width="80" height="34" rx="17" fill="#c4500f" />
      <path d="M38 51v16M30 59h16" stroke="#fff3e6" strokeWidth="6" strokeLinecap="round" />
      <circle cx="78" cy="64" r="5" fill="#ffd56b" />
      <circle cx="88" cy="54" r="5" fill="#fff3e6" />
    </>
  ),
  // A brush painting a ribbon of colour.
  create: (
    <>
      <path d="M8 66q22-30 42-10t38-6" fill="none" stroke="#f2a93b" strokeWidth="9" strokeLinecap="round" />
      <path d="M8 76q24-24 44-8t44-10" fill="none" stroke="#3a8f86" strokeWidth="7" strokeLinecap="round" />
      <path d="M84 46l22-34 7 5-23 33z" fill="#6b4a2f" />
      <path d="M78 58q-1-12 7-14l8 6q0 9-15 8z" fill="#a83e74" />
      <circle cx="30" cy="22" r="9" fill="#a83e74" />
      <circle cx="54" cy="16" r="6" fill="#2f74b5" />
    </>
  ),
};

export function WingArt({ wing, className = 'wing-art' }: { wing: Wing; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 80" aria-hidden="true">
      {WING_ART[wing]}
    </svg>
  );
}

/** A sleeping house under the moon. */
export function NightScene() {
  return (
    <svg className="night-scene" viewBox="0 0 400 220" aria-hidden="true">
      <rect width="400" height="220" fill="#1f3558" />
      <g fill="#f7efcf">
        <circle cx="48" cy="40" r="2" />
        <circle cx="96" cy="22" r="1.5" />
        <circle cx="150" cy="58" r="2" />
        <circle cx="212" cy="26" r="1.5" />
        <circle cx="258" cy="66" r="2" />
        <circle cx="366" cy="92" r="1.5" />
        <circle cx="24" cy="96" r="1.5" />
      </g>
      <path d="M324 24a30 30 0 1 0 22 50 34 34 0 0 1-22-50z" fill="#f7e3a1" />
      <path d="M0 150q70-50 150-16t250-22v108H0z" fill="#2f4668" />
      <path d="M0 178q100-44 200-12t200-14v68H0z" fill="#253a58" />
      <path d="M168 148l24-20 24 20v24h-48z" fill="#4a3f55" />
      <path d="M162 150l30-26 30 26z" fill="#8c5a4a" />
      <rect x="185" y="150" width="14" height="13" rx="2" fill="#ffcf7a" />
      <path d="M0 204q110-28 210-8t190-10v34H0z" fill="#1a2b44" />
    </svg>
  );
}

/** Two pause bars resting on a cushion of cloud. */
export function PauseArt() {
  return (
    <svg className="pause-art" viewBox="0 0 120 80" aria-hidden="true">
      <path d="M24 66a16 16 0 0 1 2-32 24 24 0 0 1 44-9 20 20 0 0 1 28 18 12 12 0 0 1-2 23z" fill="#dfe9f3" />
      <rect x="46" y="34" width="9" height="24" rx="4" fill="#2f4668" />
      <rect x="64" y="34" width="9" height="24" rx="4" fill="#2f4668" />
    </svg>
  );
}
