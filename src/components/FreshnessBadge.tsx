import type { LatestReading } from '../api/types';
import {
  deriveDeviceFreshness,
  freshnessLabel,
  freshnessTone,
  FRESH_WINDOW_MS,
  STALE_WINDOW_MS,
} from '../lib/fieldStatus';
import { formatShortDateTime } from '../lib/format';
import { Badge } from './Badge';

/**
 * Field/device telemetry freshness. This is intentionally separate from the
 * backend connection status shown in the header and connection panels.
 */
export function FreshnessBadge({
  reading,
  now,
  prefix = 'Device',
}: {
  reading: LatestReading | null | undefined;
  now: number;
  prefix?: string;
}) {
  const freshness = deriveDeviceFreshness(reading, now);
  const source = reading?.device_status
    ? 'Reported by the backend'
    : `Derived from the last reading timestamp (online ≤ ${FRESH_WINDOW_MS / 60_000} min, stale ≤ ${STALE_WINDOW_MS / 60_000} min)`;
  const label =
    freshness === 'unknown'
      ? `${prefix} status unknown`
      : `${prefix} ${freshnessLabel(freshness).toLowerCase()}`;
  return (
    <Badge
      tone={freshnessTone(freshness)}
      dot
      title={
        reading?.timestamp
          ? `${source}. Last reading: ${formatShortDateTime(reading.timestamp)}`
          : source
      }
    >
      {label}
    </Badge>
  );
}
