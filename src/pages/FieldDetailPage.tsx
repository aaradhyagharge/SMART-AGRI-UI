import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api';
import type { Field, IrrigationFieldStatus, Thresholds, TimeRange } from '../api/types';
import { AlertCard } from '../components/AlertCard';
import { Badge, SimulatedTag } from '../components/Badge';
import { HistoryCharts } from '../components/charts/HistoryCharts';
import { FreshnessBadge } from '../components/FreshnessBadge';
import { IconArrowRight, IconDroplet, IconLeaf } from '../components/icons';
import { PageHeader } from '../components/PageHeader';
import { RangeSelector } from '../components/RangeSelector';
import { RecommendationCard } from '../components/RecommendationCard';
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
  HISTORY_POLL_MS,
  LIVE_POLL_MS,
  SLOW_POLL_MS,
  usePolledResource,
} from '../hooks/usePolledResource';
import {
  attentionLabel,
  attentionTone,
  irrigationLabel,
  irrigationTone,
} from '../lib/fieldStatus';
import {
  formatArea,
  formatDateTime,
  formatDateTimeSeconds,
  formatDurationMinutes,
  formatNumber,
  formatRelativeTime,
  formatValueWithUnit,
  NOT_AVAILABLE,
} from '../lib/format';

function fieldMismatchError(expected: string, actual: string, endpoint: string): ApiError {
  return new ApiError({
    kind: 'parse',
    endpoint,
    message: `The backend returned data for "${actual}" while "${expected}" was requested. Mismatched data was not displayed.`,
  });
}

function hasAnyThreshold(thresholds: Thresholds | null | undefined): boolean {
  if (!thresholds) return false;
  return Object.values(thresholds).some((value) => typeof value === 'number');
}

function formatThresholdRange(min: number | null, max: number | null, unit: string): string {
  const suffix = unit === '%' ? '%' : ` ${unit}`;
  if (min === null && max === null) return NOT_AVAILABLE;
  if (min !== null && max === null) return `Minimum ${formatNumber(min, 1)}${suffix}`;
  if (min === null && max !== null) return `Maximum ${formatNumber(max, 1)}${suffix}`;
  return `${formatNumber(min, 1)}–${formatNumber(max, 1)}${suffix}`;
}

function waterVolumeLabel(entry: IrrigationFieldStatus): string {
  if (entry.estimated_water_l !== null) return `${formatNumber(entry.estimated_water_l, 0)} L`;
  if (entry.recommended === true) return NOT_AVAILABLE;
  if (entry.recommended === false) return 'Not required';
  return 'Insufficient data';
}

function irrigationDurationLabel(entry: IrrigationFieldStatus): string {
  if (entry.estimated_duration_min !== null) return formatDurationMinutes(entry.estimated_duration_min);
  if (entry.recommended === true) return NOT_AVAILABLE;
  if (entry.recommended === false) return 'Not required';
  return 'Insufficient data';
}

function rainfallForecastLabel(entry: IrrigationFieldStatus): string {
  if (entry.rainfall_forecast_mm === null) return NOT_AVAILABLE;
  const amount = `${formatNumber(entry.rainfall_forecast_mm, 1)} mm`;
  return entry.rainfall_forecast_window_h !== null
    ? `${amount} within ${formatNumber(entry.rainfall_forecast_window_h, 0)} h`
    : amount;
}

export function FieldDetailPage() {
  const { fieldId = '' } = useParams<{ fieldId: string }>();
  const api = useApi();
  const now = useNow(15_000);
  const [range, setRange] = useState<TimeRange>('24h');

  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: SLOW_POLL_MS,
    enabled: fieldId !== '',
  });
  const latest = usePolledResource(
    `field-latest:${fieldId}`,
    (signal) => api.getFieldLatest(fieldId, signal),
    { intervalMs: LIVE_POLL_MS, enabled: fieldId !== '' },
  );
  const history = usePolledResource(
    `field-history:${fieldId}:${range}`,
    (signal) => api.getFieldHistory(fieldId, range, signal),
    { intervalMs: HISTORY_POLL_MS, enabled: fieldId !== '' },
  );
  const recommendations = usePolledResource(
    `field-recommendations:${fieldId}`,
    (signal) => api.getFieldRecommendations(fieldId, signal),
    { intervalMs: SLOW_POLL_MS, enabled: fieldId !== '' },
  );
  const forecast = usePolledResource(
    'irrigation-forecast',
    (signal) => api.getIrrigationForecast(signal),
    { intervalMs: 10_000, enabled: fieldId !== '' },
  );
  const alerts = usePolledResource('alerts', (signal) => api.getAlerts(signal), {
    intervalMs: 10_000,
    enabled: fieldId !== '',
  });

  const metadata: Field | null =
    fields.data?.fields.find((field) => field.field_id === fieldId) ?? null;
  const fieldName = metadata?.name ?? fieldId;
  useDocumentTitle(fieldId ? fieldName : 'Field');

  const breadcrumbs = [{ label: 'Fields', to: '/fields' }, { label: fieldName }];

  const retryAll = () => {
    latest.refetch();
    fields.refetch();
    history.refetch();
    recommendations.refetch();
    forecast.refetch();
    alerts.refetch();
  };

  if (!fieldId) {
    return (
      <>
        <PageHeader title="Field" breadcrumbs={[{ label: 'Fields', to: '/fields' }]} />
        <EmptyState
          title="No field selected"
          message="Open a field from the Fields page."
          action={
            <Link className="btn btn--primary btn--sm" to="/fields">
              Go to Fields
            </Link>
          }
        />
      </>
    );
  }

  const isInitialLoading =
    (latest.isLoading && !latest.data) && (fields.isLoading && !fields.data);

  if (isInitialLoading) {
    return (
      <>
        <PageHeader title={fieldId} breadcrumbs={[{ label: 'Fields', to: '/fields' }, { label: fieldId }]} />
        <LoadingState label={`Loading ${fieldId}…`} />
      </>
    );
  }

  const fieldNotFound =
    metadata === null &&
    (latest.error?.isNotFound === true ||
      (fields.data !== null && !latest.isLoading && !latest.error && latest.data === null));

  if (fieldNotFound) {
    return (
      <>
        <PageHeader
          title="Field not found"
          breadcrumbs={[{ label: 'Fields', to: '/fields' }, { label: fieldId }]}
          subtitle={`No field with ID "${fieldId}" was returned by the backend.`}
        />
        <div className="card">
          <EmptyState
            icon={<IconLeaf size={26} />}
            title="We couldn't find that field"
            message={`The backend has no field with ID "${fieldId}". Field detail URLs look like /fields/field-01 through /fields/field-04.`}
            action={
              <Link className="btn btn--primary btn--sm" to="/fields">
                Back to fields
              </Link>
            }
          />
        </div>
      </>
    );
  }

  const readingMismatch =
    latest.data && latest.data.field_id && latest.data.field_id !== fieldId
      ? fieldMismatchError(fieldId, latest.data.field_id, `/api/fields/${fieldId}/latest`)
      : null;
  const effectiveLatestError = latest.error ?? readingMismatch;
  const metadataLatest =
    metadata?.latest && metadata.latest.field_id === fieldId ? metadata.latest : null;
  const reading = effectiveLatestError ? metadataLatest : latest.data ?? metadataLatest;

  if (!reading && (latest.isLoading || fields.isLoading)) {
    return (
      <>
        <PageHeader title={fieldName} breadcrumbs={breadcrumbs} />
        <LoadingState label={`Loading the latest reading for ${fieldName}…`} />
      </>
    );
  }

  if (!reading && effectiveLatestError) {
    return (
      <>
        <PageHeader title={fieldName} breadcrumbs={breadcrumbs} />
        <ErrorState
          error={effectiveLatestError}
          onRetry={() => {
            latest.refetch();
            fields.refetch();
          }}
          title="Latest reading could not be loaded"
        />
      </>
    );
  }

  const fieldAlerts = alerts.data
    ? alerts.data.alerts.filter((alert) => alert.field_id === fieldId)
    : null;
  const recommendationMismatch =
    recommendations.data &&
    recommendations.data.field_id &&
    recommendations.data.field_id !== fieldId
      ? fieldMismatchError(
          fieldId,
          recommendations.data.field_id,
          `/api/fields/${fieldId}/recommendations`,
        )
      : null;
  const effectiveRecommendationsError = recommendations.error ?? recommendationMismatch;
  const recommendationList =
    recommendations.data && !recommendationMismatch ? recommendations.data.recommendations : null;

  const historyMismatch =
    history.data && history.data.field_id && history.data.field_id !== fieldId
      ? fieldMismatchError(fieldId, history.data.field_id, `/api/fields/${fieldId}/history`)
      : null;
  const effectiveHistoryError = history.error ?? historyMismatch;

  const irrigationEntry =
    forecast.data?.fields.find((entry) => entry.field_id === fieldId) ?? null;
  const anyStale = [latest, history, recommendations, forecast, alerts, fields].some(
    (resource) => resource.isStale,
  );
  const lastGoodUpdate = Math.max(
    0,
    ...[latest, history, recommendations, forecast, alerts, fields]
      .map((resource) => resource.lastUpdatedAt ?? 0)
      .filter((value) => value > 0),
  );

  const deviceId = metadata?.device_id ?? reading?.device_id ?? null;
  const crop = metadata?.crop ?? null;
  const location = metadata?.location ?? null;

  return (
    <>
      <PageHeader
        title={fieldName}
        subtitle={
          <>
            <span className="eyebrow-inline">{fieldId}</span>
            {crop ? ` · ${crop}` : ''}
            {metadata?.growth_stage ? ` · ${metadata.growth_stage}` : ''}
            {location ? ` · ${location}` : ''}
          </>
        }
        breadcrumbs={breadcrumbs}
        actions={
          <div className="page-header__badges">
            <Badge tone={attentionTone(metadata?.status)} title={metadata?.status_reason ?? undefined}>
              {attentionLabel(metadata?.status)}
            </Badge>
            <FreshnessBadge reading={reading} now={now} />
          </div>
        }
      />

      {anyStale ? <StaleNotice lastUpdatedAt={lastGoodUpdate || null} onRetry={retryAll} /> : null}

      {effectiveLatestError && reading ? (
        <InlineNotice tone="warn" title="Latest reading endpoint unavailable">
          {effectiveLatestError.message} Showing the reading embedded in /api/fields instead.{' '}
          <button type="button" className="btn btn--ghost btn--sm" onClick={latest.refetch}>
            Retry latest reading
          </button>
        </InlineNotice>
      ) : null}

      <section className="card" aria-labelledby="current-conditions-title">
        <div className="card__head">
          <div>
            <h2 id="current-conditions-title">Current conditions</h2>
            <p className="card__subtitle">
              Latest reading for {fieldId}
              {deviceId ? ` from device ${deviceId}` : ''}. Each metric uses its own unit.
            </p>
          </div>
          <FreshnessBadge reading={reading} now={now} />
        </div>

        {reading ? (
          <>
            <dl className="metric-grid metric-grid--detail">
              <div className="metric metric--simulated">
                <dt>
                  Soil moisture <SimulatedTag />
                </dt>
                <dd>{formatValueWithUnit(reading.soil_moisture_pct, '%', 1)}</dd>
                <span className="metric__hint">
                  {reading.soil_moisture_pct === null
                    ? NOT_AVAILABLE
                    : 'Potentiometer input — simulated, not a physical probe'}
                </span>
              </div>
              <div className="metric">
                <dt>Temperature</dt>
                <dd>{formatValueWithUnit(reading.temperature_c, '°C', 1)}</dd>
                {reading.temperature_c === null ? (
                  <span className="metric__hint">{NOT_AVAILABLE}</span>
                ) : (
                  <span className="metric__hint">From field DHT22 (simulated device)</span>
                )}
              </div>
              <div className="metric">
                <dt>Humidity</dt>
                <dd>{formatValueWithUnit(reading.humidity_pct, '%', 1)}</dd>
                {reading.humidity_pct === null ? (
                  <span className="metric__hint">{NOT_AVAILABLE}</span>
                ) : (
                  <span className="metric__hint">From field DHT22 (simulated device)</span>
                )}
              </div>
              <div className="metric">
                <dt>Rainfall rate (weather)</dt>
                <dd>{formatValueWithUnit(reading.rainfall_mm_h, 'mm/h', 2)}</dd>
                <span className="metric__hint">
                  {reading.rainfall_mm_h === null
                    ? NOT_AVAILABLE
                    : reading.rainfall_source
                      ? `Source: ${reading.rainfall_source}`
                      : 'From backend weather service (not ESP32)'}
                </span>
                {reading.rainfall_timestamp ? (
                  <span className="metric__hint">
                    Weather timestamp: {formatDateTime(reading.rainfall_timestamp)}
                  </span>
                ) : null}
              </div>
              {reading.light_level_pct !== null ? (
                <div className="metric">
                  <dt>Light level</dt>
                  <dd>{formatValueWithUnit(reading.light_level_pct, '%', 1)}</dd>
                  <span className="metric__hint">As provided by the backend</span>
                </div>
              ) : null}
            </dl>

            <div className="reading-meta">
              <p>
                <strong>Last reading:</strong>{' '}
                {reading.timestamp ? (
                  <>
                    <time dateTime={reading.timestamp}>
                      {formatDateTimeSeconds(reading.timestamp)}
                    </time>{' '}
                    ({formatRelativeTime(reading.timestamp, now)})
                  </>
                ) : (
                  'No timestamp provided by backend'
                )}
              </p>
              <p>
                <strong>Simulated device:</strong>{' '}
                {deviceId ?? 'Device ID not assigned'}
                {metadata?.device_model ? ` · ${metadata.device_model}` : ''}
              </p>
              <p>
                <strong>Simulation flags:</strong>{' '}
                {reading.simulated === null && reading.moisture_simulated === null
                  ? 'Not specified by backend (soil moisture is simulated with a potentiometer regardless)'
                  : `Reading simulated: ${
                      reading.simulated === null ? 'not specified' : reading.simulated ? 'yes' : 'no'
                    } · Moisture simulated: ${
                      reading.moisture_simulated === null
                        ? 'not specified'
                        : reading.moisture_simulated
                          ? 'yes'
                          : 'no'
                    }`}
              </p>
            </div>
          </>
        ) : (
          <EmptyState
            title="No current reading"
            message="The backend has not returned a latest reading for this field yet."
          />
        )}
      </section>

      <div className="detail-layout">
        <div className="detail-main">
          <section className="detail-section" aria-labelledby="history-title">
            <div className="section__head section__head--wrap">
              <div>
                <h2 id="history-title" className="section__title">
                  Historical readings
                </h2>
                <p className="section__subtitle">
                  Each chart uses its own scale and unit. {fieldId} only.
                </p>
              </div>
              <RangeSelector value={range} onChange={setRange} />
            </div>

            {history.isStale ? (
              <StaleNotice
                lastUpdatedAt={history.lastUpdatedAt}
                onRetry={history.refetch}
                label={`History refresh failed for ${range}. Showing the last successful history`}
              />
            ) : null}

            {history.isLoading && !history.data ? (
              <div className="card">
                <LoadingState label={`Loading ${range} history for ${fieldName}…`} compact />
              </div>
            ) : effectiveHistoryError && !history.data ? (
              <div className="card">
                <ErrorState
                  error={effectiveHistoryError}
                  onRetry={history.refetch}
                  title="History could not be loaded"
                  compact
                />
              </div>
            ) : effectiveHistoryError && history.data ? (
              <ErrorState
                error={effectiveHistoryError}
                onRetry={history.refetch}
                title="History response could not be used"
                compact
              />
            ) : history.data ? (
              <>
                <HistoryCharts points={history.data.points} range={range} />
                <p className="page-footnote">
                  X-axis tick labels adapt to the selected range ({range}); hover a point for the
                  full date, time and value in its unit.
                  {history.data.rainfall_source
                    ? ` Rainfall history source: ${history.data.rainfall_source}.`
                    : ' Rainfall history is supplied by the backend weather service.'}
                </p>
              </>
            ) : null}
          </section>

          <section className="card" aria-labelledby="field-alerts-title">
            <div className="card__head">
              <div>
                <h2 id="field-alerts-title">Alerts for this field</h2>
                <p className="card__subtitle">Alerts whose field_id matches {fieldId}.</p>
              </div>
              <Link className="btn btn--link btn--sm" to="/alerts">
                All alerts
              </Link>
            </div>
            {alerts.isLoading && !alerts.data ? (
              <LoadingState label="Loading alerts…" compact />
            ) : alerts.error && !alerts.data ? (
              <ErrorState
                error={alerts.error}
                onRetry={alerts.refetch}
                title="Alerts could not be loaded"
                compact
              />
            ) : fieldAlerts && fieldAlerts.length > 0 ? (
              <div className="alert-list">
                {fieldAlerts.map((alert) => (
                  <AlertCard key={alert.id} alert={alert} fields={fields.data?.fields ?? null} now={now} />
                ))}
              </div>
            ) : (
              <p className="muted">No alerts are currently reported for this field.</p>
            )}
          </section>

          <section className="card" aria-labelledby="field-recommendations-title">
            <div className="card__head">
              <div>
                <h2 id="field-recommendations-title">Recommendations for this field</h2>
                <p className="card__subtitle">
                  Crop and growth-stage guidance returned by the backend for {fieldId}.
                </p>
              </div>
              <Link className="btn btn--link btn--sm" to="/recommendations">
                All recommendations
              </Link>
            </div>
            {recommendations.isLoading && !recommendations.data ? (
              <LoadingState label="Loading recommendations…" compact />
            ) : effectiveRecommendationsError && !recommendations.data ? (
              effectiveRecommendationsError.isNotFound ? (
                <div className="not-available-block">
                  <p>
                    <strong>Recommendations not available.</strong>{' '}
                    {`The backend does not expose recommendations for ${fieldId} (endpoint returned 404).`}
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={recommendations.refetch}
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <ErrorState
                  error={effectiveRecommendationsError}
                  onRetry={recommendations.refetch}
                  title="Recommendations could not be loaded"
                  compact
                />
              )
            ) : effectiveRecommendationsError && recommendations.data ? (
              <ErrorState
                error={effectiveRecommendationsError}
                onRetry={recommendations.refetch}
                title="Recommendation response could not be used"
                compact
              />
            ) : recommendationList && recommendationList.length > 0 ? (
              <div className="rec-list">
                {recommendationList.map((recommendation) => (
                  <RecommendationCard key={recommendation.id} recommendation={recommendation} />
                ))}
              </div>
            ) : (
              <p className="muted">
                The backend returned no recommendations for {fieldId} at this time.
              </p>
            )}
          </section>
        </div>

        <aside className="detail-side" aria-label="Irrigation and field configuration">
          <section className="card" aria-labelledby="field-irrigation-title">
            <div className="card__head">
              <div>
                <h2 id="field-irrigation-title">
                  <span className="heading-icon" aria-hidden="true">
                    <IconDroplet size={18} />
                  </span>
                  Irrigation status
                </h2>
                <p className="card__subtitle">
                  Water estimates and forecasts are shown only when the backend supplies them.
                </p>
              </div>
            </div>
            {forecast.isLoading && !forecast.data ? (
              <LoadingState label="Loading irrigation forecast…" compact />
            ) : forecast.error && !forecast.data ? (
              <ErrorState
                error={forecast.error}
                onRetry={forecast.refetch}
                title="Irrigation forecast could not be loaded"
                compact
              />
            ) : forecast.data && !irrigationEntry ? (
              <p className="muted">
                The backend forecast did not include an entry for {fieldId}, so its irrigation status
                is not available.
              </p>
            ) : irrigationEntry ? (
              <>
                <Badge tone={irrigationTone(irrigationEntry.status)} dot>
                  {irrigationLabel(irrigationEntry.status)}
                </Badge>
                {irrigationEntry.reason ? (
                  <p className="irrigation-reason">{irrigationEntry.reason}</p>
                ) : (
                  <p className="muted">No reason was provided by the backend.</p>
                )}
                <dl className="kv-list">
                  <div>
                    <dt>Estimated water volume</dt>
                    <dd>{waterVolumeLabel(irrigationEntry)}</dd>
                  </div>
                  <div>
                    <dt>Estimated irrigation time</dt>
                    <dd>{irrigationDurationLabel(irrigationEntry)}</dd>
                  </div>
                  <div>
                    <dt>Predicted irrigation time</dt>
                    <dd>
                      {irrigationEntry.predicted_irrigation_at
                        ? formatDateTime(irrigationEntry.predicted_irrigation_at)
                        : NOT_AVAILABLE}
                    </dd>
                  </div>
                  <div>
                    <dt>Rainfall forecast</dt>
                    <dd>{rainfallForecastLabel(irrigationEntry)}</dd>
                  </div>
                  {irrigationEntry.forecast_source ? (
                    <div>
                      <dt>Forecast source</dt>
                      <dd>
                        {irrigationEntry.forecast_source}
                        {irrigationEntry.forecast_timestamp
                          ? ` · ${formatDateTime(irrigationEntry.forecast_timestamp)}`
                          : ''}
                      </dd>
                    </div>
                  ) : null}
                  {irrigationEntry.confidence_pct !== null ? (
                    <div>
                      <dt>Forecast confidence</dt>
                      <dd>{formatNumber(irrigationEntry.confidence_pct, 0)}%</dd>
                    </div>
                  ) : null}
                </dl>
              </>
            ) : null}
            <Link className="btn btn--link btn--sm" to="/irrigation">
              Open irrigation forecast <IconArrowRight size={15} />
            </Link>
          </section>

          <section className="card" aria-labelledby="field-info-title">
            <div className="card__head">
              <div>
                <h2 id="field-info-title">Crop &amp; field information</h2>
                <p className="card__subtitle">Configuration reported by the backend for {fieldId}.</p>
              </div>
            </div>
            {fields.error && !fields.data ? (
              <ErrorState
                error={fields.error}
                onRetry={fields.refetch}
                title="Field configuration could not be loaded"
                compact
              />
            ) : metadata ? (
              <>
                <dl className="kv-list">
                  <div>
                    <dt>Crop</dt>
                    <dd>
                      {metadata.crop ?? NOT_AVAILABLE}
                      {metadata.variety ? ` (${metadata.variety})` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>Growth stage</dt>
                    <dd>{metadata.growth_stage ?? NOT_AVAILABLE}</dd>
                  </div>
                  <div>
                    <dt>Field area</dt>
                    <dd>{formatArea(metadata.area_m2)}</dd>
                  </div>
                  <div>
                    <dt>Soil type</dt>
                    <dd>{metadata.soil_type ?? NOT_AVAILABLE}</dd>
                  </div>
                  <div>
                    <dt>Location</dt>
                    <dd>{metadata.location ?? NOT_AVAILABLE}</dd>
                  </div>
                  <div>
                    <dt>Device</dt>
                    <dd>
                      {metadata.device_id ?? NOT_AVAILABLE}
                      {metadata.device_model ? ` · ${metadata.device_model}` : ''}
                    </dd>
                  </div>
                </dl>
                <h3 className="subheading">Configured thresholds</h3>
                {hasAnyThreshold(metadata.thresholds) && metadata.thresholds ? (
                  <dl className="kv-list kv-list--tight">
                    <div>
                      <dt>Soil moisture target</dt>
                      <dd>
                        {formatThresholdRange(
                          metadata.thresholds.soil_moisture_min_pct,
                          metadata.thresholds.soil_moisture_max_pct,
                          '%',
                        )}
                        {metadata.thresholds.soil_moisture_min_pct !== null ||
                        metadata.thresholds.soil_moisture_max_pct !== null ? (
                          <SimulatedTag label="Applies to simulated moisture" />
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt>Temperature range</dt>
                      <dd>
                        {formatThresholdRange(
                          metadata.thresholds.temperature_min_c,
                          metadata.thresholds.temperature_max_c,
                          '°C',
                        )}
                      </dd>
                    </div>
                    {metadata.thresholds.humidity_min_pct !== null ||
                    metadata.thresholds.humidity_max_pct !== null ? (
                      <div>
                        <dt>Humidity range</dt>
                        <dd>
                          {formatThresholdRange(
                            metadata.thresholds.humidity_min_pct,
                            metadata.thresholds.humidity_max_pct,
                            '%',
                          )}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                ) : (
                  <p className="muted">
                    No thresholds were provided by the backend for this field. Thresholds are
                    read-only here until the API exposes a settings save endpoint.
                  </p>
                )}
              </>
            ) : (
              <p className="muted">
                Field configuration was not returned by /api/fields for {fieldId}. The latest reading
                endpoint is shown above.
              </p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
