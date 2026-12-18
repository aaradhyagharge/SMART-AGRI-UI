/**
 * Shared API contract for the Smart Agri FastAPI backend.
 *
 * Canonical field names are snake_case. The normalizers in `normalize.ts`
 * accept a small set of documented aliases and always return these shapes.
 * See API_CONTRACT.md for endpoint-by-endpoint documentation.
 */

export type TimeRange = '24h' | '7d' | '30d';

export type DeviceFreshness = 'online' | 'stale' | 'offline' | 'unknown';

export type FieldAttentionStatus = 'optimal' | 'attention' | 'critical' | 'unknown';

export type AlertSeverity = 'critical' | 'warning' | 'info' | 'unknown';

export type AlertState = 'active' | 'acknowledged' | 'resolved' | 'unknown';

export interface ComponentStatus {
  status: string;
  detail: string | null;
}

export interface HealthStatus {
  status: string;
  timestamp: string | null;
  version: string | null;
  uptime_s: number | null;
  database: ComponentStatus | null;
  mqtt: ComponentStatus | null;
  weather: ComponentStatus | null;
}

export interface Thresholds {
  soil_moisture_min_pct: number | null;
  soil_moisture_max_pct: number | null;
  temperature_min_c: number | null;
  temperature_max_c: number | null;
  humidity_min_pct: number | null;
  humidity_max_pct: number | null;
}

/** Latest reading for a field. Units are explicit in each key name. */
export interface LatestReading {
  field_id: string;
  device_id: string | null;
  timestamp: string | null;
  soil_moisture_pct: number | null;
  temperature_c: number | null;
  humidity_pct: number | null;
  /** Rainfall rate comes from the backend weather service, never from the ESP32. */
  rainfall_mm_h: number | null;
  rainfall_timestamp: string | null;
  rainfall_source: string | null;
  light_level_pct: number | null;
  /** True when the backend marks the reading as simulated. */
  simulated: boolean | null;
  /** Potentiometer readings are simulated soil moisture, not a physical probe. */
  moisture_simulated: boolean | null;
  device_status: DeviceFreshness | null;
}

export interface Field {
  field_id: string;
  name: string;
  crop: string | null;
  variety: string | null;
  growth_stage: string | null;
  location: string | null;
  area_m2: number | null;
  soil_type: string | null;
  device_id: string | null;
  device_model: string | null;
  planted_on: string | null;
  thresholds: Thresholds | null;
  latest: LatestReading | null;
  /** Backend-evaluated field condition. Null when not provided. */
  status: FieldAttentionStatus | null;
  status_reason: string | null;
}

export interface FarmConditions {
  avg_soil_moisture_pct: number | null;
  avg_temperature_c: number | null;
  avg_humidity_pct: number | null;
  total_rainfall_mm_h: number | null;
  rainfall_source: string | null;
  rainfall_timestamp: string | null;
}

export interface Alert {
  id: string;
  field_id: string | null;
  severity: AlertSeverity;
  title: string;
  message: string | null;
  timestamp: string | null;
  status: AlertState;
}

export interface Recommendation {
  id: string;
  title: string;
  description: string;
  category: string | null;
  priority: 'high' | 'medium' | 'low' | 'unknown' | null;
  crop: string | null;
  growth_stage: string | null;
  /** Field conditions that triggered this recommendation. */
  based_on: string[];
  /** e.g. "rule_engine", "ml_model". Only shows AI wording if backend says so. */
  method: string | null;
  timestamp: string | null;
}

export interface IrrigationFieldStatus {
  field_id: string;
  /** true = recommended, false = not required, null = cannot be determined. */
  recommended: boolean | null;
  status: 'recommended' | 'not_required' | 'insufficient_data' | 'unknown';
  reason: string | null;
  estimated_water_l: number | null;
  estimated_duration_min: number | null;
  predicted_irrigation_at: string | null;
  rainfall_forecast_mm: number | null;
  rainfall_forecast_window_h: number | null;
  forecast_source: string | null;
  forecast_timestamp: string | null;
  confidence_pct: number | null;
}

export interface DashboardSummary {
  generated_at: string | null;
  monitored_fields: number | null;
  fields_needing_attention: number | null;
  fields_irrigation_recommended: number | null;
  active_alerts: number | null;
  farm_conditions: FarmConditions | null;
  recent_alerts: Alert[] | null;
  upcoming_irrigation: IrrigationFieldStatus[] | null;
}

export interface FieldsResponse {
  generated_at: string | null;
  fields: Field[];
}

export interface FieldHistoryPoint {
  timestamp: string;
  soil_moisture_pct: number | null;
  temperature_c: number | null;
  humidity_pct: number | null;
  rainfall_mm_h: number | null;
  light_level_pct: number | null;
}

export interface FieldHistoryResponse {
  field_id: string;
  range: TimeRange;
  points: FieldHistoryPoint[];
  rainfall_source: string | null;
}

export interface AlertsResponse {
  generated_at: string | null;
  alerts: Alert[];
}

export interface FieldRecommendationsResponse {
  field_id: string;
  generated_at: string | null;
  recommendations: Recommendation[];
}

export interface IrrigationForecastResponse {
  generated_at: string | null;
  fields: IrrigationFieldStatus[];
  total_estimated_water_l: number | null;
}

/** Interface implemented by both the live HTTP client and the demo fixture client. */
export interface AgriApi {
  readonly mode: 'live' | 'demo';
  readonly baseUrl: string | null;
  getHealth(signal?: AbortSignal): Promise<HealthStatus>;
  getDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary>;
  getFields(signal?: AbortSignal): Promise<FieldsResponse>;
  getFieldLatest(fieldId: string, signal?: AbortSignal): Promise<LatestReading>;
  getFieldHistory(
    fieldId: string,
    range: TimeRange,
    signal?: AbortSignal,
  ): Promise<FieldHistoryResponse>;
  getAlerts(signal?: AbortSignal): Promise<AlertsResponse>;
  getFieldRecommendations(
    fieldId: string,
    signal?: AbortSignal,
  ): Promise<FieldRecommendationsResponse>;
  getIrrigationForecast(signal?: AbortSignal): Promise<IrrigationForecastResponse>;
}
