/* Consulta el estado del trabajo cada cierto tiempo y se detiene al llegar a un estado terminal, que es el
requisito de “evitar solicitudes repetidas” de F02. Devuelve estado, carga y error. */

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../services/apiClient';
import { getJobStatus } from '../services/jobService';
import { isTerminalJobStatus } from '../utils/constants';
import type { JobStatusResponse } from '../types/job';

const DEFAULT_POLL_INTERVAL_MS = 900;
const MAX_CONSECUTIVE_FAILURES = 3;

export interface UseJobPollingOptions {
  intervalMs?: number;
}

export interface UseJobPollingResult {
  job: JobStatusResponse | null;
  isLoading: boolean;
  error: string | null;
  isPolling: boolean;
  refresh: () => void;
}

interface PollingState {
  jobId: string | null;
  job: JobStatusResponse | null;
  isLoading: boolean;
  error: string | null;
  isPolling: boolean;
}

function createInitialState(jobId: string | null): PollingState {
  return {
    jobId,
    job: null,
    isLoading: Boolean(jobId),
    error: null,
    isPolling: Boolean(jobId),
  };
}

function describePollingError(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.kind) {
      case 'RED':
        return 'No se pudo conectar con el servidor para consultar el trabajo.';
      case 'TIMEOUT':
        return 'La consulta del trabajo tardó demasiado en responder.';
      case 'HTTP':
        return `El servidor respondió con un error${error.status ? ` (${error.status})` : ''}.`;
      case 'RESPUESTA_INVALIDA':
        return 'La respuesta del servidor no tiene el formato esperado.';
    }
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'No se pudo consultar el estado del trabajo.';
}

export function useJobPolling(
  jobId: string | null,
  options: UseJobPollingOptions = {}
): UseJobPollingResult {
  const intervalMs = options.intervalMs ?? DEFAULT_POLL_INTERVAL_MS;

  const [state, setState] = useState<PollingState>(() =>
    createInitialState(jobId)
  );
  const [refreshKey, setRefreshKey] = useState(0);

  // Ajuste de estado durante el render cuando cambia el jobId (patrón oficial
  // de React para reiniciar estado derivado de una prop).
  if (state.jobId !== jobId) {
    setState(createInitialState(jobId));
  }

  useEffect(() => {
    if (!jobId) {
      return;
    }

    let isCancelled = false;
    let timerId: number | undefined;
    let isRequestInFlight = false;
    let consecutiveFailures = 0;

    const poll = async () => {
      if (isCancelled || isRequestInFlight) {
        return;
      }

      isRequestInFlight = true;

      try {
        const nextJob = await getJobStatus(jobId);
        if (isCancelled) {
          return;
        }

        const isTerminal = isTerminalJobStatus(nextJob.status);
        consecutiveFailures = 0;

        setState((current) => ({
          ...current,
          job: nextJob,
          error: null,
          isLoading: false,
          isPolling: !isTerminal,
        }));

        if (isTerminal) {
          return;
        }

        timerId = window.setTimeout(() => {
          void poll();
        }, intervalMs);
      } catch (pollError: unknown) {
        if (isCancelled) {
          return;
        }

        consecutiveFailures += 1;
        const shouldContinue = consecutiveFailures < MAX_CONSECUTIVE_FAILURES;

        setState((current) => ({
          ...current,
          error: describePollingError(pollError),
          isLoading: false,
          isPolling: shouldContinue,
        }));

        if (!shouldContinue) {
          return;
        }

        timerId = window.setTimeout(() => {
          void poll();
        }, intervalMs);
      } finally {
        isRequestInFlight = false;
      }
    };

    void poll();

    return () => {
      isCancelled = true;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [jobId, intervalMs, refreshKey]);

  const refresh = useCallback(() => {
    setState((current) => ({
      ...current,
      error: null,
      isLoading: current.job === null,
      isPolling: Boolean(current.jobId),
    }));
    setRefreshKey((current) => current + 1);
  }, []);

  return {
    job: state.job,
    isLoading: state.isLoading,
    error: state.error,
    isPolling: state.isPolling,
    refresh,
  };
}

export default useJobPolling;
