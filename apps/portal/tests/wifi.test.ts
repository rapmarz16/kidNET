import { expect, it } from 'vitest';
import { passphraseProblem, ssidProblem, wifiQrText } from '../src/lib/wifi.js';

it('describes a protected and an open network', () => {
  expect(wifiQrText('KidNet', 'cozy-fox-42')).toBe('WIFI:T:WPA;S:KidNet;P:cozy-fox-42;;');
  expect(wifiQrText('KidNet', '')).toBe('WIFI:T:nopass;S:KidNet;;');
});

it('escapes every special character', () => {
  expect(wifiQrText('Ann;s, "Net"', 'a:b\\c;d,e"')).toBe(
    'WIFI:T:WPA;S:Ann\\;s\\, \\"Net\\";P:a\\:b\\\\c\\;d\\,e\\";;',
  );
});

it('limits the network name by bytes', () => {
  expect(ssidProblem('K'.repeat(32))).toBeNull();
  for (const name of ['K'.repeat(33), 'é'.repeat(17), '  ']) expect(ssidProblem(name)).not.toBeNull();
});

it('accepts only WPA2 passphrases, or none', () => {
  for (const ok of ['', '12345678', 'x'.repeat(63)]) expect(passphraseProblem(ok)).toBeNull();
  for (const bad of ['1234567', 'x'.repeat(64), 'pässword1']) expect(passphraseProblem(bad)).not.toBeNull();
});
