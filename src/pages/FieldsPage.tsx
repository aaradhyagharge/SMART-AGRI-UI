import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Field, FieldAttentionStatus } from '../api/types';
import { Badge, SimulatedTag } from '../components/Badge';
import { FreshnessBadge } from '../components/FreshnessBadge';
import { IconArrowRight, IconSearch } from '../components/icons';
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
  attentionLabel,
  attentionTone,
  sortFields,
} from '../lib/fieldStatus';
import {
  formatDateTimeSeconds,
  formatRelativeTime,
  formatValueWithUnit,
  NOT_AVAILABLE,
} from '../lib/format';

type StatusFilter = 'all' | FieldAttentionStatus | 'unavailable';
type SortKey = 'field_id' | 'name' | 'crop' | 'status';

const STATUS_FILTER_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All statuses' },
  { value: 'optimal', label: 'Optimal' },
  { value: 'attention', label: 'Needs attention' },
  { value: 'critical', label: 'Critical' },
  { value: 'unknown', label: 'Unknown' },
  { value: 'unavailable', label: 'Not available' },
];

function statusSortRank(field: Field): number {
  switch (field.status) {
    case 'critical':
      return 0;
    case 'attention':
      return 1;
    case 'unknown':
      return 2;
    case 'optimal':
      return 3;
    default:
      return 4;
  }
}

function readingCell(value: number | null, unit: string, digits: number) {
  if (value === null) return <span className="na-text">{NOT_AVAILABLE}</span>;
  return <span className="numeric">{formatValueWithUnit(value, unit, digits)}</span>;
}

export function FieldsPage() {
  useDocumentTitle('Fields');
  const api = useApi();
  const now = useNow(15_000);
  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: LIVE_POLL_MS,
  });

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [cropFilter, setCropFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortKey>('field_id');

  const allFields = fields.data ? sortFields(fields.data.fields) : [];
  const crops = [...new Set(allFields.map((field) => field.crop).filter((crop): crop is string => Boolean(crop)))].sort(
    (a, b) => a.localeCompare(b),
  );

  const query = search.trim().toLowerCase();
  const filteredFields = allFields
    .filter((field) => {
      if (query) {
        const haystack = [
          field.field_id,
          field.name,
          field.crop ?? '',
          field.variety ?? '',
          field.growth_stage ?? '',
          field.location ?? '',
          field.device_id ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (statusFilter !== 'all') {
        if (statusFilter === 'unavailable') {
          if (field.status !== null) return false;
        } else if (field.status !== statusFilter) {
          return false;
        }
      }
      if (cropFilter !== 'all' && field.crop !== cropFilter) return false;
      return true;
    })
    .sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name);
        case 'crop':
          return (a.crop ?? '').localeCompare(b.crop ?? '') || a.field_id.localeCompare(b.field_id);
        case 'status':
          return statusSortRank(a) - statusSortRank(b) || a.field_id.localeCompare(b.field_id);
        default:
          return a.field_id.localeCompare(b.field_id, undefined, { numeric: true });
      }
    });

  const hasActiveFilters = query !== '' || statusFilter !== 'all' || cropFilter !== 'all';
  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setCropFilter('all');
  };

  return (
    <>
      <PageHeader
        title="Fields"
        subtitle="Search and compare all simulated fields. Select a field to open its dedicated URL and history."
        actions={
          fields.data ? (
            <span className="count-pill">
              {allFields.length} field{allFields.length === 1 ? '' : 's'}
            </span>
          ) : null
        }
      />

      {fields.isStale ? (
        <StaleNotice lastUpdatedAt={fields.lastUpdatedAt} onRetry={fields.refetch} />
      ) : null}

      <section className="card filter-card" aria-label="Search and filter fields">
        <div className="filter-grid">
          <div className="filter-field filter-field--search">
            <label htmlFor="field-search">Search fields</label>
            <div className="input-with-icon">
              <IconSearch size={17} />
              <input
                id="field-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, ID, crop, location or device"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="filter-field">
            <label htmlFor="field-status-filter">Field status</label>
            <select
              id="field-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="field-crop-filter">Crop</label>
            <select
              id="field-crop-filter"
              value={cropFilter}
              onChange={(event) => setCropFilter(event.target.value)}
              disabled={crops.length === 0}
            >
              <option value="all">All crops</option>
              {crops.map((crop) => (
                <option key={crop} value={crop}>
                  {crop}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="field-sort">Sort by</label>
            <select
              id="field-sort"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as SortKey)}
            >
              <option value="field_id">Field ID</option>
              <option value="name">Name</option>
              <option value="crop">Crop</option>
              <option value="status">Status priority</option>
            </select>
          </div>
        </div>
        {fields.data ? (
          <div className="filter-summary">
            <span aria-live="polite">
              Showing {filteredFields.length} of {allFields.length} fields
            </span>
            {hasActiveFilters ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={clearFilters}>
                Clear filters
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {fields.isLoading && !fields.data ? (
        <LoadingState label="Loading fields from the backend…" />
      ) : fields.error && !fields.data ? (
        <ErrorState error={fields.error} onRetry={fields.refetch} title="Fields could not be loaded" />
      ) : allFields.length === 0 ? (
        <EmptyState
          title="No fields returned"
          message="The backend responded to /api/fields but the list is empty."
        />
      ) : filteredFields.length === 0 ? (
        <EmptyState
          title="No fields match these filters"
          message="Try a different search term or clear the active filters."
          action={
            <button type="button" className="btn btn--secondary btn--sm" onClick={clearFilters}>
              Clear filters
            </button>
          }
        />
      ) : (
        <>
          <div className="table-view card table-card">
            <div className="table-scroll">
              <table className="data-table">
                <caption className="sr-only">
                  All monitored fields with latest readings, device freshness and status
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Crop / stage</th>
                    <th scope="col">
                      Soil moisture
                      <span className="th-sub">Simulated (potentiometer) · %</span>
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
                      <span className="th-sub">Weather service · mm/h</span>
                    </th>
                    <th scope="col">Device / last reading</th>
                    <th scope="col">Status</th>
                    <th scope="col">
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFields.map((field) => {
                    const latest = field.latest;
                    return (
                      <tr key={field.field_id}>
                        <th scope="row" className="cell-field">
                          <Link className="field-link" to={`/fields/${field.field_id}`}>
                            {field.name}
                          </Link>
                          <span className="cell-sub">
                            {field.field_id}
                            {field.location ? ` · ${field.location}` : ''}
                          </span>
                        </th>
                        <td>
                          <span className="cell-main">{field.crop ?? NOT_AVAILABLE}</span>
                          <span className="cell-sub">{field.growth_stage ?? 'Stage not available'}</span>
                        </td>
                        <td>{readingCell(latest?.soil_moisture_pct ?? null, '%', 1)}</td>
                        <td>{readingCell(latest?.temperature_c ?? null, '°C', 1)}</td>
                        <td>{readingCell(latest?.humidity_pct ?? null, '%', 1)}</td>
                        <td>
                          {readingCell(latest?.rainfall_mm_h ?? null, 'mm/h', 2)}
                          {latest?.rainfall_source ? (
                            <span className="cell-sub">{latest.rainfall_source}</span>
                          ) : null}
                        </td>
                        <td>
                          <span className="cell-sub mono">
                            {field.device_id ?? 'No device ID'}
                          </span>
                          <FreshnessBadge reading={latest} now={now} />
                          <span className="cell-sub">
                            {latest?.timestamp
                              ? `${formatRelativeTime(latest.timestamp, now)} · ${formatDateTimeSeconds(latest.timestamp)}`
                              : 'No reading timestamp'}
                          </span>
                        </td>
                        <td>
                          <Badge tone={attentionTone(field.status)} title={field.status_reason ?? undefined}>
                            {attentionLabel(field.status)}
                          </Badge>
                        </td>
                        <td className="cell-action">
                          <Link
                            className="btn btn--ghost btn--sm"
                            to={`/fields/${field.field_id}`}
                            aria-label={`Open details for ${field.name}`}
                          >
                            Details <IconArrowRight size={14} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <ul className="mobile-card-list" aria-label="Fields">
            {filteredFields.map((field) => {
              const latest = field.latest;
              return (
                <li key={field.field_id} className="card field-mobile-card">
                  <div className="field-mobile-card__top">
                    <div>
                      <p className="eyebrow">{field.field_id}</p>
                      <h2>
                        <Link to={`/fields/${field.field_id}`}>{field.name}</Link>
                      </h2>
                      <p className="cell-sub">
                        {field.crop ?? 'Crop not available'}
                        {field.growth_stage ? ` · ${field.growth_stage}` : ''}
                        {field.location ? ` · ${field.location}` : ''}
                      </p>
                    </div>
                    <Badge tone={attentionTone(field.status)}>{attentionLabel(field.status)}</Badge>
                  </div>
                  <div className="field-mobile-card__freshness">
                    <FreshnessBadge reading={latest} now={now} />
                    <span className="cell-sub">
                      {latest?.timestamp
                        ? `${formatRelativeTime(latest.timestamp, now)} · ${formatDateTimeSeconds(latest.timestamp)}`
                        : 'No reading timestamp'}
                    </span>
                  </div>
                  {latest ? (
                    <dl className="metric-grid metric-grid--compact">
                      <div className="metric metric--simulated">
                        <dt>
                          Soil moisture <SimulatedTag />
                        </dt>
                        <dd>{formatValueWithUnit(latest.soil_moisture_pct, '%', 1)}</dd>
                      </div>
                      <div className="metric">
                        <dt>Temperature</dt>
                        <dd>{formatValueWithUnit(latest.temperature_c, '°C', 1)}</dd>
                      </div>
                      <div className="metric">
                        <dt>Humidity</dt>
                        <dd>{formatValueWithUnit(latest.humidity_pct, '%', 1)}</dd>
                      </div>
                      <div className="metric">
                        <dt>Rainfall (weather)</dt>
                        <dd>{formatValueWithUnit(latest.rainfall_mm_h, 'mm/h', 2)}</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="empty-inline">No latest reading available from the backend.</p>
                  )}
                  <Link
                    className="btn btn--secondary btn--sm field-mobile-card__link"
                    to={`/fields/${field.field_id}`}
                    aria-label={`View field details for ${field.name}`}
                  >
                    View field details <IconArrowRight size={15} />
                  </Link>
                </li>
              );
            })}
          </ul>

          <p className="page-footnote">
            Soil moisture values are simulated with a potentiometer on each field device — they are not
            physical soil-probe measurements. Rainfall comes from the backend weather service, not
            from the ESP32. Device freshness is separate from backend connection status.
          </p>
        </>
      )}
    </>
  );
}
