import type {
  Alert,
  AlertSeverity,
  AlertState,
  DeviceFreshness,
  Field,
  FieldAttentionStatus,
  IrrigationFieldStatus,
  LatestReading,
  Recommendation,
} from '../api/types';

export type BadgeTone = 'good' | 'warn' | 'bad' | 'info' | 'neutral' | 'demo';

/** A device reading is treated as online up to 2 minutes old, stale up to 15 minutes. */
export const FRESH_WINDOW_MS = 2 * 60_000;
export const STALE_WINDOW_MS = 15 * 60_000;

/**
 * Device freshness is separate from backend connection status.
 * Backend-provided device_status wins; otherwise freshness is derived from timestamp age.
 */
export function deriveDeviceFreshness(
  reading: LatestReading | null | undefined,
  nowMs: number,
): DeviceFreshness {
  if (!reading) return 'unknown';
  if (reading.device_status) return reading.device_status;
  if (!reading.timestamp) return 'unknown';
  const timestamp = Date.parse(reading.timestamp);
  if (Number.isNaN(timestamp)) return 'unknown';
  const age = nowMs - timestamp;
  if (age <= FRESH_WINDOW_MS) return 'online';
  if (age <= STALE_WINDOW_MS) return 'stale';
  return 'offline';
}

export function freshnessLabel(freshness: DeviceFreshness): string {
  switch (freshness) {
    case 'online':
      return 'Online';
    case 'stale':
      return 'Stale';
    case 'offline':
      return 'Offline';
    default:
      return 'Unknown';
  }
}

export function freshnessTone(freshness: DeviceFreshness): BadgeTone {
  switch (freshness) {
    case 'online':
      return 'good';
    case 'stale':
      return 'warn';
    case 'offline':
      return 'bad';
    default:
      return 'neutral';
  }
}

export function attentionLabel(status: FieldAttentionStatus | null | undefined): string {
  switch (status) {
    case 'optimal':
      return 'Optimal';
    case 'attention':
      return 'Needs attention';
    case 'critical':
      return 'Critical';
    case 'unknown':
      return 'Unknown';
    default:
      return 'Not available';
  }
}

export function attentionTone(status: FieldAttentionStatus | null | undefined): BadgeTone {
  switch (status) {
    case 'optimal':
      return 'good';
    case 'attention':
      return 'warn';
    case 'critical':
      return 'bad';
    default:
      return 'neutral';
  }
}

export function severityLabel(severity: AlertSeverity): string {
  switch (severity) {
    case 'critical':
      return 'Critical';
    case 'warning':
      return 'Warning';
    case 'info':
      return 'Info';
    default:
      return 'Unknown';
  }
}

export function severityTone(severity: AlertSeverity): BadgeTone {
  switch (severity) {
    case 'critical':
      return 'bad';
    case 'warning':
      return 'warn';
    case 'info':
      return 'info';
    default:
      return 'neutral';
  }
}

export function alertStateLabel(state: AlertState): string {
  switch (state) {
    case 'active':
      return 'Active';
    case 'acknowledged':
      return 'Acknowledged';
    case 'resolved':
      return 'Resolved';
    default:
      return 'Unknown';
  }
}

export function alertStateTone(state: AlertState): BadgeTone {
  switch (state) {
    case 'active':
      return 'info';
    case 'resolved':
      return 'good';
    case 'acknowledged':
      return 'neutral';
    default:
      return 'neutral';
  }
}

export function irrigationLabel(status: IrrigationFieldStatus['status']): string {
  switch (status) {
    case 'recommended':
      return 'Irrigation recommended';
    case 'not_required':
      return 'Not required';
    case 'insufficient_data':
      return 'Insufficient data';
    default:
      return 'Insufficient data';
  }
}

export function irrigationTone(status: IrrigationFieldStatus['status']): BadgeTone {
  switch (status) {
    case 'recommended':
      return 'warn';
    case 'not_required':
      return 'good';
    default:
      return 'neutral';
  }
}

export function priorityLabel(priority: Recommendation['priority']): string {
  switch (priority) {
    case 'high':
      return 'High priority';
    case 'medium':
      return 'Medium priority';
    case 'low':
      return 'Low priority';
    case 'unknown':
      return 'Priority not recognized';
    default:
      return 'Priority not specified';
  }
}

export function priorityTone(priority: Recommendation['priority']): BadgeTone {
  switch (priority) {
    case 'high':
      return 'bad';
    case 'medium':
      return 'warn';
    case 'low':
      return 'info';
    default:
      return 'neutral';
  }
}

/** Never label a rule-based recommendation as AI unless the backend reports an AI/ML method. */
export function recommendationMethodLabel(method: string | null): string {
  if (!method) return 'Source not specified by backend';
  const normalized = method.toLowerCase();
  if (['rule', 'rules', 'rule_engine', 'rule-based', 'rule_based'].includes(normalized)) {
    return 'Rule engine (not an AI prediction)';
  }
  if (['ml', 'ml_model', 'model', 'ai', 'ai_model', 'prediction_model'].includes(normalized)) {
    return `Backend model (${method})`;
  }
  return `Backend method (${method})`;
}

/** Counts fields the backend marked attention/critical; null when no backend statuses exist. */
export function countFieldsNeedingAttention(fields: Field[]): number | null {
  const statuses = fields
    .map((field) => field.status)
    .filter((status): status is FieldAttentionStatus => status !== null);
  if (statuses.length === 0) return null;
  return statuses.filter((status) => status === 'attention' || status === 'critical').length;
}

export function sortFields(fields: Field[]): Field[] {
  return [...fields].sort((a, b) =>
    a.field_id.localeCompare(b.field_id, undefined, { numeric: true, sensitivity: 'base' }),
  );
}

export function isActiveAlert(alert: Alert): boolean {
  return alert.status === 'active';
}

export function findFieldName(fields: Field[] | null, fieldId: string | null): string | null {
  if (!fieldId || !fields) return null;
  return fields.find((field) => field.field_id === fieldId)?.name ?? null;
}

export function moistureIsSimulated(reading: LatestReading | null | undefined): boolean {
  if (!reading) return true;
  if (reading.moisture_simulated === false) return false;
  return true;
}
