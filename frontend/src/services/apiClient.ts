/* Base de las llamadas HTTP (URL base, manejo de errores de red y timeouts). Convierte los fallos en errores
 con un formato único.*/

// SUPUESTO PROVISIONAL: B01 definirá la URL base, el envelope de respuesta y los timeouts reales.
const DEFAULT_TIMEOUT_MS = 15_000;
const rawBaseUrl = import.meta.env.VITE_API_BASE_URL;

export const API_BASE_URL: string =
  typeof rawBaseUrl === 'string' ? rawBaseUrl : '';

export type ApiErrorKind = 'RED' | 'TIMEOUT' | 'HTTP' | 'RESPUESTA_INVALIDA';

export class ApiError extends Error {
  public readonly kind: ApiErrorKind;
  public readonly status?: number;

  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export interface RequestJsonOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  timeoutMs?: number;
}

function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return `${API_BASE_URL}${path}`;
}

/**
 * Petición JSON con timeout y errores normalizados.
 *
 * SUPUESTO PROVISIONAL: el desempaquetado del envelope de B01 todavía no está
 * implementado; por ahora se devuelve el cuerpo JSON tal como llega.
 */
export async function requestJson<T>(
  path: string,
  options: RequestJsonOptions = {}
): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const response = await fetch(buildUrl(path), {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new ApiError(
        'HTTP',
        `El servidor respondió con el estado ${response.status}.`,
        response.status
      );
    }

    const rawBody = await response.text();

    if (rawBody.trim().length === 0) {
      throw new ApiError(
        'RESPUESTA_INVALIDA',
        'El servidor devolvió una respuesta vacía.'
      );
    }

    try {
      const parsed: unknown = JSON.parse(rawBody);
      return parsed as T;
    } catch {
      throw new ApiError(
        'RESPUESTA_INVALIDA',
        'El servidor devolvió una respuesta que no es JSON válido.'
      );
    }
  } catch (error: unknown) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(
        'TIMEOUT',
        'La solicitud tardó demasiado en responder.'
      );
    }

    throw new ApiError(
      'RED',
      'No se pudo conectar con el servidor. Revisa tu conexión.'
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}
