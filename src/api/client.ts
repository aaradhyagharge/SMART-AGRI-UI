import { ApiError, toApiError } from './errors';
import {
  asRecord,
  normalizeAlertsResponse,
  normalizeDashboardSummary,
  normalizeFieldLatestFromPayload,
  normalizeFieldsResponse,
  normalizeHealth,
  normalizeHistoryResponse,
  normalizeIrrigationForecast,
  normalizeRecommendationsResponse,
} from './normalize';
import type {
  AgriApi,
  AlertsResponse,
  DashboardSummary,
  FieldHistoryResponse,
  FieldRecommendationsResponse,
  FieldsResponse,
  HealthStatus,
  IrrigationForecastResponse,
  LatestReading,
  TimeRange,
} from './types';

const REQUEST_TIMEOUT_MS = 10_000;

export interface RequestOptions {
  query?: Record<string, string | undefined>;
  signal?: AbortSignal;
}

export class HttpApiClient implements AgriApi {
  readonly mode = 'live' as const;
  readonly baseUrl: string | null;

  constructor(baseUrl?: string) {
    const trimmed = (baseUrl ?? '').trim().replace(/\/+$/, '');
    this.baseUrl = trimmed.length > 0 ? trimmed : null;
  }

  private buildUrl(path: string, query?: RequestOptions['query']): string {
    const params = new URLSearchParams();
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== '') params.set(key, value);
      }
    }
    const queryString = params.toString();
    return `${this.baseUrl ?? ''}${path}${queryString ? `?${queryString}` : ''}`;
  }

  private async request(path: string, options: RequestOptions = {}): Promise<unknown> {
    const url = this.buildUrl(path, options.query);
    const controller = new AbortController();
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    const externalSignal = options.signal;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        window.clearTimeout(timer);
        throw new ApiError({ kind: 'aborted', message: 'Request was cancelled.', endpoint: path });
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      let response: Response;
      try {
        response = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
      } catch (error) {
        if (externalSignal?.aborted) {
          throw new ApiError({ kind: 'aborted', message: 'Request was cancelled.', endpoint: path });
        }
        if (timedOut) {
          throw new ApiError({
            kind: 'timeout',
            message: `Request to ${path} timed out after ${REQUEST_TIMEOUT_MS / 1000}s.`,
            endpoint: path,
          });
        }
        throw new ApiError({
          kind: 'network',
          message:
            'Could not reach the backend API. Check that FastAPI is running and VITE_API_URL points to it.',
          endpoint: path,
          cause: error,
        });
      }

      if (!response.ok) {
        let detail = '';
        try {
          const body: unknown = await response.json();
          const record = asRecord(body);
          if (record && typeof record.detail === 'string') detail = record.detail;
          else if (record && typeof record.message === 'string') detail = record.message;
        } catch {
          // Non-JSON error body; use the generic status message below.
        }
        throw new ApiError({
          kind: 'http',
          status: response.status,
          endpoint: path,
          message: detail
            ? `Backend returned ${response.status}: ${detail}`
            : `Backend returned HTTP ${response.status} for ${path}.`,
        });
      }

      const bodyText = await response.text();
      if (!bodyText.trim()) return null;
      try {
        return JSON.parse(bodyText) as unknown;
      } catch (error) {
        throw new ApiError({
          kind: 'parse',
          endpoint: path,
          message: `Backend returned invalid JSON for ${path}.`,
          cause: error,
        });
      }
    } catch (error) {
      throw toApiError(error, path);
    } finally {
      window.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  private async requestNormalized<T>(
    path: string,
    normalize: (payload: unknown) => T,
    options: RequestOptions = {},
  ): Promise<T> {
    const payload = await this.request(path, options);
    try {
      return normalize(payload);
    } catch (error) {
      throw new ApiError({
        kind: 'parse',
        endpoint: path,
        message: error instanceof Error ? error.message : `Unexpected response shape from ${path}.`,
        cause: error,
      });
    }
  }

  async getHealth(signal?: AbortSignal): Promise<HealthStatus> {
    try {
      return await this.requestNormalized('/health/status', normalizeHealth, { signal });
    } catch (error) {
      // Some FastAPI deployments expose /health instead of /health/status.
      if (error instanceof ApiError && error.isNotFound && error.endpoint === '/health/status') {
        return this.requestNormalized('/health', normalizeHealth, { signal });
      }
      throw error;
    }
  }

  async getDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
    return this.requestNormalized('/api/dashboard/summary', normalizeDashboardSummary, { signal });
  }

  async getFields(signal?: AbortSignal): Promise<FieldsResponse> {
    return this.requestNormalized('/api/fields', normalizeFieldsResponse, { signal });
  }

  async getFieldLatest(fieldId: string, signal?: AbortSignal): Promise<LatestReading> {
    const path = `/api/fields/${encodeURIComponent(fieldId)}/latest`;
    return this.requestNormalized(path, (payload) => normalizeFieldLatestFromPayload(payload, fieldId), {
      signal,
    });
  }

  async getFieldHistory(
    fieldId: string,
    range: TimeRange,
    signal?: AbortSignal,
  ): Promise<FieldHistoryResponse> {
    const path = `/api/fields/${encodeURIComponent(fieldId)}/history`;
    return this.requestNormalized(
      path,
      (payload) => normalizeHistoryResponse(payload, fieldId, range),
      { query: { range }, signal },
    );
  }

  async getAlerts(signal?: AbortSignal): Promise<AlertsResponse> {
    return this.requestNormalized('/api/alerts', normalizeAlertsResponse, { signal });
  }

  async getFieldRecommendations(
    fieldId: string,
    signal?: AbortSignal,
  ): Promise<FieldRecommendationsResponse> {
    const path = `/api/fields/${encodeURIComponent(fieldId)}/recommendations`;
    return this.requestNormalized(
      path,
      (payload) => normalizeRecommendationsResponse(payload, fieldId),
      { signal },
    );
  }

  async getIrrigationForecast(signal?: AbortSignal): Promise<IrrigationForecastResponse> {
    return this.requestNormalized('/api/irrigation/forecast', normalizeIrrigationForecast, { signal });
  }
}
