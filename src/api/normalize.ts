import type {
  Alert,
  AlertSeverity,
  AlertState,
  AlertsResponse,
  ComponentStatus,
  DashboardSummary,
  DeviceFreshness,
  FarmConditions,
  Field,
  FieldAttentionStatus,
  FieldHistoryPoint,
  FieldHistoryResponse,
  FieldRecommendationsResponse,
  FieldsResponse,
  HealthStatus,
  IrrigationFieldStatus,
  IrrigationForecastResponse,
  LatestReading,
  Recommendation,
  Thresholds,
  TimeRange,
} from './types';

type Raw = Record<string, unknown>;

export function asRecord(value: unknown): Raw | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Raw)
    : null;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function asBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1) return true;
  if (value === 'false' || value === 0) return false;
  return null;
}

export function asTimestamp(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : raw;
}

function requireString(raw: Raw, keys: string[], label: string): string {
  for (const key of keys) {
    const value = asString(raw[key]);
    if (value) return value;
  }
  throw new Error(`Malformed API payload: missing ${label}`);
}

function normalizeComponentStatus(value: unknown): ComponentStatus | null {
  if (value === null || value === undefined) return null;
  const direct = asString(value);
  if (direct) return { status: direct, detail: null };
  const record = asRecord(value);
  if (!record) return null;
  const status = asString(record.status) ?? 'unknown';
  return { status, detail: asString(record.detail ?? record.message) };
}

function normalizeFreshness(value: unknown): DeviceFreshness | null {
  const raw = asString(value)?.toLowerCase().replace(/[\s-]+/g, '_') ?? null;
  if (!raw) return null;
  if (['online', 'fresh', 'ok', 'connected', 'active', 'normal'].includes(raw)) return 'online';
  if (['stale', 'delayed', 'lagging', 'aging'].includes(raw)) return 'stale';
  if (['offline', 'disconnected', 'down', 'unreachable', 'failed'].includes(raw)) return 'offline';
  return 'unknown';
}

function normalizeAttentionStatus(value: unknown): FieldAttentionStatus | null {
  const raw = asString(value)?.toLowerCase().replace(/[\s-]+/g, '_') ?? null;
  if (!raw) return null;
  if (['optimal', 'ok', 'normal', 'healthy', 'good'].includes(raw)) return 'optimal';
  if (['attention', 'warning', 'warn', 'needs_attention', 'monitor', 'moderate'].includes(raw)) {
    return 'attention';
  }
  if (['critical', 'alert', 'danger', 'error', 'severe', 'high'].includes(raw)) return 'critical';
  return 'unknown';
}

function normalizeThresholds(raw: Raw | null): Thresholds | null {
  if (!raw) return null;
  const source = asRecord(raw.thresholds) ?? asRecord(raw.ideal_thresholds) ?? raw;
  const thresholds: Thresholds = {
    soil_moisture_min_pct: asNumber(source.soil_moisture_min_pct ?? source.ideal_moisture_min),
    soil_moisture_max_pct: asNumber(source.soil_moisture_max_pct ?? source.ideal_moisture_max),
    temperature_min_c: asNumber(source.temperature_min_c ?? source.ideal_temperature_min_c),
    temperature_max_c: asNumber(source.temperature_max_c ?? source.ideal_temperature_max_c),
    humidity_min_pct: asNumber(source.humidity_min_pct),
    humidity_max_pct: asNumber(source.humidity_max_pct),
  };
  return Object.values(thresholds).some((value) => value !== null) ? thresholds : null;
}

/**
 * Normalizes a sensor/weather reading. Soil moisture, temperature, humidity and
 * light are sensor/derived values; rainfall is weather-service data.
 */
export function normalizeReading(rawValue: unknown, fallbackFieldId?: string): LatestReading {
  const raw = asRecord(rawValue) ?? {};
  return {
    field_id:
      asString(raw.field_id ?? raw.fieldId) ?? fallbackFieldId ?? '',
    device_id: asString(raw.device_id ?? raw.deviceId),
    timestamp: asTimestamp(raw.timestamp ?? raw.reading_at ?? raw.last_reading_at),
    soil_moisture_pct: asNumber(
      raw.soil_moisture_pct ?? raw.soil_moisture ?? raw.moisture_pct,
    ),
    temperature_c: asNumber(raw.temperature_c ?? raw.temperature),
    humidity_pct: asNumber(raw.humidity_pct ?? raw.humidity),
    rainfall_mm_h: asNumber(raw.rainfall_mm_h ?? raw.rainfall_rate_mm_h),
    rainfall_timestamp: asTimestamp(raw.rainfall_timestamp ?? raw.weather_timestamp),
    rainfall_source: asString(raw.rainfall_source ?? raw.weather_source),
    light_level_pct: asNumber(raw.light_level_pct ?? raw.light_pct),
    simulated: asBoolean(raw.simulated),
    moisture_simulated: asBoolean(raw.moisture_simulated ?? raw.soil_moisture_simulated),
    device_status: normalizeFreshness(raw.device_status ?? raw.status),
  };
}

/** Unwraps `{ latest: {...} }`, `{ latest_reading: {...} }` or `{ reading: {...} }` envelopes. */
export function normalizeFieldLatestFromPayload(
  payload: unknown,
  fallbackFieldId: string,
): LatestReading {
  const record = asRecord(payload);
  const nested = asRecord(record?.latest ?? record?.latest_reading ?? record?.reading);
  if (nested) {
    const reading = normalizeReading(nested, fallbackFieldId);
    return {
      ...reading,
      field_id: asString(record?.field_id) ?? reading.field_id,
      rainfall_source: reading.rainfall_source ?? asString(record?.rainfall_source),
      rainfall_timestamp: reading.rainfall_timestamp ?? asTimestamp(record?.rainfall_timestamp),
    };
  }
  return normalizeReading(payload, fallbackFieldId);
}

export function normalizeField(rawValue: unknown): Field {
  const raw = asRecord(rawValue);
  if (!raw) throw new Error('Malformed API payload: field entry is not an object');
  const fieldId = requireString(raw, ['field_id', 'fieldId', 'id'], 'field_id');
  const latestRaw = raw.latest ?? raw.latest_reading ?? raw.reading ?? null;
  return {
    field_id: fieldId,
    name: asString(raw.name ?? raw.label) ?? fieldId,
    crop: asString(raw.crop),
    variety: asString(raw.variety ?? raw.crop_variety),
    growth_stage: asString(raw.growth_stage),
    location: asString(raw.location),
    area_m2: asNumber(raw.area_m2),
    soil_type: asString(raw.soil_type),
    device_id: asString(raw.device_id ?? raw.deviceId),
    device_model: asString(raw.device_model),
    planted_on: asTimestamp(raw.planted_on),
    thresholds: normalizeThresholds(raw),
    latest: latestRaw ? normalizeReading(latestRaw, fieldId) : null,
    status: normalizeAttentionStatus(raw.status),
    status_reason: asString(raw.status_reason),
  };
}

export function normalizeFieldsResponse(payload: unknown): FieldsResponse {
  const record = asRecord(payload);
  if (Array.isArray(payload)) {
    return { generated_at: null, fields: payload.map(normalizeField) };
  }
  const entries = asArray(record?.fields);
  return {
    generated_at: asTimestamp(record?.generated_at),
    fields: entries.map(normalizeField),
  };
}

export function normalizeAlert(rawValue: unknown): Alert {
  const raw = asRecord(rawValue) ?? {};
  const fieldId = asString(raw.field_id ?? raw.fieldId);
  const title = asString(raw.title ?? raw.type ?? raw.name) ?? 'Alert';
  const timestamp = asTimestamp(raw.timestamp ?? raw.created_at ?? raw.time);
  const severityRaw = asString(raw.severity)?.toLowerCase() ?? '';
  let severity: AlertSeverity = 'unknown';
  if (['critical', 'high', 'severe', 'error'].includes(severityRaw)) severity = 'critical';
  else if (['warning', 'warn', 'medium', 'moderate'].includes(severityRaw)) severity = 'warning';
  else if (['info', 'low', 'informational'].includes(severityRaw)) severity = 'info';

  const acknowledged = asBoolean(raw.acknowledged);
  const statusRaw = asString(raw.status)?.toLowerCase() ?? '';
  let status: AlertState = 'unknown';
  if (acknowledged === true || statusRaw === 'acknowledged') status = 'acknowledged';
  else if (['resolved', 'cleared', 'closed', 'dismissed'].includes(statusRaw)) status = 'resolved';
  else if (['active', 'open', 'triggered', 'new'].includes(statusRaw) || acknowledged === false) {
    status = 'active';
  }

  return {
    id:
      asString(raw.id ?? raw.alert_id) ??
      `${fieldId ?? 'farm'}-${timestamp ?? 'unknown'}-${title}`,
    field_id: fieldId,
    severity,
    title,
    message: asString(raw.message ?? raw.description ?? raw.explanation),
    timestamp,
    status,
  };
}

export function normalizeAlertsResponse(payload: unknown): AlertsResponse {
  const record = asRecord(payload);
  if (Array.isArray(payload)) {
    return { generated_at: null, alerts: payload.map(normalizeAlert) };
  }
  return {
    generated_at: asTimestamp(record?.generated_at),
    alerts: asArray(record?.alerts).map(normalizeAlert),
  };
}

export function normalizeRecommendation(rawValue: unknown): Recommendation {
  const raw = asRecord(rawValue) ?? {};
  const priorityRaw = asString(raw.priority)?.toLowerCase() ?? null;
  let priority: Recommendation['priority'] = null;
  if (priorityRaw) {
    if (['high', 'urgent', 'critical'].includes(priorityRaw)) priority = 'high';
    else if (['medium', 'moderate', 'normal'].includes(priorityRaw)) priority = 'medium';
    else if (['low', 'info'].includes(priorityRaw)) priority = 'low';
    else priority = 'unknown';
  }
  const basedOnRaw = raw.based_on ?? raw.reasons ?? raw.triggered_by;
  const basedOn = Array.isArray(basedOnRaw)
    ? basedOnRaw.map(asString).filter((item): item is string => Boolean(item))
    : asString(basedOnRaw)
      ? [asString(basedOnRaw) as string]
      : [];

  return {
    id:
      asString(raw.id ?? raw.recommendation_id) ??
      `${asString(raw.title) ?? 'recommendation'}-${asString(raw.timestamp) ?? 'unknown'}`,
    title: asString(raw.title) ?? 'Recommendation',
    description: asString(raw.description ?? raw.advice ?? raw.message) ?? '',
    category: asString(raw.category),
    priority,
    crop: asString(raw.crop),
    growth_stage: asString(raw.growth_stage),
    based_on: basedOn,
    method: asString(raw.method ?? raw.generated_by ?? raw.source),
    timestamp: asTimestamp(raw.timestamp ?? raw.generated_at),
  };
}

export function normalizeRecommendationsResponse(
  payload: unknown,
  fallbackFieldId: string,
): FieldRecommendationsResponse {
  const record = asRecord(payload);
  if (Array.isArray(payload)) {
    return {
      field_id: fallbackFieldId,
      generated_at: null,
      recommendations: payload.map(normalizeRecommendation),
    };
  }
  return {
    field_id: asString(record?.field_id) ?? fallbackFieldId,
    generated_at: asTimestamp(record?.generated_at),
    recommendations: asArray(record?.recommendations).map(normalizeRecommendation),
  };
}

function normalizeIrrigationDecision(value: unknown): boolean | null {
  const direct = asBoolean(value);
  if (direct !== null) return direct;
  const raw = asString(value)?.toLowerCase().replace(/[\s-]+/g, '_') ?? null;
  if (!raw) return null;
  if (['recommended', 'irrigation_recommended', 'irrigate', 'yes', 'required', 'needed'].includes(raw)) {
    return true;
  }
  if (['not_required', 'no', 'none', 'not_needed', 'sufficient'].includes(raw)) return false;
  return null;
}

export function normalizeIrrigationField(rawValue: unknown): IrrigationFieldStatus {
  const raw = asRecord(rawValue) ?? {};
  const fieldId = requireString(raw, ['field_id', 'fieldId', 'id'], 'field_id');
  let recommended = normalizeIrrigationDecision(raw.recommended);
  const statusRaw = asString(raw.status ?? raw.decision)?.toLowerCase().replace(/[\s-]+/g, '_') ?? '';
  if (recommended === null && statusRaw) recommended = normalizeIrrigationDecision(statusRaw);
  if (recommended === false && ['insufficient_data', 'unknown', 'cannot_determine'].includes(statusRaw)) {
    recommended = null;
  }
  let status: IrrigationFieldStatus['status'];
  if (statusRaw === 'insufficient_data' || statusRaw === 'unknown' || statusRaw === 'cannot_determine') {
    status = 'insufficient_data';
  } else if (recommended === true) status = 'recommended';
  else if (recommended === false) status = 'not_required';
  else status = 'insufficient_data';

  const confidenceRaw = asNumber(raw.confidence_pct ?? raw.confidence);
  const confidencePct =
    confidenceRaw === null
      ? null
      : raw.confidence_pct === undefined && raw.confidence !== undefined && confidenceRaw <= 1
        ? confidenceRaw * 100
        : confidenceRaw;

  return {
    field_id: fieldId,
    recommended,
    status,
    reason: asString(raw.reason ?? raw.explanation),
    estimated_water_l: asNumber(raw.estimated_water_l ?? raw.water_required_l),
    estimated_duration_min: asNumber(raw.estimated_duration_min ?? raw.duration_min),
    predicted_irrigation_at: asTimestamp(raw.predicted_irrigation_at ?? raw.next_irrigation_at),
    rainfall_forecast_mm: asNumber(raw.rainfall_forecast_mm ?? raw.forecast_rain_mm),
    rainfall_forecast_window_h: asNumber(
      raw.rainfall_forecast_window_h ?? raw.forecast_window_h,
    ),
    forecast_source: asString(raw.forecast_source),
    forecast_timestamp: asTimestamp(raw.forecast_timestamp),
    confidence_pct: confidencePct,
  };
}

export function normalizeIrrigationForecast(payload: unknown): IrrigationForecastResponse {
  const record = asRecord(payload);
  const entries = Array.isArray(payload) ? payload : asArray(record?.fields);
  return {
    generated_at: asTimestamp(record?.generated_at),
    fields: entries.map(normalizeIrrigationField),
    total_estimated_water_l: asNumber(record?.total_estimated_water_l),
  };
}

export function normalizeFarmConditions(value: unknown): FarmConditions | null {
  const raw = asRecord(value);
  if (!raw) return null;
  return {
    avg_soil_moisture_pct: asNumber(raw.avg_soil_moisture_pct),
    avg_temperature_c: asNumber(raw.avg_temperature_c),
    avg_humidity_pct: asNumber(raw.avg_humidity_pct),
    total_rainfall_mm_h: asNumber(raw.total_rainfall_mm_h),
    rainfall_source: asString(raw.rainfall_source),
    rainfall_timestamp: asTimestamp(raw.rainfall_timestamp),
  };
}

export function normalizeDashboardSummary(payload: unknown): DashboardSummary {
  const record = asRecord(payload) ?? {};
  const recentAlertsRaw = record.recent_alerts;
  const upcomingRaw = record.upcoming_irrigation;
  return {
    generated_at: asTimestamp(record.generated_at),
    monitored_fields: asNumber(record.monitored_fields),
    fields_needing_attention: asNumber(record.fields_needing_attention),
    fields_irrigation_recommended: asNumber(record.fields_irrigation_recommended),
    active_alerts: asNumber(record.active_alerts),
    farm_conditions: normalizeFarmConditions(record.farm_conditions),
    recent_alerts: Array.isArray(recentAlertsRaw) ? recentAlertsRaw.map(normalizeAlert) : null,
    upcoming_irrigation: Array.isArray(upcomingRaw)
      ? upcomingRaw.map(normalizeIrrigationField)
      : null,
  };
}

export function normalizeHistoryPoint(rawValue: unknown): FieldHistoryPoint | null {
  const raw = asRecord(rawValue);
  if (!raw) return null;
  const timestamp = asTimestamp(raw.timestamp ?? raw.ts ?? raw.time);
  if (!timestamp) return null;
  return {
    timestamp,
    soil_moisture_pct: asNumber(raw.soil_moisture_pct ?? raw.soil_moisture ?? raw.moisture_pct),
    temperature_c: asNumber(raw.temperature_c ?? raw.temperature),
    humidity_pct: asNumber(raw.humidity_pct ?? raw.humidity),
    rainfall_mm_h: asNumber(raw.rainfall_mm_h ?? raw.rainfall_rate_mm_h),
    light_level_pct: asNumber(raw.light_level_pct ?? raw.light_pct),
  };
}

export function normalizeHistoryResponse(
  payload: unknown,
  fieldId: string,
  range: TimeRange,
): FieldHistoryResponse {
  const record = asRecord(payload);
  const entries = Array.isArray(payload)
    ? payload
    : asArray(record?.points ?? record?.history ?? record?.readings);
  const points = entries
    .map(normalizeHistoryPoint)
    .filter((point): point is FieldHistoryPoint => point !== null)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  return {
    field_id: asString(record?.field_id) ?? fieldId,
    range,
    points,
    rainfall_source: asString(record?.rainfall_source),
  };
}

export function normalizeHealth(payload: unknown): HealthStatus {
  const record = asRecord(payload) ?? {};
  return {
    status: asString(record.status) ?? 'unknown',
    timestamp: asTimestamp(record.timestamp),
    version: asString(record.version),
    uptime_s: asNumber(record.uptime_s),
    database: normalizeComponentStatus(record.database),
    mqtt: normalizeComponentStatus(record.mqtt),
    weather: normalizeComponentStatus(record.weather),
  };
}
