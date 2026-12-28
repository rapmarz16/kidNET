import { formatBytes } from '../lib/phase6.js';

interface StorageMeterProps {
  label: string;
  freeBytes: number;
  totalBytes: number;
}

/** How full a disk is, with the same facts in words. */
export function StorageMeter({ label, freeBytes, totalBytes }: StorageMeterProps) {
  const used = Math.max(0, totalBytes - freeBytes);
  return (
    <div className="storage">
      <p>
        <strong>{label}:</strong> {formatBytes(freeBytes)} free of {formatBytes(totalBytes)}
      </p>
      {totalBytes > 0 && (
        <meter
          aria-label={`${label} used`}
          min={0}
          max={totalBytes}
          low={totalBytes * 0.8}
          high={totalBytes * 0.95}
          optimum={0}
          value={used}
        />
      )}
    </div>
  );
}
