/* Carga el análisis por bloques del trabajo, separado del polling del estado. */

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../services/apiClient';
import { getBlockAnalysis } from '../services/jobService';
import type { BlockAnalysisResponse } from '../types/analysis';

export interface UseBlockAnalysisOptions {
  enabled?: boolean;
}

export interface UseBlockAnalysisResult {
  analysis: BlockAnalysisResponse | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

interface BlockAnalysisState {
  jobId: string | null;
  enabled: boolean;
  analysis: BlockAnalysisResponse | null;
  isLoading: boolean;
  error: string | null;
}

function createInitialState(
  jobId: string | null,
  enabled: boolean
): BlockAnalysisState {
  return {
    jobId,
    enabled,
    analysis: null,
    isLoading: Boolean(jobId && enabled),
    error: null,
  };
}

function describeBlockAnalysisError(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.kind) {
      case 'RED':
        return 'No se pudo conectar con el servidor para cargar los bloques.';
      case 'TIMEOUT':
        return 'La carga de los bloques tardó demasiado en responder.';
      case 'HTTP':
        return `El servidor respondió con un error${error.status ? ` (${error.status})` : ''}.`;
      case 'RESPUESTA_INVALIDA':
        return 'La respuesta de bloques no tiene el formato esperado.';
    }
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'No se pudo cargar el análisis por bloques.';
}

export function useBlockAnalysis(
  jobId: string | null,
  options: UseBlockAnalysisOptions = {}
): UseBlockAnalysisResult {
  const enabled = options.enabled ?? false;
  const [refreshKey, setRefreshKey] = useState(0);
  const [state, setState] = useState<BlockAnalysisState>(() =>
    createInitialState(jobId, enabled)
  );

  // Reinicio durante el render cuando cambia el trabajo o la disponibilidad.
  if (state.jobId !== jobId || state.enabled !== enabled) {
    setState(createInitialState(jobId, enabled));
  }

  useEffect(() => {
    if (!jobId || !enabled) {
      return;
    }

    let isCancelled = false;

    const loadBlocks = async () => {
      try {
        const analysis = await getBlockAnalysis(jobId);
        if (isCancelled) {
          return;
        }

        setState((current) => ({
          ...current,
          analysis,
          isLoading: false,
          error: null,
        }));
      } catch (error: unknown) {
        if (isCancelled) {
          return;
        }

        setState((current) => ({
          ...current,
          analysis: null,
          isLoading: false,
          error: describeBlockAnalysisError(error),
        }));
      }
    };

    void loadBlocks();

    return () => {
      isCancelled = true;
    };
  }, [jobId, enabled, refreshKey]);

  const refresh = useCallback(() => {
    setState((current) => ({
      ...current,
      analysis: null,
      isLoading: Boolean(current.jobId && current.enabled),
      error: null,
    }));
    setRefreshKey((current) => current + 1);
  }, []);

  return {
    analysis: state.analysis,
    isLoading: state.isLoading,
    error: state.error,
    refresh,
  };
}

export default useBlockAnalysis;
