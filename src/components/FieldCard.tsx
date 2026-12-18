import { Link } from 'react-router-dom';
import type { Field } from '../api/types';
import { attentionLabel, attentionTone } from '../lib/fieldStatus';
import {
  formatDateTimeSeconds,
  formatRelativeTime,
  formatValueWithUnit,
  NOT_AVAILABLE,
} from '../lib/format';
import { Badge, SimulatedTag } from './Badge';
import { FreshnessBadge } from './FreshnessBadge';
import { IconArrowRight } from './icons';

export function FieldCard({ field, now }: { field: Field; now: number }) {
  const reading = field.latest;
  const readingTime = reading?.timestamp ?? null;

  return (
    <article className="card field-card">
      <div className="field-card__top">
        <div className="field-card__identity">
          <p className="eyebrow">{field.field_id}</p>
          <h3 className="field-card__name">
            <Link to={`/fields/${field.field_id}`}>{field.name}</Link>
          </h3>
          <p className="field-card__meta">
            {field.crop ?? 'Crop not available'}
            {field.growth_stage ? ` · ${field.growth_stage}` : ''}
            {field.location ? ` · ${field.location}` : ''}
          </p>
        </div>
        <Badge tone={attentionTone(field.status)} title={field.status_reason ?? undefined}>
          {attentionLabel(field.status)}
        </Badge>
      </div>

      <div className="field-card__freshness">
        <FreshnessBadge reading={reading} now={now} />
        <span className="field-card__timestamp">
          {readingTime ? (
            <>
              Last reading <time dateTime={readingTime}>{formatRelativeTime(readingTime, now)}</time>
              <span className="field-card__absolute"> · {formatDateTimeSeconds(readingTime)}</span>
            </>
          ) : (
            'No last reading time'
          )}
        </span>
      </div>

      {reading ? (
        <dl className="metric-grid">
          <div className="metric metric--simulated">
            <dt>
              Soil moisture <SimulatedTag />
            </dt>
            <dd>{formatValueWithUnit(reading.soil_moisture_pct, '%', 1)}</dd>
            <span className="metric__hint">
              {reading.soil_moisture_pct === null
                ? NOT_AVAILABLE
                : 'Potentiometer input · simulated'}
            </span>
          </div>
          <div className="metric">
            <dt>Temperature</dt>
            <dd>{formatValueWithUnit(reading.temperature_c, '°C', 1)}</dd>
            {reading.temperature_c === null ? (
              <span className="metric__hint">{NOT_AVAILABLE}</span>
            ) : null}
          </div>
          <div className="metric">
            <dt>Humidity</dt>
            <dd>{formatValueWithUnit(reading.humidity_pct, '%', 1)}</dd>
            {reading.humidity_pct === null ? (
              <span className="metric__hint">{NOT_AVAILABLE}</span>
            ) : null}
          </div>
          <div className="metric">
            <dt>Rainfall (weather)</dt>
            <dd>{formatValueWithUnit(reading.rainfall_mm_h, 'mm/h', 2)}</dd>
            <span className="metric__hint">
              {reading.rainfall_mm_h === null
                ? NOT_AVAILABLE
                : reading.rainfall_source
                  ? `Source: ${reading.rainfall_source}`
                  : 'From backend weather service'}
            </span>
          </div>
        </dl>
      ) : (
        <p className="empty-inline">No latest reading is available for this field from the backend.</p>
      )}

      {field.status_reason ? <p className="field-card__reason">{field.status_reason}</p> : null}

      <div className="field-card__footer">
        <span className="field-card__device">
          {field.device_id ? `Device: ${field.device_id}` : 'No device assigned'}
        </span>
        <Link
          className="btn btn--link btn--sm"
          to={`/fields/${field.field_id}`}
          aria-label={`View field details for ${field.name}`}
        >
          View details <IconArrowRight size={15} />
        </Link>
      </div>
    </article>
  );
}
