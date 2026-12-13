/**
 * Custom API Error class that properly extracts messages from API error responses
 */
export class ApiError extends Error {
  public readonly status: number;
  public readonly statusText: string;
  public readonly errorData: Record<string, unknown> | null;

  constructor(
    status: number,
    statusText: string,
    message: string,
    errorData: Record<string, unknown> | null = null
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.statusText = statusText;
    this.errorData = errorData;
  }
}

/**
 * Parses text as JSON, returning undefined when it is not valid JSON.
 */
export function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Parses an error response body and extracts a user-friendly message.
 * Handles various API error formats:
 * - { message: "..." }
 * - { message: ["...", "..."] } (NestJS ValidationPipe)
 * - { error: "..." }
 * - { error: { message: "..." } }
 * - { errors: [...] }
 * - Plain text responses
 */
export function parseErrorResponse(
  status: number,
  statusText: string,
  body: string
): ApiError {
  // Default message based on HTTP status
  const defaultMessages: Record<number, string> = {
    400: 'Invalid request',
    401: 'Authentication required',
    403: 'Access denied',
    404: 'Resource not found',
    409: 'Conflict with existing resource',
    422: 'Validation error',
    429: 'Too many requests. Please try again later',
    500: 'Server error. Please try again later',
    502: 'Service temporarily unavailable',
    503: 'Service temporarily unavailable',
    504: 'Request timed out',
  };

  let message = defaultMessages[status] || `Request failed (${status})`;
  let errorData: Record<string, unknown> | null = null;

  // Try to parse as JSON
  if (body) {
    const parsed = tryParseJson(body);
    if (isRecord(parsed)) {
      errorData = parsed;

      // Extract message from various common formats
      if (typeof parsed.message === 'string') {
        message = parsed.message;
      } else if (Array.isArray(parsed.message) && parsed.message.some((m) => typeof m === 'string')) {
        message = parsed.message.filter((m) => typeof m === 'string').join('. ');
      } else if (typeof parsed.error === 'string') {
        message = parsed.error;
      } else if (typeof parsed.error === 'object' && parsed.error !== null) {
        const errorObj = parsed.error as Record<string, unknown>;
        if (typeof errorObj.message === 'string') {
          message = errorObj.message;
        }
      } else if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
        // Handle validation error arrays
        const firstError = parsed.errors[0];
        if (typeof firstError === 'string') {
          message = firstError;
        } else if (typeof firstError === 'object' && firstError !== null) {
          const errorObj = firstError as Record<string, unknown>;
          if (typeof errorObj.message === 'string') {
            message = errorObj.message;
          } else if (typeof errorObj.msg === 'string') {
            message = errorObj.msg;
          }
        }
      } else if (typeof parsed.detail === 'string') {
        // Some APIs use "detail" instead of "message"
        message = parsed.detail;
      }
    } else if ((parsed === undefined || parsed === null) && body.length < 200) {
      // Not JSON (or JSON null), use the body as-is if it's a reasonable length.
      // A JSON number, string or boolean keeps the status message.
      message = body;
    }
  }

  return new ApiError(status, statusText, message, errorData);
}

/**
 * Extracts a user-friendly error message from any error type.
 * Use this in catch blocks to display errors to users.
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof Error) {
    // Check if it's a fetch error or network error
    if (error.message.includes('fetch') || error.message.includes('network')) {
      return 'Network error. Please check your connection';
    }

    // Check if the message looks like JSON (common mistake)
    if (error.message.startsWith('{') || error.message.startsWith('[')) {
      const parsed = tryParseJson(error.message);
      if (isRecord(parsed)) {
        if (typeof parsed.message === 'string') {
          return parsed.message;
        }
        if (typeof parsed.error === 'string') {
          return parsed.error;
        }
      }
    }

    return error.message;
  }

  return 'An unexpected error occurred';
}