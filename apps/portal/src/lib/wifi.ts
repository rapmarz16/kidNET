/** Escapes the characters that have a meaning inside a `WIFI:` payload. */
function escapeField(value: string): string {
  return value.replace(/[\\;,:"]/g, '\\$&');
}

/** What phone cameras read to join a network. An empty passphrase means an open network. */
export function wifiQrText(ssid: string, passphrase: string): string {
  return passphrase === ''
    ? `WIFI:T:nopass;S:${escapeField(ssid)};;`
    : `WIFI:T:WPA;S:${escapeField(ssid)};P:${escapeField(passphrase)};;`;
}

export function ssidProblem(ssid: string): string | null {
  if (ssid.trim() === '') return 'Give your Wi-Fi a name.';
  if (new TextEncoder().encode(ssid).length > 32) return 'That name is too long. Try 32 letters or fewer.';
  return null;
}

/** WPA2 passphrases are 8–63 printable ASCII characters. */
export function passphraseProblem(passphrase: string): string | null {
  if (passphrase === '') return null;
  if (passphrase.length < 8 || passphrase.length > 63) return 'Wi-Fi passwords are 8 to 63 characters long.';
  return /^[\x20-\x7e]+$/.test(passphrase) ? null : 'Use only plain letters, numbers and symbols.';
}
