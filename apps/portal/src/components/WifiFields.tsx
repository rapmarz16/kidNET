import { Field } from './ui.js';

export interface WifiDetails {
  ssid: string;
  passphrase: string;
}

/** Labels for turning a network name and password into a join code. */
export function WifiFields({ wifi, onChange }: { wifi: WifiDetails; onChange: (wifi: WifiDetails) => void }) {
  return (
    <>
      <Field label="Wi-Fi name">
        <input
          name="ssid"
          autoComplete="off"
          required
          value={wifi.ssid}
          onChange={(event) => onChange({ ...wifi, ssid: event.target.value })}
        />
      </Field>
      <Field label="Wi-Fi password (optional)" hint="8 to 63 characters. It is used for the join code and never leaves this page.">
        <input
          name="wifi-password"
          autoComplete="off"
          spellCheck={false}
          maxLength={63}
          value={wifi.passphrase}
          onChange={(event) => onChange({ ...wifi, passphrase: event.target.value })}
        />
      </Field>
    </>
  );
}
