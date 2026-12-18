import { describe, expect, it } from 'vitest';
import {
  normalizeAlertsResponse,
  normalizeDashboardSummary,
  normalizeField,
  normalizeFieldLatestFromPayload,
  normalizeFieldsResponse,
  normalizeHealth,
  normalizeHistoryResponse,
  normalizeIrrigationForecast,
  normalizeRecommendationsResponse,
} from './normalize';

describe('normalizers do not fabricate missing backend data', () => {
  it('keeps missing dashboard summary values as null', () => {
    const summary = normalizeDashboardSummary({});
    expect(summary).toEqual({
      generated_at: null,
      monitored_fields: null,
      fields_needing_attention: null,
      fields_irrigation_recommended: null,
      active_alerts: null,
      farm_conditions: null,
      recent_alerts: null,
      upcoming_irrigation: null,
    });
  });

  it('normalizes a full dashboard summary with farm conditions and nested alerts', () => {
    const summary = normalizeDashboardSummary({
      generated_at: '2026-12-18T10:00:00Z',
      monitored_fields: 4,
      fields_needing_attention: 2,
      fields_irrigation_recommended: 1,
      active_alerts: 3,
      farm_conditions: {
        avg_soil_moisture_pct: '48.7',
        avg_temperature_c: 28.1,
        avg_humidity_pct: null,
        total_rainfall_mm_h: 0.4,
        rainfall_source: 'Open-Meteo',
        rainfall_timestamp: '2026-12-18T09:55:00Z',
      },
      recent_alerts: [{ id: 'a1', severity: 'warning', title: 'Low moisture', status: 'active' }],
      upcoming_irrigation: [{ field_id: 'field-01', recommended: true, estimated_water_l: 4200 }],
    });

    expect(summary.monitored_fields).toBe(4);
    expect(summary.farm_conditions).toEqual({
      avg_soil_moisture_pct: 48.7,
      avg_temperature_c: 28.1,
      avg_humidity_pct: null,
      total_rainfall_mm_h: 0.4,
      rainfall_source: 'Open-Meteo',
      rainfall_timestamp: '2026-12-18T09:55:00Z',
    });
    expect(summary.recent_alerts).toHaveLength(1);
    expect(summary.recent_alerts?.[0].field_id).toBeNull();
    expect(summary.upcoming_irrigation?.[0]).toMatchObject({
      field_id: 'field-01',
      recommended: true,
      status: 'recommended',
      estimated_water_l: 4200,
    });
  });

  it('normalizes fields without latest readings, statuses or thresholds', () => {
    const fields = normalizeFieldsResponse([
      {
        field_id: 'field-09',
        name: 'Bare Field',
      },
    ]);

    expect(fields.fields).toHaveLength(1);
    const field = fields.fields[0];
    expect(field.latest).toBeNull();
    expect(field.status).toBeNull();
    expect(field.status_reason).toBeNull();
    expect(field.crop).toBeNull();
    expect(field.area_m2).toBeNull();
    expect(field.thresholds).toBeNull();
    expect(field.device_id).toBeNull();
  });

  it('normalizes thresholds and treats missing threshold numbers as null', () => {
    const field = normalizeField({
      field_id: 'field-01',
      status: 'needs_attention',
      thresholds: { soil_moisture_min_pct: 42, temperature_max_c: 32 },
      latest: {
        soil_moisture_pct: 33.3,
        temperature_c: 28.4,
        humidity_pct: 55.5,
        rainfall_mm_h: 0.6,
        device_status: 'online',
      },
    });

    expect(field.status).toBe('attention');
    expect(field.thresholds).toEqual({
      soil_moisture_min_pct: 42,
      soil_moisture_max_pct: null,
      temperature_min_c: null,
      temperature_max_c: 32,
      humidity_min_pct: null,
      humidity_max_pct: null,
    });
    expect(field.latest).toMatchObject({
      field_id: 'field-01',
      soil_moisture_pct: 33.3,
      humidity_pct: 55.5,
      rainfall_mm_h: 0.6,
      device_status: 'online',
    });
  });

  it('rejects field entries without an identifier instead of inventing one', () => {
    expect(() => normalizeFieldsResponse({ fields: [{ name: 'Nameless' }] })).toThrow(
      /field_id/,
    );
  });

  it('normalizes reading aliases and leaves missing metrics null', () => {
    const reading = normalizeFieldLatestFromPayload(
      {
        field_id: 'field-04',
        latest: {
          ts: 'ignored',
          timestamp: '2026-12-18T10:00:00Z',
          moisture_pct: '52.5',
          temperature: 22.9,
          rainfall_rate_mm_h: 0,
          weather_source: 'Open-Meteo',
          status: 'disconnected',
        },
      },
      'field-04',
    );

    expect(reading.field_id).toBe('field-04');
    expect(reading.soil_moisture_pct).toBe(52.5);
    expect(reading.temperature_c).toBe(22.9);
    expect(reading.rainfall_mm_h).toBe(0);
    expect(reading.rainfall_source).toBe('Open-Meteo');
    expect(reading.humidity_pct).toBeNull();
    expect(reading.light_level_pct).toBeNull();
    expect(reading.device_status).toBe('offline');
    expect(reading.timestamp).toBe('2026-12-18T10:00:00Z');
  });

  it('drops history points without a valid timestamp and sorts chronologically', () => {
    const history = normalizeHistoryResponse(
      {
        points: [
          { timestamp: '2026-12-18T10:00:00Z', soil_moisture_pct: 34.1 },
          { soil_moisture_pct: 99 },
          { timestamp: 'not-a-date', soil_moisture_pct: 50 },
          { timestamp: '2026-12-18T09:00:00Z', soil_moisture_pct: 33.9, temperature_c: null },
        ],
      },
      'field-01',
      '24h',
    );

    expect(history.field_id).toBe('field-01');
    expect(history.range).toBe('24h');
    expect(history.points.map((point) => point.timestamp)).toEqual([
      '2026-12-18T09:00:00Z',
      '2026-12-18T10:00:00Z',
    ]);
    expect(history.points[0].temperature_c).toBeNull();
  });

  it('normalizes alerts with unknown severity and status left as unknown', () => {
    const response = normalizeAlertsResponse({
      alerts: [{ id: 'a1', title: 'Something happened', severity: 'weird', status: 'mystery' }],
    });

    expect(response.alerts[0]).toMatchObject({
      id: 'a1',
      title: 'Something happened',
      severity: 'unknown',
      status: 'unknown',
      field_id: null,
      message: null,
      timestamp: null,
    });
  });

  it('normalizes recommendations and preserves the backend method label', () => {
    const response = normalizeRecommendationsResponse(
      [
        {
          id: 'r1',
          title: 'Irrigate',
          description: 'Apply water',
          priority: 'critical',
          method: 'rule_engine',
          based_on: ['Soil moisture below threshold'],
        },
      ],
      'field-01',
    );

    expect(response.field_id).toBe('field-01');
    expect(response.recommendations[0]).toMatchObject({
      priority: 'high',
      method: 'rule_engine',
      based_on: ['Soil moisture below threshold'],
      category: null,
    });
  });

  it('normalizes irrigation decisions without inventing volumes or timings', () => {
    const forecast = normalizeIrrigationForecast({
      fields: [
        { field_id: 'field-01', status: 'recommended' },
        {
          field_id: 'field-02',
          recommended: false,
          status: 'not_required',
          estimated_water_l: 500,
        },
        { field_id: 'field-03', recommended: false, status: 'insufficient_data' },
        { field_id: 'field-04', confidence: 0.82, status: 'recommended' },
      ],
    });

    expect(forecast.total_estimated_water_l).toBeNull();
    const [recommended, notRequired, insufficient, converted] = forecast.fields;
    expect(recommended).toMatchObject({
      recommended: true,
      status: 'recommended',
      estimated_water_l: null,
      estimated_duration_min: null,
      predicted_irrigation_at: null,
      rainfall_forecast_mm: null,
      confidence_pct: null,
    });
    expect(notRequired).toMatchObject({ recommended: false, status: 'not_required' });
    expect(insufficient).toMatchObject({ recommended: null, status: 'insufficient_data' });
    expect(converted).toMatchObject({ recommended: true, status: 'recommended', confidence_pct: 82 });
  });

  it('normalizes health components given as strings, objects or missing', () => {
    const health = normalizeHealth({
      status: 'degraded',
      database: 'ok',
      mqtt: { status: 'offline', detail: 'Broker unreachable' },
    });

    expect(health.status).toBe('degraded');
    expect(health.database).toEqual({ status: 'ok', detail: null });
    expect(health.mqtt).toEqual({ status: 'offline', detail: 'Broker unreachable' });
    expect(health.weather).toBeNull();
    expect(normalizeHealth({}).status).toBe('unknown');
  });
});
