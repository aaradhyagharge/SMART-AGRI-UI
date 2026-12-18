import { useState } from 'react';
import type { AlertSeverity, AlertState, Field } from '../api/types';
import { AlertCard } from '../components/AlertCard';
import { IconBell } from '../components/icons';
import { PageHeader } from '../components/PageHeader';
import {
  EmptyState,
  ErrorState,
  InlineNotice,
  LoadingState,
  StaleNotice,
} from '../components/StateViews';
import { useApi } from '../context/useApi';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useNow } from '../hooks/useNow';
import {
  LIVE_POLL_MS,
  SLOW_POLL_MS,
  usePolledResource,
} from '../hooks/usePolledResource';
import { isActiveAlert, sortFields } from '../lib/fieldStatus';

type SeverityFilter = 'all' | AlertSeverity;
type StatusFilter = 'all' | AlertState;
type FieldFilter = 'all' | 'farm_wide' | string;

const SEVERITY_OPTIONS: Array<{ value: SeverityFilter; label: string }> = [
  { value: 'all', label: 'All severities' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
  { value: 'unknown', label: 'Unknown' },
];

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'unknown', label: 'Unknown' },
];

export function AlertsPage() {
  useDocumentTitle('Alerts');
  const api = useApi();
  const now = useNow(15_000);

  const alerts = usePolledResource('alerts', (signal) => api.getAlerts(signal), {
    intervalMs: LIVE_POLL_MS,
  });
  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: SLOW_POLL_MS,
  });

  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [fieldFilter, setFieldFilter] = useState<FieldFilter>('all');

  const allFields: Field[] = fields.data ? sortFields(fields.data.fields) : [];
  const fieldById = new Map(allFields.map((field) => [field.field_id, field]));

  const allAlerts = alerts.data
    ? [...alerts.data.alerts].sort(
        (a, b) => new Date(b.timestamp ?? 0).getTime() - new Date(a.timestamp ?? 0).getTime(),
      )
    : [];

  const alertFieldIds = [
    ...new Set([
      ...allFields.map((field) => field.field_id),
      ...allAlerts
        .map((alert) => alert.field_id)
        .filter((fieldId): fieldId is string => fieldId !== null),
    ]),
  ];
  const hasFarmWideAlerts = allAlerts.some((alert) => alert.field_id === null);

  const filteredAlerts = allAlerts.filter((alert) => {
    if (severityFilter !== 'all' && alert.severity !== severityFilter) return false;
    if (statusFilter !== 'all' && alert.status !== statusFilter) return false;
    if (fieldFilter === 'farm_wide') {
      if (alert.field_id !== null) return false;
    } else if (fieldFilter !== 'all' && alert.field_id !== fieldFilter) {
      return false;
    }
    return true;
  });

  const hasFilters = severityFilter !== 'all' || statusFilter !== 'all' || fieldFilter !== 'all';
  const clearFilters = () => {
    setSeverityFilter('all');
    setStatusFilter('all');
    setFieldFilter('all');
  };

  const activeCount = allAlerts.filter(isActiveAlert).length;
  const criticalCount = allAlerts.filter(
    (alert) => alert.severity === 'critical' && isActiveAlert(alert),
  ).length;

  const retryAll = () => {
    alerts.refetch();
    fields.refetch();
  };

  const fieldLabel = (fieldId: string) => {
    const field = fieldById.get(fieldId);
    return field ? `${field.name} (${fieldId})` : fieldId;
  };

  return (
    <>
      <PageHeader
        title="Alerts"
        subtitle="Abnormal conditions and anomaly alerts reported by the backend, with severity, affected field, explanation and status."
        actions={
          alerts.data ? (
            <span className="count-pill">
              {allAlerts.length} alert{allAlerts.length === 1 ? '' : 's'}
            </span>
          ) : null
        }
      />

      <InlineNotice tone="neutral" title="Read-only alert feed">
        Acknowledge and dismiss actions are not shown because this backend does not expose alert
        update endpoints. Alert status is whatever the backend reports.
      </InlineNotice>

      {alerts.isStale || fields.isStale ? (
        <StaleNotice lastUpdatedAt={alerts.lastUpdatedAt ?? fields.lastUpdatedAt} onRetry={retryAll} />
      ) : null}

      {alerts.isLoading && !alerts.data ? (
        <LoadingState label="Loading alerts from the backend…" />
      ) : alerts.error && !alerts.data ? (
        alerts.error.isNotFound ? (
          <div className="card">
            <EmptyState
              icon={<IconBell size={26} />}
              title="Alerts are not available from this backend"
              message="GET /api/alerts returned HTTP 404, so no alerts can be displayed. No alerts are generated in the frontend."
              action={
                <button type="button" className="btn btn--secondary btn--sm" onClick={alerts.refetch}>
                  Retry
                </button>
              }
            />
          </div>
        ) : (
          <ErrorState
            error={alerts.error}
            onRetry={retryAll}
            title="Alerts could not be loaded"
          />
        )
      ) : alerts.data ? (
        <>
          <section className="card filter-card" aria-label="Filter alerts">
            <div className="filter-grid filter-grid--three">
              <div className="filter-field">
                <label htmlFor="alert-severity-filter">Severity</label>
                <select
                  id="alert-severity-filter"
                  value={severityFilter}
                  onChange={(event) => setSeverityFilter(event.target.value as SeverityFilter)}
                >
                  {SEVERITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter-field">
                <label htmlFor="alert-status-filter">Status</label>
                <select
                  id="alert-status-filter"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter-field">
                <label htmlFor="alert-field-filter">Field</label>
                <select
                  id="alert-field-filter"
                  value={fieldFilter}
                  onChange={(event) => setFieldFilter(event.target.value)}
                >
                  <option value="all">All fields</option>
                  {hasFarmWideAlerts ? <option value="farm_wide">Farm-wide (no field)</option> : null}
                  {alertFieldIds.map((fieldId) => (
                    <option key={fieldId} value={fieldId}>
                      {fieldLabel(fieldId)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="filter-summary">
              <span aria-live="polite">
                Showing {filteredAlerts.length} of {allAlerts.length} alerts · {activeCount} active ·{' '}
                {criticalCount} active critical
              </span>
              {hasFilters ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={clearFilters}>
                  Clear filters
                </button>
              ) : null}
            </div>
          </section>

          {allAlerts.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<IconBell size={26} />}
                title="No alerts reported"
                message="The backend returned an empty alerts list, so there are no active or historical alerts."
              />
            </div>
          ) : filteredAlerts.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<IconBell size={26} />}
                title="No alerts match these filters"
                message="Adjust the severity, status or field filter to see more alerts."
                action={
                  <button type="button" className="btn btn--secondary btn--sm" onClick={clearFilters}>
                    Clear filters
                  </button>
                }
              />
            </div>
          ) : (
            <div className="alert-list" aria-live="polite">
              {filteredAlerts.map((alert) => (
                <AlertCard key={alert.id} alert={alert} fields={fields.data?.fields ?? null} now={now} />
              ))}
            </div>
          )}

          <p className="page-footnote">
            Alert severity, explanation, timestamp and status are displayed exactly as returned by
            GET /api/alerts.
            {alerts.data.generated_at
              ? ` Response generated ${new Date(alerts.data.generated_at).toLocaleString()}.`
              : ''}
          </p>
        </>
      ) : null}
    </>
  );
}
