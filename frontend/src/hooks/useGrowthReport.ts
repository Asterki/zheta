/* Carga el reporte de crecimiento del trabajo, independiente del polling de estado. */

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../services/apiClient';
import { getGrowthReport } from '../services/jobService';
import type { GrowthReportResponse } from '../types/reports';

export interface UseGrowthReportOptions {
  enabled?: boolean;
}

export interface UseGrowthReportResult {
  report: GrowthReportResponse | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

interface GrowthReportState {
  jobId: string | null;
  enabled: boolean;
  report: GrowthReportResponse | null;
  isLoading: boolean;
  error: string | null;
}

function createInitialState(
  jobId: string | null,
  enabled: boolean
): GrowthReportState {
  return {
    jobId,
    enabled,
    report: null,
    isLoading: Boolean(jobId && enabled),
    error: null,
  };
}

function describeGrowthReportError(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.kind) {
      case 'RED':
        return 'No se pudo conectar con el servidor para cargar el reporte.';
      case 'TIMEOUT':
        return 'La carga del reporte tardó demasiado en responder.';
      case 'HTTP':
        return `El servidor respondió con un error${error.status ? ` (${error.status})` : ''}.`;
      case 'RESPUESTA_INVALIDA':
        return 'La respuesta del reporte no tiene el formato esperado.';
    }
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'No se pudo cargar el reporte de crecimiento.';
}

export function useGrowthReport(
  jobId: string | null,
  options: UseGrowthReportOptions = {}
): UseGrowthReportResult {
  const enabled = options.enabled ?? false;
  const [refreshKey, setRefreshKey] = useState(0);
  const [state, setState] = useState<GrowthReportState>(() =>
    createInitialState(jobId, enabled)
  );

  if (state.jobId !== jobId || state.enabled !== enabled) {
    setState(createInitialState(jobId, enabled));
  }

  useEffect(() => {
    if (!jobId || !enabled) {
      return;
    }

    let isCancelled = false;

    const loadReport = async () => {
      try {
        const report = await getGrowthReport(jobId);
        if (isCancelled) {
          return;
        }

        setState((current) => ({
          ...current,
          report,
          isLoading: false,
          error: null,
        }));
      } catch (error: unknown) {
        if (isCancelled) {
          return;
        }

        setState((current) => ({
          ...current,
          report: null,
          isLoading: false,
          error: describeGrowthReportError(error),
        }));
      }
    };

    void loadReport();

    return () => {
      isCancelled = true;
    };
  }, [jobId, enabled, refreshKey]);

  const refresh = useCallback(() => {
    setState((current) => ({
      ...current,
      report: null,
      isLoading: Boolean(current.jobId && current.enabled),
      error: null,
    }));
    setRefreshKey((current) => current + 1);
  }, []);

  return {
    report: state.report,
    isLoading: state.isLoading,
    error: state.error,
    refresh,
  };
}

export default useGrowthReport;
