import { Link } from 'react-router-dom';
import type { Field, IrrigationFieldStatus } from '../api/types';
import { Badge } from '../components/Badge';
import { IconDroplet } from '../components/icons';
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
import {
  LIVE_POLL_MS,
  SLOW_POLL_MS,
  usePolledResource,
} from '../hooks/usePolledResource';
import { irrigationLabel, irrigationTone, sortFields } from '../lib/fieldStatus';
import {
  formatDateTime,
  formatDurationMinutes,
  formatNumber,
  NOT_AVAILABLE,
} from '../lib/format';

function waterVolume(entry: IrrigationFieldStatus): string {
  if (entry.estimated_water_l !== null) return `${formatNumber(entry.estimated_water_l, 0)} L`;
  if (entry.recommended === false) return 'Not required';
  if (entry.recommended === null) return 'Insufficient data';
  return NOT_AVAILABLE;
}

function waterDuration(entry: IrrigationFieldStatus): string {
  if (entry.estimated_duration_min !== null) {
    return formatDurationMinutes(entry.estimated_duration_min);
  }
  if (entry.recommended === false) return 'Not required';
  if (entry.recommended === null) return 'Insufficient data';
  return NOT_AVAILABLE;
}

function rainForecast(entry: IrrigationFieldStatus): string {
  if (entry.rainfall_forecast_mm === null) return NOT_AVAILABLE;
  const amount = `${formatNumber(entry.rainfall_forecast_mm, 1)} mm`;
  return entry.rainfall_forecast_window_h !== null
    ? `${amount} within ${formatNumber(entry.rainfall_forecast_window_h, 0)} h`
    : amount;
}

export function IrrigationPage() {
  useDocumentTitle('Irrigation');
  const api = useApi();

  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: SLOW_POLL_MS,
  });
  const forecast = usePolledResource(
    'irrigation-forecast',
    (signal) => api.getIrrigationForecast(signal),
    { intervalMs: LIVE_POLL_MS },
  );

  const allFields: Field[] = fields.data ? sortFields(fields.data.fields) : [];
  const fieldById = new Map(allFields.map((field) => [field.field_id, field]));
  const labelFor = (fieldId: string) => fieldById.get(fieldId)?.name ?? fieldId;

  const retryAll = () => {
    forecast.refetch();
    fields.refetch();
  };

  const entries = forecast.data
    ? [...forecast.data.fields].sort((a, b) =>
        a.field_id.localeCompare(b.field_id, undefined, { numeric: true }),
      )
    : [];

  const recommendedCount = entries.filter((entry) => entry.recommended === true).length;
  const notRequiredCount = entries.filter((entry) => entry.status === 'not_required').length;
  const insufficientCount = entries.filter(
    (entry) => entry.status === 'insufficient_data' || entry.status === 'unknown',
  ).length;
  const listedEstimates = entries
    .map((entry) => entry.estimated_water_l)
    .filter((value): value is number => value !== null);
  const totalWater =
    forecast.data?.total_estimated_water_l ??
    (listedEstimates.length > 0
      ? listedEstimates.reduce((sum, value) => sum + value, 0)
      : null);
  const totalWaterIsDerived = forecast.data?.total_estimated_water_l === null && listedEstimates.length > 0;

  const missingForecastFields =
    forecast.data && allFields.length > 0
      ? allFields.filter(
          (field) => !forecast.data?.fields.some((entry) => entry.field_id === field.field_id),
        )
      : [];

  return (
    <>
      <PageHeader
        title="Irrigation"
        subtitle="Backend-calculated irrigation decisions, water estimates and timing. Nothing is estimated or predicted in the browser — values appear only when the API supplies them."
      />

      {forecast.isStale || fields.isStale ? (
        <StaleNotice
          lastUpdatedAt={forecast.lastUpdatedAt ?? fields.lastUpdatedAt}
          onRetry={retryAll}
        />
      ) : null}

      {forecast.isLoading && !forecast.data ? (
        <LoadingState label="Loading irrigation forecast from the backend…" />
      ) : forecast.error && !forecast.data ? (
        forecast.error.isNotFound ? (
          <div className="card">
            <EmptyState
              icon={<IconDroplet size={26} />}
              title="Irrigation forecast is not available"
              message={`This backend does not expose GET /api/irrigation/forecast (HTTP 404). No water volumes, timing or recommendations are fabricated in the frontend.`}
              action={
                <button type="button" className="btn btn--secondary btn--sm" onClick={forecast.refetch}>
                  Retry
                </button>
              }
            />
          </div>
        ) : (
          <ErrorState
            error={forecast.error}
            onRetry={retryAll}
            title="Irrigation forecast could not be loaded"
          />
        )
      ) : forecast.data ? (
        <>
          <section className="kpi-grid" aria-label="Irrigation forecast summary">
            <article className="card kpi-card kpi-card--amber">
              <div className="kpi-card__top">
                <span className="kpi-card__icon kpi-card__icon--amber" aria-hidden="true">
                  <IconDroplet size={20} />
                </span>
                <span className="kpi-card__label">Irrigation recommended</span>
              </div>
              <p className="kpi-card__value">{recommendedCount}</p>
              <p className="kpi-card__hint">Fields marked recommended by the backend</p>
            </article>
            <article className="card kpi-card kpi-card--green">
              <div className="kpi-card__top">
                <span className="kpi-card__icon kpi-card__icon--green" aria-hidden="true">
                  <IconDroplet size={20} />
                </span>
                <span className="kpi-card__label">Not required</span>
              </div>
              <p className="kpi-card__value">{notRequiredCount}</p>
              <p className="kpi-card__hint">Fields where the backend says no irrigation is needed</p>
            </article>
            <article className="card kpi-card kpi-card--blue">
              <div className="kpi-card__top">
                <span className="kpi-card__icon kpi-card__icon--blue" aria-hidden="true">
                  <IconDroplet size={20} />
                </span>
                <span className="kpi-card__label">Insufficient data</span>
              </div>
              <p className="kpi-card__value">{insufficientCount}</p>
              <p className="kpi-card__hint">Requirement could not be determined by the backend</p>
            </article>
            <article className="card kpi-card kpi-card--blue">
              <div className="kpi-card__top">
                <span className="kpi-card__icon kpi-card__icon--blue" aria-hidden="true">
                  <IconDroplet size={20} />
                </span>
                <span className="kpi-card__label">Total estimated water</span>
              </div>
              <p className="kpi-card__value">
                {totalWater !== null ? `${formatNumber(totalWater, 0)} L` : NOT_AVAILABLE}
              </p>
              <p className="kpi-card__hint">
                {totalWater !== null
                  ? totalWaterIsDerived
                    ? 'Sum of the listed field estimates (backend total not supplied)'
                    : 'Total supplied by the backend forecast'
                  : 'Backend did not provide water estimates'}
              </p>
            </article>
          </section>

          {missingForecastFields.length > 0 ? (
            <InlineNotice tone="neutral" title="Some fields were not included in the forecast">
              <ul className="notice-list">
                {missingForecastFields.map((field) => (
                  <li key={field.field_id}>
                    <Link to={`/fields/${field.field_id}`}>{field.name}</Link> ({field.field_id}) —
                    no irrigation forecast entry was returned.
                  </li>
                ))}
              </ul>
            </InlineNotice>
          ) : null}

          {entries.length === 0 ? (
            <div className="card">
              <EmptyState
                title="No irrigation forecast entries"
                message="The backend returned an empty forecast list, so there are no field decisions to show."
              />
            </div>
          ) : (
            <div className="irrigation-grid">
              {entries.map((entry) => {
                const field = fieldById.get(entry.field_id) ?? null;
                const isRecommended = entry.recommended === true;
                const isInsufficient = entry.status === 'insufficient_data' || entry.status === 'unknown';
                const missingEstimate =
                  isRecommended &&
                  (entry.estimated_water_l === null || entry.estimated_duration_min === null);
                return (
                  <article key={entry.field_id} className="card irrigation-card">
                    <div className="irrigation-card__top">
                      <div>
                        <p className="eyebrow">{entry.field_id}</p>
                        <h2 className="irrigation-card__title">
                          <Link to={`/fields/${entry.field_id}`}>{labelFor(entry.field_id)}</Link>
                        </h2>
                        <p className="card__subtitle">
                          {field?.crop ?? 'Crop not available'}
                          {field?.growth_stage ? ` · ${field.growth_stage}` : ''}
                        </p>
                      </div>
                      <Badge tone={irrigationTone(entry.status)} dot>
                        {irrigationLabel(entry.status)}
                      </Badge>
                    </div>

                    <p className="irrigation-card__reason">
                      {entry.reason ?? 'No reason was provided by the backend for this decision.'}
                    </p>

                    <dl className="kv-list">
                      <div>
                        <dt>Estimated water volume</dt>
                        <dd>{waterVolume(entry)}</dd>
                      </div>
                      <div>
                        <dt>Estimated irrigation time</dt>
                        <dd>{waterDuration(entry)}</dd>
                      </div>
                      <div>
                        <dt>Predicted irrigation time</dt>
                        <dd>
                          {entry.predicted_irrigation_at
                            ? formatDateTime(entry.predicted_irrigation_at)
                            : NOT_AVAILABLE}
                        </dd>
                      </div>
                      <div>
                        <dt>Rainfall forecast</dt>
                        <dd>{rainForecast(entry)}</dd>
                      </div>
                      {entry.forecast_source || entry.forecast_timestamp ? (
                        <div>
                          <dt>Forecast source</dt>
                          <dd>
                            {entry.forecast_source ?? 'Not specified'}
                            {entry.forecast_timestamp
                              ? ` · ${formatDateTime(entry.forecast_timestamp)}`
                              : ''}
                          </dd>
                        </div>
                      ) : null}
                      {entry.confidence_pct !== null ? (
                        <div>
                          <dt>Forecast confidence</dt>
                          <dd>{formatNumber(entry.confidence_pct, 0)}%</dd>
                        </div>
                      ) : null}
                    </dl>

                    {isInsufficient ? (
                      <p className="card__inline-note">
                        Water volume and timing are not shown because the backend could not determine a
                        requirement for this field.
                      </p>
                    ) : null}
                    {missingEstimate ? (
                      <p className="card__inline-warning">
                        The backend recommends irrigation for this field but did not supply every
                        estimate; missing values are shown as {NOT_AVAILABLE}.
                      </p>
                    ) : null}

                    <div className="irrigation-card__footer">
                      <Link className="btn btn--link btn--sm" to={`/fields/${entry.field_id}`}>
                        Open field details
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <p className="page-footnote">
            Water volumes (L), durations (min), predicted times and rainfall forecasts are shown only
            when returned by GET /api/irrigation/forecast.
            {forecast.data.generated_at
              ? ` Forecast generated ${formatDateTime(forecast.data.generated_at)}.`
              : ''}{' '}
            Rainfall forecast data is weather-service data, not ESP32 telemetry.
          </p>
        </>
      ) : null}
    </>
  );
}
