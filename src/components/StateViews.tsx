import type { ReactNode } from 'react';
import { describeApiError } from '../lib/errors';
import { formatClockTime } from '../lib/format';
import { IconAlertTriangle, IconCheckCircle, IconInfo, IconRefresh } from './icons';

export function LoadingState({
  label = 'Loading data from the backend…',
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  return (
    <div className={`state state--loading ${compact ? 'state--compact' : ''}`} role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title,
  compact = false,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
  compact?: boolean;
}) {
  const description = describeApiError(error);
  return (
    <div className={`state state--error ${compact ? 'state--compact' : ''}`} role="alert">
      <span className="state__icon" aria-hidden="true">
        <IconAlertTriangle size={22} />
      </span>
      <div className="state__body">
        <h3>{title ?? description.title}</h3>
        <p>{description.message}</p>
        {description.endpoint ? (
          <p className="state__meta">
            Endpoint: <code>{description.endpoint}</code>
          </p>
        ) : null}
        {onRetry ? (
          <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
            <IconRefresh size={15} />
            Retry
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
  icon,
}: {
  title: string;
  message?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="state state--empty">
      {icon ? (
        <span className="state__icon state__icon--muted" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <div className="state__body">
        <h3>{title}</h3>
        {message ? <p>{message}</p> : null}
        {action ? <div className="state__actions">{action}</div> : null}
      </div>
    </div>
  );
}

export function InlineNotice({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warn' | 'success' | 'neutral';
  title?: string;
  children: ReactNode;
}) {
  const icon =
    tone === 'success' ? (
      <IconCheckCircle size={18} />
    ) : tone === 'info' ? (
      <IconInfo size={18} />
    ) : (
      <IconAlertTriangle size={18} />
    );
  return (
    <div className={`notice notice--${tone}`} role={tone === 'warn' ? 'status' : undefined}>
      <span className="notice__icon" aria-hidden="true">
        {icon}
      </span>
      <div className="notice__body">
        {title ? <strong>{title}</strong> : null}
        <div className="notice__content">{children}</div>
      </div>
    </div>
  );
}

export function StaleNotice({
  lastUpdatedAt,
  onRetry,
  label = 'Live refresh failed. Showing the last successful data',
}: {
  lastUpdatedAt: number | null;
  onRetry: () => void;
  label?: string;
}) {
  const time = lastUpdatedAt ? formatClockTime(new Date(lastUpdatedAt).toISOString()) : null;
  return (
    <div className="notice notice--warn notice--stale" role="status">
      <span className="notice__icon" aria-hidden="true">
        <IconAlertTriangle size={18} />
      </span>
      <div className="notice__body">
        <div className="notice__content">
          <strong>Stale data: </strong>
          {label}
          {time ? ` (updated ${time})` : ''}.
        </div>
      </div>
      <button type="button" className="btn btn--ghost btn--sm" onClick={onRetry}>
        <IconRefresh size={15} />
        Retry
      </button>
    </div>
  );
}
