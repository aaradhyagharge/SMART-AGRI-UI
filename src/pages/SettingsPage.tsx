import { Link } from 'react-router-dom';
import type { Field, Thresholds } from '../api/types';
import { Badge, SimulatedTag } from '../components/Badge';
import { IconLeaf, IconSettings } from '../components/icons';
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
import { SLOW_POLL_MS, usePolledResource } from '../hooks/usePolledResource';
import { sortFields } from '../lib/fieldStatus';
import {
  formatArea,
  formatDateTime,
  formatNumber,
  NOT_AVAILABLE,
} from '../lib/format';

function hasAnyThreshold(thresholds: Thresholds | null): boolean {
  if (!thresholds) return false;
  return Object.values(thresholds).some((value) => typeof value === 'number');
}

function thresholdCell(min: number | null, max: number | null, unit: string): string {
  if (min === null && max === null) return NOT_AVAILABLE;
  const suffix = unit === '%' ? '%' : ` ${unit}`;
  if (min !== null && max === null) return `min ${formatNumber(min, 1)}${suffix}`;
  if (min === null && max !== null) return `max ${formatNumber(max, 1)}${suffix}`;
  return `${formatNumber(min, 1)}${suffix} – ${formatNumber(max, 1)}${suffix}`;
}

function FieldSettingsCard({ field }: { field: Field }) {
  const thresholds = field.thresholds;
  return (
    <article className="card settings-card">
      <div className="card__head">
        <div>
          <p className="eyebrow">{field.field_id}</p>
          <h2 className="settings-card__title">
            <Link to={`/fields/${field.field_id}`}>{field.name}</Link>
          </h2>
          <p className="card__subtitle">
            {field.crop ?? 'Crop not available'}
            {field.variety ? ` (${field.variety})` : ''}
            {field.growth_stage ? ` · ${field.growth_stage}` : ''}
          </p>
        </div>
        <Badge tone="neutral" title="Editing is disabled because the backend has no settings save endpoint">
          Read-only
        </Badge>
      </div>

      <dl className="kv-list">
        <div>
          <dt>Crop</dt>
          <dd>{field.crop ?? NOT_AVAILABLE}</dd>
        </div>
        <div>
          <dt>Variety</dt>
          <dd>{field.variety ?? NOT_AVAILABLE}</dd>
        </div>
        <div>
          <dt>Growth stage</dt>
          <dd>{field.growth_stage ?? NOT_AVAILABLE}</dd>
        </div>
        <div>
          <dt>Field area</dt>
          <dd>{formatArea(field.area_m2)}</dd>
        </div>
        <div>
          <dt>Soil type</dt>
          <dd>{field.soil_type ?? NOT_AVAILABLE}</dd>
        </div>
        <div>
          <dt>Location</dt>
          <dd>{field.location ?? NOT_AVAILABLE}</dd>
        </div>
        <div>
          <dt>Planted on</dt>
          <dd>{field.planted_on ? formatDateTime(field.planted_on) : NOT_AVAILABLE}</dd>
        </div>
        <div>
          <dt>Device</dt>
          <dd>
            {field.device_id ?? NOT_AVAILABLE}
            {field.device_model ? ` · ${field.device_model}` : ''}
          </dd>
        </div>
      </dl>

      <h3 className="subheading">Thresholds</h3>
      {hasAnyThreshold(thresholds) && thresholds ? (
        <dl className="kv-list kv-list--tight">
          <div>
            <dt>
              Soil moisture <SimulatedTag label="Simulated" />
            </dt>
            <dd>
              {thresholdCell(
                thresholds.soil_moisture_min_pct,
                thresholds.soil_moisture_max_pct,
                '%',
              )}
            </dd>
          </div>
          <div>
            <dt>Temperature</dt>
            <dd>
              {thresholdCell(thresholds.temperature_min_c, thresholds.temperature_max_c, '°C')}
            </dd>
          </div>
          <div>
            <dt>Humidity</dt>
            <dd>
              {thresholdCell(thresholds.humidity_min_pct, thresholds.humidity_max_pct, '%')}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="muted">
          The backend did not include thresholds for this field in GET /api/fields.
        </p>
      )}
    </article>
  );
}

export function SettingsPage() {
  useDocumentTitle('Settings');
  const api = useApi();
  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: SLOW_POLL_MS,
  });
  const allFields: Field[] = fields.data ? sortFields(fields.data.fields) : [];

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Field configuration, crop details and thresholds reported by the backend. This page is read-only until the API exposes a settings save endpoint."
        actions={<Badge tone="neutral">Read-only</Badge>}
      />

      <InlineNotice tone="neutral" title="Editing is not supported by the backend yet">
        The frontend only provides editable controls when a real save endpoint exists. This backend
        contract exposes GET /api/fields only — there is no PUT/PATCH settings endpoint — so crop,
        growth stage, area, soil type and thresholds cannot be changed here. Nothing on this page
        pretends to save.
      </InlineNotice>

      {fields.isStale ? (
        <StaleNotice lastUpdatedAt={fields.lastUpdatedAt} onRetry={fields.refetch} />
      ) : null}

      {fields.isLoading && !fields.data ? (
        <LoadingState label="Loading field settings from the backend…" />
      ) : fields.error && !fields.data ? (
        <ErrorState
          error={fields.error}
          onRetry={fields.refetch}
          title="Field settings could not be loaded"
        />
      ) : allFields.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<IconSettings size={26} />}
            title="No field settings available"
            message="The backend returned an empty field list from /api/fields."
          />
        </div>
      ) : (
        <>
          <div className="settings-grid">
            {allFields.map((field) => (
              <FieldSettingsCard key={field.field_id} field={field} />
            ))}
          </div>

          <section className="card settings-about" aria-labelledby="settings-about-title">
            <div className="card__head">
              <div>
                <h2 id="settings-about-title">About settings capability</h2>
                <p className="card__subtitle">What this frontend can and cannot configure.</p>
              </div>
              <span className="heading-icon" aria-hidden="true">
                <IconLeaf size={19} />
              </span>
            </div>
            <ul className="bullet-list">
              <li>
                <strong>Current support:</strong> read-only display of field metadata and
                thresholds returned by <code>GET /api/fields</code>.
              </li>
              <li>
                <strong>Required for editing:</strong> a backend save endpoint (for example{' '}
                <code>PUT /api/settings</code> or <code>PATCH /api/fields/&#123;fieldId&#125;</code>)
                with validation and a success response. Editable controls should only be enabled once
                that endpoint exists.
              </li>
              <li>
                <strong>Photo-based crop health analysis:</strong> not implemented here. It requires a
                backend image-analysis endpoint; the frontend does not diagnose plant health from
                photos or invent a result.
              </li>
            </ul>
          </section>
        </>
      )}
    </>
  );
}
