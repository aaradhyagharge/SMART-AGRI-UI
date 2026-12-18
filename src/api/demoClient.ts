import {
  buildDemoAlerts,
  buildDemoFields,
  buildDemoHealth,
  buildDemoHistory,
  buildDemoIrrigationForecast,
  buildDemoLatest,
  buildDemoRecommendations,
  buildDemoSummary,
  DEMO_FIELD_IDS,
} from './demoFixtures';
import { ApiError } from './errors';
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

const DEMO_LATENCY_MS = 80;

function respond<T>(factory: () => T, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Request was cancelled.', 'AbortError'));
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Request was cancelled.', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      try {
        resolve(factory());
      } catch (error) {
        reject(error);
      }
    }, DEMO_LATENCY_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function assertKnownField(fieldId: string, action: string): void {
  if (!DEMO_FIELD_IDS.includes(fieldId)) {
    throw new ApiError({
      kind: 'http',
      status: 404,
      endpoint: `/api/fields/${fieldId}/${action}`,
      message: `Field "${fieldId}" was not found in the demo dataset.`,
    });
  }
}

/**
 * Demo implementation of AgriApi. Only constructed when VITE_DEMO_MODE === 'true'.
 * All output is synthetic fixture data and is labeled DEMO DATA in the UI.
 */
export class DemoApiClient implements AgriApi {
  readonly mode = 'demo' as const;
  readonly baseUrl = null;

  getHealth(signal?: AbortSignal): Promise<HealthStatus> {
    return respond(() => buildDemoHealth(Date.now()), signal);
  }

  getDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
    return respond(() => buildDemoSummary(Date.now()), signal);
  }

  getFields(signal?: AbortSignal): Promise<FieldsResponse> {
    return respond(
      () => ({ generated_at: new Date().toISOString(), fields: buildDemoFields(Date.now()) }),
      signal,
    );
  }

  getFieldLatest(fieldId: string, signal?: AbortSignal): Promise<LatestReading> {
    return respond(() => {
      assertKnownField(fieldId, 'latest');
      return buildDemoLatest(fieldId, Date.now());
    }, signal);
  }

  getFieldHistory(
    fieldId: string,
    range: TimeRange,
    signal?: AbortSignal,
  ): Promise<FieldHistoryResponse> {
    return respond(() => {
      assertKnownField(fieldId, 'history');
      return buildDemoHistory(fieldId, range, Date.now());
    }, signal);
  }

  getAlerts(signal?: AbortSignal): Promise<AlertsResponse> {
    return respond(
      () => ({ generated_at: new Date().toISOString(), alerts: buildDemoAlerts(Date.now()) }),
      signal,
    );
  }

  getFieldRecommendations(
    fieldId: string,
    signal?: AbortSignal,
  ): Promise<FieldRecommendationsResponse> {
    return respond(() => {
      assertKnownField(fieldId, 'recommendations');
      return {
        field_id: fieldId,
        generated_at: new Date().toISOString(),
        recommendations: buildDemoRecommendations(fieldId, Date.now()),
      };
    }, signal);
  }

  getIrrigationForecast(signal?: AbortSignal): Promise<IrrigationForecastResponse> {
    return respond(() => buildDemoIrrigationForecast(Date.now()), signal);
  }
}
