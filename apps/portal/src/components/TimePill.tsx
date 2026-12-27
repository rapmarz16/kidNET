import { pillTone, ringShare } from '../lib/session-view.js';
import { formatMinutes } from '../lib/time.js';

const RADIUS = 9;
const LENGTH = 2 * Math.PI * RADIUS;
const TONE_COPY = { calm: 'Plenty of time left', amber: 'Time to start wrapping up', coral: 'Almost time to stop' };

export function TimePill({ left, hideDigits }: { left: number | null; hideDigits: boolean }) {
  const tone = pillTone(left);
  const time = left === null ? 'No limit' : formatMinutes(left);
  const text = left === null ? 'No time limit' : `${time} left`;
  return (
    <div className={`pill pill-${tone}`} role="img" aria-label={hideDigits ? TONE_COPY[tone] : text}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r={RADIUS} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="5" />
        <circle
          cx="12"
          cy="12"
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeDasharray={`${LENGTH * ringShare(left)} ${LENGTH}`}
          transform="rotate(-90 12 12)"
        />
      </svg>
      {!hideDigits && (
        <span>
          {time}
          {left !== null && <span className="pill-word"> left</span>}
        </span>
      )}
    </div>
  );
}
