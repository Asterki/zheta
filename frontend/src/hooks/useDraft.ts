/* Guarda el código del editor por problema, pero solo lo restaura cuando el usuario lo pide. */

import { useCallback, useState } from 'react';

const STORAGE_PREFIX = 'zheta_draft_';

function getStorageKey(problemId: string): string {
  return `${STORAGE_PREFIX}${problemId}`;
}

function readDraftFromStorage(problemId: string): string | null {
  if (!problemId) {
    return null;
  }

  try {
    return window.localStorage.getItem(getStorageKey(problemId));
  } catch {
    return null;
  }
}

export interface UseDraftResult {
  code: string;
  updateCode: (value: string) => void;
  resetDraft: () => void;
  restoreDraft: () => void;
  hasSavedDraft: boolean;
  canRestoreDraft: boolean;
}

interface DraftState {
  problemId: string;
  activeCode: string | null;
  storedCode: string | null;
}

function createDraftState(problemId: string): DraftState {
  return {
    problemId,
    activeCode: null,
    storedCode: readDraftFromStorage(problemId),
  };
}

export function useDraft(problemId: string, initialCode: string): UseDraftResult {
  const [state, setState] = useState<DraftState>(() =>
    createDraftState(problemId)
  );

  // Al cambiar de problema se vuelve al código inicial; el borrador guardado
  // queda disponible para restaurarlo manualmente.
  if (state.problemId !== problemId) {
    setState(createDraftState(problemId));
  }

  const code = state.activeCode ?? initialCode;
  const hasSavedDraft = state.storedCode !== null;
  const canRestoreDraft =
    state.storedCode !== null && state.storedCode !== code;

  const updateCode = useCallback(
    (value: string) => {
      if (!problemId) {
        return;
      }

      setState((current) => ({
        ...current,
        activeCode: value,
        storedCode: value,
      }));

      try {
        window.localStorage.setItem(getStorageKey(problemId), value);
      } catch {
        // Ignora errores de cuota o acceso restringido a localStorage
      }
    },
    [problemId]
  );

  const restoreDraft = useCallback(() => {
    setState((current) => {
      if (current.storedCode === null) {
        return current;
      }

      return {
        ...current,
        activeCode: current.storedCode,
      };
    });
  }, []);

  const resetDraft = useCallback(() => {
    if (!problemId) {
      return;
    }

    setState((current) => ({
      ...current,
      activeCode: null,
      storedCode: null,
    }));

    try {
      window.localStorage.removeItem(getStorageKey(problemId));
    } catch {
      // Ignora errores de acceso a localStorage
    }
  }, [problemId]);

  return {
    code,
    updateCode,
    resetDraft,
    restoreDraft,
    hasSavedDraft,
    canRestoreDraft,
  };
}

export default useDraft;
