import type { ReactNode } from 'react';
import type { ComponentStatus } from '../api/types';
import { useApi } from '../context/useApi';
import { useStatus } from '../context/useStatus';
import type { BadgeTone } from '../lib/fieldStatus';
import { describeApiError } from '../lib/errors';
import { formatClockTime } from '../lib/format';
import { Badge } from './Badge';
import {
  IconCloudRain,
  IconDatabase,
  IconRadio,
  IconRefresh,
  IconServer,
} from './icons';
import { InlineNotice } from './StateViews';

interface StatusPill {
  tone: BadgeTone;
  label: string;
}

function mapHealthStatus(raw: string | null | undefined): StatusPill {
  if (!raw) return { tone: 'neutral', label: 'Not reported' };
  const normalized = raw.toLowerCase().replace(/[\s-]+/g, '_');
  if (['ok', 'online', 'healthy', 'connected', 'up', 'running', 'ready'].includes(normalized)) {
    return { tone: 'good', label: 'Online' };
  }
  if (['degraded', 'warning', 'warn', 'reconnecting', 'starting', 'partial'].includes(normalized)) {
    return { tone: 'warn', label: 'Degraded' };
  }
  if (['down', 'offline', 'error', 'unhealthy', 'failed', 'disconnected'].includes(normalized)) {
    return { tone: 'bad', label: 'Offline' };
  }
  if (['not_applicable', 'na', 'disabled'].includes(normalized)) {
    return { tone: 'neutral', label: 'Not applicable' };
  }
  if (['simulated', 'demo'].includes(normalized)) {
    return { tone: 'neutral', label: 'Simulated' };
  }
  return { tone: 'neutral', label: raw };
}

function componentPill(component: ComponentStatus | null | undefined): StatusPill {
  if (!component) return { tone: 'neutral', label: 'Not reported' };
  return mapHealthStatus(component.status);
}

/**
 * Compact header pills: frontend-to-backend connection, database and MQTT.
 * In demo mode we never imply a live backend or broker connection.
 */
export function TopbarStatus() {
  const api = useApi();
  const { mode, health, healthError, isCheckingHealth } = useStatus();

  if (mode === 'demo') {
    return (
      <div className="topbar-status" aria-label="Data mode: demo fixtures">
        <Badge tone="demo" dot>
          DEMO DATA
        </Badge>
        <span className="topbar-status__note">Fixture mode · no live API or MQTT</span>
      </div>
    );
  }

  let apiPill: StatusPill;
  if (healthError) {
    apiPill = healthError.isNotFound
      ? { tone: 'warn', label: 'Health route missing' }
      : { tone: 'bad', label: 'API unreachable' };
  } else if (health) {
    const mapped = mapHealthStatus(health.status);
    apiPill = { tone: mapped.tone, label: `API ${mapped.label.toLowerCase()}` };
  } else {
    apiPill = { tone: 'neutral', label: isCheckingHealth ? 'API checking…' : 'API status unknown' };
  }

  return (
    <div className="topbar-status" aria-label="Backend connection status">
      <Badge
        tone={apiPill.tone}
        dot
        title={
          api.baseUrl
            ? `Frontend-to-backend connection · ${api.baseUrl}`
            : 'Frontend-to-backend connection · same-origin relative URLs (VITE_API_URL not set)'
        }
      >
        {apiPill.label}
      </Badge>
      {health?.database ? (
        <Badge
          tone={componentPill(health.database).tone}
          dot
          title={health.database.detail ?? 'Database status reported by backend health endpoint'}
        >
          {`DB: ${componentPill(health.database).label}`}
        </Badge>
      ) : null}
      {health?.mqtt ? (
        <Badge
          tone={componentPill(health.mqtt).tone}
          dot
          title={health.mqtt.detail ?? 'MQTT broker status reported by backend health endpoint'}
        >
          {`MQTT: ${componentPill(health.mqtt).label}`}
        </Badge>
      ) : null}
    </div>
  );
}

function StatusRow({
  icon,
  label,
  pill,
  detail,
}: {
  icon: ReactNode;
  label: string;
  pill: StatusPill;
  detail: ReactNode;
}) {
  return (
    <div className="status-row">
      <dt className="status-row__label">
        <span className="status-row__icon" aria-hidden="true">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="status-row__value">
        <Badge tone={pill.tone} dot>
          {pill.label}
        </Badge>
        <div className="status-row__detail">{detail}</div>
      </dd>
    </div>
  );
}

/** Detailed, separate indicators for backend connectivity and backend services. */
export function ConnectionPanel() {
  const api = useApi();
  const { mode, health, healthError, isCheckingHealth, isHealthStale, lastCheckedAt, refreshHealth } =
    useStatus();

  const checkedAt = lastCheckedAt ? formatClockTime(new Date(lastCheckedAt).toISOString()) : null;

  let apiPill: StatusPill;
  let apiDetail: string;
  if (mode === 'demo') {
    apiPill = { tone: 'neutral', label: 'Demo fixtures (no backend)' };
    apiDetail =
      'VITE_DEMO_MODE=true. Field data, alerts and forecasts are synthetic browser fixtures; no FastAPI or MQTT connection is used.';
  } else if (healthError) {
    const description = describeApiError(healthError);
    apiPill = healthError.isNotFound
      ? { tone: 'warn', label: 'Reachable · health route missing' }
      : { tone: 'bad', label: 'Unreachable' };
    apiDetail = healthError.isNotFound
      ? 'The backend responded with 404 for /health/status and /health, so connection health cannot be confirmed from this endpoint. Field endpoints are still queried directly.'
      : `${description.title}: ${description.message}`;
  } else if (health) {
    const mapped = mapHealthStatus(health.status);
    apiPill = mapped;
    apiDetail = `Backend reports status "${health.status}".${health.version ? ` Version ${health.version}.` : ''}${
      api.baseUrl ? ` Base URL: ${api.baseUrl}` : ' Using same-origin relative URLs (VITE_API_URL not set).'
    }`;
  } else {
    apiPill = { tone: 'neutral', label: 'Checking…' };
    apiDetail = 'Waiting for the backend health check.';
  }

  const notReported = (name: string): string =>
    mode === 'demo'
      ? `Not applicable in demo mode — no ${name} is connected.`
      : healthError
        ? `Health check failed, so ${name} status is unavailable.`
        : health
          ? `Backend did not report ${name} status in its health response.`
          : 'Waiting for the backend health check…';

  return (
    <section className="card status-panel" aria-labelledby="connection-panel-title">
      <div className="card__head">
        <div>
          <h2 id="connection-panel-title">Backend &amp; service status</h2>
          <p className="card__subtitle">
            Connection and service indicators are kept separate from per-field device freshness.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={refreshHealth}
          disabled={isCheckingHealth || mode === 'demo'}
          title={mode === 'demo' ? 'Demo mode uses static fixture health data' : 'Re-check backend health'}
        >
          <IconRefresh size={15} />
          {isCheckingHealth && mode === 'live' ? 'Checking…' : 'Refresh'}
        </button>
      </div>

      {isHealthStale ? (
        <InlineNotice tone="warn">
          The latest health check failed. Showing the last reported service status.
        </InlineNotice>
      ) : null}

      <dl className="status-list">
        <StatusRow
          icon={<IconServer size={19} />}
          label="Frontend → FastAPI backend"
          pill={apiPill}
          detail={
            <>
              {apiDetail}
              {checkedAt && mode === 'live' ? <> Last checked {checkedAt}.</> : null}
            </>
          }
        />
        <StatusRow
          icon={<IconDatabase size={19} />}
          label="Database"
          pill={mode === 'demo' ? { tone: 'neutral', label: 'Not applicable' } : componentPill(health?.database)}
          detail={
            mode === 'demo'
              ? notReported('database')
              : health?.database
                ? health.database.detail ?? `Database reports "${health.database.status}".`
                : notReported('database')
          }
        />
        <StatusRow
          icon={<IconRadio size={19} />}
          label="MQTT broker"
          pill={mode === 'demo' ? { tone: 'neutral', label: 'Not applicable' } : componentPill(health?.mqtt)}
          detail={
            mode === 'demo'
              ? notReported('MQTT broker')
              : health?.mqtt
                ? health.mqtt.detail ?? `MQTT reports "${health.mqtt.status}".`
                : notReported('MQTT broker')
          }
        />
        <StatusRow
          icon={<IconCloudRain size={19} />}
          label="Weather service (rainfall)"
          pill={mode === 'demo' ? { tone: 'neutral', label: 'Simulated fixture' } : componentPill(health?.weather)}
          detail={
            mode === 'demo'
              ? 'Rainfall values are demo fixtures shaped like the weather API response, not from ESP32 devices.'
              : health?.weather
                ? health.weather.detail ?? `Weather service reports "${health.weather.status}".`
                : notReported('weather service')
          }
        />
      </dl>

      <p className="status-panel__foot">
        Backend online does not mean every Wokwi device is sending readings. Device data freshness is
        shown separately on each field card and on the Devices page.
      </p>
    </section>
  );
}
