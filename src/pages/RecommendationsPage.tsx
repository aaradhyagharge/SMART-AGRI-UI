import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, isAbortError } from '../api';
import { toApiError } from '../api/errors';
import type {
  Field,
  FieldRecommendationsResponse,
  Recommendation,
} from '../api/types';
import { IconBulb } from '../components/icons';
import { PageHeader } from '../components/PageHeader';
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
import { SLOW_POLL_MS, usePolledResource } from '../hooks/usePolledResource';
import { describeApiError } from '../lib/errors';
import { sortFields } from '../lib/fieldStatus';

interface RecommendationBundle {
  byField: Record<string, FieldRecommendationsResponse>;
  errors: Record<string, ApiError>;
}

type PriorityFilter = 'all' | 'high' | 'medium' | 'low' | 'other';

const PRIORITY_OPTIONS: Array<{ value: PriorityFilter; label: string }> = [
  { value: 'all', label: 'All priorities' },
  { value: 'high', label: 'High priority' },
  { value: 'medium', label: 'Medium priority' },
  { value: 'low', label: 'Low priority' },
  { value: 'other', label: 'Unspecified / other' },
];

function matchesPriority(recommendation: Recommendation, filter: PriorityFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'other') {
    return recommendation.priority === null || recommendation.priority === 'unknown';
  }
  return recommendation.priority === filter;
}

export function RecommendationsPage() {
  useDocumentTitle('Recommendations');
  const api = useApi();
  const [fieldFilter, setFieldFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');

  const fields = usePolledResource('fields', (signal) => api.getFields(signal), {
    intervalMs: SLOW_POLL_MS,
  });
  const allFields: Field[] = fields.data ? sortFields(fields.data.fields) : [];
  const fieldIdsKey = allFields.map((field) => field.field_id).join(',');

  const recommendations = usePolledResource<RecommendationBundle>(
    `all-recommendations:${fieldIdsKey}`,
    async (signal) => {
      const results = await Promise.allSettled(
        allFields.map((field) => api.getFieldRecommendations(field.field_id, signal)),
      );
      if (signal.aborted) {
        throw new DOMException('Request was cancelled.', 'AbortError');
      }
      const byField: Record<string, FieldRecommendationsResponse> = {};
      const errors: Record<string, ApiError> = {};
      let firstError: unknown = null;

      results.forEach((result, index) => {
        const field = allFields[index];
        const endpoint = `/api/fields/${field.field_id}/recommendations`;
        if (result.status === 'fulfilled') {
          const response = result.value;
          if (response.field_id && response.field_id !== field.field_id) {
            errors[field.field_id] = new ApiError({
              kind: 'parse',
              endpoint,
              message: `Backend returned recommendations for "${response.field_id}" while "${field.field_id}" was requested.`,
            });
          } else {
            byField[field.field_id] = response;
          }
        } else {
          if (isAbortError(result.reason)) return;
          const apiError = toApiError(result.reason, endpoint);
          errors[field.field_id] = apiError;
          if (firstError === null) firstError = apiError;
        }
      });

      if (Object.keys(byField).length === 0 && firstError !== null) throw firstError;
      return { byField, errors };
    },
    { intervalMs: SLOW_POLL_MS, enabled: allFields.length > 0 },
  );

  const effectiveFieldFilter =
    fieldFilter !== 'all' && !allFields.some((field) => field.field_id === fieldFilter)
      ? 'all'
      : fieldFilter;
  const fieldsInScope =
    effectiveFieldFilter === 'all'
      ? allFields
      : allFields.filter((field) => field.field_id === effectiveFieldFilter);

  const loadedResponses = recommendations.data?.byField ?? {};
  const partialErrorEntries = recommendations.data ? Object.entries(recommendations.data.errors) : [];
  const totalLoadedRecs = Object.values(loadedResponses).reduce(
    (count, response) => count + response.recommendations.length,
    0,
  );
  const visibleRecs = fieldsInScope.reduce((count, field) => {
    const response = loadedResponses[field.field_id];
    if (!response) return count;
    return count + response.recommendations.filter((rec) => matchesPriority(rec, priorityFilter)).length;
  }, 0);
  const loadedFieldCount = fieldsInScope.filter((field) => loadedResponses[field.field_id]).length;
  const scopeLoadedRecs = fieldsInScope.reduce(
    (count, field) => count + (loadedResponses[field.field_id]?.recommendations.length ?? 0),
    0,
  );
  const allFieldsInScopeLoaded =
    fieldsInScope.length > 0 &&
    fieldsInScope.every((field) => Boolean(loadedResponses[field.field_id]));
  const showFilteredEmpty =
    allFieldsInScopeLoaded && scopeLoadedRecs > 0 && visibleRecs === 0;

  const hasFilters = effectiveFieldFilter !== 'all' || priorityFilter !== 'all';
  const clearFilters = () => {
    setFieldFilter('all');
    setPriorityFilter('all');
  };
  const retryAll = () => {
    recommendations.refetch();
    fields.refetch();
  };

  const globalError = !recommendations.data ? recommendations.error : null;
  const globalNotFound = globalError?.isNotFound === true;

  return (
    <>
      <PageHeader
        title="Recommendations"
        subtitle="Crop and growth-stage guidance returned by the backend for each field, with the field conditions that triggered it."
        actions={
          recommendations.data ? (
            <span className="count-pill">
              {totalLoadedRecs} recommendation{totalLoadedRecs === 1 ? '' : 's'}
            </span>
          ) : null
        }
      />

      <InlineNotice tone="neutral" title="How recommendations are labeled">
        Recommendations come from backend endpoints per field. Rule-based output is labeled “Rule
        engine (not an AI prediction)”; AI/ML wording appears only when the backend reports an AI or
        ML method. No recommendation is generated in the browser.
      </InlineNotice>

      {recommendations.isStale || fields.isStale ? (
        <StaleNotice
          lastUpdatedAt={recommendations.lastUpdatedAt ?? fields.lastUpdatedAt}
          onRetry={retryAll}
        />
      ) : null}

      {fields.isLoading && !fields.data ? (
        <LoadingState label="Loading fields…" />
      ) : fields.error && !fields.data ? (
        <ErrorState
          error={fields.error}
          onRetry={retryAll}
          title="Fields could not be loaded, so recommendations cannot be requested"
        />
      ) : allFields.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No fields returned"
            message="Recommendations are requested per field, but the backend returned an empty field list."
          />
        </div>
      ) : (
        <>
          <section className="card filter-card" aria-label="Filter recommendations">
            <div className="filter-grid filter-grid--two">
              <div className="filter-field">
                <label htmlFor="recommendation-field-filter">Field</label>
                <select
                  id="recommendation-field-filter"
                  value={effectiveFieldFilter}
                  onChange={(event) => setFieldFilter(event.target.value)}
                >
                  <option value="all">All fields</option>
                  {allFields.map((field) => (
                    <option key={field.field_id} value={field.field_id}>
                      {field.name} ({field.field_id})
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter-field">
                <label htmlFor="recommendation-priority-filter">Priority</label>
                <select
                  id="recommendation-priority-filter"
                  value={priorityFilter}
                  onChange={(event) => setPriorityFilter(event.target.value as PriorityFilter)}
                >
                  {PRIORITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="filter-summary">
              <span aria-live="polite">
                {recommendations.data
                  ? `Showing ${visibleRecs} recommendation${visibleRecs === 1 ? '' : 's'} across ${loadedFieldCount} field${loadedFieldCount === 1 ? '' : 's'}`
                  : 'Loading recommendations per field…'}
              </span>
              {hasFilters ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={clearFilters}>
                  Clear filters
                </button>
              ) : null}
            </div>
          </section>

          {recommendations.isLoading && !recommendations.data ? (
            <LoadingState
              label={`Loading recommendations for ${allFields.length} field${
                allFields.length === 1 ? '' : 's'
              }…`}
            />
          ) : globalError ? (
            globalNotFound ? (
              <div className="card">
                <EmptyState
                  icon={<IconBulb size={26} />}
                  title="Recommendations are not available from this backend"
                  message="GET /api/fields/{fieldId}/recommendations returned HTTP 404 for every field. No recommendations are fabricated in the frontend."
                  action={
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={recommendations.refetch}
                    >
                      Retry
                    </button>
                  }
                />
              </div>
            ) : (
              <ErrorState
                error={globalError}
                onRetry={retryAll}
                title="Recommendations could not be loaded"
              />
            )
          ) : recommendations.data ? (
            <>
              {partialErrorEntries.length > 0 ? (
                <InlineNotice tone="warn" title="Recommendations are not available for some fields">
                  <ul className="notice-list">
                    {partialErrorEntries.map(([fieldId, error]) => (
                      <li key={fieldId}>
                        <strong>
                          {allFields.find((field) => field.field_id === fieldId)?.name ?? fieldId}
                        </strong>
                        : {describeApiError(error).message}
                      </li>
                    ))}
                  </ul>
                </InlineNotice>
              ) : null}

              {showFilteredEmpty ? (
                <div className="card">
                  <EmptyState
                    icon={<IconBulb size={26} />}
                    title="No recommendations match these filters"
                    message="Try a different priority or clear the filters."
                    action={
                      <button type="button" className="btn btn--secondary btn--sm" onClick={clearFilters}>
                        Clear filters
                      </button>
                    }
                  />
                </div>
              ) : (
                <div className="rec-groups">
                  {fieldsInScope.map((field) => {
                    const response = loadedResponses[field.field_id];
                    const fieldError =
                      recommendations.data?.errors[field.field_id] ??
                      (effectiveFieldFilter !== 'all' && !response ? recommendations.error : null);

                    if (fieldError) {
                      return (
                        <section key={field.field_id} className="rec-group card" aria-labelledby={`rec-field-${field.field_id}`}>
                          <div className="rec-group__head">
                            <div>
                              <p className="eyebrow">{field.field_id}</p>
                              <h2 id={`rec-field-${field.field_id}`}>
                                <Link to={`/fields/${field.field_id}`}>{field.name}</Link>
                              </h2>
                            </div>
                          </div>
                          {fieldError.isNotFound ? (
                            <div className="not-available-block">
                              <p>
                                <strong>Recommendations not available for this field.</strong>{' '}
                                The backend returned 404 for /api/fields/{field.field_id}/recommendations.
                              </p>
                            </div>
                          ) : (
                            <ErrorState
                              error={fieldError}
                              onRetry={recommendations.refetch}
                              title="Recommendations could not be loaded for this field"
                              compact
                            />
                          )}
                        </section>
                      );
                    }

                    if (!response) return null;

                    const allFieldRecs = response.recommendations;
                    const filteredRecs = allFieldRecs.filter((rec) =>
                      matchesPriority(rec, priorityFilter),
                    );

                    if (allFieldRecs.length === 0) {
                      return (
                        <section key={field.field_id} className="rec-group card" aria-labelledby={`rec-field-${field.field_id}`}>
                          <div className="rec-group__head">
                            <div>
                              <p className="eyebrow">{field.field_id}</p>
                              <h2 id={`rec-field-${field.field_id}`}>
                                <Link to={`/fields/${field.field_id}`}>{field.name}</Link>
                              </h2>
                              <p className="card__subtitle">
                                {field.crop ?? 'Crop not available'}
                                {field.growth_stage ? ` · ${field.growth_stage}` : ''}
                              </p>
                            </div>
                          </div>
                          <p className="muted">The backend returned no recommendations for this field.</p>
                        </section>
                      );
                    }

                    if (filteredRecs.length === 0) return null;

                    return (
                      <section key={field.field_id} className="rec-group" aria-labelledby={`rec-field-${field.field_id}`}>
                        <div className="section__head">
                          <div>
                            <p className="eyebrow">{field.field_id}</p>
                            <h2 id={`rec-field-${field.field_id}`} className="section__title">
                              <Link to={`/fields/${field.field_id}`}>{field.name}</Link>
                            </h2>
                            <p className="section__subtitle">
                              {field.crop ?? 'Crop not available'}
                              {field.variety ? ` (${field.variety})` : ''}
                              {field.growth_stage ? ` · ${field.growth_stage}` : ''}
                            </p>
                          </div>
                          <span className="count-pill">
                            {filteredRecs.length} of {allFieldRecs.length}
                          </span>
                        </div>
                        <div className="rec-list">
                          {filteredRecs.map((recommendation) => (
                            <RecommendationCard key={recommendation.id} recommendation={recommendation} />
                          ))}
                        </div>
                      </section>
                    );
                  })}

                </div>
              )}
            </>
          ) : null}

          <p className="page-footnote">
            Each field's recommendations are requested from
            GET /api/fields/&#123;fieldId&#125;/recommendations. Crop and growth-stage labels come
            from the field record, and the conditions listed under each recommendation are the
            reasons the backend attached to it.
          </p>
        </>
      )}
    </>
  );
}
