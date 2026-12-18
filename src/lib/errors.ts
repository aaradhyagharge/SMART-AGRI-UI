import { ApiError } from '../api/errors';

export interface ErrorDescription {
  title: string;
  message: string;
  endpoint: string | null;
}

/** Converts API layer errors into concise, non-technical messages with useful context. */
export function describeApiError(error: unknown): ErrorDescription {
  if (error instanceof ApiError) {
    switch (error.kind) {
      case 'network':
        return {
          title: 'Cannot reach the backend',
          message: error.message,
          endpoint: error.endpoint || null,
        };
      case 'timeout':
        return {
          title: 'Backend request timed out',
          message: `The request to ${error.endpoint} took too long to respond.`,
          endpoint: error.endpoint || null,
        };
      case 'parse':
        return {
          title: 'Unexpected response from backend',
          message: error.message,
          endpoint: error.endpoint || null,
        };
      case 'http':
        if (error.status === 404) {
          return {
            title: 'Not available from this backend',
            message: `${error.endpoint} returned 404, so this data is not provided by the API.`,
            endpoint: error.endpoint || null,
          };
        }
        if (error.status !== null && error.status >= 500) {
          return {
            title: `Backend error (HTTP ${error.status})`,
            message: error.message,
            endpoint: error.endpoint || null,
          };
        }
        return {
          title: `Request failed (HTTP ${error.status ?? 'error'})`,
          message: error.message,
          endpoint: error.endpoint || null,
        };
      case 'config':
        return {
          title: 'API is not configured',
          message: error.message,
          endpoint: error.endpoint || null,
        };
      default:
        return {
          title: 'Request could not be completed',
          message: error.message,
          endpoint: error.endpoint || null,
        };
    }
  }
  return {
    title: 'Something went wrong',
    message: error instanceof Error ? error.message : 'An unexpected error occurred.',
    endpoint: null,
  };
}
