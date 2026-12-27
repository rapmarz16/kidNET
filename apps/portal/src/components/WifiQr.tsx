import { useMemo } from 'react';
import { encodeQr, qrPath } from '../lib/qr.js';
import { wifiQrText } from '../lib/wifi.js';

const QUIET_ZONE = 4;

export function WifiQr({ ssid, passphrase }: { ssid: string; passphrase: string }) {
  const { path, size } = useMemo(() => {
    const matrix = encodeQr(wifiQrText(ssid, passphrase));
    return { path: qrPath(matrix, QUIET_ZONE), size: matrix.length + QUIET_ZONE * 2 };
  }, [ssid, passphrase]);

  return (
    <figure className="wifi-qr">
      <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={`Code to join ${ssid}`}>
        <rect width={size} height={size} fill="#ffffff" />
        <path d={path} fill="#000000" />
      </svg>
      <figcaption>
        Point a phone or tablet camera here to join <strong>{ssid}</strong>.
      </figcaption>
    </figure>
  );
}
