import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, isAbortError } from '../api';
import { toApiError } from '../api/errors';
import type { Field, FieldHistoryResponse, TimeRange } from '../api/types';
import { SimulatedTag } from '../components/Badge';
import { ComparisonCharts } from '../components/charts/ComparisonCharts';
import { getFieldColor } from '../components/charts/chartUtils';
import { FreshnessBadge } from '../components/FreshnessBadge';
import { IconChart } from '../components/icons';
import { PageHeader } from '../components/PageHeader';
import { RangeSelector } from '../components/RangeSelector';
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
  SLOW_POLL_MS,
  usePolledResource,
} from '../hooks/usePolledResource';
import { describeApiError } from '../lib/errors';
import { sortFields } from '../lib/fieldStatus';
import {
  formatDateTimeSeconds,
  formatValueWithUnit,
  NOT_AVAILABLE,
} from '../lib/format';

interface ComparisonHistories {
  byField: Record<string, FieldHistoryResponse>;
  errors: Record<string, ApiError>;
}

function hasAnyPoints(histories: Record<string, FieldHistoryResponse>): boolean {
  return Object.values(histories).some((history) => history.points.length > 0);
}

export function AnalyticsPage() {
  useDocumentTitle('Analytics');
  const api = useApi();
  const now = useNow(15_000);
  const [range, setRange] = useState<TimeRange>('24h');
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);

  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: SLOW_POLL_MS,
  });
  const allFields: Field[] = fields.data ? sortFields(fields.data.fields) : [];
  const effectiveSelectedIds =
    selectedIds === null
      ? allFields.map((field) => field.field_id)
      : selectedIds.filter((id) => allFields.some((field) => field.field_id === id));
  const selectedFields = allFields.filter((field) => effectiveSelectedIds.includes(field.field_id));
  const selectionKey = [...effectiveSelectedIds].sort().join(',');

  const histories = usePolledResource<ComparisonHistories>(
    `analytics-histories:${range}:${selectionKey}`,
    async (signal) => {
      const ids = selectedFields.map((field) => field.field_id);
      const results = await Promise.allSettled(
        ids.map((id) => api.getFieldHistory(id, range, signal)),
      );
      if (signal.aborted) {
        throw new DOMException('Request was cancelled.', 'AbortError');
      }
      const byField: Record<string, FieldHistoryResponse> = {};
      const errors: Record<string, ApiError> = {};
      let firstError: unknown = null;

      results.forEach((result, index) => {
        const fieldId = ids[index];
        const endpoint = `/api/fields/${fieldId}/history`;
        if (result.status === 'fulfilled') {
          const history = result.value;
          if (history.field_id && history.field_id !== fieldId) {
            errors[fieldId] = new ApiError({
              kind: 'parse',
              endpoint,
              message: `Backend returned history for "${history.field_id}" while "${fieldId}" was requested.`,
            });
          } else {
            byField[fieldId] = history;
          }
        } else {
          if (isAbortError(result.reason)) return;
          const apiError = toApiError(result.reason, endpoint);
          errors[fieldId] = apiError;
          if (firstError === null) firstError = apiError;
        }
      });

      if (Object.keys(byField).length === 0 && firstError !== null) throw firstError;
      return { byField, errors };
    },
    { intervalMs: HISTORY_POLL_MS, enabled: allFields.length > 0 && selectedFields.length > 0 },
  );

  const toggleField = (fieldId: string) => {
    const next = effectiveSelectedIds.includes(fieldId)
      ? effectiveSelectedIds.filter((id) => id !== fieldId)
      : [...effectiveSelectedIds, fieldId];
    setSelectedIds(next);
  };

  const selectAll = () => setSelectedIds(null);
  const allSelected = allFields.length > 0 && selectedFields.length === allFields.length;
  const colorIndexForField = (fieldId: string) => {
    const index = allFields.findIndex((field) => field.field_id === fieldId);
    return index >= 0 ? index : 0;
  };

  const partialErrors = histories.data ? Object.entries(histories.data.errors) : [];
  const rainfallSources = histories.data
    ? [
        ...new Set(
          Object.values(histories.data.byField)
            .map((history) => history.rainfall_source)
            .filter((source): source is string => Boolean(source)),
        ),
      ]
    : [];
  const anyLatestData = selectedFields.some((field) => field.latest !== null);
  const rangeLabel = range === '24h' ? '24 hours' : range === '7d' ? '7 days' : '30 days';

  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle="Explore historical readings for the simulated fields and compare selected fields over time. Each chart plots a single metric with its own unit."
      />

      <section className="card controls-card" aria-label="Analytics controls">
        <div className="controls-row">
          <RangeSelector value={range} onChange={setRange} disabled={allFields.length === 0} />
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={selectAll}
            disabled={allSelected || allFields.length === 0}
          >
            Select all fields
          </button>
        </div>
        {allFields.length > 0 ? (
          <div className="chip-group" role="group" aria-label="Fields to compare">
            <span className="chip-group__label">Fields to compare</span>
            <div className="chip-group__items">
              {allFields.map((field, index) => {
                const active = effectiveSelectedIds.includes(field.field_id);
                return (
                  <button
                    key={field.field_id}
                    type="button"
                    className={`chip-toggle ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => toggleField(field.field_id)}
                  >
                    <span
                      className="chip-toggle__dot"
                      style={{ background: getFieldColor(index) }}
                      aria-hidden="true"
                    />
                    <span>{field.name}</span>
                    <span className="chip-toggle__id">{field.field_id}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {fields.isLoading && !fields.data ? (
        <LoadingState label="Loading fields…" />
      ) : fields.error && !fields.data ? (
        <ErrorState
          error={fields.error}
          onRetry={fields.refetch}
          title="Fields could not be loaded"
        />
      ) : allFields.length === 0 ? (
        <EmptyState
          title="No fields available"
          message="The backend returned an empty field list, so there is no history to compare."
        />
      ) : selectedFields.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<IconChart size={26} />}
            title="Select at least one field"
            message="Use the field chips above to choose which fields to compare."
            action={
              <button type="button" className="btn btn--primary btn--sm" onClick={selectAll}>
                Select all fields
              </button>
            }
          />
        </div>
      ) : histories.isLoading && !histories.data ? (
        <LoadingState
          label={`Loading ${rangeLabel} history for ${selectedFields.length} selected field${
            selectedFields.length === 1 ? '' : 's'
          }…`}
        />
      ) : histories.error && !histories.data ? (
        <ErrorState
          error={histories.error}
          onRetry={histories.refetch}
          title="Comparison history could not be loaded"
        />
      ) : histories.data ? (
        <>
          {histories.isStale ? (
            <StaleNotice
              lastUpdatedAt={histories.lastUpdatedAt}
              onRetry={histories.refetch}
              label={`History refresh failed for ${rangeLabel}. Showing the last successful comparison`}
            />
          ) : null}

          {partialErrors.length > 0 ? (
            <InlineNotice tone="warn" title="Some selected fields could not be loaded">
              <ul className="notice-list">
                {partialErrors.map(([fieldId, error]) => (
                  <li key={fieldId}>
                    <strong>{allFields.find((field) => field.field_id === fieldId)?.name ?? fieldId}</strong>
                    : {describeApiError(error).message}
                  </li>
                ))}
              </ul>
            </InlineNotice>
          ) : null}

          {!hasAnyPoints(histories.data.byField) ? (
            <div className="card">
              <EmptyState
                icon={<IconChart size={26} />}
                title="No historical data in this range"
                message={`The backend returned no history points for the selected fields over the last ${rangeLabel}. Try another time range.`}
              />
            </div>
          ) : (
            <>
              <section aria-labelledby="comparison-charts-title">
                <div className="section__head section__head--wrap">
                  <div>
                    <h2 id="comparison-charts-title" className="section__title">
                      Field comparison · {rangeLabel}
                    </h2>
                    <p className="section__subtitle">
                      One chart per metric, one line per selected field. Hover for exact timestamps and
                      values.
                    </p>
                  </div>
                  <ul className="chart-legend" aria-label="Chart legend">
                    {selectedFields.map((field) => (
                      <li key={field.field_id}>
                        <span
                          className="chart-legend__dot"
                          style={{ background: getFieldColor(colorIndexForField(field.field_id)) }}
                          aria-hidden="true"
                        />
                        <span>{field.name}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <ComparisonCharts
                  fields={selectedFields}
                  histories={histories.data.byField}
                  range={range}
                  colorIndexForField={colorIndexForField}
                />
                <p className="page-footnote">
                  Axis tick labels adapt to the selected range ({rangeLabel}); hover any chart for full
                  timestamps. Soil moisture charts show simulated potentiometer-derived values.
                  {rainfallSources.length > 0
                    ? ` Rainfall history source: ${rainfallSources.join('; ')}.`
                    : ' Rainfall history is supplied by the backend weather service.'}
                </p>
              </section>
            </>
          )}

          <section className="card" aria-labelledby="snapshot-title">
            <div className="card__head">
              <div>
                <h2 id="snapshot-title">Latest snapshot of selected fields</h2>
                <p className="card__subtitle">
                  Latest reported values from /api/fields for the selected fields. Units are shown in
                  each column header.
                </p>
              </div>
            </div>
            {!anyLatestData ? (
              <p className="muted">
                The backend did not embed latest readings in /api/fields. Open an individual field or
                the Fields page for live values.
              </p>
            ) : (
              <div className="table-scroll">
                <table className="data-table data-table--compact">
                  <thead>
                    <tr>
                      <th scope="col">Field</th>
                      <th scope="col">
                        Soil moisture
                        <span className="th-sub">Simulated · %</span>
                      </th>
                      <th scope="col">
                        Temperature
                        <span className="th-sub">°C</span>
                      </th>
                      <th scope="col">
                        Humidity
                        <span className="th-sub">%</span>
                      </th>
                      <th scope="col">
                        Rainfall
                        <span className="th-sub">mm/h</span>
                      </th>
                      <th scope="col">Device / last reading</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedFields.map((field) => {
                      const latest = field.latest;
                      return (
                        <tr key={field.field_id}>
                          <th scope="row">
                            <Link className="field-link" to={`/fields/${field.field_id}`}>
                              {field.name}
                            </Link>
                            <span className="cell-sub">{field.field_id}</span>
                          </th>
                          <td>
                            {latest ? (
                              formatValueWithUnit(latest.soil_moisture_pct, '%', 1)
                            ) : (
                              <span className="na-text">{NOT_AVAILABLE}</span>
                            )}
                          </td>
                          <td>
                            {latest ? (
                              formatValueWithUnit(latest.temperature_c, '°C', 1)
                            ) : (
                              <span className="na-text">{NOT_AVAILABLE}</span>
                            )}
                          </td>
                          <td>
                            {latest ? (
                              formatValueWithUnit(latest.humidity_pct, '%', 1)
                            ) : (
                              <span className="na-text">{NOT_AVAILABLE}</span>
                            )}
                          </td>
                          <td>
                            {latest ? (
                              formatValueWithUnit(latest.rainfall_mm_h, 'mm/h', 2)
                            ) : (
                              <span className="na-text">{NOT_AVAILABLE}</span>
                            )}
                          </td>
                          <td>
                            <FreshnessBadge reading={latest} now={now} />
                            <span className="cell-sub">
                              {latest?.timestamp
                                ? formatDateTimeSeconds(latest.timestamp)
                                : 'No reading timestamp'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="card__foot">
              Soil moisture values are simulated via a potentiometer on each field device.{' '}
              <SimulatedTag label="Simulated moisture" />
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
