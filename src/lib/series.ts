import type { FieldHistoryPoint, FieldHistoryResponse, TimeRange } from '../api/types';

export type HistoryMetric =
  | 'soil_moisture_pct'
  | 'temperature_c'
  | 'humidity_pct'
  | 'rainfall_mm_h'
  | 'light_level_pct';

export type ComparisonRow = { timestampMs: number } & Record<string, number | string | null>;

/** Bucket sizes used to align slightly different sampling timestamps across fields. */
const ALIGN_MS: Record<TimeRange, number> = {
  '24h': 5 * 60_000,
  '7d': 30 * 60_000,
  '30d': 6 * 60 * 60_000,
};

export function historyHasMetric(history: FieldHistoryResponse | null, metric: HistoryMetric): boolean {
  if (!history) return false;
  return history.points.some((point) => typeof point[metric] === 'number');
}

/**
 * Merges per-field histories into rows keyed by aligned timestamp for comparison charts.
 * Each field keeps its own key so units are never mixed within a chart.
 */
export function alignComparisonSeries(
  histories: Record<string, FieldHistoryResponse>,
  fieldIds: string[],
  range: TimeRange,
  metric: HistoryMetric,
): ComparisonRow[] {
  const alignMs = ALIGN_MS[range];
  const buckets = new Map<number, ComparisonRow>();
  const fieldSet = new Set(fieldIds);

  for (const [fieldId, history] of Object.entries(histories)) {
    if (!fieldSet.has(fieldId)) continue;
    for (const point of history.points) {
      const timestampMs = Date.parse(point.timestamp);
      if (Number.isNaN(timestampMs)) continue;
      const bucket = Math.round(timestampMs / alignMs) * alignMs;
      const value = point[metric];
      if (typeof value !== 'number') continue;
      let row = buckets.get(bucket);
      if (!row) {
        row = { timestampMs: bucket };
        buckets.set(bucket, row);
      }
      row[fieldId] = value;
    }
  }

  return [...buckets.values()].sort((a, b) => a.timestampMs - b.timestampMs);
}

export function hasAnyMetricValue(
  points: FieldHistoryPoint[],
  metric: HistoryMetric,
): boolean {
  return points.some((point) => typeof point[metric] === 'number');
}
