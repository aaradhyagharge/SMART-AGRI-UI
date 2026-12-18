const formatterCache = new Map<number, Intl.NumberFormat>();

function getNumberFormatter(digits: number): Intl.NumberFormat {
  let formatter = formatterCache.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    });
    formatterCache.set(digits, formatter);
  }
  return formatter;
}

export const NOT_AVAILABLE = 'Not available';

export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return getNumberFormatter(digits).format(value);
}

/** Formats a numeric value with its unit, or returns an em dash when missing. */
export function formatValueWithUnit(
  value: number | null | undefined,
  unit: string,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const number = formatNumber(value, digits);
  return unit === '%' ? `${number}%` : `${number} ${unit}`;
}

function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return NOT_AVAILABLE;
  return new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateTimeSeconds(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return NOT_AVAILABLE;
  return new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function formatShortDateTime(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return NOT_AVAILABLE;
  return new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatClockTime(iso: string | null | undefined): string {
  const date = parseDate(iso);
  if (!date) return NOT_AVAILABLE;
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(
  iso: string | null | undefined,
  nowMs: number = Date.now(),
): string {
  const date = parseDate(iso);
  if (!date) return 'Time unavailable';
  const diffMs = nowMs - date.getTime();
  if (diffMs < 0) {
    const aheadMs = -diffMs;
    if (aheadMs < 60_000) return 'in under a minute';
    if (aheadMs < 3_600_000) return `in ${Math.round(aheadMs / 60_000)} min`;
    if (aheadMs < 86_400_000) return `in ${Math.round(aheadMs / 3_600_000)} h`;
    return `in ${Math.round(aheadMs / 86_400_000)} d`;
  }
  if (diffMs < 5_000) return 'just now';
  if (diffMs < 60_000) return `${Math.max(1, Math.floor(diffMs / 1000))} s ago`;
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} min ago`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)} h ago`;
  if (diffMs < 7 * 86_400_000) return `${Math.floor(diffMs / 86_400_000)} d ago`;
  return formatShortDateTime(iso);
}

export function formatDurationMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
  if (minutes < 60) return `${formatNumber(minutes, 1)} min`;
  const hours = Math.floor(minutes / 60);
  const remaining = Math.round(minutes % 60);
  return remaining > 0 ? `${hours} h ${remaining} min` : `${hours} h`;
}

export function formatArea(areaM2: number | null | undefined): string {
  if (areaM2 === null || areaM2 === undefined || !Number.isFinite(areaM2)) return '—';
  const squareMetres = `${formatNumber(areaM2, 0)} m²`;
  if (areaM2 >= 10_000) {
    return `${squareMetres} (${formatNumber(areaM2 / 10_000, 2)} ha)`;
  }
  return squareMetres;
}

export function formatUptime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  if (days > 0) return `${days} d ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}
