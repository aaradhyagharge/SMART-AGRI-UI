import { ApiError } from '../api/errors';
import type {
  AgriApi,
  Alert,
  AlertsResponse,
  DashboardSummary,
  Field,
  FieldHistoryPoint,
  FieldHistoryResponse,
  FieldRecommendationsResponse,
  FieldsResponse,
  HealthStatus,
  IrrigationForecastResponse,
  IrrigationFieldStatus,
  LatestReading,
  Recommendation,
  Thresholds,
  TimeRange,
} from '../api/types';

const WEATHER_SOURCE = 'Test Weather Service';
const DEVICE_MODEL = 'ESP32 DevKit + DHT22 + potentiometer (simulated, Wokwi)';

export function apiError(
  kind: 'network' | 'timeout' | 'http' | 'parse' | 'aborted' | 'config',
  options: { status?: number; endpoint?: string; message?: string } = {},
): ApiError {
  const endpoint = options.endpoint ?? '/api/test';
  return new ApiError({
    kind,
    status: options.status ?? null,
    endpoint,
    message: options.message ?? `Test ${kind} failure for ${endpoint}`,
  });
}

export function makeThresholds(overrides: Partial<Thresholds> = {}): Thresholds {
  return {
    soil_moisture_min_pct: 42,
    soil_moisture_max_pct: 65,
    temperature_min_c: 18,
    temperature_max_c: 32,
    humidity_min_pct: 45,
    humidity_max_pct: 80,
    ...overrides,
  };
}

export interface FieldSpec {
  field_id: string;
  name: string;
  crop: string;
  growth_stage: string;
  device_id: string;
  latest: Omit<LatestReading, 'field_id' | 'device_id' | 'simulated' | 'moisture_simulated'> &
    Partial<Pick<LatestReading, 'simulated' | 'moisture_simulated'>>;
  status: Field['status'];
  status_reason: string | null;
  thresholds?: Thresholds | null;
}

/** Deterministic four-field fixture set with distinct values per field. */
export function makeFields(nowMs: number = Date.now()): Field[] {
  const iso = (offsetMs: number) => new Date(nowMs + offsetMs).toISOString();
  const specs: FieldSpec[] = [
    {
      field_id: 'field-01',
      name: 'North Block — Tomato',
      crop: 'Tomato',
      growth_stage: 'Fruiting',
      device_id: 'wokwi-field-01',
      latest: {
        timestamp: iso(-20_000),
        soil_moisture_pct: 33.3,
        temperature_c: 28.4,
        humidity_pct: 55.5,
        rainfall_mm_h: 0.6,
        rainfall_timestamp: iso(0),
        rainfall_source: WEATHER_SOURCE,
        light_level_pct: 68,
        device_status: 'online',
      },
      status: 'attention',
      status_reason: 'Soil moisture is below the 42% minimum target.',
    },
    {
      field_id: 'field-02',
      name: 'Riverside — Sugarcane',
      crop: 'Sugarcane',
      growth_stage: 'Grand growth',
      device_id: 'wokwi-field-02',
      latest: {
        timestamp: iso(-30_000),
        soil_moisture_pct: 61.2,
        temperature_c: 27.1,
        humidity_pct: 66.4,
        rainfall_mm_h: 1.2,
        rainfall_timestamp: iso(0),
        rainfall_source: WEATHER_SOURCE,
        light_level_pct: 74,
        device_status: 'online',
      },
      status: 'optimal',
      status_reason: 'Within target ranges.',
    },
    {
      field_id: 'field-03',
      name: 'East Plot — Cotton',
      crop: 'Cotton',
      growth_stage: 'Flowering',
      device_id: 'wokwi-field-03',
      latest: {
        timestamp: iso(-15_000),
        soil_moisture_pct: 47.7,
        temperature_c: 33.8,
        humidity_pct: 43.3,
        rainfall_mm_h: 0,
        rainfall_timestamp: iso(0),
        rainfall_source: WEATHER_SOURCE,
        light_level_pct: 82,
        device_status: 'online',
      },
      status: 'attention',
      status_reason: 'Temperature is approaching the 35 °C upper threshold.',
    },
    {
      field_id: 'field-04',
      name: 'South Terrace — Wheat',
      crop: 'Wheat',
      growth_stage: 'Tillering',
      device_id: 'wokwi-field-04',
      latest: {
        // No device_status so freshness is derived from the timestamp (7 minutes -> stale).
        timestamp: iso(-7 * 60_000),
        soil_moisture_pct: 52.5,
        temperature_c: 22.9,
        humidity_pct: 57.8,
        rainfall_mm_h: 0,
        rainfall_timestamp: iso(0),
        rainfall_source: WEATHER_SOURCE,
        light_level_pct: 61,
        device_status: null,
      },
      status: 'optimal',
      status_reason: 'Telemetry is stale.',
    },
  ];

  const meta: Record<string, { variety: string; location: string; area_m2: number; soil_type: string }> =
    {
      'field-01': {
        variety: 'Determinate hybrid',
        location: 'North Block',
        area_m2: 2400,
        soil_type: 'Loam',
      },
      'field-02': {
        variety: 'Co 86032',
        location: 'Riverside',
        area_m2: 5200,
        soil_type: 'Clay loam',
      },
      'field-03': {
        variety: 'Bt hybrid',
        location: 'East Plot',
        area_m2: 3800,
        soil_type: 'Black soil',
      },
      'field-04': {
        variety: 'HI 1544',
        location: 'South Terrace',
        area_m2: 3100,
        soil_type: 'Sandy loam',
      },
    };

  return specs.map((spec, index) => ({
    field_id: spec.field_id,
    name: spec.name,
    crop: spec.crop,
    variety: meta[spec.field_id]?.variety ?? null,
    growth_stage: spec.growth_stage,
    location: meta[spec.field_id]?.location ?? null,
    area_m2: meta[spec.field_id]?.area_m2 ?? null,
    soil_type: meta[spec.field_id]?.soil_type ?? null,
    device_id: spec.device_id,
    device_model: DEVICE_MODEL,
    planted_on: '2026-10-01',
    thresholds:
      spec.thresholds === undefined
        ? makeThresholds(
            index === 2
              ? {
                  soil_moisture_min_pct: 45,
                  soil_moisture_max_pct: 70,
                  temperature_min_c: 22,
                  temperature_max_c: 35,
                }
              : index === 1
                ? {
                    soil_moisture_min_pct: 50,
                    soil_moisture_max_pct: 75,
                    temperature_min_c: 20,
                    temperature_max_c: 34,
                    humidity_min_pct: null,
                    humidity_max_pct: null,
                  }
                : {},
          )
        : spec.thresholds,
    latest: {
      field_id: spec.field_id,
      device_id: spec.device_id,
      simulated: true,
      moisture_simulated: true,
      ...spec.latest,
    },
    status: spec.status,
    status_reason: spec.status_reason,
  }));
}

export function makeAlerts(nowMs: number = Date.now()): Alert[] {
  const iso = (offsetMs: number) => new Date(nowMs + offsetMs).toISOString();
  return [
    {
      id: 'alert-01',
      field_id: 'field-01',
      severity: 'warning',
      title: 'Low soil moisture in North Block',
      message: 'Simulated soil moisture 33.3% is below the 42% minimum threshold for Tomato.',
      timestamp: iso(-3 * 60_000),
      status: 'active',
    },
    {
      id: 'alert-02',
      field_id: 'field-03',
      severity: 'critical',
      title: 'Heat stress watch in East Plot',
      message: 'Temperature 33.8 °C is approaching the 35 °C upper threshold for Cotton.',
      timestamp: iso(-8 * 60_000),
      status: 'active',
    },
    {
      id: 'alert-03',
      field_id: 'field-04',
      severity: 'info',
      title: 'Telemetry stale in South Terrace',
      message: 'No reading received from wokwi-field-04 for 7 minutes.',
      timestamp: iso(-2 * 60_000),
      status: 'active',
    },
    {
      id: 'alert-04',
      field_id: 'field-02',
      severity: 'info',
      title: 'Irrigation deferred for forecast rain',
      message: 'Rain was forecast within the irrigation window, so irrigation was skipped.',
      timestamp: iso(-26 * 60 * 60_000),
      status: 'resolved',
    },
  ];
}

function makeRecommendations(fieldId: string, nowMs: number): Recommendation[] {
  const createdAt = new Date(nowMs - 10 * 60_000).toISOString();
  if (fieldId === 'field-01') {
    return [
      {
        id: 'rec-01-irrigate',
        title: 'Irrigate Tomato block before evening',
        description:
          'Apply about 4200 L over 35 minutes to raise simulated soil moisture toward the 42–65% band.',
        category: 'Irrigation',
        priority: 'high',
        crop: 'Tomato',
        growth_stage: 'Fruiting',
        based_on: [
          'Soil moisture 33.3% is below the 42% minimum target',
          'Rain forecast is only 0.6 mm within 6 h',
        ],
        method: 'rule_engine',
        timestamp: createdAt,
      },
      {
        id: 'rec-01-mulch',
        title: 'Mulch rows to slow evaporation',
        description: 'A straw mulch layer reduces evaporation from the simulated loam bed.',
        category: 'Soil',
        priority: 'medium',
        crop: 'Tomato',
        growth_stage: 'Fruiting',
        based_on: ['Fruiting stage with below-target moisture'],
        method: 'rule_engine',
        timestamp: createdAt,
      },
    ];
  }
  if (fieldId === 'field-02') {
    return [
      {
        id: 'rec-02-schedule',
        title: 'Hold the current Sugarcane schedule',
        description: 'Moisture is within the target band; keep the existing irrigation cadence.',
        category: 'Irrigation',
        priority: 'low',
        crop: 'Sugarcane',
        growth_stage: 'Grand growth',
        based_on: ['Soil moisture 61.2% is within the 50–75% band'],
        method: 'ml_model',
        timestamp: createdAt,
      },
    ];
  }
  if (fieldId === 'field-03') {
    return [
      {
        id: 'rec-03-cool',
        title: 'Cool the Cotton canopy before 14:00',
        description: 'Light irrigation and shade netting can reduce heat load at flowering.',
        category: 'Heat management',
        priority: 'high',
        crop: 'Cotton',
        growth_stage: 'Flowering',
        based_on: ['Temperature 33.8 °C is near the 35 °C upper threshold'],
        method: 'rule_engine',
        timestamp: createdAt,
      },
    ];
  }
  return [];
}

export function makeHistory(
  field: Field,
  range: TimeRange,
  nowMs: number = Date.now(),
): FieldHistoryResponse {
  const config: Record<TimeRange, { count: number; stepMs: number }> = {
    '24h': { count: 25, stepMs: 60 * 60_000 },
    '7d': { count: 29, stepMs: 6 * 60 * 60_000 },
    '30d': { count: 31, stepMs: 24 * 60 * 60_000 },
  };
  const { count, stepMs } = config[range];
  const latest = field.latest;
  const baseMoisture = latest?.soil_moisture_pct ?? 40;
  const baseTemp = latest?.temperature_c ?? 25;
  const baseHumidity = latest?.humidity_pct ?? 55;
  const baseRain = latest?.rainfall_mm_h ?? 0;
  const points: FieldHistoryPoint[] = [];
  for (let index = 0; index < count; index += 1) {
    const offset = (count - 1 - index) * stepMs;
    const wave = Math.sin(index / 2.5);
    points.push({
      timestamp: new Date(nowMs - offset).toISOString(),
      soil_moisture_pct: Math.round((baseMoisture + wave * 0.8) * 10) / 10,
      temperature_c: Math.round((baseTemp + Math.cos(index / 2.5) * 0.9) * 10) / 10,
      humidity_pct: Math.round((baseHumidity - wave * 1.2) * 10) / 10,
      rainfall_mm_h: index % 5 === 0 ? baseRain : 0,
      light_level_pct: Math.round((latest?.light_level_pct ?? 60) + wave * 3),
    });
  }
  return {
    field_id: field.field_id,
    range,
    points,
    rainfall_source: WEATHER_SOURCE,
  };
}

export function makeForecast(
  fields: Field[],
  nowMs: number = Date.now(),
): IrrigationForecastResponse {
  const generatedAt = new Date(nowMs).toISOString();
  const entries: IrrigationFieldStatus[] = fields.map((field) => {
    if (field.field_id === 'field-01') {
      return {
        field_id: 'field-01',
        recommended: true,
        status: 'recommended',
        reason: 'Simulated soil moisture 33.3% is below the 42% minimum and little rain is forecast.',
        estimated_water_l: 4200,
        estimated_duration_min: 35,
        predicted_irrigation_at: new Date(nowMs + 2 * 60 * 60_000).toISOString(),
        rainfall_forecast_mm: 0.4,
        rainfall_forecast_window_h: 6,
        forecast_source: WEATHER_SOURCE,
        forecast_timestamp: generatedAt,
        confidence_pct: 82,
      };
    }
    if (field.field_id === 'field-04') {
      return {
        field_id: 'field-04',
        recommended: null,
        status: 'insufficient_data',
        reason: 'Device telemetry is stale, so water requirement cannot be determined.',
        estimated_water_l: null,
        estimated_duration_min: null,
        predicted_irrigation_at: null,
        rainfall_forecast_mm: 0,
        rainfall_forecast_window_h: 6,
        forecast_source: WEATHER_SOURCE,
        forecast_timestamp: generatedAt,
        confidence_pct: null,
      };
    }
    return {
      field_id: field.field_id,
      recommended: false,
      status: 'not_required',
      reason: 'Simulated soil moisture is within the target band.',
      estimated_water_l: null,
      estimated_duration_min: null,
      predicted_irrigation_at: null,
      rainfall_forecast_mm: field.field_id === 'field-03' ? 6 : 0.2,
      rainfall_forecast_window_h: field.field_id === 'field-03' ? 12 : 6,
      forecast_source: WEATHER_SOURCE,
      forecast_timestamp: generatedAt,
      confidence_pct: 70,
    };
  });
  return {
    generated_at: generatedAt,
    fields: entries,
    total_estimated_water_l: 4200,
  };
}

export function makeHealth(): HealthStatus {
  return {
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0-test',
    uptime_s: 1200,
    database: { status: 'ok', detail: 'Database reachable' },
    mqtt: { status: 'degraded', detail: 'MQTT broker reconnecting' },
    weather: { status: 'ok', detail: 'Weather service reachable' },
  };
}

export function makeSummary(fields: Field[], alerts: Alert[], forecast: IrrigationForecastResponse): DashboardSummary {
  return {
    generated_at: new Date().toISOString(),
    monitored_fields: fields.length,
    fields_needing_attention: fields.filter(
      (field) => field.status === 'attention' || field.status === 'critical',
    ).length,
    fields_irrigation_recommended: forecast.fields.filter((entry) => entry.recommended === true)
      .length,
    active_alerts: alerts.filter((alert) => alert.status === 'active').length,
    farm_conditions: {
      avg_soil_moisture_pct: 48.7,
      avg_temperature_c: 28.1,
      avg_humidity_pct: 55.8,
      total_rainfall_mm_h: 0.4,
      rainfall_source: WEATHER_SOURCE,
      rainfall_timestamp: new Date().toISOString(),
    },
    recent_alerts: alerts.slice(0, 3),
    upcoming_irrigation: forecast.fields.filter(
      (entry) => entry.recommended === true || entry.predicted_irrigation_at !== null,
    ),
  };
}

export interface MockApiOverrides {
  health?: () => Promise<HealthStatus>;
  summary?: () => Promise<DashboardSummary>;
  fields?: () => Promise<FieldsResponse>;
  latest?: (fieldId: string) => Promise<LatestReading>;
  history?: (fieldId: string, range: TimeRange) => Promise<FieldHistoryResponse>;
  alerts?: () => Promise<AlertsResponse>;
  recommendations?: (fieldId: string) => Promise<FieldRecommendationsResponse>;
  forecast?: () => Promise<IrrigationForecastResponse>;
}

/** In-memory AgriApi test double. No network access is involved. */
export function createMockApi(overrides: MockApiOverrides = {}): AgriApi {
  const createdMs = Date.now();
  const fields = makeFields(createdMs);
  const alerts = makeAlerts(createdMs);
  const forecast = makeForecast(fields, createdMs);
  const historyCache = new Map<string, FieldHistoryResponse>();

  const fieldNotFound = (fieldId: string, action: string) =>
    apiError('http', {
      status: 404,
      endpoint: `/api/fields/${fieldId}/${action}`,
      message: `Field "${fieldId}" was not found.`,
    });

  return {
    mode: 'live',
    baseUrl: 'https://api.test',
    getHealth: async () => (overrides.health ? overrides.health() : makeHealth()),
    getDashboardSummary: async () =>
      overrides.summary ? overrides.summary() : makeSummary(fields, alerts, forecast),
    getFields: async () =>
      overrides.fields ? overrides.fields() : { generated_at: new Date().toISOString(), fields },
    getFieldLatest: async (fieldId) => {
      if (overrides.latest) return overrides.latest(fieldId);
      const field = fields.find((entry) => entry.field_id === fieldId);
      if (!field) throw fieldNotFound(fieldId, 'latest');
      if (!field.latest) {
        throw apiError('http', {
          status: 404,
          endpoint: `/api/fields/${fieldId}/latest`,
          message: 'No latest reading available.',
        });
      }
      return field.latest;
    },
    getFieldHistory: async (fieldId, range) => {
      if (overrides.history) return overrides.history(fieldId, range);
      const field = fields.find((entry) => entry.field_id === fieldId);
      if (!field) throw fieldNotFound(fieldId, 'history');
      const key = `${fieldId}:${range}`;
      const cached = historyCache.get(key);
      if (cached) return cached;
      const history = makeHistory(field, range, createdMs);
      historyCache.set(key, history);
      return history;
    },
    getAlerts: async () =>
      overrides.alerts
        ? overrides.alerts()
        : { generated_at: new Date().toISOString(), alerts },
    getFieldRecommendations: async (fieldId) => {
      if (overrides.recommendations) return overrides.recommendations(fieldId);
      if (!fields.some((entry) => entry.field_id === fieldId)) {
        throw fieldNotFound(fieldId, 'recommendations');
      }
      return {
        field_id: fieldId,
        generated_at: new Date().toISOString(),
        recommendations: makeRecommendations(fieldId, createdMs),
      };
    },
    getIrrigationForecast: async () =>
      overrides.forecast ? overrides.forecast() : forecast,
  };
}
