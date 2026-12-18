import type { Recommendation } from '../api/types';
import {
  priorityLabel,
  priorityTone,
  recommendationMethodLabel,
} from '../lib/fieldStatus';
import { formatDateTime } from '../lib/format';
import { Badge } from './Badge';

export function RecommendationCard({ recommendation }: { recommendation: Recommendation }) {
  return (
    <article className="rec-card">
      <div className="rec-card__top">
        <div className="rec-card__badges">
          <Badge tone={priorityTone(recommendation.priority)}>
            {priorityLabel(recommendation.priority)}
          </Badge>
          {recommendation.category ? (
            <Badge tone="neutral">{recommendation.category}</Badge>
          ) : null}
        </div>
        {recommendation.timestamp ? (
          <time className="rec-card__time" dateTime={recommendation.timestamp}>
            {formatDateTime(recommendation.timestamp)}
          </time>
        ) : null}
      </div>
      <h3 className="rec-card__title">{recommendation.title}</h3>
      <p className="rec-card__description">
        {recommendation.description || 'No description was provided by the backend.'}
      </p>

      <div className="rec-card__reasons">
        <h4>Why this recommendation</h4>
        {recommendation.based_on.length > 0 ? (
          <ul>
            {recommendation.based_on.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">Field conditions for this recommendation were not specified by the backend.</p>
        )}
      </div>

      <dl className="rec-card__meta">
        {recommendation.crop ? (
          <div>
            <dt>Crop</dt>
            <dd>{recommendation.crop}</dd>
          </div>
        ) : null}
        {recommendation.growth_stage ? (
          <div>
            <dt>Growth stage</dt>
            <dd>{recommendation.growth_stage}</dd>
          </div>
        ) : null}
        <div>
          <dt>Source</dt>
          <dd>{recommendationMethodLabel(recommendation.method)}</dd>
        </div>
      </dl>
    </article>
  );
}
