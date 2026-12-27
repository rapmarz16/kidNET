import { KID_PIN_LENGTH } from '@kidnet/shared';
import { useCallback, useEffect, useState } from 'react';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

interface PinPadProps {
  disabled: boolean;
  /** Called with the full PIN. The pad then clears itself for the next try. */
  onPin: (pin: string) => void;
}

export function PinPad({ disabled, onPin }: PinPadProps) {
  const [pin, setPin] = useState('');

  const press = useCallback(
    (digit: string) => {
      if (disabled) return;
      const next = pin + digit;
      if (next.length < KID_PIN_LENGTH) {
        setPin(next);
      } else {
        setPin('');
        onPin(next);
      }
    },
    [disabled, onPin, pin],
  );
  const erase = useCallback(() => {
    if (!disabled) setPin((current) => current.slice(0, -1));
  }, [disabled]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Leaves typing in the simulator panel and browser shortcuts alone.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (/^[0-9]$/.test(event.key)) press(event.key);
      else if (event.key === 'Backspace') erase();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, erase]);

  return (
    <div className="pin">
      <div className="pin-dots" role="status" aria-label={`${pin.length} of ${KID_PIN_LENGTH} numbers entered`}>
        {Array.from({ length: KID_PIN_LENGTH }, (_, i) => (
          <span key={i} className={i < pin.length ? 'filled' : ''} />
        ))}
      </div>
      <div className="pin-keys" role="group" aria-label="PIN keypad">
        {DIGITS.map((digit) => (
          <button key={digit} type="button" disabled={disabled} onClick={() => press(digit)}>
            {digit}
          </button>
        ))}
        <span />
        <button type="button" disabled={disabled} onClick={() => press('0')}>
          0
        </button>
        <button type="button" disabled={disabled || pin === ''} onClick={erase} aria-label="Erase">
          <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
            <path d="M9 5h12v14H9l-6-7zM12 9l6 6M18 9l-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
