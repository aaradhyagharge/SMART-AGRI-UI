import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  DemoApiClient,
  HttpApiClient,
  createApiClient,
  isDemoModeEnabled,
} from './index';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function textResponse(body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      throw new Error('not json');
    },
    text: async () => body,
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('client selection', () => {
  it('enables demo mode only for the exact value "true"', () => {
    expect(isDemoModeEnabled('true')).toBe(true);
    expect(isDemoModeEnabled('TRUE')).toBe(false);
    expect(isDemoModeEnabled('1')).toBe(false);
    expect(isDemoModeEnabled('')).toBe(false);
    expect(isDemoModeEnabled(undefined)).toBe(false);

    expect(createApiClient({ VITE_DEMO_MODE: 'true' })).toBeInstanceOf(DemoApiClient);
    const live = createApiClient({ VITE_API_URL: 'https://api.example.com/', VITE_DEMO_MODE: 'false' });
    expect(live).toBeInstanceOf(HttpApiClient);
    expect(live.mode).toBe('live');
    expect(live.baseUrl).toBe('https://api.example.com');
  });

  it('uses same-origin relative URLs when VITE_API_URL is unset or blank', () => {
    expect(new HttpApiClient().baseUrl).toBeNull();
    expect(new HttpApiClient('   ').baseUrl).toBeNull();
    expect(new HttpApiClient('http://localhost:8000///').baseUrl).toBe('http://localhost:8000');
  });
});

describe('HttpApiClient', () => {
  it('requests GET /api/fields and normalizes the response', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        generated_at: '2026-12-18T10:00:00Z',
        fields: [{ field_id: 'field-01', name: 'North Block', crop: 'Tomato', status: 'attention' }],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpApiClient('https://api.example.com/');
    const result = await client.getFields();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.com/api/fields');
    expect(init.method).toBe('GET');
    expect(result.fields).toHaveLength(1);
    expect(result.fields[0].field_id).toBe('field-01');
    expect(result.fields[0].status).toBe('attention');
    expect(result.fields[0].latest).toBeNull();
  });

  it('encodes field IDs and sends the range query', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ field_id: 'field 01/x', range: '7d', points: [] }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpApiClient();
    const history = await client.getFieldHistory('field 01/x', '7d');

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe('/api/fields/field%2001%2Fx/history?range=7d');
    expect(history.field_id).toBe('field 01/x');
    expect(history.range).toBe('7d');
  });

  it('unwraps latest reading envelopes and fills the field ID', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        field_id: 'field-02',
        latest: { timestamp: '2026-12-18T10:00:00Z', soil_moisture_pct: 61.2, temperature_c: 27.1 },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpApiClient('https://api.example.com');
    const latest = await client.getFieldLatest('field-02');

    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(
      'https://api.example.com/api/fields/field-02/latest',
    );
    expect(latest.field_id).toBe('field-02');
    expect(latest.soil_moisture_pct).toBe(61.2);
    expect(latest.humidity_pct).toBeNull();
  });

  it('falls back from /health/status to /health on 404', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/health/status')) {
        return jsonResponse({ detail: 'Not Found' }, 404);
      }
      return jsonResponse({
        status: 'ok',
        database: { status: 'ok', detail: 'DB up' },
        mqtt: 'degraded',
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpApiClient('https://api.example.com');
    const health = await client.getHealth();

    const urls = fetchMock.mock.calls.map((call) => (call as unknown as [string])[0]);
    expect(urls).toEqual(['https://api.example.com/health/status', 'https://api.example.com/health']);
    expect(health.status).toBe('ok');
    expect(health.database).toEqual({ status: 'ok', detail: 'DB up' });
    expect(health.mqtt).toEqual({ status: 'degraded', detail: null });
    expect(health.weather).toBeNull();
  });

  it('does not fall back to /health on non-404 errors', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ detail: 'Database offline' }, 503));
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpApiClient('https://api.example.com');
    await expect(client.getHealth()).rejects.toMatchObject({
      kind: 'http',
      status: 503,
      endpoint: '/health/status',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws a typed ApiError with backend detail on non-OK responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ detail: 'Field not found' }, 404)),
    );
    const client = new HttpApiClient();

    const error = await client.getAlerts().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      kind: 'http',
      status: 404,
      endpoint: '/api/alerts',
      isNotFound: true,
    });
    expect((error as ApiError).message).toContain('Field not found');
  });

  it('reports network failures as ApiError kind network', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const client = new HttpApiClient();

    await expect(client.getFields()).rejects.toMatchObject({
      kind: 'network',
      endpoint: '/api/fields',
    });
  });

  it('reports invalid JSON as a parse error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => textResponse('<html>not json</html>')),
    );
    const client = new HttpApiClient();

    await expect(client.getFields()).rejects.toMatchObject({
      kind: 'parse',
      endpoint: '/api/fields',
    });
  });

  it('reports malformed payloads as a parse error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ fields: [{ name: 'Missing ID' }] })),
    );
    const client = new HttpApiClient();

    await expect(client.getFields()).rejects.toMatchObject({
      kind: 'parse',
      endpoint: '/api/fields',
    });
  });

  it('rejects with an aborted ApiError when the signal is already aborted', async () => {
    const fetchMock = vi.fn(async () => jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    const controller = new AbortController();
    controller.abort();
    const client = new HttpApiClient();

    await expect(client.getFields(controller.signal)).rejects.toMatchObject({ kind: 'aborted' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('distinguishes request timeouts from network errors', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            });
          }),
      ),
    );
    const client = new HttpApiClient();
    const pending = client.getFields();
    const expectation = expect(pending).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(10_000);
    await expectation;
  });
});

describe('DemoApiClient', () => {
  it('serves four clearly simulated fields', async () => {
    vi.useFakeTimers();
    const client = new DemoApiClient();
    const pending = client.getFields();
    await vi.advanceTimersByTimeAsync(100);
    const fields = await pending;

    expect(client.mode).toBe('demo');
    expect(fields.fields.map((field) => field.field_id)).toEqual([
      'field-01',
      'field-02',
      'field-03',
      'field-04',
    ]);
    for (const field of fields.fields) {
      expect(field.latest?.simulated).toBe(true);
      expect(field.latest?.moisture_simulated).toBe(true);
      expect(field.latest?.rainfall_mm_h).not.toBeNull();
    }
  });

  it('returns 404 for unknown demo fields', async () => {
    vi.useFakeTimers();
    const client = new DemoApiClient();
    const pending = client.getFieldLatest('field-99');
    const expectation = expect(pending).rejects.toMatchObject({
      kind: 'http',
      status: 404,
      isNotFound: true,
    });
    await vi.advanceTimersByTimeAsync(100);
    await expectation;
  });

  it('rejects with an AbortError when the signal is aborted', async () => {
    const client = new DemoApiClient();
    const controller = new AbortController();
    controller.abort();
    await expect(client.getFields(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
