import type { TimeRange } from '../../api/types';
import { formatNumber, formatValueWithUnit } from '../../lib/format';

export const CHART_COLORS = ['#2f7a4d', '#2f6f9f', '#c27a2c', '#8b5e9e', '#b4532a'];

export function getFieldColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length];
}

export function formatAxisTimestamp(ms: number, range: TimeRange): string {
  const date = new Date(ms);
  if (range === '24h') {
    return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(date);
  }
  if (range === '7d') {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      hour: '2-digit',
    }).format(date);
  }
  return new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short' }).format(date);
}

export function formatTooltipTimestamp(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function formatYAxisTick(value: number, unit: string): string {
  if (unit === '%') return `${formatNumber(value, 0)}%`;
  if (unit === '°C') return `${formatNumber(value, 0)}°`;
  if (unit === 'mm/h') return formatNumber(value, 2);
  return formatNumber(value, 0);
}

export function formatTooltipValue(value: unknown, unit: string, digits: number): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  return formatValueWithUnit(Number.isFinite(numeric) ? numeric : null, unit, digits);
}

export const TOOLTIP_CONTENT_STYLE = {
  background: '#ffffff',
  border: '1px solid #d7dfd2',
  borderRadius: '10px',
  boxShadow: '0 8px 24px rgba(24, 48, 34, 0.12)',
  fontSize: '12px',
  padding: '8px 10px',
};

export const TOOLTIP_LABEL_STYLE = {
  color: '#33443a',
  fontWeight: 600,
  marginBottom: '4px',
};
