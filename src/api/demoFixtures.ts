import type {
  Alert,
  DashboardSummary,
  FarmConditions,
  Field,
  FieldHistoryPoint,
  FieldHistoryResponse,
  HealthStatus,
  IrrigationFieldStatus,
  IrrigationForecastResponse,
  LatestReading,
  Recommendation,
  Thresholds,
  TimeRange,
} from './types';

/**
 * Opt-in demo fixtures (VITE_DEMO_MODE=true only).
 * Every value here is synthetic and clearly labeled as DEMO DATA in the UI.
 * Rainfall values represent weather-service data, never ESP32 telemetry.
 */

interface DemoFieldSeed {
  field_id: string;
  name: string;
  crop: string;
  variety: string;
  growth_stage: string;
  location: string;
  area_m2: number;
  soil_type: string;
  device_id: string;
  device_model: string;
  thresholds: Thresholds;
  base: {
    moisture: number;
    temp: number;
    humidity: number;
    light: number;
    rainfall: number;
  };
  phase: number;
  rainFactor: number;
  staleMinutes: number;
  status: Field['status'];
  status_reason: string;
}

const DEVICE_MODEL = 'ESP32 DevKit + DHT22 + potentiometer (simulated soil moisture, Wokwi)';

const DEMO_FIELDS: DemoFieldSeed[] = [
  {
    field_id: 'field-01',
    name: 'North Block — Tomato',
    crop: 'Tomato',
    variety: 'Determinate hybrid',
    growth_stage: 'Fruiting',
    location: 'North Block · Field 01',
    area_m2: 2400,
    soil_type: 'Loam',
    device_id: 'wokwi-field-01',
    device_model: DEVICE_MODEL,
    thresholds: {
      soil_moisture_min_pct: 42,
      soil_moisture_max_pct: 65,
      temperature_min_c: 18,
      temperature_max_c: 32,
      humidity_min_pct: null,
      humidity_max_pct: null,
    },
    base: { moisture: 34.6, temp: 29.2, humidity: 51.5, light: 68, rainfall: 0 },
    phase: 0.4,
    rainFactor: 0.8,
    staleMinutes: 0,
    status: 'attention',
    status_reason: 'Soil moisture is below the 42% minimum target for fruiting tomato.',
  },
  {
    field_id: 'field-02',
    name: 'Riverside — Sugarcane',
    crop: 'Sugarcane',
    variety: 'Co 86032',
    growth_stage: 'Grand growth',
    location: 'Riverside · Field 02',
    area_m2: 5200,
    soil_type: 'Clay loam',
    device_id: 'wokwi-field-02',
    device_model: DEVICE_MODEL,
    thresholds: {
      soil_moisture_min_pct: 50,
      soil_moisture_max_pct: 75,
      temperature_min_c: 20,
      temperature_max_c: 34,
      humidity_min_pct: null,
      humidity_max_pct: null,
    },
    base: { moisture: 58.9, temp: 27.4, humidity: 64.2, light: 74, rainfall: 0.8 },
    phase: 1.7,
    rainFactor: 1.5,
    staleMinutes: 0,
    status: 'optimal',
    status_reason: 'Soil moisture and temperature are within target ranges.',
  },
  {
    field_id: 'field-03',
    name: 'East Plot — Cotton',
    crop: 'Cotton',
    variety: 'Bt hybrid',
    growth_stage: 'Flowering',
    location: 'East Plot · Field 03',
    area_m2: 3800,
    soil_type: 'Black soil',
    device_id: 'wokwi-field-03',
    device_model: DEVICE_MODEL,
    thresholds: {
      soil_moisture_min_pct: 45,
      soil_moisture_max_pct: 70,
      temperature_min_c: 22,
      temperature_max_c: 35,
      humidity_min_pct: null,
      humidity_max_pct: null,
    },
    base: { moisture: 46.8, temp: 33.1, humidity: 44.0, light: 82, rainfall: 0 },
    phase: 2.9,
    rainFactor: 2.2,
    staleMinutes: 0,
    status: 'attention',
    status_reason: 'Temperature is approaching the 35 °C upper threshold for cotton.',
  },
  {
    field_id: 'field-04',
    name: 'South Terrace — Wheat',
    crop: 'Wheat',
    variety: 'HI 1544',
    growth_stage: 'Tillering',
    location: 'South Terrace · Field 04',
    area_m2: 3100,
    soil_type: 'Sandy loam',
    device_id: 'wokwi-field-04',
    device_model: DEVICE_MODEL,
    thresholds: {
      soil_moisture_min_pct: 40,
      soil_moisture_max_pct: 60,
      temperature_min_c: 12,
      temperature_max_c: 28,
      humidity_min_pct: null,
      humidity_max_pct: null,
    },
    base: { moisture: 51.5, temp: 22.3, humidity: 57.0, light: 61, rainfall: 0 },
    phase: 4.1,
    rainFactor: 1.0,
    staleMinutes: 7,
    status: 'optimal',
    status_reason: 'Latest available reading is within target ranges; device telemetry is stale.',
  },
];

export const DEMO_FIELD_IDS = DEMO_FIELDS.map((seed) => seed.field_id);

function getSeed(fieldId: string): DemoFieldSeed {
  const seed = DEMO_FIELDS.find((entry) => entry.field_id === fieldId);
  if (!seed) throw new Error(`Unknown demo field "${fieldId}".`);
  return seed;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Deterministic hash-based pseudo-random value in [0, 1). */
function seededUnit(key: string): number {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  hash += hash << 13;
  hash ^= hash >>> 7;
  hash += hash << 3;
  hash ^= hash >>> 17;
  hash += hash << 5;
  return ((hash >>> 0) % 100000) / 100000;
}

function buildReading(seed: DemoFieldSeed, now: number): LatestReading {
  const bucket = Math.floor(now / 5000);
  const jitter = (channel: string, amplitude: number) =>
    (seededUnit(`${seed.field_id}:${bucket}:${channel}`) - 0.5) * 2 * amplitude;
  const readingTime = now - seed.staleMinutes * 60_000;
  const rainfall =
    seed.base.rainfall > 0
      ? round(Math.max(0.05, seed.base.rainfall + jitter('rain', 0.1)), 2)
      : 0;

  return {
    field_id: seed.field_id,
    device_id: seed.device_id,
    timestamp: new Date(readingTime).toISOString(),
    soil_moisture_pct: round(seed.base.moisture + jitter('moisture', 0.25), 1),
    temperature_c: round(seed.base.temp + jitter('temp', 0.25), 1),
    humidity_pct: round(seed.base.humidity + jitter('humidity', 1.2), 1),
    rainfall_mm_h: rainfall,
    rainfall_timestamp: new Date(now).toISOString(),
    rainfall_source: 'Open-Meteo demo fixture (weather service — not from ESP32)',
    light_level_pct: round(clamp(seed.base.light + jitter('light', 2), 0, 100), 1),
    simulated: true,
    moisture_simulated: true,
    device_status: seed.staleMinutes > 0 ? 'stale' : 'online',
  };
}

export function buildDemoFields(now: number): Field[] {
  return DEMO_FIELDS.map((seed) => ({
    field_id: seed.field_id,
    name: seed.name,
    crop: seed.crop,
    variety: seed.variety,
    growth_stage: seed.growth_stage,
    location: seed.location,
    area_m2: seed.area_m2,
    soil_type: seed.soil_type,
    device_id: seed.device_id,
    device_model: seed.device_model,
    planted_on: null,
    thresholds: seed.thresholds,
    latest: buildReading(seed, now),
    status: seed.status,
    status_reason: seed.status_reason,
  }));
}

export function buildDemoLatest(fieldId: string, now: number): LatestReading {
  return buildReading(getSeed(fieldId), now);
}

export function buildDemoAlerts(now: number): Alert[] {
  const fields = buildDemoFields(now);
  const byId = new Map(fields.map((field) => [field.field_id, field]));
  const moisture = byId.get('field-01')?.latest?.soil_moisture_pct ?? 0;
  const temperature = byId.get('field-03')?.latest?.temperature_c ?? 0;

  const alerts: Alert[] = [
    {
      id: 'demo-alert-01-low-moisture',
      field_id: 'field-01',
      severity: 'warning',
      title: 'Low soil moisture',
      message: `Soil moisture ${moisture.toFixed(1)}% is below the 42% minimum threshold for Tomato at fruiting stage.`,
      timestamp: new Date(now - 4 * 60_000).toISOString(),
      status: 'active',
    },
    {
      id: 'demo-alert-04-stale-telemetry',
      field_id: 'field-04',
      severity: 'info',
      title: 'Telemetry stale',
      message: 'No reading received from wokwi-field-04 for 7 minutes. Device status is stale.',
      timestamp: new Date(now - 2 * 60_000).toISOString(),
      status: 'active',
    },
    {
      id: 'demo-alert-03-heat-watch',
      field_id: 'field-03',
      severity: 'warning',
      title: 'High temperature watch',
      message: `Canopy temperature ${temperature.toFixed(1)} °C is approaching the 35 °C upper threshold for Cotton.`,
      timestamp: new Date(now - 11 * 60_000).toISOString(),
      status: 'active',
    },
    {
      id: 'demo-alert-02-irrigation-deferred',
      field_id: 'field-02',
      severity: 'info',
      title: 'Irrigation deferred for forecast rain',
      message: 'Rain was forecast within the irrigation window, so the scheduled irrigation was skipped.',
      timestamp: new Date(now - 26 * 60 * 60_000).toISOString(),
      status: 'resolved',
    },
  ];

  return alerts.sort(
    (a, b) => new Date(b.timestamp ?? 0).getTime() - new Date(a.timestamp ?? 0).getTime(),
  );
}

export function buildDemoIrrigationForecast(now: number): IrrigationForecastResponse {
  const fields = buildDemoFields(now);
  const byId = new Map(fields.map((field) => [field.field_id, field]));
  const f1 = byId.get('field-01');
  const f3 = byId.get('field-03');
  const forecastTimestamp = new Date(now).toISOString();
  const source = 'Open-Meteo demo fixture (weather service)';

  const entries: IrrigationFieldStatus[] = [
    {
      field_id: 'field-01',
      recommended: true,
      status: 'recommended',
      reason: `Soil moisture ${(f1?.latest?.soil_moisture_pct ?? 0).toFixed(1)}% is below the 42% minimum and only 0.4 mm rain is forecast within 6 h.`,
      estimated_water_l: 4200,
      estimated_duration_min: 35,
      predicted_irrigation_at: new Date(now + 2 * 60 * 60_000).toISOString(),
      rainfall_forecast_mm: 0.4,
      rainfall_forecast_window_h: 6,
      forecast_source: source,
      forecast_timestamp: forecastTimestamp,
      confidence_pct: 82,
    },
    {
      field_id: 'field-02',
      recommended: false,
      status: 'not_required',
      reason: 'Soil moisture is within the 50–75% target band for sugarcane.',
      estimated_water_l: null,
      estimated_duration_min: null,
      predicted_irrigation_at: null,
      rainfall_forecast_mm: 0.2,
      rainfall_forecast_window_h: 6,
      forecast_source: source,
      forecast_timestamp: forecastTimestamp,
      confidence_pct: 76,
    },
    {
      field_id: 'field-03',
      recommended: false,
      status: 'not_required',
      reason: `Soil moisture ${(f3?.latest?.soil_moisture_pct ?? 0).toFixed(1)}% is within the 45–70% target band and 6.0 mm rain is forecast within 12 h.`,
      estimated_water_l: null,
      estimated_duration_min: null,
      predicted_irrigation_at: null,
      rainfall_forecast_mm: 6,
      rainfall_forecast_window_h: 12,
      forecast_source: source,
      forecast_timestamp: forecastTimestamp,
      confidence_pct: 68,
    },
    {
      field_id: 'field-04',
      recommended: null,
      status: 'insufficient_data',
      reason: 'Latest telemetry is 7 minutes old (stale), so the water requirement cannot be determined reliably.',
      estimated_water_l: null,
      estimated_duration_min: null,
      predicted_irrigation_at: null,
      rainfall_forecast_mm: 0,
      rainfall_forecast_window_h: 6,
      forecast_source: source,
      forecast_timestamp: forecastTimestamp,
      confidence_pct: null,
    },
  ];

  return {
    generated_at: forecastTimestamp,
    fields: entries,
    total_estimated_water_l: 4200,
  };
}

export function buildDemoRecommendations(fieldId: string, now: number): Recommendation[] {
  const fields = buildDemoFields(now);
  const field = fields.find((entry) => entry.field_id === fieldId);
  if (!field) throw new Error(`Unknown demo field "${fieldId}".`);
  const moisture = (field.latest?.soil_moisture_pct ?? 0).toFixed(1);
  const temperature = (field.latest?.temperature_c ?? 0).toFixed(1);
  const timestamp = new Date(now).toISOString();

  switch (fieldId) {
    case 'field-01':
      return [
        {
          id: 'demo-rec-field-01-irrigate',
          title: 'Irrigate the tomato block within 2 hours',
          description:
            'Apply an estimated 4,200 L over about 35 minutes, then re-check soil moisture. Confirm the estimate against your irrigation system flow rate before running.',
          category: 'Irrigation',
          priority: 'high',
          crop: 'Tomato',
          growth_stage: 'Fruiting',
          based_on: [
            `Soil moisture ${moisture}% is below the 42% minimum`,
            'Rainfall forecast is 0.4 mm within 6 h',
          ],
          method: 'rule_engine',
          timestamp,
        },
        {
          id: 'demo-rec-field-01-mulch',
          title: 'Apply mulch to slow moisture loss',
          description:
            'A 5–7 cm straw or leaf mulch layer reduces surface evaporation while the crop is fruiting.',
          category: 'Soil management',
          priority: 'medium',
          crop: 'Tomato',
          growth_stage: 'Fruiting',
          based_on: [`Soil moisture ${moisture}% below target`, `Temperature ${temperature} °C`],
          method: 'rule_engine',
          timestamp,
        },
      ];
    case 'field-02':
      return [
        {
          id: 'demo-rec-field-02-maintain',
          title: 'Maintain the current irrigation schedule',
          description:
            'Soil moisture is inside the target band. Keep monitoring after rainfall events to avoid over-irrigation.',
          category: 'Irrigation',
          priority: 'low',
          crop: 'Sugarcane',
          growth_stage: 'Grand growth',
          based_on: [`Soil moisture ${moisture}% is within the 50–75% band`],
          method: 'rule_engine',
          timestamp,
        },
      ];
    case 'field-03':
      return [
        {
          id: 'demo-rec-field-03-heat',
          title: 'Watch afternoon heat and avoid midday stress',
          description:
            'Inspect the crop during peak afternoon heat and prefer early-morning or evening operations.',
          category: 'Climate watch',
          priority: 'medium',
          crop: 'Cotton',
          growth_stage: 'Flowering',
          based_on: [`Temperature ${temperature} °C is near the 35 °C upper limit`],
          method: 'rule_engine',
          timestamp,
        },
        {
          id: 'demo-rec-field-03-rain',
          title: 'Delay irrigation — rain is forecast',
          description:
            'About 6.0 mm of rain is forecast within 12 h. Re-evaluate soil moisture after the rain window.',
          category: 'Irrigation',
          priority: 'low',
          crop: 'Cotton',
          growth_stage: 'Flowering',
          based_on: ['Rainfall forecast 6.0 mm within 12 h', `Soil moisture ${moisture}% within target band`],
          method: 'rule_engine',
          timestamp,
        },
      ];
    case 'field-04':
      return [
        {
          id: 'demo-rec-field-04-connectivity',
          title: 'Check field-04 device connectivity',
          description:
            'The last reading is 7 minutes old. Verify power and Wi-Fi for wokwi-field-04 before acting on its values.',
          category: 'Device',
          priority: 'medium',
          crop: 'Wheat',
          growth_stage: 'Tillering',
          based_on: ['Last telemetry timestamp is 7 minutes old'],
          method: 'rule_engine',
          timestamp,
        },
        {
          id: 'demo-rec-field-04-irrigation',
          title: 'No irrigation needed based on last reading',
          description:
            'When connectivity is restored, confirm soil moisture is still within the 40–60% band before irrigating.',
          category: 'Irrigation',
          priority: 'low',
          crop: 'Wheat',
          growth_stage: 'Tillering',
          based_on: [`Last recorded soil moisture ${moisture}% is within the 40–60% band`],
          method: 'rule_engine',
          timestamp,
        },
      ];
    default:
      return [];
  }
}

const RANGE_CONFIG: Record<TimeRange, { count: number; stepMs: number }> = {
  '24h': { count: 25, stepMs: 60 * 60_000 },
  '7d': { count: 29, stepMs: 6 * 60 * 60_000 },
  '30d': { count: 31, stepMs: 24 * 60 * 60_000 },
};

export function buildDemoHistory(
  fieldId: string,
  range: TimeRange,
  now: number,
): FieldHistoryResponse {
  const seed = getSeed(fieldId);
  const config = RANGE_CONFIG[range];
  const points: FieldHistoryPoint[] = [];

  for (let index = 0; index < config.count; index += 1) {
    const timestampMs = now - (config.count - 1 - index) * config.stepMs;
    const date = new Date(timestampMs);
    const hour = date.getHours() + date.getMinutes() / 60;
    const unit = (channel: string) => seededUnit(`${fieldId}:${range}:${index}:${channel}`);
    const diurnal = Math.sin(((hour - 8) / 24) * Math.PI * 2);
    const isLast = index === config.count - 1;
    const rainChance = range === '24h' ? 0.85 : range === '7d' ? 0.82 : 0.86;

    const rain = unit('rain') > rainChance ? round(0.4 + unit('rain-amt') * seed.rainFactor, 2) : 0;
    const slowWave = range === '30d' ? 2.4 * Math.sin(index * 0.24 + seed.phase) : 3.1 * diurnal;
    let temperature = seed.base.temp + slowWave + (unit('temp') - 0.5) * 1.1;
    let humidity =
      seed.base.humidity - 0.8 * (temperature - seed.base.temp) + (unit('humidity') - 0.5) * 2.5;
    let moisture =
      seed.base.moisture +
      3.5 * Math.sin(index * 0.5 + seed.phase) +
      (unit('moisture') - 0.5) * 2 +
      rain * 0.9;
    let rainfall = rain;
    const light = clamp(seed.base.light + 18 * diurnal + (unit('light') - 0.5) * 4, 0, 100);

    if (isLast) {
      moisture = seed.base.moisture;
      temperature = seed.base.temp;
      humidity = seed.base.humidity;
      rainfall = seed.base.rainfall;
    }

    points.push({
      timestamp: new Date(timestampMs).toISOString(),
      soil_moisture_pct: round(clamp(moisture, 15, 92), 1),
      temperature_c: round(clamp(temperature, 5, 48), 1),
      humidity_pct: round(clamp(humidity, 20, 98), 1),
      rainfall_mm_h: round(rainfall, 2),
      light_level_pct: round(light, 1),
    });
  }

  return {
    field_id: fieldId,
    range,
    points,
    rainfall_source: 'Open-Meteo demo fixture (weather service)',
  };
}

function buildDemoFarmConditions(fields: Field[]): FarmConditions {
  const values = (picker: (field: Field) => number | null | undefined) =>
    fields.map(picker).filter((value): value is number => typeof value === 'number');
  const average = (numbers: number[]) =>
    numbers.length > 0 ? round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length, 1) : null;
  const rainfall = values((field) => field.latest?.rainfall_mm_h);

  return {
    avg_soil_moisture_pct: average(values((field) => field.latest?.soil_moisture_pct)),
    avg_temperature_c: average(values((field) => field.latest?.temperature_c)),
    avg_humidity_pct: average(values((field) => field.latest?.humidity_pct)),
    total_rainfall_mm_h: rainfall.length > 0 ? round(rainfall.reduce((sum, value) => sum + value, 0), 2) : null,
    rainfall_source: 'Open-Meteo demo fixture (weather service)',
    rainfall_timestamp: new Date().toISOString(),
  };
}

export function buildDemoSummary(now: number): DashboardSummary {
  const fields = buildDemoFields(now);
  const alerts = buildDemoAlerts(now);
  const forecast = buildDemoIrrigationForecast(now);
  const activeAlerts = alerts.filter((alert) => alert.status === 'active');
  const needsAttention = fields.filter(
    (field) => field.status === 'attention' || field.status === 'critical',
  );
  const irrigationRecommended = forecast.fields.filter((entry) => entry.recommended === true);

  return {
    generated_at: new Date(now).toISOString(),
    monitored_fields: fields.length,
    fields_needing_attention: needsAttention.length,
    fields_irrigation_recommended: irrigationRecommended.length,
    active_alerts: activeAlerts.length,
    farm_conditions: buildDemoFarmConditions(fields),
    recent_alerts: alerts.slice(0, 4),
    upcoming_irrigation: forecast.fields.filter(
      (entry) => entry.recommended === true || entry.predicted_irrigation_at !== null,
    ),
  };
}

export function buildDemoHealth(now: number): HealthStatus {
  return {
    status: 'demo',
    timestamp: new Date(now).toISOString(),
    version: 'demo-fixtures-1.0',
    uptime_s: null,
    database: {
      status: 'not_applicable',
      detail: 'Demo mode uses in-browser fixtures; no backend database is involved.',
    },
    mqtt: {
      status: 'not_applicable',
      detail: 'Demo mode does not connect to MQTT or any device.',
    },
    weather: {
      status: 'simulated',
      detail: 'Rainfall values are labeled demo fixtures shaped like the weather API response.',
    },
  };
}
