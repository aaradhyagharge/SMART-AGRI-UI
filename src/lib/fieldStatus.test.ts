import { describe, expect, it } from 'vitest';
import type { Alert, Field, LatestReading } from '../api/types';
import {
  FRESH_WINDOW_MS,
  STALE_WINDOW_MS,
  countFieldsNeedingAttention,
  deriveDeviceFreshness,
  isActiveAlert,
  moistureIsSimulated,
  recommendationMethodLabel,
  sortFields,
} from './fieldStatus';

const NOW = Date.parse('2026-12-18T12:00:00Z');

function reading(overrides: Partial<LatestReading> = {}): LatestReading {
  return {
    field_id: 'field-01',
    device_id: 'wokwi-field-01',
    timestamp: new Date(NOW).toISOString(),
    soil_moisture_pct: 33.3,
    temperature_c: 28.4,
    humidity_pct: 55.5,
    rainfall_mm_h: 0.6,
    rainfall_timestamp: new Date(NOW).toISOString(),
    rainfall_source: 'Test',
    light_level_pct: 68,
    simulated: true,
    moisture_simulated: true,
    device_status: null,
    ...overrides,
  };
}

describe('deriveDeviceFreshness', () => {
  it('returns unknown when no reading, timestamp or device status exists', () => {
    expect(deriveDeviceFreshness(null, NOW)).toBe('unknown');
    expect(deriveDeviceFreshness(undefined, NOW)).toBe('unknown');
    expect(deriveDeviceFreshness(reading({ timestamp: null }), NOW)).toBe('unknown');
    expect(deriveDeviceFreshness(reading({ timestamp: 'nonsense' }), NOW)).toBe('unknown');
  });

  it('derives online, stale and offline from timestamp age', () => {
    expect(deriveDeviceFreshness(reading(), NOW)).toBe('online');
    expect(
      deriveDeviceFreshness(reading({ timestamp: new Date(NOW - FRESH_WINDOW_MS).toISOString() }), NOW),
    ).toBe('online');
    expect(
      deriveDeviceFreshness(
        reading({ timestamp: new Date(NOW - FRESH_WINDOW_MS - 1).toISOString() }),
        NOW,
      ),
    ).toBe('stale');
    expect(
      deriveDeviceFreshness(reading({ timestamp: new Date(NOW - STALE_WINDOW_MS).toISOString() }), NOW),
    ).toBe('stale');
    expect(
      deriveDeviceFreshness(
        reading({ timestamp: new Date(NOW - STALE_WINDOW_MS - 1).toISOString() }),
        NOW,
      ),
    ).toBe('offline');
  });

  it('prefers a backend-provided device_status over the timestamp age', () => {
    expect(
      deriveDeviceFreshness(
        reading({ device_status: 'offline', timestamp: new Date(NOW).toISOString() }),
        NOW,
      ),
    ).toBe('offline');
    expect(
      deriveDeviceFreshness(
        reading({ device_status: 'online', timestamp: new Date(NOW - 60 * 60_000).toISOString() }),
        NOW,
      ),
    ).toBe('online');
  });
});

describe('field attention status', () => {
  const fields = [
    { field_id: 'field-01', status: 'attention' },
    { field_id: 'field-02', status: 'optimal' },
    { field_id: 'field-03', status: 'critical' },
    { field_id: 'field-04', status: null },
  ] as Field[];

  it('counts attention and critical fields, ignoring unknown/missing statuses', () => {
    expect(countFieldsNeedingAttention(fields)).toBe(2);
    expect(countFieldsNeedingAttention([{ field_id: 'x', status: null } as Field])).toBeNull();
    expect(countFieldsNeedingAttention([])).toBeNull();
  });

  it('sorts fields numerically by field ID without mutating input', () => {
    const input = [{ field_id: 'field-10' }, { field_id: 'field-02' }, { field_id: 'field-01' }] as Field[];
    expect(sortFields(input).map((field) => field.field_id)).toEqual([
      'field-01',
      'field-02',
      'field-10',
    ]);
    expect(input.map((field) => field.field_id)).toEqual(['field-10', 'field-02', 'field-01']);
  });

  it('treats only active alerts as active', () => {
    const base: Omit<Alert, 'status'> = {
      id: 'a1',
      field_id: 'field-01',
      severity: 'warning',
      title: 'Low moisture',
      message: null,
      timestamp: new Date(NOW).toISOString(),
    };
    expect(isActiveAlert({ ...base, status: 'active' })).toBe(true);
    expect(isActiveAlert({ ...base, status: 'acknowledged' })).toBe(false);
    expect(isActiveAlert({ ...base, status: 'resolved' })).toBe(false);
    expect(isActiveAlert({ ...base, status: 'unknown' })).toBe(false);
  });
});

describe('labels and simulation safety', () => {
  it('never calls rule-based recommendations AI', () => {
    for (const method of ['rule', 'rule_engine', 'RULE-BASED', 'rule_based']) {
      const label = recommendationMethodLabel(method);
      expect(label).toBe('Rule engine (not an AI prediction)');
      expect(label.toLowerCase()).toContain('not an ai prediction');
    }
    expect(recommendationMethodLabel('ml_model')).toBe('Backend model (ml_model)');
    expect(recommendationMethodLabel('ai_model')).toBe('Backend model (ai_model)');
    expect(recommendationMethodLabel('custom_engine')).toBe('Backend method (custom_engine)');
    expect(recommendationMethodLabel(null)).toBe('Source not specified by backend');
  });

  it('treats soil moisture as simulated unless the backend explicitly says otherwise', () => {
    expect(moistureIsSimulated(null)).toBe(true);
    expect(moistureIsSimulated(reading({ moisture_simulated: null }))).toBe(true);
    expect(moistureIsSimulated(reading({ moisture_simulated: true }))).toBe(true);
    expect(moistureIsSimulated(reading({ moisture_simulated: false }))).toBe(false);
  });
});
