export type ApiErrorKind = 'network' | 'timeout' | 'http' | 'parse' | 'aborted' | 'config';

/** Error thrown by the API layer with enough context for useful UI states. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly endpoint: string;
  readonly isNotFound: boolean;

  constructor(options: {
    kind: ApiErrorKind;
    message: string;
    endpoint: string;
    status?: number | null;
    cause?: unknown;
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.kind = options.kind;
    this.status = options.status ?? null;
    this.endpoint = options.endpoint;
    this.isNotFound = options.status === 404;
    if (options.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') return true;
  return error instanceof ApiError && error.kind === 'aborted';
}

export function toApiError(error: unknown, endpoint = ''): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof DOMException && error.name === 'AbortError') {
    return new ApiError({ kind: 'aborted', message: 'Request was cancelled.', endpoint });
  }
  const message = error instanceof Error ? error.message : 'Unexpected request error.';
  return new ApiError({ kind: 'network', message, endpoint, cause: error });
}
