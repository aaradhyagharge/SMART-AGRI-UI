import { describe, expect, it } from 'vitest';
import type { FieldHistoryResponse } from '../api/types';
import {
  alignComparisonSeries,
  hasAnyMetricValue,
  historyHasMetric,
} from './series';

const history = (
  fieldId: string,
  points: FieldHistoryResponse['points'],
): FieldHistoryResponse => ({
  field_id: fieldId,
  range: '24h',
  points,
  rainfall_source: 'Test',
});

describe('history series helpers', () => {
  it('detects whether a metric has numeric values', () => {
    const points = [
      {
        timestamp: '2026-12-18T10:00:00Z',
        soil_moisture_pct: 33.3,
        temperature_c: null,
        humidity_pct: null,
        rainfall_mm_h: null,
        light_level_pct: null,
      },
    ];
    expect(hasAnyMetricValue(points, 'soil_moisture_pct')).toBe(true);
    expect(hasAnyMetricValue(points, 'temperature_c')).toBe(false);
    expect(historyHasMetric(history('field-01', points), 'soil_moisture_pct')).toBe(true);
    expect(historyHasMetric(history('field-01', points), 'light_level_pct')).toBe(false);
    expect(historyHasMetric(null, 'soil_moisture_pct')).toBe(false);
  });

  it('aligns histories into one row per time bucket with a separate key per field', () => {
    const histories: Record<string, FieldHistoryResponse> = {
      'field-01': history('field-01', [
        {
          timestamp: '2026-12-18T10:00:00Z',
          soil_moisture_pct: 33.3,
          temperature_c: null,
          humidity_pct: null,
          rainfall_mm_h: null,
          light_level_pct: null,
        },
        {
          timestamp: '2026-12-18T11:00:00Z',
          soil_moisture_pct: 34.1,
          temperature_c: null,
          humidity_pct: null,
          rainfall_mm_h: null,
          light_level_pct: null,
        },
      ]),
      'field-02': history('field-02', [
        {
          timestamp: '2026-12-18T10:02:00Z',
          soil_moisture_pct: 61.2,
          temperature_c: null,
          humidity_pct: null,
          rainfall_mm_h: null,
          light_level_pct: null,
        },
      ]),
    };

    const rows = alignComparisonSeries(histories, ['field-01', 'field-02'], '24h', 'soil_moisture_pct');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ 'field-01': 33.3, 'field-02': 61.2 });
    expect(rows[1]).toMatchObject({ 'field-01': 34.1 });
    expect(rows[1]['field-02']).toBeUndefined();
  });

  it('ignores fields that were not selected and points with null values', () => {
    const histories: Record<string, FieldHistoryResponse> = {
      'field-01': history('field-01', [
        {
          timestamp: '2026-12-18T10:00:00Z',
          soil_moisture_pct: null,
          temperature_c: 28.4,
          humidity_pct: null,
          rainfall_mm_h: null,
          light_level_pct: null,
        },
      ]),
      'field-03': history('field-03', [
        {
          timestamp: '2026-12-18T10:00:00Z',
          soil_moisture_pct: 47.7,
          temperature_c: 33.8,
          humidity_pct: null,
          rainfall_mm_h: null,
          light_level_pct: null,
        },
      ]),
    };

    expect(alignComparisonSeries(histories, ['field-01'], '24h', 'soil_moisture_pct')).toEqual([]);
    const tempRows = alignComparisonSeries(histories, ['field-01'], '24h', 'temperature_c');
    expect(tempRows).toHaveLength(1);
    expect(tempRows[0]).toMatchObject({ 'field-01': 28.4 });
    expect(tempRows[0]['field-03']).toBeUndefined();
  });
});
