import type { UsbListing } from '@kidnet/shared';
import { useCallback, useState } from 'react';
import { simApi } from '../api.js';
import { useLoadable } from '../hooks.js';
import { ErrorText } from './ui.js';

/** Read-only view of the simulator's mock USB drive. */
export function UsbBrowser() {
  const [path, setPath] = useState('');
  const { data: usb, error, refresh } = useLoadable<UsbListing>(useCallback(() => simApi.usb(path), [path]));

  return (
    <>
      <ErrorText>{error}</ErrorText>
      {usb && (
        <>
          <div className="row">
            <span className="mono usb-path">/{usb.path}</span>
            {usb.path !== '' && (
              <button type="button" onClick={() => setPath(usb.path.split('/').slice(0, -1).join('/'))}>
                Up
              </button>
            )}
            <button type="button" onClick={refresh}>
              Refresh
            </button>
          </div>
          {usb.entries.length === 0 && <p>This folder is empty.</p>}
          <ul className="usb">
            {usb.entries.map((entry) => (
              <li key={entry.path}>
                {entry.type === 'directory' ? (
                  <button type="button" onClick={() => setPath(entry.path)}>
                    {entry.name}/
                  </button>
                ) : (
                  <>
                    <span className="mono">{entry.name}</span>
                    <span>{entry.contentKind ?? 'not importable'}</span>
                    <span>{entry.sizeBytes} B</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
