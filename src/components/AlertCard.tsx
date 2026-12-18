import { Link } from 'react-router-dom';
import type { Alert, Field } from '../api/types';
import {
  alertStateLabel,
  alertStateTone,
  findFieldName,
  severityLabel,
  severityTone,
} from '../lib/fieldStatus';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import { Badge } from './Badge';

export function AlertCard({
  alert,
  fields,
  now,
}: {
  alert: Alert;
  fields: Field[] | null;
  now: number;
}) {
  const fieldName = findFieldName(fields, alert.field_id);
  return (
    <article className={`alert-card alert-card--${alert.severity}`}>
      <div className="alert-card__top">
        <div className="alert-card__badges">
          <Badge tone={severityTone(alert.severity)} dot>
            {severityLabel(alert.severity)}
          </Badge>
          <Badge tone={alertStateTone(alert.status)}>{alertStateLabel(alert.status)}</Badge>
        </div>
        <time
          className="alert-card__time"
          dateTime={alert.timestamp ?? undefined}
          title={formatDateTime(alert.timestamp)}
        >
          {formatRelativeTime(alert.timestamp, now)}
        </time>
      </div>
      <h3 className="alert-card__title">{alert.title}</h3>
      <p className="alert-card__message">
        {alert.message ?? 'No explanation was provided by the backend for this alert.'}
      </p>
      <div className="alert-card__meta">
        {alert.field_id ? (
          fields ? (
            <Link to={`/fields/${alert.field_id}`}>
              {fieldName ? `${fieldName} (${alert.field_id})` : alert.field_id}
            </Link>
          ) : (
            <span>{alert.field_id}</span>
          )
        ) : (
          <span>Farm-wide</span>
        )}
        <span aria-hidden="true">·</span>
        <span>{formatDateTime(alert.timestamp)}</span>
      </div>
    </article>
  );
}
