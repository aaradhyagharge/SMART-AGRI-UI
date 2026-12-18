import { Link } from 'react-router-dom';
import type { Field } from '../api/types';
import { Badge, SimulatedTag } from '../components/Badge';
import { ConnectionPanel } from '../components/ConnectionIndicators';
import { FreshnessBadge } from '../components/FreshnessBadge';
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
  usePolledResource,
} from '../hooks/usePolledResource';
import {
  deriveDeviceFreshness,
  freshnessLabel,
  freshnessTone,
  sortFields,
} from '../lib/fieldStatus';
import {
  formatDateTimeSeconds,
  formatRelativeTime,
  formatValueWithUnit,
} from '../lib/format';

export function DevicesPage() {
  useDocumentTitle('Devices');
  const api = useApi();
  const now = useNow(15_000);
  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: LIVE_POLL_MS,
  });

  const allFields: Field[] = fields.data ? sortFields(fields.data.fields) : [];
  const counts = { online: 0, stale: 0, offline: 0, unknown: 0 };
  allFields.forEach((field) => {
    counts[deriveDeviceFreshness(field.latest, now)] += 1;
  });

  return (
    <>
      <PageHeader
        title="Devices"
        subtitle="Simulated Wokwi ESP32 devices associated with each field, their latest reading time and telemetry freshness."
        actions={
          fields.data ? (
            <span className="count-pill">
              {allFields.length} device association{allFields.length === 1 ? '' : 's'}
            </span>
          ) : null
        }
      />

      <InlineNotice tone="neutral" title="Device freshness is separate from backend status">
        The API can be online while a field device is not sending readings. Freshness below reflects
        each field's last telemetry timestamp or the backend's device_status field — not the
        backend connection indicators.
      </InlineNotice>

      {fields.isStale ? (
        <StaleNotice lastUpdatedAt={fields.lastUpdatedAt} onRetry={fields.refetch} />
      ) : null}

      {fields.isLoading && !fields.data ? (
        <LoadingState label="Loading devices and latest reading times…" />
      ) : fields.error && !fields.data ? (
        <ErrorState
          error={fields.error}
          onRetry={fields.refetch}
          title="Devices could not be loaded"
        />
      ) : allFields.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No devices to show"
            message="Device associations are derived from /api/fields, which returned an empty list."
          />
        </div>
      ) : (
        <section className="card" aria-labelledby="device-list-title">
          <div className="card__head card__head--wrap">
            <div>
              <h2 id="device-list-title">Field device associations</h2>
              <p className="card__subtitle">
                Derived from GET /api/fields: one simulated ESP32 device per field, with a DHT22 and a
                potentiometer for simulated soil moisture.
              </p>
            </div>
            <div className="device-summary" aria-label="Device freshness summary">
              <Badge tone={freshnessTone('online')} dot>
                {counts.online} online
              </Badge>
              <Badge tone={freshnessTone('stale')} dot>
                {counts.stale} stale
              </Badge>
              <Badge tone={freshnessTone('offline')} dot>
                {counts.offline} offline
              </Badge>
              <Badge tone={freshnessTone('unknown')} dot>
                {counts.unknown} unknown
              </Badge>
            </div>
          </div>

          <div className="table-view table-scroll">
            <table className="data-table">
              <caption className="sr-only">Simulated devices and their field associations</caption>
              <thead>
                <tr>
                  <th scope="col">Device ID</th>
                  <th scope="col">Associated field</th>
                  <th scope="col">Hardware / model</th>
                  <th scope="col">Latest reading time</th>
                  <th scope="col">Freshness</th>
                  <th scope="col">Latest values</th>
                </tr>
              </thead>
              <tbody>
                {allFields.map((field) => {
                  const latest = field.latest;
                  return (
                    <tr key={field.field_id}>
                      <th scope="row">
                        <span className="cell-main mono">{field.device_id ?? 'Not assigned'}</span>
                        <span className="cell-sub">Field ID: {field.field_id}</span>
                      </th>
                      <td>
                        <Link className="field-link" to={`/fields/${field.field_id}`}>
                          {field.name}
                        </Link>
                        <span className="cell-sub">
                          {field.crop ?? 'Crop not available'}
                          {field.location ? ` · ${field.location}` : ''}
                        </span>
                      </td>
                      <td>
                        <span className="cell-main">
                          {field.device_model ?? 'ESP32 + DHT22 + potentiometer (Wokwi)'}
                        </span>
                        <span className="cell-sub">Simulated device · Wokwi</span>
                      </td>
                      <td>
                        {latest?.timestamp ? (
                          <>
                            <span className="cell-main">{formatDateTimeSeconds(latest.timestamp)}</span>
                            <span className="cell-sub">{formatRelativeTime(latest.timestamp, now)}</span>
                          </>
                        ) : (
                          <span className="na-text">No reading timestamp</span>
                        )}
                      </td>
                      <td>
                        <FreshnessBadge reading={latest} now={now} />
                        <span className="cell-sub">
                          {freshnessLabel(deriveDeviceFreshness(latest, now))}
                          {latest?.device_status ? ' (backend-reported)' : ' (from timestamp)'}
                        </span>
                      </td>
                      <td>
                        {latest ? (
                          <span className="cell-sub cell-sub--wrap">
                            Moisture {formatValueWithUnit(latest.soil_moisture_pct, '%', 1)} (sim) ·
                            Temp {formatValueWithUnit(latest.temperature_c, '°C', 1)} · Humidity{' '}
                            {formatValueWithUnit(latest.humidity_pct, '%', 1)}
                          </span>
                        ) : (
                          <span className="na-text">No latest reading available</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="mobile-card-list" aria-label="Field device associations">
            {allFields.map((field) => {
              const latest = field.latest;
              return (
                <li key={field.field_id} className="card device-mobile-card">
                  <div className="device-mobile-card__top">
                    <div>
                      <p className="eyebrow">{field.field_id}</p>
                      <h3 className="mono">{field.device_id ?? 'Not assigned'}</h3>
                      <p className="cell-sub">
                        <Link to={`/fields/${field.field_id}`}>{field.name}</Link>
                      </p>
                    </div>
                    <FreshnessBadge reading={latest} now={now} />
                  </div>
                  <dl className="kv-list kv-list--tight">
                    <div>
                      <dt>Hardware</dt>
                      <dd>{field.device_model ?? 'ESP32 + DHT22 + potentiometer (Wokwi)'}</dd>
                    </div>
                    <div>
                      <dt>Latest reading</dt>
                      <dd>
                        {latest?.timestamp
                          ? `${formatDateTimeSeconds(latest.timestamp)} (${formatRelativeTime(latest.timestamp, now)})`
                          : 'No reading timestamp'}
                      </dd>
                    </div>
                    {latest ? (
                      <div>
                        <dt>Latest values</dt>
                        <dd>
                          Moisture {formatValueWithUnit(latest.soil_moisture_pct, '%', 1)} (sim) · Temp{' '}
                          {formatValueWithUnit(latest.temperature_c, '°C', 1)} · Humidity{' '}
                          {formatValueWithUnit(latest.humidity_pct, '%', 1)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                  <Link className="btn btn--secondary btn--sm" to={`/fields/${field.field_id}`}>
                    Open field
                  </Link>
                </li>
              );
            })}
          </ul>

          <p className="page-footnote">
            Soil moisture on these simulated devices comes from a potentiometer and is not a physical
            probe reading. <SimulatedTag /> Rainfall is weather-service data supplied by the backend,
            not by the ESP32 devices. Freshness uses backend device_status when provided; otherwise it
            is derived from the reading timestamp (online ≤ 2 min, stale ≤ 15 min, offline beyond 15
            min).
          </p>
        </section>
      )}

      <ConnectionPanel />
    </>
  );
}
