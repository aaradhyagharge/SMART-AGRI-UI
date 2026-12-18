import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Field, IrrigationFieldStatus } from '../api/types';
import { Badge, SimulatedTag } from '../components/Badge';
import { ConnectionPanel } from '../components/ConnectionIndicators';
import { FieldCard } from '../components/FieldCard';
import {
  IconArrowRight,
  IconBell,
  IconDroplet,
  IconLeaf,
  IconShield,
} from '../components/icons';
import { PageHeader } from '../components/PageHeader';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StaleNotice,
} from '../components/StateViews';
import { useApi } from '../context/useApi';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useNow } from '../hooks/useNow';
import { LIVE_POLL_MS, usePolledResource } from '../hooks/usePolledResource';
import {
  countFieldsNeedingAttention,
  irrigationLabel,
  irrigationTone,
  isActiveAlert,
  severityLabel,
  severityTone,
  sortFields,
} from '../lib/fieldStatus';
import { describeApiError } from '../lib/errors';
import {
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  formatShortDateTime,
  formatValueWithUnit,
  NOT_AVAILABLE,
} from '../lib/format';

function SectionHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section__head">
      <div>
        <h2 className="section__title">{title}</h2>
        {subtitle ? <p className="section__subtitle">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function DashboardPage() {
  useDocumentTitle('Dashboard');
  const api = useApi();
  const now = useNow(15_000);

  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: LIVE_POLL_MS,
  });
  const summary = usePolledResource('dashboard-summary', (signal) => api.getDashboardSummary(signal), {
    intervalMs: LIVE_POLL_MS,
  });
  const alerts = usePolledResource('alerts', (signal) => api.getAlerts(signal), {
    intervalMs: LIVE_POLL_MS,
  });
  const forecast = usePolledResource(
    'irrigation-forecast',
    (signal) => api.getIrrigationForecast(signal),
    { intervalMs: LIVE_POLL_MS },
  );

  const retryAll = () => {
    fields.refetch();
    summary.refetch();
    alerts.refetch();
    forecast.refetch();
  };

  const fieldList: Field[] | null = fields.data ? sortFields(fields.data.fields) : null;
  const summaryData = summary.data;
  const fieldById = new Map((fieldList ?? []).map((field) => [field.field_id, field]));
  const fieldLabel = (fieldId: string) => fieldById.get(fieldId)?.name ?? fieldId;

  const monitoredFields =
    summaryData?.monitored_fields ?? (fieldList ? fieldList.length : null);
  const needsAttention =
    summaryData?.fields_needing_attention ??
    (fieldList ? countFieldsNeedingAttention(fieldList) : null);
  const irrigationCount =
    summaryData?.fields_irrigation_recommended ??
    (forecast.data ? forecast.data.fields.filter((entry) => entry.recommended === true).length : null);
  const activeAlerts =
    summaryData?.active_alerts ??
    (alerts.data ? alerts.data.alerts.filter(isActiveAlert).length : null);

  const recentAlerts = alerts.data
    ? [...alerts.data.alerts]
        .sort((a, b) => new Date(b.timestamp ?? 0).getTime() - new Date(a.timestamp ?? 0).getTime())
        .slice(0, 4)
    : summaryData?.recent_alerts ?? null;

  const upcomingIrrigation: IrrigationFieldStatus[] | null = forecast.data
    ? forecast.data.fields.filter(
        (entry) => entry.recommended === true || entry.predicted_irrigation_at !== null,
      )
    : summaryData?.upcoming_irrigation ?? null;

  const isInitialLoading =
    (fields.isLoading || summary.isLoading) && !fields.data && !summary.data;
  const isTotalFailure =
    !isInitialLoading &&
    Boolean(fields.error) &&
    Boolean(summary.error) &&
    !fields.data &&
    !summary.data &&
    !alerts.data &&
    !forecast.data;

  const staleResources = [fields, summary, alerts, forecast].filter((resource) => resource.isStale);
  const lastGoodUpdate = Math.max(
    0,
    ...[fields, summary, alerts, forecast]
      .map((resource) => resource.lastUpdatedAt ?? 0)
      .filter((value) => value > 0),
  );

  if (isInitialLoading) {
    return (
      <>
        <PageHeader
          title="Farm overview"
          subtitle="Live overview of the four simulated fields, backend status, alerts and irrigation guidance."
        />
        <LoadingState label="Loading farm overview from the backend…" />
      </>
    );
  }

  if (isTotalFailure) {
    return (
      <>
        <PageHeader
          title="Farm overview"
          subtitle="Live overview of the four simulated fields, backend status, alerts and irrigation guidance."
        />
        <ErrorState
          error={fields.error}
          onRetry={retryAll}
          title="Unable to load the farm overview"
        />
      </>
    );
  }

  const conditions = summaryData?.farm_conditions ?? null;
  const kpis: Array<{
    label: string;
    value: string;
    hint: string;
    icon: ReactNode;
    tone: 'green' | 'amber' | 'blue' | 'red';
  }> = [
    {
      label: 'Monitored fields',
      value: monitoredFields !== null ? String(monitoredFields) : NOT_AVAILABLE,
      hint: monitoredFields !== null ? 'Fields reported by the backend' : 'Requires /api/fields',
      icon: <IconLeaf size={20} />,
      tone: 'green',
    },
    {
      label: 'Fields needing attention',
      value: needsAttention !== null ? String(needsAttention) : NOT_AVAILABLE,
      hint:
        needsAttention !== null
          ? 'Marked attention or critical by the backend'
          : 'Field status not provided by the backend',
      icon: <IconShield size={20} />,
      tone: 'amber',
    },
    {
      label: 'Irrigation recommended',
      value: irrigationCount !== null ? String(irrigationCount) : NOT_AVAILABLE,
      hint:
        irrigationCount !== null
          ? 'Fields with an irrigation recommendation'
          : 'Requires irrigation forecast data',
      icon: <IconDroplet size={20} />,
      tone: 'blue',
    },
    {
      label: 'Active alerts',
      value: activeAlerts !== null ? String(activeAlerts) : NOT_AVAILABLE,
      hint: activeAlerts !== null ? 'Open alerts reported by the backend' : 'Requires alerts data',
      icon: <IconBell size={20} />,
      tone: 'red',
    },
  ];

  return (
    <>
      <PageHeader
        title="Farm overview"
        subtitle="Live overview of the four simulated fields, backend status, alerts and irrigation guidance."
        actions={<span className="refresh-hint">Auto-refresh every 5 s</span>}
      />

      {staleResources.length > 0 ? (
        <StaleNotice lastUpdatedAt={lastGoodUpdate || null} onRetry={retryAll} />
      ) : null}

      <section aria-label="Key farm indicators" className="kpi-grid">
        {kpis.map((kpi) => (
          <article key={kpi.label} className={`card kpi-card kpi-card--${kpi.tone}`}>
            <div className="kpi-card__top">
              <span className={`kpi-card__icon kpi-card__icon--${kpi.tone}`} aria-hidden="true">
                {kpi.icon}
              </span>
              <span className="kpi-card__label">{kpi.label}</span>
            </div>
            <p className="kpi-card__value">{kpi.value}</p>
            <p className="kpi-card__hint">{kpi.hint}</p>
          </article>
        ))}
      </section>

      <div className="dashboard-layout">
        <div className="dashboard-main">
          <section className="section" aria-labelledby="dashboard-fields-title">
            <SectionHeading
              title="Fields"
              subtitle="Each card shows the latest backend reading for that field only."
              action={
                <Link className="btn btn--link btn--sm" to="/fields">
                  All fields <IconArrowRight size={15} />
                </Link>
              }
            />
            <h2 id="dashboard-fields-title" className="sr-only">
              Monitored fields
            </h2>
            {fields.data ? (
              fieldList && fieldList.length > 0 ? (
                <div className="field-grid">
                  {fieldList.map((field) => (
                    <FieldCard key={field.field_id} field={field} now={now} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No fields returned"
                  message="The backend responded to /api/fields but did not include any fields."
                />
              )
            ) : fields.error ? (
              <ErrorState
                error={fields.error}
                onRetry={fields.refetch}
                title="Fields could not be loaded"
                compact
              />
            ) : (
              <LoadingState label="Loading fields…" compact />
            )}
          </section>
        </div>

        <aside className="dashboard-side" aria-label="Farm summary and activity">
          <section className="card" aria-labelledby="farm-conditions-title">
            <div className="card__head">
              <div>
                <h2 id="farm-conditions-title">Current farm conditions</h2>
                <p className="card__subtitle">Averages and totals as reported by the backend summary.</p>
              </div>
            </div>
            {summary.isLoading && !summary.data ? (
              <LoadingState label="Loading farm conditions…" compact />
            ) : summary.error && !summary.data ? (
              <ErrorState
                error={summary.error}
                onRetry={summary.refetch}
                title="Farm summary unavailable"
                compact
              />
            ) : conditions ? (
              <>
                <dl className="conditions-grid">
                  <div className="condition">
                    <dt>
                      Avg. soil moisture <SimulatedTag label="Simulated" />
                    </dt>
                    <dd>{formatValueWithUnit(conditions.avg_soil_moisture_pct, '%', 1)}</dd>
                    {conditions.avg_soil_moisture_pct === null ? (
                      <span className="metric__hint">{NOT_AVAILABLE}</span>
                    ) : null}
                  </div>
                  <div className="condition">
                    <dt>Avg. temperature</dt>
                    <dd>{formatValueWithUnit(conditions.avg_temperature_c, '°C', 1)}</dd>
                    {conditions.avg_temperature_c === null ? (
                      <span className="metric__hint">{NOT_AVAILABLE}</span>
                    ) : null}
                  </div>
                  <div className="condition">
                    <dt>Avg. humidity</dt>
                    <dd>{formatValueWithUnit(conditions.avg_humidity_pct, '%', 1)}</dd>
                    {conditions.avg_humidity_pct === null ? (
                      <span className="metric__hint">{NOT_AVAILABLE}</span>
                    ) : null}
                  </div>
                  <div className="condition">
                    <dt>Rainfall rate (weather)</dt>
                    <dd>{formatValueWithUnit(conditions.total_rainfall_mm_h, 'mm/h', 2)}</dd>
                    <span className="metric__hint">
                      {conditions.total_rainfall_mm_h === null
                        ? NOT_AVAILABLE
                        : conditions.rainfall_source
                          ? `Source: ${conditions.rainfall_source}`
                          : 'From backend weather service'}
                    </span>
                  </div>
                </dl>
                {conditions.rainfall_timestamp ? (
                  <p className="card__foot">
                    Rainfall timestamp {formatShortDateTime(conditions.rainfall_timestamp)} · Soil
                    moisture averages are based on simulated potentiometer readings.
                  </p>
                ) : (
                  <p className="card__foot">
                    Soil moisture averages are based on simulated potentiometer readings.
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                title="Farm conditions not available"
                message="/api/dashboard/summary responded without farm_conditions, so no averages are shown."
              />
            )}
          </section>

          <section className="card" aria-labelledby="recent-alerts-title">
            <div className="card__head">
              <div>
                <h2 id="recent-alerts-title">Recent alerts</h2>
                <p className="card__subtitle">Read-only alert feed from the backend.</p>
              </div>
              <Link className="btn btn--link btn--sm" to="/alerts">
                View all
              </Link>
            </div>
            {alerts.error && alerts.data ? (
              <p className="card__inline-warning">Live alert refresh failed; showing last successful data.</p>
            ) : null}
            {recentAlerts === null ? (
              alerts.isLoading ? (
                <LoadingState label="Loading alerts…" compact />
              ) : (
                <div className="not-available-block">
                  <p>
                    <strong>Alerts not available.</strong>{' '}
                    {alerts.error
                      ? describeApiError(alerts.error).message
                      : 'The backend did not return alerts or recent alerts.'}
                  </p>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={alerts.refetch}>
                    Retry alerts
                  </button>
                </div>
              )
            ) : recentAlerts.length === 0 ? (
              <p className="muted">No alerts are currently reported by the backend.</p>
            ) : (
              <ul className="mini-alert-list">
                {recentAlerts.map((alert) => (
                  <li key={alert.id} className={`mini-alert mini-alert--${alert.severity}`}>
                    <div className="mini-alert__top">
                      <Badge tone={severityTone(alert.severity)} dot>
                        {severityLabel(alert.severity)}
                      </Badge>
                      <span className="mini-alert__time">
                        {formatRelativeTime(alert.timestamp, now)}
                      </span>
                    </div>
                    <p className="mini-alert__title">{alert.title}</p>
                    <p className="mini-alert__meta">
                      {alert.field_id ? fieldLabel(alert.field_id) : 'Farm-wide'}
                      {alert.timestamp ? ` · ${formatShortDateTime(alert.timestamp)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card" aria-labelledby="upcoming-irrigation-title">
            <div className="card__head">
              <div>
                <h2 id="upcoming-irrigation-title">Upcoming irrigation</h2>
                <p className="card__subtitle">Irrigation recommendations supplied by the backend.</p>
              </div>
              <Link className="btn btn--link btn--sm" to="/irrigation">
                Details
              </Link>
            </div>
            {upcomingIrrigation === null ? (
              forecast.isLoading ? (
                <LoadingState label="Loading irrigation forecast…" compact />
              ) : (
                <div className="not-available-block">
                  <p>
                    <strong>Irrigation forecast not available.</strong>{' '}
                    {forecast.error
                      ? describeApiError(forecast.error).message
                      : 'The backend did not return upcoming irrigation recommendations.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={forecast.refetch}
                  >
                    Retry forecast
                  </button>
                </div>
              )
            ) : upcomingIrrigation.length === 0 ? (
              <p className="muted">No upcoming irrigation is recommended right now.</p>
            ) : (
              <ul className="irrigation-mini-list">
                {upcomingIrrigation.map((entry) => (
                  <li key={entry.field_id} className="irrigation-mini">
                    <div className="irrigation-mini__top">
                      <Link to={`/fields/${entry.field_id}`}>{fieldLabel(entry.field_id)}</Link>
                      <Badge tone={irrigationTone(entry.status)}>{irrigationLabel(entry.status)}</Badge>
                    </div>
                    <p className="irrigation-mini__meta">
                      {entry.estimated_water_l !== null
                        ? `Estimated water: ${formatNumber(entry.estimated_water_l, 0)} L`
                        : entry.recommended === true
                          ? 'Water estimate not provided by backend'
                          : 'No water volume required'}
                      {entry.predicted_irrigation_at
                        ? ` · Suggested time: ${formatDateTime(entry.predicted_irrigation_at)}`
                        : ''}
                    </p>
                    {entry.reason ? <p className="irrigation-mini__reason">{entry.reason}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <ConnectionPanel />
    </>
  );
}
